<?php

namespace App\Http\Controllers\Shared;

use App\Http\Controllers\Controller;
use App\Models\Barangay;
use App\Models\HeatmapManualPin;
use App\Models\HeatmapManualPinImage;
use App\Models\HeatmapMitigationLog;
use App\Models\Incident;
use App\Models\IncidentImage;
use App\Models\IncidentType;
use App\Services\DynamicHeatmapRiskService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;

class AccidentHeatmapController extends Controller
{
    /**
     * Parse single or multi-select query parameters into a clean unique string array.
     */
    protected function parseMultiParam($raw): array
    {
        if ($raw === null || $raw === '') {
            return [];
        }
        $items = is_array($raw) ? $raw : [$raw];
        $cleaned = [];
        foreach ($items as $v) {
            if (! is_scalar($v)) {
                continue;
            }
            $s = trim((string) $v);
            if ($s !== '' && strtolower($s) !== 'all') {
                $cleaned[] = $s;
            }
        }
        return array_values(array_unique($cleaned));
    }

    /**
     * Display the Accident-Prone Area Heatmap Dashboard.
     */
    public function index(Request $request)
    {
        $selectedYears = array_values(array_filter(
            array_map('intval', $this->parseMultiParam($request->input('years'))),
            fn($y) => $y >= 2000 && $y <= 2100
        ));
        $selectedMonths = array_values(array_filter(
            array_map('intval', $this->parseMultiParam($request->input('months'))),
            fn($m) => $m >= 1 && $m <= 12
        ));

        $rawPeriod = strtolower(trim((string) $request->input('period', '')));
        if ($rawPeriod === '') {
            // Default operational baseline is Rolling 12 Months unless explicit historical year/month is passed
            $period = (!empty($selectedYears) || !empty($selectedMonths)) ? 'all' : 'rolling_12m';
        } elseif (in_array($rawPeriod, ['rolling_12m', 'all', 'weekly', 'monthly', 'yearly'], true)) {
            $period = $rawPeriod;
        } else {
            $period = 'rolling_12m';
        }

        $selectedBarangays = $this->parseMultiParam($request->input('barangays'));
        if (empty($selectedBarangays)) {
            $selectedBarangays = $this->parseMultiParam($request->input('barangay'));
        }

        $selectedEmergencyTypes = $this->parseMultiParam($request->input('emergency_types'));
        if (empty($selectedEmergencyTypes)) {
            $legacyType = $request->input('incident_type_id');
            if (! empty($legacyType) && $legacyType !== 'all') {
                $selectedEmergencyTypes = ['type_' . (int) $legacyType];
            }
        }

        $riskService = new DynamicHeatmapRiskService();
        $assessmentWindow = $riskService->resolveAssessmentWindow($period, $selectedYears, $selectedMonths);
        /** @var Carbon|null $windowStart */
        $windowStart = $assessmentWindow['window_start'];
        /** @var Carbon $referenceDate */
        $referenceDate = $assessmentWindow['reference_date'];
        $assessmentPeriodLabel = (string) $assessmentWindow['label'];

        $rawStatus = strtolower(trim((string) $request->input('status', '')));
        // Default dataset for dynamic risk classification is Resolved incidents
        $status = ($rawStatus === '' || $rawStatus === 'all') ? 'resolved' : $rawStatus;
        $rawThreshold = $request->input('min_threshold', 1);
        $minThreshold = is_numeric($rawThreshold) ? max(1, (int) $rawThreshold) : (string) $rawThreshold;

        // Split emergency_types into DB incident_type_ids and custom manual pin type names
        $selectedTypeIds = [];
        $selectedCustomTypes = [];
        foreach ($selectedEmergencyTypes as $val) {
            if (str_starts_with($val, 'type_')) {
                $idNum = (int) substr($val, 5);
                if ($idNum > 0) {
                    $selectedTypeIds[] = $idNum;
                }
            } elseif (str_starts_with($val, 'custom_')) {
                $label = trim(substr($val, 7));
                if ($label !== '') {
                    $selectedCustomTypes[] = strtolower($label);
                }
            } elseif (ctype_digit($val)) {
                $selectedTypeIds[] = (int) $val;
            }
        }
        $selectedTypeIds = array_values(array_unique($selectedTypeIds));
        $selectedCustomTypes = array_values(array_unique($selectedCustomTypes));

        // Base query with relations (including BOTH Resident & Responder/PCR photos)
        $query = Incident::with([
            'incidentType',
            'resident.residentProfile.barangay',
            'verifiedBy',
            'images.user',
            'dispatches.ambulance',
            'dispatches.driver',
            'dispatches.crew',
            'dispatches.images.user',
            'dispatches.patientCareRecord.patient.barangay',
            'dispatches.patientCareRecord.images.user',
            'dispatches.patientCareRecords.patient.barangay',
            'dispatches.patientCareRecords.images.user',
        ]);

        // Exclude prank reports & cancelled/rejected/pending/unverified reports from risk dataset
        $query->where('is_prank', false);
        $query->whereNotIn('incident_status', ['cancelled', 'rejected']);

        if ($status !== 'all' && ! empty($status)) {
            $query->where('incident_status', $status);
        }

        // Portable temporal filter (works identically on MySQL & SQLite)
        $applyTemporalFilter = function ($q) use ($windowStart, $referenceDate, $selectedYears, $selectedMonths) {
            if (! empty($selectedYears) || ! empty($selectedMonths)) {
                if (! empty($selectedYears)) {
                    $q->where(function ($sub) use ($selectedYears) {
                        foreach ($selectedYears as $yr) {
                            $sub->orWhereYear('created_at', $yr);
                        }
                    });
                }
                if (! empty($selectedMonths)) {
                    $q->where(function ($sub) use ($selectedMonths) {
                        foreach ($selectedMonths as $mo) {
                            $sub->orWhereMonth('created_at', $mo);
                        }
                    });
                }
                $q->where('created_at', '<=', $referenceDate);
            } elseif ($windowStart !== null) {
                $q->where('created_at', '>=', $windowStart)
                  ->where('created_at', '<=', $referenceDate);
            } else {
                // All Time (Historical): include all records up to referenceDate
                $q->where('created_at', '<=', $referenceDate);
            }
        };

        $applyTemporalFilter($query);

        // Apply Emergency Type filter on Incidents (if only custom pin types selected, no regular incidents match)
        $fetchRegularIncidents = true;
        if (! empty($selectedEmergencyTypes)) {
            if (! empty($selectedTypeIds)) {
                $query->whereIn('incident_type_id', $selectedTypeIds);
            } else {
                $fetchRegularIncidents = false;
            }
        }

        $rawIncidents = $fetchRegularIncidents
            ? $query->orderBy('created_at', 'desc')->get()
            : collect();

        $matchesBarangays = static function (?string $resolvedBarangay, array $targets): bool {
            if (empty($targets)) {
                return true;
            }
            if (! $resolvedBarangay) {
                return false;
            }
            $norm = preg_replace('/[\s-]/', '', strtolower($resolvedBarangay));
            foreach ($targets as $t) {
                if (preg_replace('/[\s-]/', '', strtolower($t)) === $norm) {
                    return true;
                }
            }
            return false;
        };

        // Apply multi-select barangay filter in memory using the model's intelligent barangay resolver
        $filteredIncidents = $rawIncidents->filter(
            fn($inc) => $matchesBarangays($inc->barangay, $selectedBarangays)
        )->values();

        // Map incidents for frontend heatmap and recent list
        $incidentsData = $filteredIncidents->map(function ($inc) use ($riskService) {
            $lat = $inc->incident_latitude !== null ? (float) $inc->incident_latitude : null;
            $lng = $inc->incident_longitude !== null ? (float) $inc->incident_longitude : null;
            $hasCoords = $riskService->hasValidCoordinates($lat, $lng);

            $purokOrLocation = $inc->incident_address ?: ($inc->place_of_incident ?: ($inc->location_code ? "Marker {$inc->location_code}" : 'Opol, Misamis Oriental'));

            $callerName = $inc->caller_name ?: ($inc->resident?->name ?? 'Anonymous / Resident');
            $callerPhone = $inc->caller_phone_number ?: ($inc->resident?->phone_number ?: ($inc->resident?->residentProfile?->contact_number ?? 'None provided'));
            $reportSource = $inc->report_source ?? ($inc->location_source === 'location_code' ? 'phone_sim' : 'resident_app');

            // Collect ALL photos (Resident incident photos + Responder dispatch/PCR scene photos), deduplicated
            $rawImages = collect();
            if ($inc->images) {
                $rawImages = $rawImages->concat($inc->images);
            }
            if ($inc->dispatches) {
                foreach ($inc->dispatches as $d) {
                    if ($d->images) {
                        $rawImages = $rawImages->concat($d->images);
                    }
                    if ($d->relationLoaded('patientCareRecords') && $d->patientCareRecords->isNotEmpty()) {
                        foreach ($d->patientCareRecords as $pcrRec) {
                            if ($pcrRec->images) {
                                $rawImages = $rawImages->concat($pcrRec->images);
                            }
                        }
                    } elseif ($d->patientCareRecord && $d->patientCareRecord->images) {
                        $rawImages = $rawImages->concat($d->patientCareRecord->images);
                    }
                }
            }

            $imagesList = $rawImages
                ->filter(fn($img) => !empty($img->image_path))
                ->unique(fn($img) => $img->id ?: $img->image_path)
                ->map(function ($img) {
                    $rawSource = strtolower((string) ($img->source ?? ''));
                    $uploaderRole = strtolower((string) ($img->user?->role ?? ''));
                    $isResponder =
                        str_contains($rawSource, 'responder') ||
                        !empty($img->dispatch_id) ||
                        !empty($img->patient_care_record_id) ||
                        $uploaderRole === 'responder';

                    return [
                        'id' => $img->id,
                        'image_path' => $img->image_path,
                        'url' => asset('storage/' . $img->image_path),
                        'source_role' => $isResponder ? 'responder' : 'resident',
                        'source_label' => $isResponder ? 'Responder Photo' : 'Resident Photo',
                        'uploaded_by' => $img->user?->name ?? null,
                        'captured_at' => $img->formatted_captured_at ?? null,
                        'is_grayscale' => (bool) ($img->is_grayscale ?? false),
                    ];
                })
                ->values()
                ->all();

            $dispatchesList = $inc->dispatches ? $inc->dispatches->map(fn($d) => [
                'id' => $d->id,
                'status' => $d->dispatch_status,
                'ambulance_unit' => $d->ambulance?->vehicle_name ?? ($d->ambulance?->plate_number ? "Plate: {$d->ambulance->plate_number}" : 'Ambulance Unit'),
                'ambulance_plate' => $d->ambulance?->plate_number ?? '',
                'driver_name' => $d->driver?->name ?? 'Unassigned Driver',
                'crew_members' => $d->crew ? $d->crew->pluck('name')->all() : [],
                'pcr_patient' => $d->patientCareRecord?->patient_name ?? null,
                'pcr_hospital' => $d->patientCareRecord?->destination_facility ?? ($d->patientCareRecord?->hospital_destination ?? null),
                'pcr_condition' => $d->patientCareRecord?->chief_complaint ?? null,
                'dispatched_at' => $d->dispatched_at ? Carbon::parse($d->dispatched_at)->format('M d, Y h:i A') : null,
                'arrived_at' => $d->arrived_at ? Carbon::parse($d->arrived_at)->format('M d, Y h:i A') : null,
                'completed_at' => $d->completed_at ? Carbon::parse($d->completed_at)->format('M d, Y h:i A') : null,
            ])->values()->all() : [];

            // Compile all patients catered to in this incident from PCRs (supports single and multi-patient incidents)
            $patientsList = [];
            if ($inc->dispatches) {
                foreach ($inc->dispatches as $d) {
                    $records = $d->relationLoaded('patientCareRecords') && $d->patientCareRecords->isNotEmpty()
                        ? $d->patientCareRecords
                        : ($d->patientCareRecord ? collect([$d->patientCareRecord]) : collect());

                    foreach ($records as $pcr) {
                        $patient = $pcr->patient;
                        $age = null;
                        if ($patient?->birthdate) {
                            try {
                                $age = Carbon::parse($patient->birthdate)->age;
                            } catch (\Exception $e) {
                                $age = null;
                            }
                        }

                        $dispositionText = '';
                        if (is_array($pcr->disposition)) {
                            $dispositionText = implode(', ', $pcr->disposition);
                        } elseif (!empty($pcr->disposition)) {
                            $dispositionText = (string) $pcr->disposition;
                        }

                        $rawName = $patient ? $patient->full_name : ($pcr->patient_name ?: 'Unknown Patient');
                        $cleanName = ucwords(mb_strtolower(trim(preg_replace('/\s+/', ' ', (string) $rawName))));
                        $gender = ucfirst(mb_strtolower((string) ($patient?->gender ?? ($pcr->patient_gender ?? 'Unspecified'))));

                        $pcrPayload = $pcr->toArray();
                        $pcrPayload['patient'] = $patient ? $patient->toArray() : ($pcrPayload['patient'] ?? null);
                        $pcrPayload['dispatch'] = [
                            'id' => $d->id,
                            'dispatch_status' => $d->dispatch_status,
                            'assigned_at' => $d->assigned_at?->toISOString(),
                            'accepted_at' => $d->accepted_at?->toISOString(),
                            'en_route_at' => $d->en_route_at?->toISOString(),
                            'arrived_at' => $d->arrived_at?->toISOString(),
                            'completed_at' => $d->completed_at?->toISOString(),
                            'ambulance' => $d->ambulance ? $d->ambulance->toArray() : null,
                            'driver' => $d->driver ? ['id' => $d->driver->id, 'name' => $d->driver->name] : null,
                            'crew' => $d->crew ? $d->crew->map(fn($m) => ['id' => $m->id, 'name' => $m->name])->values()->all() : [],
                            'incident' => [
                                'id' => $inc->id,
                                'incident_number' => $inc->incident_number,
                                'incident_address' => $inc->incident_address,
                                'place_of_incident' => $purokOrLocation,
                                'barangay' => $inc->barangay,
                                'caller_name' => $callerName,
                                'caller_phone_number' => $inc->caller_phone_number ?: ($inc->resident?->phone_number ?: ($inc->resident?->residentProfile?->contact_number ?? null)),
                                'chief_complaint' => $inc->chief_complaint,
                                'created_at' => $inc->created_at?->toISOString(),
                                'reported_at' => $inc->reported_at?->toISOString(),
                                'resident' => $inc->resident ? [
                                    'id' => $inc->resident->id,
                                    'name' => $inc->resident->name,
                                    'phone_number' => $inc->resident->phone_number,
                                    'resident_profile' => $inc->resident->residentProfile ? [
                                        'contact_number' => $inc->resident->residentProfile->contact_number,
                                    ] : null,
                                ] : null,
                                'incident_type' => $inc->incidentType ? [
                                    'id' => $inc->incidentType->id,
                                    'incident_type_name' => $inc->incidentType->incident_type_name,
                                ] : null,
                            ],
                        ];

                        $patientsList[] = [
                            'id' => $pcr->id,
                            'pcr_id' => $pcr->id,
                            'patient_id' => $patient?->id,
                            'name' => !empty($cleanName) ? $cleanName : 'Unknown Patient',
                            'gender' => $gender,
                            'birthdate' => $patient?->birthdate ? Carbon::parse($patient->birthdate)->format('M d, Y') : null,
                            'age' => $age,
                            'address' => $patient?->address ?? ($patient?->barangay?->name ? "Brgy. {$patient->barangay->name}" : 'Not specified'),
                            'is_unidentified' => (bool) ($patient?->is_unidentified ?? false),
                            'chief_complaint' => $pcr->chief_complaint ?: ($pcr->clinical_chief_complaint ?: 'Medical care catered'),
                            'destination_hospital' => $pcr->destination_facility ?: ($pcr->hospital_destination ?: null),
                            'disposition' => $dispositionText ?: 'Treated on scene',
                            'ambulance_unit' => $d->ambulance?->vehicle_name ?? ($d->ambulance?->plate_number ? "Plate: {$d->ambulance->plate_number}" : null),
                            'responders' => $pcr->responders ?: ($d->driver?->name ? "Driver: {$d->driver->name}" : null),
                            'pcr_record' => $pcrPayload,
                        ];
                    }
                }
            }

            return [
                'id' => $inc->id,
                'incident_id' => $inc->id,
                'incident_number' => $inc->incident_number ?: ('INC-' . str_pad($inc->id, 4, '0', STR_PAD_LEFT)),
                'incident_type' => $inc->incidentType?->incident_type_name ?? $inc->incidentType?->name ?? 'Emergency',
                'incident_type_id' => $inc->incident_type_id,
                'status' => $inc->incident_status,
                'is_prank' => (bool) ($inc->is_prank ?? false),
                'priority' => $inc->priority ?? 'Moderate',
                'address' => $purokOrLocation,
                'purok_or_location' => $purokOrLocation,
                'barangay' => $inc->barangay ?? 'Opol',
                'description' => $inc->incident_description ?? '',
                'chief_complaint' => $inc->chief_complaint ?? $inc->incidentType?->incident_type_name ?? 'Emergency',
                'latitude' => $lat,
                'longitude' => $lng,
                'has_coords' => $hasCoords,
                'caller_name' => $callerName,
                'caller_phone' => $callerPhone,
                'report_source' => $reportSource,
                'verified_by' => $inc->verifiedBy?->name,
                'verification_remarks' => $inc->verification_remarks ?? '',
                'reported_at' => $inc->reported_at ? Carbon::parse($inc->reported_at)->format('M d, Y h:i A') : ($inc->created_at ? $inc->created_at->format('M d, Y h:i A') : ''),
                'verified_at' => $inc->verified_at ? Carbon::parse($inc->verified_at)->format('M d, Y h:i A') : null,
                'resolved_at' => $inc->resolved_at ? Carbon::parse($inc->resolved_at)->format('M d, Y h:i A') : null,
                'images' => $imagesList,
                'dispatches' => $dispatchesList,
                'patients' => $patientsList,
                'created_at' => $inc->created_at ? $inc->created_at->toISOString() : null,
                'recorded_at' => $inc->created_at
                    ? $inc->created_at->toISOString()
                    : ($inc->reported_at ? Carbon::parse($inc->reported_at)->toISOString() : null),
                'formatted_date' => $inc->created_at ? $inc->created_at->format('M d, Y h:i A') : '',
                'incident_date' => $inc->created_at ? $inc->created_at->format('M d, Y') : '',
                'incident_time' => $inc->created_at ? $inc->created_at->format('h:i A') : '',
                'time_ago' => $inc->created_at ? $inc->created_at->diffForHumans() : '',
                'is_manual_pin' => false,
                'manual_pin_id' => null,
                'type_filter_key' => $inc->incident_type_id ? ('type_' . $inc->incident_type_id) : null,
            ];
        });

        // Query Manual Heatmap Pins (3NF tables: heatmap_manual_pins + heatmap_manual_pin_images) using the EXACT SAME active filters
        $manualPinsQuery = HeatmapManualPin::with(['incidentType', 'barangay', 'creator', 'images']);
        $applyTemporalFilter($manualPinsQuery);

        if (! empty($selectedEmergencyTypes)) {
            $manualPinsQuery->where(function ($sub) use ($selectedTypeIds, $selectedCustomTypes) {
                if (! empty($selectedTypeIds)) {
                    $sub->whereIn('incident_type_id', $selectedTypeIds);
                }
                if (! empty($selectedCustomTypes)) {
                    $sub->orWhere(function ($customSub) use ($selectedCustomTypes) {
                        $customSub->whereNull('incident_type_id')
                            ->whereIn(\Illuminate\Support\Facades\DB::raw('LOWER(custom_pin_type)'), $selectedCustomTypes);
                    });
                }
            });
        }

        $rawManualPins = $manualPinsQuery->orderBy('created_at', 'desc')->get();

        // Comprehensive barangay resolver for manual pins (supports FK, textual address/area, point coords & polygon vertices)
        $resolveManualPinBarangays = function ($pin) {
            $matchedBarangays = [];

            // 1. Direct relationship from 3NF table
            if ($pin->barangay?->barangay_name) {
                $matchedBarangays[] = $pin->barangay->barangay_name;
            }

            // 2. Textual search in pin_address and area_name
            $text = ($pin->pin_address ?? '') . ' ' . ($pin->area_name ?? '');
            if (stripos($text, 'luyong') !== false) {
                $matchedBarangays[] = 'Luyongbonbon';
            }
            foreach (Incident::OPOL_BARANGAYS as $b) {
                if ($b !== 'Luyongbonbon' && stripos($text, $b) !== false) {
                    $matchedBarangays[] = $b;
                }
            }

            // 3. Point spatial resolution from coordinates
            if ($pin->pin_latitude && $pin->pin_longitude) {
                $spBrgy = Incident::resolveBarangayFromCoordinates($pin->pin_latitude, $pin->pin_longitude);
                if ($spBrgy) {
                    $matchedBarangays[] = $spBrgy;
                }
            }

            // 4. Polygon spatial resolution (centroid + vertices against official Opol boundaries)
            if (! empty($pin->polygon_coordinates) && is_array($pin->polygon_coordinates)) {
                $sLng = 0; $sLat = 0; $cnt = 0;
                foreach ($pin->polygon_coordinates as $pt) {
                    if (is_array($pt) && count($pt) >= 2) {
                        $sLng += (float) $pt[0];
                        $sLat += (float) $pt[1];
                        $cnt++;
                        $vBrgy = Incident::resolveBarangayFromCoordinates($pt[1], $pt[0]);
                        if ($vBrgy) {
                            $matchedBarangays[] = $vBrgy;
                        }
                    }
                }
                if ($cnt > 0) {
                    $cBrgy = Incident::resolveBarangayFromCoordinates($sLat / $cnt, $sLng / $cnt);
                    if ($cBrgy) {
                        $matchedBarangays[] = $cBrgy;
                    }
                }
            }

            return array_values(array_unique($matchedBarangays));
        };

        $manualPinsData = $rawManualPins
            ->filter(function ($pin) use ($resolveManualPinBarangays, $matchesBarangays, $selectedBarangays) {
                if (empty($selectedBarangays)) {
                    return true;
                }
                $pinBrgys = $resolveManualPinBarangays($pin);
                if (empty($pinBrgys)) {
                    return false;
                }
                foreach ($pinBrgys as $b) {
                    if ($matchesBarangays($b, $selectedBarangays)) {
                        return true;
                    }
                }
                return false;
            })
            ->map(function ($pin) use ($resolveManualPinBarangays) {
                $resolvedTypeName = $pin->incidentType?->incident_type_name
                    ?: ($pin->custom_pin_type ?: 'Custom Hazard Pin');

                $pinBrgys = $resolveManualPinBarangays($pin);
                $resolvedBarangay = ! empty($pinBrgys) ? $pinBrgys[0] : 'Opol';

                // Self-heal: If pin currently has NULL barangay_id in DB, assign the matched Barangay FK
                if (! $pin->barangay_id && $resolvedBarangay !== 'Opol') {
                    $norm = strtolower(preg_replace('/[^a-z0-9]/', '', $resolvedBarangay));
                    $matched = Barangay::all()->first(fn($b) => strtolower(preg_replace('/[^a-z0-9]/', '', $b->barangay_name)) === $norm);
                    if ($matched) {
                        $pin->updateQuietly(['barangay_id' => $matched->id]);
                    }
                }

                $resolvedBarangay = $resolvedBarangay ?: 'Opol';

                $typeFilterKey = $pin->incident_type_id
                    ? ('type_' . $pin->incident_type_id)
                    : ('custom_' . trim((string) $resolvedTypeName));

                $manualImagesList = $pin->images
                    ? $pin->images->map(fn($img) => [
                        'id' => $img->id,
                        'image_path' => $img->pin_image_path,
                        'url' => asset('storage/' . $img->pin_image_path),
                        'source_role' => 'responder',
                        'source_label' => 'Manual Pin Photo',
                        'uploaded_by' => $pin->creator?->name ?? 'MDRRMO Personnel',
                        'captured_at' => $img->created_at ? $img->created_at->format('F j, Y, g:i A') : null,
                        'is_grayscale' => (bool) ($img->is_grayscale ?? false),
                        'is_manual_pin_image' => true,
                    ])->values()->all()
                    : [];

                $geomType = strtoupper((string) ($pin->geometry_type ?: 'POINT'));
                $areaName = $pin->area_name ?: ($resolvedTypeName . ($geomType === 'POLYGON' ? ' Zone' : ''));
                $riskLevel = $pin->risk_level ?: 'Moderate';
                $prefixCode = $geomType === 'POLYGON' ? 'POLY-' : 'PIN-';

                // For polygon, if lat/lng is missing, compute centroid from vertices
                $lat = $pin->pin_latitude !== null ? (float) $pin->pin_latitude : null;
                $lng = $pin->pin_longitude !== null ? (float) $pin->pin_longitude : null;
                $polyCoords = $pin->polygon_coordinates;
                if (($lat === null || $lng === null) && !empty($polyCoords) && is_array($polyCoords)) {
                    $sumLat = 0;
                    $sumLng = 0;
                    $ptCount = 0;
                    foreach ($polyCoords as $pt) {
                        if (is_array($pt) && count($pt) >= 2) {
                            $sumLng += (float) $pt[0];
                            $sumLat += (float) $pt[1];
                            $ptCount++;
                        }
                    }
                    if ($ptCount > 0) {
                        $lat = round($sumLat / $ptCount, 7);
                        $lng = round($sumLng / $ptCount, 7);
                    }
                }

                return [
                    'id' => -1 * (int) $pin->id,
                    'incident_id' => -1 * (int) $pin->id,
                    'manual_pin_id' => (int) $pin->id,
                    'is_manual_pin' => true,
                    'geometry_type' => $geomType,
                    'area_name' => $areaName,
                    'risk_level' => $riskLevel,
                    'polygon_coordinates' => $polyCoords,
                    'incident_number' => $prefixCode . str_pad($pin->id, 4, '0', STR_PAD_LEFT),
                    'incident_type' => $resolvedTypeName,
                    'incident_type_id' => $pin->incident_type_id,
                    'type_filter_key' => $typeFilterKey,
                    'status' => 'manual_pin',
                    'priority' => $riskLevel,
                    'address' => $pin->pin_address ?: $areaName,
                    'purok_or_location' => $pin->pin_address ?: $areaName,
                    'barangay' => $resolvedBarangay,
                    'description' => $pin->pin_description ?? '',
                    'chief_complaint' => $pin->pin_description ?: $areaName,
                    'latitude' => $lat,
                    'longitude' => $lng,
                    'has_coords' => ($lat !== null && $lng !== null),
                    'caller_name' => $pin->creator?->name ?? 'MDRRMO Personnel',
                    'caller_phone' => null,
                    'report_source' => 'manual_pin',
                    'verified_by' => $pin->creator?->name ?? null,
                    'verification_remarks' => '',
                    'reported_at' => $pin->created_at ? $pin->created_at->format('M d, Y h:i A') : '',
                    'verified_at' => null,
                    'resolved_at' => null,
                    'images' => $manualImagesList,
                    'dispatches' => [],
                    'patients' => [],
                    'created_at' => $pin->created_at ? $pin->created_at->toISOString() : null,
                    'formatted_date' => $pin->created_at ? $pin->created_at->format('M d, Y h:i A') : '',
                    'incident_date' => $pin->created_at ? $pin->created_at->format('M d, Y') : '',
                    'incident_time' => $pin->created_at ? $pin->created_at->format('h:i A') : '',
                    'time_ago' => $pin->created_at ? $pin->created_at->diffForHumans() : '',
                ];
            })
            ->values();

        // Merge real incidents + manual pins so real incidents falling inside a manual pin's 20m circle auto-combine seamlessly
        $combinedRecords = $incidentsData
            ->concat($manualPinsData)
            ->sortByDesc(fn($item) => $item['created_at'] ?? '')
            ->values();

        // 1. Calculate Ranked Hotspots using existing 20m spatial clustering + Adaptive Percentage-Based Dynamic Risk Scoring (0-100%)
        $isSpecificSingleType = count($selectedEmergencyTypes) === 1;
        $specificTypeName = null;
        if ($isSpecificSingleType) {
            if (!empty($selectedTypeIds)) {
                $specificTypeName = IncidentType::where('id', $selectedTypeIds[0])->value('incident_type_name');
            } elseif (!empty($selectedCustomTypes)) {
                $specificTypeName = ucwords($selectedCustomTypes[0]);
            }
        }

        $clusterMeta = [];
        $hotspots = $this->calculateClusters20m(
            $combinedRecords,
            $minThreshold,
            $isSpecificSingleType,
            $referenceDate,
            $riskService,
            $windowStart,
            $assessmentPeriodLabel,
            $period,
            $selectedYears,
            $selectedMonths,
            $specificTypeName,
            $clusterMeta
        );

        // 2. Calculate Analytics Data
        $analytics = $this->calculateAnalytics($combinedRecords, $filteredIncidents);

        // 3. Load Opol Barangays GeoJSON boundary & Official Municipal Boundary
        $geojsonPath = resource_path('data/opol_barangays.json');
        $barangayGeojson = file_exists($geojsonPath) ? json_decode(file_get_contents($geojsonPath), true) : null;
        $municipalGeojsonPath = resource_path('data/opol_municipal_boundary.json');
        $municipalBoundaryGeojson = file_exists($municipalGeojsonPath) ? json_decode(file_get_contents($municipalGeojsonPath), true) : null;

        // 4. Lookups for Filters (including distinct years & custom hazard pin types)
        $incidentTypes = IncidentType::all(['id', 'incident_type_name']);
        $opolBarangays = Incident::OPOL_BARANGAYS;

        $customPinTypes = HeatmapManualPin::whereNull('incident_type_id')
            ->whereNotNull('custom_pin_type')
            ->where('custom_pin_type', '!=', '')
            ->distinct()
            ->orderBy('custom_pin_type')
            ->pluck('custom_pin_type')
            ->values()
            ->all();

        $yearExtractExpr = DB::connection()->getDriverName() === 'sqlite'
            ? "DISTINCT CAST(strftime('%Y', created_at) AS INTEGER) as yr"
            : 'DISTINCT YEAR(created_at) as yr';

        $incidentYears = Incident::where('is_prank', false)
            ->whereNotIn('incident_status', ['cancelled', 'rejected'])
            ->selectRaw($yearExtractExpr)
            ->pluck('yr')
            ->filter()
            ->map(fn($y) => (int) $y);
        $manualYears = HeatmapManualPin::selectRaw($yearExtractExpr)
            ->pluck('yr')
            ->filter()
            ->map(fn($y) => (int) $y);
        $availableYears = $incidentYears
            ->concat($manualYears)
            ->push((int) Carbon::now()->year)
            ->unique()
            ->sortDesc()
            ->values()
            ->all();

        $userRole = auth()->user()?->role ?? 'dispatcher';

        // Authoritative Database Incident Counts per Barangay (from actual incidents table, excluding manual pins)
        $barangayIncidentCounts = [];
        foreach (Incident::OPOL_BARANGAYS as $bName) {
            $barangayIncidentCounts[$bName] = 0;
        }
        foreach ($filteredIncidents as $inc) {
            $b = $inc->barangay;
            if ($b && isset($barangayIncidentCounts[$b])) {
                $barangayIncidentCounts[$b]++;
            } elseif ($b) {
                $norm = preg_replace('/[^a-z0-9]/', '', strtolower($b));
                foreach (Incident::OPOL_BARANGAYS as $canonical) {
                    if (preg_replace('/[^a-z0-9]/', '', strtolower($canonical)) === $norm) {
                        $barangayIncidentCounts[$canonical]++;
                        break;
                    }
                }
            }
        }

        // 5. Load Mitigation / Intervention Logs with read-only before-vs-after incident trend evaluation
        //    (Strictly informational — NEVER reduces any hotspot's calculated risk score)
        $mitigations = $this->buildMitigationLogsPayload($selectedBarangays);

        // 6. Build live dynamic risk legend payload (adaptive thresholds + real-time hotspot tier counts)
        $zeroIncidentBarangaysCount = 0;
        $targetBarangays = !empty($selectedBarangays) ? $selectedBarangays : Incident::OPOL_BARANGAYS;
        foreach ($targetBarangays as $bTarget) {
            $normTarget = preg_replace('/[^a-z0-9]/', '', strtolower((string) $bTarget));
            $cnt = 0;
            foreach ($barangayIncidentCounts as $k => $v) {
                if (preg_replace('/[^a-z0-9]/', '', strtolower($k)) === $normTarget) {
                    $cnt = (int) $v;
                    break;
                }
            }
            if ($cnt === 0) {
                $zeroIncidentBarangaysCount++;
            }
        }

        $activeProfile = $clusterMeta['profile'] ?? $riskService->resolveAdaptiveProfile(
            $period,
            $isSpecificSingleType,
            $selectedYears,
            $selectedMonths,
            [],
            $specificTypeName
        );
        $activeTierCounts = $clusterMeta['tier_counts'] ?? [
            'high' => 0,
            'moderate_high' => 0,
            'moderate' => 0,
            'low' => 0,
            'no_incidents' => 0,
            'total_hotspots' => 0,
        ];
        $activeTierAvgScores = $clusterMeta['tier_avg_scores'] ?? [
            'high' => 0.0,
            'moderate_high' => 0.0,
            'moderate' => 0.0,
            'low' => 0.0,
            'no_incidents' => 0.0,
        ];
        $adaptiveRiskService = $riskService->withAdaptiveProfile($activeProfile);
        $riskLegend = $adaptiveRiskService->buildLegendPayload(
            $activeProfile,
            $activeTierCounts,
            $zeroIncidentBarangaysCount,
            $activeTierAvgScores
        );

        return Inertia::render('shared/AccidentHeatmapView', [
            'incidents' => $combinedRecords,
            'hotspots' => $hotspots,
            'analytics' => $analytics,
            'barangayGeojson' => $barangayGeojson,
            'municipalBoundaryGeojson' => $municipalBoundaryGeojson,
            'barangayIncidentCounts' => $barangayIncidentCounts,
            'incidentTypes' => $incidentTypes,
            'customPinTypes' => $customPinTypes,
            'availableYears' => $availableYears,
            'opolBarangays' => $opolBarangays,
            'filters' => [
                'period' => $period,
                'years' => array_map('strval', $selectedYears),
                'months' => array_map('strval', $selectedMonths),
                'barangays' => $selectedBarangays,
                'emergency_types' => $selectedEmergencyTypes,
                'status' => $status,
                'min_threshold' => $minThreshold,
            ],
            'assessmentPeriod' => [
                'period' => $assessmentWindow['period'],
                'label' => $assessmentPeriodLabel,
                'window_start' => $windowStart?->toIso8601String(),
                'reference_date' => $referenceDate->toIso8601String(),
                'is_rolling_baseline' => (bool) $assessmentWindow['is_rolling_baseline'],
                'is_historical_mode' => (bool) $assessmentWindow['is_historical_mode'],
            ],
            'riskConfig' => $adaptiveRiskService->getPublicConfig(),
            'riskLegend' => $riskLegend,
            'mitigations' => $mitigations,
            'interventionTypes' => HeatmapMitigationLog::INTERVENTION_TYPES,
            'totalIncidentsCount' => $combinedRecords->count(),
            'validCoordinatesCount' => $combinedRecords->where('has_coords', true)->count(),
            'missingCoordinatesCount' => $combinedRecords->where('has_coords', false)->count(),
            'referenceDate' => $referenceDate->toIso8601String(),
            'userRole' => $userRole,
        ]);
    }

    /**
     * Store a new Incident-Prone Area (Manual Pin or Polygon Area) in strict 3NF (heatmap_manual_pins table).
     */
    public function storeManualPin(Request $request)
    {
        $geomType = strtoupper(trim((string) $request->input('geometry_type', 'POINT')));
        if (! in_array($geomType, ['POINT', 'POLYGON'], true)) {
            $geomType = 'POINT';
        }

        $validated = $request->validate([
            'geometry_type' => ['nullable', 'string', 'in:POINT,POLYGON'],
            'area_name' => ['nullable', 'string', 'max:150'],
            'risk_level' => ['nullable', 'string', 'in:High,Moderate-High,Moderate,Low'],
            'incident_type_id' => ['nullable', 'integer', 'exists:incident_types,id'],
            'custom_pin_type' => ['nullable', 'string', 'max:100'],
            'pin_address' => [$geomType === 'POINT' ? 'required' : 'nullable', 'string', 'max:255'],
            'pin_latitude' => [$geomType === 'POINT' ? 'required' : 'nullable', 'numeric', 'between:-90,90'],
            'pin_longitude' => [$geomType === 'POINT' ? 'required' : 'nullable', 'numeric', 'between:-180,180'],
            'polygon_coordinates' => [$geomType === 'POLYGON' ? 'required' : 'nullable'],
            'pin_description' => ['nullable', 'string', 'max:255'],
            'barangay_name' => ['nullable', 'string', 'max:100'],
            'pin_images' => ['nullable', 'array', 'max:5'],
            'pin_images.*' => ['image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
        ]);

        $incidentTypeId = $validated['incident_type_id'] ?? null;
        $customPinType = trim((string) ($validated['custom_pin_type'] ?? ''));

        if (empty($incidentTypeId) && $customPinType === '') {
            return response()->json([
                'message' => 'Please select an Emergency Type or enter a custom type (e.g. Landslide Area).',
                'errors' => ['custom_pin_type' => ['Please select an Emergency Type or enter a custom type.']],
            ], 422);
        }

        // Strict 3NF: store either incident_type_id OR custom_pin_type (never duplicate both)
        if (! empty($incidentTypeId)) {
            $customPinType = null;
        }

        // Process polygon coordinates if POLYGON geometry
        $parsedPolyCoords = null;
        $lat = isset($validated['pin_latitude']) ? (float) $validated['pin_latitude'] : null;
        $lng = isset($validated['pin_longitude']) ? (float) $validated['pin_longitude'] : null;

        if ($geomType === 'POLYGON') {
            $rawPoly = $validated['polygon_coordinates'] ?? null;
            if (is_string($rawPoly)) {
                $rawPoly = json_decode($rawPoly, true);
            }
            if (! is_array($rawPoly) || count($rawPoly) < 3) {
                return response()->json([
                    'message' => 'A polygon must have at least 3 distinct vertices.',
                    'errors' => ['polygon_coordinates' => ['A polygon must have at least 3 distinct vertices.']],
                ], 422);
            }
            $parsedPolyCoords = $rawPoly;

            // Compute centroid if lat/lng not provided
            if ($lat === null || $lng === null) {
                $sumLat = 0;
                $sumLng = 0;
                $ptCount = 0;
                foreach ($parsedPolyCoords as $pt) {
                    if (is_array($pt) && count($pt) >= 2) {
                        $sumLng += (float) $pt[0];
                        $sumLat += (float) $pt[1];
                        $ptCount++;
                    }
                }
                if ($ptCount > 0) {
                    $lat = round($sumLat / $ptCount, 7);
                    $lng = round($sumLng / $ptCount, 7);
                }
            }
        }

        $address = trim((string) ($validated['pin_address'] ?? ''));

        // Strict 3NF: resolve barangay_id FK from barangays table
        $barangayName = trim((string) ($validated['barangay_name'] ?? ''));
        // 1. Spatial resolution from Point / Centroid coordinates
        if ($barangayName === '' && $lat && $lng) {
            $barangayName = Incident::resolveBarangayFromCoordinates($lat, $lng) ?? '';
        }
        // 2. Textual search in address or area_name
        if ($barangayName === '') {
            $checkText = $address . ' ' . trim((string) ($validated['area_name'] ?? ''));
            if (stripos($checkText, 'luyong') !== false) {
                $barangayName = 'Luyongbonbon';
            } else {
                foreach (Incident::OPOL_BARANGAYS as $b) {
                    if ($b !== 'Luyongbonbon' && stripos($checkText, $b) !== false) {
                        $barangayName = $b;
                        break;
                    }
                }
            }
        }

        $barangayId = null;
        $matchedBarangay = null;
        if ($barangayName !== '') {
            $cleanBrgy = trim(preg_replace('/^(brgy\.?|barangay)\s*/i', '', $barangayName));
            $norm = strtolower(preg_replace('/[^a-z0-9]/', '', $cleanBrgy));
            $matchedBarangay = Barangay::all()->first(function ($b) use ($norm) {
                return strtolower(preg_replace('/[^a-z0-9]/', '', $b->barangay_name)) === $norm;
            });
            $barangayId = $matchedBarangay?->id;
        }

        if ($address === '' || $address === 'Opol, Misamis Oriental' || $address === 'Incident-Prone Polygon Area') {
            $areaName = trim((string) ($validated['area_name'] ?? ''));
            if ($areaName !== '') {
                $address = $areaName;
            } elseif ($matchedBarangay) {
                $address = "Brgy. {$matchedBarangay->barangay_name}, Opol, Misamis Oriental";
            } else {
                $address = $geomType === 'POLYGON' ? 'Incident-Prone Polygon Area' : 'Opol, Misamis Oriental';
            }
        }

        $pin = HeatmapManualPin::create([
            'geometry_type' => $geomType,
            'area_name' => isset($validated['area_name']) && trim($validated['area_name']) !== ''
                ? mb_substr(trim($validated['area_name']), 0, 150)
                : null,
            'polygon_coordinates' => $parsedPolyCoords,
            'risk_level' => $validated['risk_level'] ?? 'Moderate',
            'incident_type_id' => $incidentTypeId,
            'custom_pin_type' => $customPinType,
            'barangay_id' => $barangayId,
            'pin_address' => mb_substr($address, 0, 255),
            'pin_latitude' => $lat,
            'pin_longitude' => $lng,
            'pin_description' => isset($validated['pin_description']) && trim($validated['pin_description']) !== ''
                ? mb_substr(trim($validated['pin_description']), 0, 255)
                : null,
            'created_by' => auth()->id(),
        ]);

        // Store optional uploaded photos in strict 3NF child table (heatmap_manual_pin_images)
        if ($request->hasFile('pin_images')) {
            foreach ($request->file('pin_images') as $file) {
                if ($file && $file->isValid()) {
                    $path = $file->store('heatmap-manual-pins', 'public');
                    HeatmapManualPinImage::create([
                        'heatmap_manual_pin_id' => $pin->id,
                        'pin_image_path' => mb_substr($path, 0, 255),
                        'is_grayscale' => false,
                    ]);
                }
            }
        }

        return response()->json([
            'message' => 'Manual heatmap pin added successfully.',
            'pin' => $pin->load(['incidentType', 'barangay', 'creator', 'images']),
        ], 201);
    }

    /**
     * Delete a Manual Heatmap Pin and its stored photo files.
     */
    public function destroyManualPin(HeatmapManualPin $manualPin)
    {
        $manualPin->load('images');
        foreach ($manualPin->images as $img) {
            if (! empty($img->pin_image_path) && Storage::disk('public')->exists($img->pin_image_path)) {
                Storage::disk('public')->delete($img->pin_image_path);
            }
        }
        $manualPin->delete();

        return response()->json([
            'message' => 'Manual heatmap pin removed successfully.',
        ]);
    }

    /**
     * Toggle and persist Black & White (grayscale) preference for a single manual pin photo.
     */
    public function toggleManualPinImageGrayscale(Request $request, HeatmapManualPinImage $manualPinImage)
    {
        $nextValue = $request->has('is_grayscale')
            ? $request->boolean('is_grayscale')
            : ! (bool) $manualPinImage->is_grayscale;

        $manualPinImage->is_grayscale = $nextValue;
        $manualPinImage->save();

        return response()->json([
            'id' => $manualPinImage->id,
            'is_grayscale' => (bool) $manualPinImage->is_grayscale,
        ]);
    }

    /**
     * Store a new Mitigation / Risk-Reduction Intervention Log record.
     *
     * IMPORTANT: Recording an intervention NEVER alters or artificially lowers
     * any hotspot's calculated risk score.
     */
    public function storeMitigation(Request $request)
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:2000'],
            'hotspot_key' => ['nullable', 'string', 'max:100'],
            'location_name' => ['nullable', 'string', 'max:255'],
            'latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'numeric', 'between:-180,180'],
            'barangay_id' => ['nullable', 'integer', 'exists:barangays,id'],
            'barangay_name' => ['nullable', 'string', 'max:100'],
            'intervention_type' => ['required', 'string', 'max:100'],
            'implementation_date' => ['required', 'date'],
            'completion_date' => ['nullable', 'date', 'after_or_equal:implementation_date'],
            'responsible_office' => ['required', 'string', 'max:150'],
            'status' => ['required', 'string', 'in:' . implode(',', HeatmapMitigationLog::STATUSES)],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ]);

        $barangayId = $validated['barangay_id'] ?? null;
        if (empty($barangayId)) {
            $barangayName = trim((string) ($validated['barangay_name'] ?? ''));
            if ($barangayName === '' && isset($validated['latitude'], $validated['longitude'])) {
                $barangayName = Incident::resolveBarangayFromCoordinates(
                    (float) $validated['latitude'],
                    (float) $validated['longitude']
                ) ?? '';
            }
            if ($barangayName !== '') {
                $clean = trim(preg_replace('/^(brgy\.?|barangay)\s*/i', '', $barangayName));
                $norm = strtolower(preg_replace('/[^a-z0-9]/', '', $clean));
                $matched = Barangay::all()->first(
                    fn ($b) => strtolower(preg_replace('/[^a-z0-9]/', '', $b->barangay_name)) === $norm
                );
                $barangayId = $matched?->id;
            }
        }

        $mitigation = HeatmapMitigationLog::create([
            'title' => trim($validated['title']),
            'description' => isset($validated['description']) && trim($validated['description']) !== ''
                ? trim($validated['description'])
                : null,
            'hotspot_key' => isset($validated['hotspot_key']) && trim($validated['hotspot_key']) !== ''
                ? trim($validated['hotspot_key'])
                : null,
            'location_name' => isset($validated['location_name']) && trim($validated['location_name']) !== ''
                ? trim($validated['location_name'])
                : null,
            'latitude' => isset($validated['latitude']) ? (float) $validated['latitude'] : null,
            'longitude' => isset($validated['longitude']) ? (float) $validated['longitude'] : null,
            'barangay_id' => $barangayId,
            'intervention_type' => trim($validated['intervention_type']),
            'implementation_date' => $validated['implementation_date'],
            'completion_date' => $validated['completion_date'] ?? null,
            'responsible_office' => trim($validated['responsible_office']),
            'status' => $validated['status'],
            'remarks' => isset($validated['remarks']) && trim($validated['remarks']) !== ''
                ? trim($validated['remarks'])
                : null,
            'created_by' => auth()->id(),
        ]);

        $mitigation->load(['barangay', 'creator']);
        $payload = $this->formatMitigationWithTrends($mitigation, $this->fetchQualifyingIncidentsForTrends());

        return response()->json([
            'message' => 'Mitigation intervention logged successfully.',
            'mitigation' => $payload,
        ], 201);
    }

    /**
     * Update an existing Mitigation / Intervention Log record (status, completion date, remarks, details).
     */
    public function updateMitigation(Request $request, HeatmapMitigationLog $mitigation)
    {
        $validated = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:2000'],
            'intervention_type' => ['sometimes', 'required', 'string', 'max:100'],
            'implementation_date' => ['sometimes', 'required', 'date'],
            'completion_date' => ['nullable', 'date'],
            'responsible_office' => ['sometimes', 'required', 'string', 'max:150'],
            'status' => ['sometimes', 'required', 'string', 'in:' . implode(',', HeatmapMitigationLog::STATUSES)],
            'remarks' => ['nullable', 'string', 'max:2000'],
        ]);

        $mitigation->fill($validated);
        $mitigation->save();
        $mitigation->load(['barangay', 'creator']);

        $payload = $this->formatMitigationWithTrends($mitigation, $this->fetchQualifyingIncidentsForTrends());

        return response()->json([
            'message' => 'Mitigation intervention updated successfully.',
            'mitigation' => $payload,
        ]);
    }

    /**
     * Remove a Mitigation / Intervention Log record.
     */
    public function destroyMitigation(HeatmapMitigationLog $mitigation)
    {
        $mitigation->delete();

        return response()->json([
            'message' => 'Mitigation intervention deleted successfully.',
        ]);
    }

    /**
     * Fetch qualifying resolved incidents once for read-only before-vs-after intervention trend evaluation.
     */
    protected function fetchQualifyingIncidentsForTrends(): array
    {
        $rows = Incident::with(['locationCode.barangay', 'resident.residentProfile.barangay'])
            ->where('is_prank', false)
            ->where('incident_status', 'resolved')
            ->get();

        $list = [];
        foreach ($rows as $inc) {
            if (! $inc->created_at) {
                continue;
            }
            $list[] = [
                'id' => $inc->id,
                'lat' => $inc->incident_latitude !== null ? (float) $inc->incident_latitude : null,
                'lng' => $inc->incident_longitude !== null ? (float) $inc->incident_longitude : null,
                'barangay_norm' => preg_replace('/[^a-z0-9]/', '', strtolower((string) ($inc->barangay ?? ''))),
                'created_at' => $inc->created_at->copy(),
            ];
        }

        return $list;
    }

    /**
     * Build formatted Mitigation / Intervention Logs with read-only before-vs-after incident trend evaluation.
     */
    protected function buildMitigationLogsPayload(array $selectedBarangays = []): array
    {
        if (! Schema::hasTable('heatmap_mitigation_logs')) {
            return [];
        }

        $logs = HeatmapMitigationLog::with(['barangay', 'creator'])
            ->orderByDesc('implementation_date')
            ->orderByDesc('id')
            ->get();

        if (! empty($selectedBarangays)) {
            $targets = array_map(
                fn ($b) => preg_replace('/[^a-z0-9]/', '', strtolower((string) $b)),
                $selectedBarangays
            );
            $logs = $logs->filter(function ($log) use ($targets) {
                $bName = $log->barangay?->barangay_name;
                if (! $bName) {
                    return false;
                }
                return in_array(preg_replace('/[^a-z0-9]/', '', strtolower($bName)), $targets, true);
            })->values();
        }

        if ($logs->isEmpty()) {
            return [];
        }

        $qualifyingIncidents = $this->fetchQualifyingIncidentsForTrends();

        return $logs
            ->map(fn ($log) => $this->formatMitigationWithTrends($log, $qualifyingIncidents))
            ->values()
            ->all();
    }

    /**
     * Format a single HeatmapMitigationLog with before-vs-after incident counts (180-day comparison & all-time).
     */
    protected function formatMitigationWithTrends(HeatmapMitigationLog $log, array $qualifyingIncidents): array
    {
        $now = Carbon::now();
        $implDate = $log->implementation_date
            ? Carbon::parse($log->implementation_date)->startOfDay()
            : $now->copy()->startOfDay();
        $beforeWindowStart = $implDate->copy()->subDays(180);
        $afterWindowEnd = $implDate->copy()->addDays(180)->min($now);

        $hasCoords = $log->latitude !== null && $log->longitude !== null
            && (abs($log->latitude) > 0.000001 || abs($log->longitude) > 0.000001);
        $barangayNorm = preg_replace('/[^a-z0-9]/', '', strtolower((string) ($log->barangay?->barangay_name ?? '')));
        $radiusMeters = 50.0;

        $before180 = 0;
        $after180 = 0;
        $beforeTotal = 0;
        $afterTotal = 0;

        foreach ($qualifyingIncidents as $inc) {
            $matchesArea = false;
            if ($hasCoords && $inc['lat'] !== null && $inc['lng'] !== null) {
                $dist = $this->haversineDistanceMeters($log->latitude, $log->longitude, $inc['lat'], $inc['lng']);
                if ($dist <= $radiusMeters) {
                    $matchesArea = true;
                }
            } elseif ($barangayNorm !== '' && $inc['barangay_norm'] === $barangayNorm) {
                $matchesArea = true;
            }

            if (! $matchesArea) {
                continue;
            }

            /** @var Carbon $incDate */
            $incDate = $inc['created_at'];
            if ($incDate->lt($implDate)) {
                $beforeTotal++;
                if ($incDate->gte($beforeWindowStart)) {
                    $before180++;
                }
            } else {
                $afterTotal++;
                if ($incDate->lte($afterWindowEnd)) {
                    $after180++;
                }
            }
        }

        if ($implDate->gt($now)) {
            $trendStatus = 'pending_implementation';
        } elseif ($after180 < $before180) {
            $trendStatus = 'decreased';
        } elseif ($after180 > $before180) {
            $trendStatus = 'increased';
        } else {
            $trendStatus = 'unchanged';
        }

        $changePercent = $before180 > 0
            ? round((($after180 - $before180) / $before180) * 100, 1)
            : null;

        return [
            'id' => $log->id,
            'title' => $log->title,
            'description' => $log->description,
            'hotspot_key' => $log->hotspot_key,
            'location_name' => $log->location_name,
            'latitude' => $log->latitude,
            'longitude' => $log->longitude,
            'barangay_id' => $log->barangay_id,
            'barangay_name' => $log->barangay?->barangay_name ?? null,
            'intervention_type' => $log->intervention_type,
            'implementation_date' => $log->implementation_date?->format('Y-m-d'),
            'implementation_date_formatted' => $log->implementation_date?->format('M d, Y'),
            'completion_date' => $log->completion_date?->format('Y-m-d'),
            'completion_date_formatted' => $log->completion_date?->format('M d, Y'),
            'responsible_office' => $log->responsible_office,
            'status' => $log->status,
            'remarks' => $log->remarks,
            'created_by_name' => $log->creator?->name ?? 'MDRRMO Personnel',
            'created_at' => $log->created_at?->toIso8601String(),
            'evaluation' => [
                'scope' => $hasCoords ? 'Hotspot vicinity (50m radius)' : 'Barangay-level',
                'window_days' => 180,
                'incidents_before_180d' => $before180,
                'incidents_after_180d' => $after180,
                'incidents_before_total' => $beforeTotal,
                'incidents_after_total' => $afterTotal,
                'change_percent' => $changePercent,
                'trend_status' => $trendStatus,
            ],
        ];
    }

    /**
     * Toggle and persist the Black & White (grayscale) display preference for a single incident photo.
     */
    public function toggleImageGrayscale(Request $request, IncidentImage $incidentImage)
    {
        $nextValue = $request->has('is_grayscale')
            ? $request->boolean('is_grayscale')
            : ! (bool) $incidentImage->is_grayscale;

        $incidentImage->is_grayscale = $nextValue;
        $incidentImage->save();

        return response()->json([
            'id' => $incidentImage->id,
            'is_grayscale' => (bool) $incidentImage->is_grayscale,
        ]);
    }

    /**
     * Calculate great-circle distance between two geographic coordinates in meters using the Haversine formula.
     */
    protected function haversineDistanceMeters(float $lat1, float $lon1, float $lat2, float $lon2): float
    {
        $earthRadius = 6371000; // Earth radius in meters

        $dLat = deg2rad($lat2 - $lat1);
        $dLon = deg2rad($lon2 - $lon1);

        $a = sin($dLat / 2) * sin($dLat / 2) +
             cos(deg2rad($lat1)) * cos(deg2rad($lat2)) *
             sin($dLon / 2) * sin($dLon / 2);

        $c = 2 * atan2(sqrt($a), sqrt(1 - $a));

        return $earthRadius * $c;
    }

    public const CLUSTER_CIRCLE_RADIUS_METERS = 20.0;
    public const CLUSTER_MIN_OVERLAP_RATIO = 0.30;

    /**
     * Exact analytical circle intersection area & overlap ratio (relative to smaller circle)
     * - Evaluates both analytical area intersection and linear diameter overlap.
     * - Returns overlap ratio (0.0 to 1.0) and whether it satisfies the configurable minimum threshold (30%).
     */
    protected function calculateCircleOverlapRatio(float $distanceMeters, float $r1 = self::CLUSTER_CIRCLE_RADIUS_METERS, float $r2 = self::CLUSTER_CIRCLE_RADIUS_METERS, float $minRatio = self::CLUSTER_MIN_OVERLAP_RATIO): array
    {
        if ($distanceMeters >= $r1 + $r2) {
            return [
                'intersection_area' => 0.0,
                'overlap_ratio' => 0.0,
                'linear_overlap_ratio' => 0.0,
                'effective_overlap_ratio' => 0.0,
                'should_merge' => false,
            ];
        }
        $rMin = min($r1, $r2);
        $smallerArea = M_PI * $rMin * $rMin;

        if ($distanceMeters <= abs($r1 - $r2)) {
            return [
                'intersection_area' => $smallerArea,
                'overlap_ratio' => 1.0,
                'linear_overlap_ratio' => 1.0,
                'effective_overlap_ratio' => 1.0,
                'should_merge' => true,
            ];
        }

        $d = $distanceMeters;
        $d1 = ($r1 * $r1 - $r2 * $r2 + $d * $d) / (2 * $d);
        $d2 = $d - $d1;

        $cos1 = max(-1.0, min(1.0, $d1 / $r1));
        $cos2 = max(-1.0, min(1.0, $d2 / $r2));

        $term1 = $r1 * $r1 * acos($cos1);
        $term2 = $d1 * sqrt(max(0.0, $r1 * $r1 - $d1 * $d1));
        $term3 = $r2 * $r2 * acos($cos2);
        $term4 = $d2 * sqrt(max(0.0, $r2 * $r2 - $d2 * $d2));

        $intersectionArea = max(0.0, $term1 - $term2 + $term3 - $term4);
        $overlapRatio = max(0.0, min(1.0, $intersectionArea / $smallerArea));

        // Linear diameter overlap relative to smaller circle's diameter (2 * rMin)
        // Ensures that visually apparent overlapping circles (e.g. 15.3m overlap on 40m diameter = 38.4%)
        // correctly trigger merge when either area overlap OR linear overlap meets the threshold (default >= 30%)
        $linearOverlapMeters = max(0.0, ($r1 + $r2) - $d);
        $linearOverlapRatio = max(0.0, min(1.0, $linearOverlapMeters / (2.0 * $rMin)));

        $effectiveOverlap = max($overlapRatio, $linearOverlapRatio);
        $shouldMerge = $effectiveOverlap >= $minRatio;

        return [
            'intersection_area' => $intersectionArea,
            'overlap_ratio' => $overlapRatio,
            'linear_overlap_ratio' => $linearOverlapRatio,
            'effective_overlap_ratio' => $effectiveOverlap,
            'should_merge' => $shouldMerge,
        ];
    }

    /**
     * Dynamically group incidents into clean, non-overlapping 20-meter radius hotspot circles
     * using Option A (Nearest Cluster assignment via Haversine distance).
     *
     * Rules:
     * - Filter-aware:
     *   - When "All Emergency Types" is active, ALL matching incidents are clustered together
     *     regardless of emergency type so circles never stack/overlap on the same spot.
     *   - When a specific Emergency Type is filtered (e.g., Fire Emergency), only incidents
     *     of that type are passed in and clustered — isolated ones stay solo, nearby ones combine.
     * - Anti-Overlap (Circle Radius = 20m, Non-Overlap Threshold = 40m = 2 × 20m):
     *   - If an incident falls inside a cluster's 20m circle (<= 20m) OR near its edge where
     *     spawning a separate 20m circle would overlap (<= 40m), it joins ONLY the CLOSEST cluster
     *     and updates that cluster's center (midpoint/centroid).
     *   - If an incident is farther than 40m from all existing clusters, its 20m circle will NOT
     *     overlap any neighbor — so it stays as a solo pin & solo circle at its exact GPS coordinates.
     * - Every incident belongs to exactly ONE displayed cluster (no duplicate counting).
     * - Heatmap Color Classification:
     *   - When "All Emergency Types" is selected:
     *     - YELLOW (Low): 1–4 incidents
     *     - ORANGE (Moderate): 5–8 incidents
     *     - RED (High): 9+ incidents
     *   - When a specific Emergency Type is filtered:
     *     - YELLOW (Low): 1–2 incidents
     *     - ORANGE (Moderate): 3 incidents
     *     - RED (High): 4+ incidents
     */
    protected function calculateClusters20m(
        $incidents,
        $minThreshold = 1,
        bool $isSpecificType = false,
        ?Carbon $referenceDate = null,
        ?DynamicHeatmapRiskService $riskService = null,
        ?Carbon $windowStart = null,
        ?string $assessmentPeriodLabel = null,
        string $period = 'rolling_12m',
        array $selectedYears = [],
        array $selectedMonths = [],
        ?string $specificTypeName = null,
        array &$meta = []
    ): array {
        $riskService = $riskService ?? new DynamicHeatmapRiskService();
        $referenceDate = $referenceDate ?? Carbon::now();
        $circleRadiusMeters = (float) config('heatmap.clustering.radius_meters', self::CLUSTER_CIRCLE_RADIUS_METERS);
        $minOverlapRatio = (float) config('heatmap.clustering.min_overlap_ratio', self::CLUSTER_MIN_OVERLAP_RATIO);
        $nonOverlapMeters = $circleRadiusMeters * 2.0; // 40m: prevents two 20m-radius circles from overlapping

        // 1. Filter incidents with valid geographical coordinates (polygons rendered as enclosed areas, not point pins)
        $validIncidents = [];
        foreach ($incidents as $inc) {
            if (!empty($inc['has_coords']) && $riskService->hasValidCoordinates($inc['latitude'] ?? null, $inc['longitude'] ?? null)) {
                if (!empty($inc['is_manual_pin']) && ($inc['geometry_type'] ?? '') === 'POLYGON') {
                    continue;
                }
                // Only qualifying Resolved incidents (plus existing non-polygon manual pins for display preservation)
                if (empty($inc['is_manual_pin']) && !$riskService->isQualifyingIncident($inc)) {
                    continue;
                }
                $validIncidents[] = $inc;
            }
        }

        // 2. Sort deterministically by incident ID ascending so clusters remain stable across refreshes
        usort($validIncidents, fn($a, $b) => $a['id'] <=> $b['id']);

        // 3. Option A (Nearest Cluster, Non-Overlapping 20m Circles):
        //    Already scoped to whatever Emergency Type / Barangay / Date filters the dispatcher selected.
        $clusters = [];
        $clusterCounter = 1;

        foreach ($validIncidents as $inc) {
            $lat = (float) $inc['latitude'];
            $lng = (float) $inc['longitude'];

            $closestIdx = null;
            $closestDist = $nonOverlapMeters + 0.0001;
            $closestCount = -1;

            foreach ($clusters as $idx => $cluster) {
                // Check if new incident overlaps >= 30% with any incident in this cluster
                $canMergeWithCluster = false;
                $minClusterDist = 999999.0;
                foreach ($cluster['incidents'] as $member) {
                    $dist = $this->haversineDistanceMeters($lat, $lng, (float)$member['latitude'], (float)$member['longitude']);
                    if ($dist < $minClusterDist) {
                        $minClusterDist = $dist;
                    }
                    $overlap = $this->calculateCircleOverlapRatio($dist, $circleRadiusMeters, $circleRadiusMeters, $minOverlapRatio);
                    if ($overlap['should_merge']) {
                        $canMergeWithCluster = true;
                        break;
                    }
                }

                if (!$canMergeWithCluster) {
                    continue;
                }

                // Pick strictly nearest cluster (tie-breaker: larger cluster, then earlier cluster)
                $isCloser = $minClusterDist < ($closestDist - 0.0001);
                $isTieLarger = abs($minClusterDist - $closestDist) <= 0.0001 && $cluster['incident_count'] > $closestCount;

                if ($isCloser || $isTieLarger) {
                    $closestDist = $minClusterDist;
                    $closestIdx = $idx;
                    $closestCount = $cluster['incident_count'];
                }
            }

            if ($closestIdx !== null) {
                $c = &$clusters[$closestIdx];
                $c['incidents'][] = $inc;
                $c['incident_ids'][] = $inc['id'];
                $c['incident_types'][] = $inc['incident_type'];
                $c['incident_count'] = count($c['incidents']);

                // Recalculate exact geographic midpoint (centroid)
                $totalLat = array_sum(array_column($c['incidents'], 'latitude'));
                $totalLng = array_sum(array_column($c['incidents'], 'longitude'));
                $c['latitude'] = $totalLat / $c['incident_count'];
                $c['longitude'] = $totalLng / $c['incident_count'];

                if (!empty($inc['barangay']) && strcasecmp($inc['barangay'], 'Opol') !== 0 && strcasecmp($c['barangay'], 'Opol') === 0) {
                    $c['barangay'] = $inc['barangay'];
                }

                $candidateLoc = trim((string) ($inc['purok_or_location'] ?? ($inc['address'] ?? '')));
                if (
                    !empty($candidateLoc) &&
                    strlen($candidateLoc) > strlen($c['location_name']) &&
                    !str_starts_with($candidateLoc, 'Opol')
                ) {
                    $c['location_name'] = $candidateLoc;
                }
                unset($c);
            } else {
                $clusterKey = "cluster_20m_{$clusterCounter}_{$inc['id']}";
                $clusterCounter++;

                $clusters[] = [
                    'cluster_key' => $clusterKey,
                    'cluster_id' => $clusterKey,
                    'latitude' => $lat,
                    'longitude' => $lng,
                    'seed_latitude' => $lat,
                    'seed_longitude' => $lng,
                    'location_name' => $inc['purok_or_location'] ?? ($inc['address'] ?? 'Opol, Misamis Oriental'),
                    'barangay' => $inc['barangay'] ?? 'Opol',
                    'incident_type_id' => $inc['incident_type_id'] ?? null,
                    'incident_type' => $inc['incident_type'] ?? 'General Emergency',
                    'incident_count' => 1,
                    'incident_ids' => [$inc['id']],
                    'incident_types' => [$inc['incident_type']],
                    'incidents' => [$inc],
                ];
            }
        }

        // 3.5. Priority-Based Circle Position Adjustment (Old circle stays. New circle adjusts. Actual GPS pin never moves.)
        // When non-merged circles overlap (< 40m), older circle remains fixed and newer circle adjusts outward.
        $minNonOverlapDistance = $circleRadiusMeters * 2.0 + 0.5; // 40.5 meters
        $maxAdjustmentIterations = 20;

        $chronoClusters = $clusters;
        usort($chronoClusters, function ($a, $b) {
            $aHasReal = false;
            foreach ($a['incidents'] as $i) {
                if (empty($i['is_manual_pin'])) { $aHasReal = true; break; }
            }
            $bHasReal = false;
            foreach ($b['incidents'] as $i) {
                if (empty($i['is_manual_pin'])) { $bHasReal = true; break; }
            }
            if ($aHasReal && !$bHasReal) return -1;
            if (!$aHasReal && $bHasReal) return 1;

            $timeA = 0;
            foreach ($a['incidents'] as $i) {
                if (!empty($i['created_at'])) {
                    $t = strtotime($i['created_at']);
                    if ($t && ($timeA === 0 || $t < $timeA)) $timeA = $t;
                }
            }
            $timeB = 0;
            foreach ($b['incidents'] as $i) {
                if (!empty($i['created_at'])) {
                    $t = strtotime($i['created_at']);
                    if ($t && ($timeB === 0 || $t < $timeB)) $timeB = $t;
                }
            }
            if ($timeA && $timeB && $timeA !== $timeB) {
                return $timeA <=> $timeB;
            }

            return min($a['incident_ids']) <=> min($b['incident_ids']);
        });

        foreach ($chronoClusters as &$cItem) {
            $cItem['visual_latitude'] = $cItem['latitude'];
            $cItem['visual_longitude'] = $cItem['longitude'];
        }
        unset($cItem);

        $countChrono = count($chronoClusters);
        for ($i = 1; $i < $countChrono; $i++) {
            $curr = &$chronoClusters[$i];
            for ($iter = 0; $iter < $maxAdjustmentIterations; $iter++) {
                $adjusted = false;
                for ($j = 0; $j < $i; $j++) {
                    $older = &$chronoClusters[$j];
                    $dist = $this->haversineDistanceMeters(
                        (float)$older['visual_latitude'],
                        (float)$older['visual_longitude'],
                        (float)$curr['visual_latitude'],
                        (float)$curr['visual_longitude']
                    );
                    if ($dist < $minNonOverlapDistance) {
                        $adjusted = true;
                        $earthRadius = 6371000.0;
                        $dLat = ((float)$curr['visual_latitude'] - (float)$older['visual_latitude']);
                        $dLng = ((float)$curr['visual_longitude'] - (float)$older['visual_longitude']);
                        $latRad = deg2rad((float)$older['visual_latitude']);
                        $dy = deg2rad($dLat) * $earthRadius;
                        $dx = deg2rad($dLng) * $earthRadius * cos($latRad);
                        $len = sqrt($dx * $dx + $dy * $dy);

                        if ($len < 0.001) {
                            $angle = deg2rad(fmod((abs($curr['incidents'][0]['id'] ?? $i) * 137.5), 360));
                            $dx = cos($angle);
                            $dy = sin($angle);
                            $len = 1.0;
                        }

                        $scale = $minNonOverlapDistance / $len;
                        $targetDx = $dx * $scale;
                        $targetDy = $dy * $scale;

                        $shiftLat = rad2deg($targetDy / $earthRadius);
                        $shiftLng = rad2deg($targetDx / ($earthRadius * cos($latRad)));

                        $curr['visual_latitude'] = (float)$older['visual_latitude'] + $shiftLat;
                        $curr['visual_longitude'] = (float)$older['visual_longitude'] + $shiftLng;
                    }
                }
                if (!$adjusted) break;
            }
            unset($curr);
        }

        $clusters = $chronoClusters;

        // 4. Two-Pass Adaptive Percentage-Based Dynamic Risk Scoring (preserving existing 20m spatial clusters)
        //    Pass 1: Collect time-decayed weighted scores & resolved incident counts across all filtered clusters.
        $baseProfile = $riskService->resolveAdaptiveProfile(
            $period,
            $isSpecificType,
            $selectedYears,
            $selectedMonths,
            [],
            $specificTypeName
        );
        $preliminaryService = $riskService->withAdaptiveProfile($baseProfile);

        $datasetBaseScores = [];
        $datasetWeightedScores = [];
        $filteredResolvedTotal = 0;
        foreach ($clusters as $cItem) {
            $preEval = $preliminaryService->evaluateClusterRisk(
                $cItem['incidents'],
                $referenceDate,
                $windowStart,
                $assessmentPeriodLabel
            );
            if ($preEval['raw_resolved_count'] > 0 && $preEval['raw_weighted_score'] > 0.0) {
                $filteredResolvedTotal += (int) $preEval['raw_resolved_count'];
                $datasetWeightedScores[] = (float) $preEval['raw_weighted_score'];
                $datasetBaseScores[] = (float) $preEval['raw_base_risk_score_percent'];
            }
        }

        //    Pass 2: Adapt BOTH scale_factor and percentage cutoffs directly to the filtered resolved incidents
        //    (Weekly / Monthly / Yearly / Rolling 12M / All Time / Type / Barangay) & tally live tier counts.
        $adaptiveProfile = $riskService->resolveAdaptiveProfile(
            $period,
            $isSpecificType,
            $selectedYears,
            $selectedMonths,
            $datasetBaseScores,
            $specificTypeName,
            $datasetWeightedScores,
            $filteredResolvedTotal
        );
        $adaptiveService = $riskService->withAdaptiveProfile($adaptiveProfile);

        $tierCounts = [
            'high' => 0,
            'moderate_high' => 0,
            'moderate' => 0,
            'low' => 0,
            'no_incidents' => 0,
            'total_hotspots' => 0,
        ];
        $tierScoreSums = [
            'high' => 0.0,
            'moderate_high' => 0.0,
            'moderate' => 0.0,
            'low' => 0.0,
        ];

        $processed = [];
        foreach ($clusters as $c) {
            // Sort contained incidents newest-first for UI inspection
            usort($c['incidents'], fn($a, $b) => $b['id'] <=> $a['id']);
            $c['incident_ids'] = array_column($c['incidents'], 'id');

            // Evaluate Percentage-Based Dynamic Risk strictly from qualifying Resolved incidents in this cluster
            $risk = $adaptiveService->evaluateClusterRisk(
                $c['incidents'],
                $referenceDate,
                $windowStart,
                $assessmentPeriodLabel
            );

            $rawResolvedCount = (int) $risk['raw_resolved_count'];
            $weightedIncidentScore = (float) $risk['weighted_incident_score'];
            $riskScorePercent = (float) $risk['risk_score_percent'];
            $rawRiskScorePercent = (float) $risk['raw_risk_score_percent'];
            $countRank = (int) $risk['count_rank'];
            $priorityRank = (int) $risk['priority_rank'];
            $effectiveRank = (int) $risk['effective_rank'];
            $riskLevel = (string) $risk['risk_level'];

            // Tally live tier counts & accumulate raw percentage scores per tier across all active hotspots
            $tierCounts['total_hotspots']++;
            if ($effectiveRank >= 4) {
                $tierCounts['high']++;
                $tierScoreSums['high'] += $rawRiskScorePercent;
            } elseif ($effectiveRank === 3) {
                $tierCounts['moderate_high']++;
                $tierScoreSums['moderate_high'] += $rawRiskScorePercent;
            } elseif ($effectiveRank === 2) {
                $tierCounts['moderate']++;
                $tierScoreSums['moderate'] += $rawRiskScorePercent;
            } elseif ($effectiveRank === 1) {
                $tierCounts['low']++;
                $tierScoreSums['low'] += $rawRiskScorePercent;
            } else {
                $tierCounts['no_incidents']++;
            }

            // Compute dominant emergency type & unique type list for mixed clusters
            $qualifyingTypes = [];
            foreach ($c['incidents'] as $incItem) {
                if (empty($incItem['is_manual_pin']) && $riskService->isQualifyingIncident($incItem)) {
                    $qualifyingTypes[] = $incItem['incident_type'] ?? 'General Emergency';
                }
            }
            $typePool = !empty($qualifyingTypes) ? $qualifyingTypes : $c['incident_types'];
            $typeCounts = array_count_values($typePool);
            arsort($typeCounts);
            $mostCommonType = !empty($typeCounts) ? array_key_first($typeCounts) : 'General Emergency';

            $c['raw_resolved_count'] = $rawResolvedCount;
            $c['actual_incident_count'] = $rawResolvedCount;
            $c['incident_count'] = $rawResolvedCount;
            $c['weighted_incident_score'] = $weightedIncidentScore;
            $c['dynamic_risk_score'] = $weightedIncidentScore;
            $c['raw_weighted_score'] = (float) $risk['raw_weighted_score'];
            $c['base_risk_score_percent'] = (float) $risk['base_risk_score_percent'];
            $c['priority_floor_percent'] = (float) $risk['priority_floor_percent'];
            $c['priority_escalated'] = (bool) $risk['priority_escalated'];
            $c['priority_floor_source'] = $risk['priority_floor_source'];
            $c['highest_priority'] = (string) $risk['highest_priority'];
            $c['raw_risk_score_percent'] = $rawRiskScorePercent;
            $c['risk_score_percent'] = $riskScorePercent;
            $c['count_rank'] = $countRank;
            $c['priority_rank'] = $priorityRank;
            $c['effective_rank'] = $effectiveRank;
            $c['risk_level'] = $riskLevel;
            $c['level'] = $risk['level'];
            $c['color'] = $risk['color'];
            $c['classification'] = $risk['classification'];
            $c['intensity'] = $risk['intensity'];
            $c['intensity_class'] = $risk['intensity_class'];
            $c['badge_text'] = $risk['badge_text'];
            $c['reference_date'] = $risk['reference_date'];
            $c['assessment_period'] = $risk['assessment_period'];
            $c['incident_type'] = $mostCommonType;
            $c['most_common_type'] = $mostCommonType;
            $c['dominant_emergency_type'] = $mostCommonType;
            $c['unique_types'] = array_keys($typeCounts);
            $c['radius_meters'] = (int) round($circleRadiusMeters);

            // Filter by percentage-based effective risk tier
            $meetsThreshold = true;
            $fStr = strtolower(trim((string) $minThreshold));
            if ($fStr === 'no_incidents') {
                $meetsThreshold = $effectiveRank === 0;
            } elseif ($fStr === 'low') {
                $meetsThreshold = $effectiveRank === 1;
            } elseif ($fStr === 'moderate_only') {
                $meetsThreshold = $effectiveRank === 2;
            } elseif ($fStr === 'mod_high_only') {
                $meetsThreshold = $effectiveRank === 3;
            } elseif ($fStr === 'high' || $fStr === 'high_only') {
                $meetsThreshold = $effectiveRank >= 4;
            } elseif ($fStr === 'moderate_plus') {
                $meetsThreshold = $effectiveRank >= 2;
            } elseif ($fStr === 'mod_high_plus') {
                $meetsThreshold = $effectiveRank >= 3;
            } elseif (is_numeric($minThreshold)) {
                $numVal = (int) $minThreshold;
                if ($numVal <= 1) {
                    $meetsThreshold = true;
                } elseif ($numVal >= ($isSpecificType ? 4 : 9)) {
                    $meetsThreshold = $effectiveRank >= 4;
                } elseif ($numVal >= ($isSpecificType ? 3 : 5)) {
                    $meetsThreshold = $effectiveRank >= 3;
                } elseif ($numVal >= ($isSpecificType ? 2 : 3)) {
                    $meetsThreshold = $effectiveRank >= 2;
                }
            }
            $c['meets_threshold'] = $meetsThreshold;

            // Formatted recent incidents for quick list preview
            $c['recent_incidents'] = array_slice(array_map(fn($item) => [
                'id' => $item['id'],
                'type' => $item['incident_type'],
                'date' => $item['formatted_date'] ?? ($item['incident_date'] ?? ''),
                'status' => $item['status'] ?? '',
            ], $c['incidents']), 0, 5);

            if ($c['meets_threshold']) {
                $processed[] = $c;
            }
        }

        // 4. Sort strictly by Percentage Risk Score DESC (full precision),
        //    secondary sort by Actual Incident Count DESC, tertiary by Weighted Score DESC.
        usort($processed, function ($a, $b) {
            $pctDiff = ((float) ($b['raw_risk_score_percent'] ?? 0.0)) <=> ((float) ($a['raw_risk_score_percent'] ?? 0.0));
            if ($pctDiff !== 0) {
                return $pctDiff;
            }
            $countDiff = ((int) ($b['raw_resolved_count'] ?? 0)) <=> ((int) ($a['raw_resolved_count'] ?? 0));
            if ($countDiff !== 0) {
                return $countDiff;
            }
            $weightDiff = ((float) ($b['raw_weighted_score'] ?? 0.0)) <=> ((float) ($a['raw_weighted_score'] ?? 0.0));
            if ($weightDiff !== 0) {
                return $weightDiff;
            }
            return (max($b['incident_ids'] ?: [0])) <=> (max($a['incident_ids'] ?: [0]));
        });

        // 5. Assign numerical rank and canonical hotspot identifier (HOTSPOT #01, etc.)
        $ranked = [];
        $currentRank = 1;
        foreach ($processed as $item) {
            $item['rank'] = $currentRank;
            $item['hotspot_code'] = sprintf('HOTSPOT #%02d', $currentRank);
            $currentRank++;
            $ranked[] = $item;
        }

        $tierAvgScores = [
            'high' => $tierCounts['high'] > 0 ? round($tierScoreSums['high'] / $tierCounts['high'], 1) : 0.0,
            'moderate_high' => $tierCounts['moderate_high'] > 0 ? round($tierScoreSums['moderate_high'] / $tierCounts['moderate_high'], 1) : 0.0,
            'moderate' => $tierCounts['moderate'] > 0 ? round($tierScoreSums['moderate'] / $tierCounts['moderate'], 1) : 0.0,
            'low' => $tierCounts['low'] > 0 ? round($tierScoreSums['low'] / $tierCounts['low'], 1) : 0.0,
            'no_incidents' => 0.0,
        ];

        $meta = [
            'profile' => $adaptiveProfile,
            'tier_counts' => $tierCounts,
            'tier_avg_scores' => $tierAvgScores,
        ];

        return $ranked;
    }

    /**
     * Compute aggregations for the 3 analytics charts:
     * 1. Incidents by Barangay
     * 2. Incident-Type Distribution
     * 3. Monthly Incident Trends
     */
    protected function calculateAnalytics($incidentsData, $rawCollection): array
    {
        // 1. Incidents by Barangay
        $barangayCounts = [];
        foreach (Incident::OPOL_BARANGAYS as $bName) {
            $barangayCounts[$bName] = 0;
        }
        foreach ($incidentsData as $inc) {
            $b = $inc['barangay'];
            if ($b && isset($barangayCounts[$b])) {
                $barangayCounts[$b]++;
            } elseif ($b) {
                $barangayCounts[$b] = ($barangayCounts[$b] ?? 0) + 1;
            }
        }
        arsort($barangayCounts);

        $barangayChart = [
            'labels' => array_keys($barangayCounts),
            'series' => array_values($barangayCounts),
        ];

        // 2. Incident Type Distribution
        $typeCounts = [];
        foreach ($incidentsData as $inc) {
            $t = $inc['incident_type'];
            $typeCounts[$t] = ($typeCounts[$t] ?? 0) + 1;
        }
        arsort($typeCounts);

        $typeChart = [
            'labels' => array_keys($typeCounts),
            'series' => array_values($typeCounts),
        ];

        // 3. Monthly Incident Trends (Last 6 - 12 months)
        $monthlyCounts = [];
        // Generate last 6 months buckets
        for ($i = 5; $i >= 0; $i--) {
            $monthKey = Carbon::now()->subMonths($i)->format('Y-m');
            $monthLabel = Carbon::now()->subMonths($i)->format('M Y');
            $monthlyCounts[$monthKey] = [
                'label' => $monthLabel,
                'count' => 0,
            ];
        }

        foreach ($rawCollection as $inc) {
            if ($inc->created_at) {
                $key = $inc->created_at->format('Y-m');
                if (isset($monthlyCounts[$key])) {
                    $monthlyCounts[$key]['count']++;
                } else {
                    $monthlyCounts[$key] = [
                        'label' => $inc->created_at->format('M Y'),
                        'count' => 1,
                    ];
                }
            }
        }

        // Sort chronologically
        ksort($monthlyCounts);

        $trendChart = [
            'categories' => array_map(fn($item) => $item['label'], array_values($monthlyCounts)),
            'series' => array_map(fn($item) => $item['count'], array_values($monthlyCounts)),
        ];

        return [
            'by_barangay' => $barangayChart,
            'by_type' => $typeChart,
            'monthly_trend' => $trendChart,
        ];
    }
}
