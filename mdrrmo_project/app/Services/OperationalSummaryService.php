<?php

namespace App\Services;

use App\Models\Ambulance;
use App\Models\Dispatch;
use App\Models\Incident;
use App\Models\IncidentType;
use App\Models\ResponderProfile;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;

class OperationalSummaryService
{
    protected const CACHE_KEY = 'mdrrmo_operational_ai_summary_v2';
    protected const STATE_CACHE_KEY = 'mdrrmo_operational_ai_summary_state_v2';
    protected const CACHE_TTL_SECONDS = 600;

    /**
     * Invalidate the cached operational summary whenever new emergencies or fleet events occur.
     */
    public static function invalidateCache(): void
    {
        try {
            Cache::forget(self::CACHE_KEY);
        } catch (\Throwable $e) {
            // safely ignore if cache driver is temporarily unreachable
        }
    }

    /**
     * Get the template-based operational summary, reasoning, and conditional insights.
     * Only updates the synced timestamp and marks changed=true when database metrics actually change.
     */
    public function getSummary(bool $forceRefresh = false, ?string $clientHash = null): array
    {
        if (!$forceRefresh) {
            $cached = Cache::get(self::CACHE_KEY);
            if (is_array($cached) && isset($cached['data_hash'], $cached['reasoning'], $cached['insights'])) {
                $changed = $clientHash !== null ? ($cached['data_hash'] !== $clientHash) : false;

                return array_merge($cached, ['changed' => $changed]);
            }
        }

        $payload = $this->generateSummary();
        Cache::put(self::CACHE_KEY, $payload, now()->addSeconds(self::CACHE_TTL_SECONDS));

        $changed = $clientHash !== null ? ($payload['data_hash'] !== $clientHash) : true;

        return array_merge($payload, ['changed' => $changed]);
    }

    /**
     * Gather live operational statistics encompassing all dashboard cards and charts:
     * - Incident Status (pending, verified, dispatched, on scene, cancelled, total reported, resolved, resolution rate)
     * - Emergency Types (distribution across the 5 official classifications for resolved cases)
     * - Dispatch & Fleet Performance (active/completed dispatches, ambulance readiness, responders on duty)
     * - Hotspot geographic sector
     */
    public function collectOperationalData(): array
    {
        $now = Carbon::now();
        $startOfThisMonth = $now->copy()->startOfMonth();
        $startOfLastMonth = $now->copy()->subMonth()->startOfMonth();
        $endOfLastMonth = $now->copy()->subMonth()->endOfMonth();

        // 1. Incidents & Status Breakdown
        $totalIncidents = Incident::count();
        $pendingCount = Incident::where('incident_status', 'pending')->count();
        $verifiedCount = Incident::where('incident_status', 'verified')->count();
        $assignedCount = Incident::where('incident_status', 'assigned')->count();
        $respondingCount = Incident::where('incident_status', 'responding')->count();
        $cancelledCount = Incident::where('incident_status', 'cancelled')->count();
        $rejectedCount = Incident::where('incident_status', 'rejected')->count();
        $resolvedIncidents = Incident::where('incident_status', 'resolved')->count();
        $activeIncidents = $pendingCount + $verifiedCount + $assignedCount + $respondingCount;
        $pendingDispatch = $pendingCount + $verifiedCount;
        $resolvedToday = Incident::where('incident_status', 'resolved')
            ->where(function ($q) {
                $q->whereDate('resolved_at', today())
                    ->orWhere(function ($sub) {
                        $sub->whereNull('resolved_at')->whereDate('updated_at', today());
                    });
            })
            ->count();
        $resolutionRate = $totalIncidents > 0 ? round(($resolvedIncidents / $totalIncidents) * 100) : 0;

        $incidentsThisMonth = Incident::where('created_at', '>=', $startOfThisMonth)->count();
        $incidentsLastMonth = Incident::whereBetween('created_at', [$startOfLastMonth, $endOfLastMonth])->count();
        $incidentsTrend = $incidentsLastMonth > 0
            ? round((($incidentsThisMonth - $incidentsLastMonth) / $incidentsLastMonth) * 100)
            : ($incidentsThisMonth > 0 ? 100 : 0);

        // 2. Emergency Types Distribution (Resolved Cases across the 5 Official MDRRMO Classifications)
        $officialEmergencyTypes = [
            'Medical Emergency' => 0,
            'Fire Emergency' => 0,
            'Severe Weather / Flood' => 0,
            'Crime & Security' => 0,
            'Search & Rescue' => 0,
        ];

        $resolvedIncidentsWithTypes = Incident::where('incident_status', 'resolved')
            ->with('incidentType')
            ->get();

        foreach ($resolvedIncidentsWithTypes as $inc) {
            $typeName = $inc->incidentType?->incident_type_name ?? $inc->incidentType?->name ?? '';
            if (preg_match('/medical|trauma|acute|health|injury/i', $typeName)) {
                $officialEmergencyTypes['Medical Emergency']++;
            } elseif (preg_match('/fire|burn|flame|structural/i', $typeName)) {
                $officialEmergencyTypes['Fire Emergency']++;
            } elseif (preg_match('/weather|flood|typhoon|storm|landslide|water surge/i', $typeName)) {
                $officialEmergencyTypes['Severe Weather / Flood']++;
            } elseif (preg_match('/crime|security|violence|assault|theft|robbery/i', $typeName)) {
                $officialEmergencyTypes['Crime & Security']++;
            } elseif (preg_match('/search|rescue|drowning|retrieval|lost/i', $typeName)) {
                $officialEmergencyTypes['Search & Rescue']++;
            } elseif (!empty($typeName)) {
                $officialEmergencyTypes['Medical Emergency']++;
            }
        }

        // Determine top and second emergency types (only categories with recorded cases > 0)
        arsort($officialEmergencyTypes);
        $rankedTypes = [];
        foreach ($officialEmergencyTypes as $typeName => $count) {
            if ($count > 0) {
                $rankedTypes[] = [
                    'name' => $typeName,
                    'count' => (int) $count,
                ];
            }
        }
        $topTypeName = $rankedTypes[0]['name'] ?? null;
        $topTypeCount = $rankedTypes[0]['count'] ?? 0;
        $secondTypeName = $rankedTypes[1]['name'] ?? null;
        $secondTypeCount = $rankedTypes[1]['count'] ?? 0;

        // 3. Ambulance Fleet (exclude station walk-in placeholder)
        $fleetQuery = fn () => Ambulance::where('plate_number', '!=', 'WALK-IN')
            ->where(function ($q) {
                $q->whereNull('vehicle_type')
                    ->orWhere('vehicle_type', '!=', 'Station');
            })
            ->where(function ($q) {
                $q->whereNull('ambulance_code')
                    ->orWhere(function ($sub) {
                        $sub->where('ambulance_code', 'not like', '%STATION%')
                            ->where('ambulance_code', 'not like', '%WALK%');
                    });
            });

        $totalAmbulances = $fleetQuery()->count();
        $availableAmbulances = $fleetQuery()->where('status', 'available')->count();
        $dispatchedAmbulances = $fleetQuery()->whereIn('status', ['dispatched', 'in_mission', 'en_route', 'on_scene'])->count();
        $maintenanceAmbulances = $fleetQuery()->where('status', 'maintenance')->count();

        // 4. Responders & Residents
        $totalResponders = User::whereIn('role', ['responder', 'team_leader', 'emt', 'driver'])->count();
        $availableResponders = ResponderProfile::where('availability', 'available')->count();
        $totalResidents = User::where('role', 'resident')->count();
        $verifiedResidents = User::where('role', 'resident')->where('verification_status', 'Verified')->count();
        $pendingResidents = max(0, $totalResidents - $verifiedResidents);

        // 5. Dispatches & Performance
        $totalDispatches = Dispatch::count();
        $activeDispatches = Dispatch::whereNotIn('dispatch_status', ['completed', 'cancelled'])->count();
        $completedDispatches = Dispatch::where('dispatch_status', 'completed')->count();
        $completedDispatchesToday = Dispatch::where('dispatch_status', 'completed')
            ->whereDate('completed_at', today())
            ->count();

        // 6. Top Incident Barangay (strictly derived from recorded incidents, no fabricated fallback)
        $barangayGroups = [];
        $allIncidents = Incident::with(['resident.residentProfile.barangay', 'locationCode.barangay'])->get();
        foreach ($allIncidents as $inc) {
            $b = $inc->barangay;
            if (empty($b) || strtolower($b) === 'unknown' || strtolower($b) === 'unassigned') {
                continue;
            }
            $barangayGroups[$b] = ($barangayGroups[$b] ?? 0) + 1;
        }
        arsort($barangayGroups);
        $rawTopBarangay = !empty($barangayGroups) ? (string) key($barangayGroups) : null;
        $topBarangayName = $rawTopBarangay
            ? trim((string) preg_replace('/^barangay\s+/i', '', $rawTopBarangay))
            : null;
        $topBarangayCount = !empty($barangayGroups) ? (int) current($barangayGroups) : 0;

        return [
            // Status Card
            'total_incidents' => $totalIncidents,
            'active_incidents' => $activeIncidents,
            'pending_incidents' => $pendingCount,
            'verified_incidents' => $verifiedCount,
            'assigned_incidents' => $assignedCount,
            'responding_incidents' => $respondingCount,
            'cancelled_incidents' => $cancelledCount,
            'rejected_incidents' => $rejectedCount,
            'resolved_incidents' => $resolvedIncidents,
            'resolved_today' => $resolvedToday,
            'resolution_rate' => $resolutionRate,
            'incidents_trend' => $incidentsTrend,
            'pending_dispatch' => $pendingDispatch,

            // Emergency Types Card
            'emergency_types' => $officialEmergencyTypes,
            'top_incident_type' => $topTypeName,
            'top_type_count' => $topTypeCount,
            'second_incident_type' => $secondTypeName,
            'second_type_count' => $secondTypeCount,

            // Fleet & Dispatch Performance
            'total_ambulances' => $totalAmbulances,
            'available_ambulances' => $availableAmbulances,
            'dispatched_ambulances' => $dispatchedAmbulances,
            'maintenance_ambulances' => $maintenanceAmbulances,
            'total_dispatches' => $totalDispatches,
            'active_dispatches' => $activeDispatches,
            'completed_dispatches' => $completedDispatches,
            'completed_dispatches_today' => $completedDispatchesToday,
            'total_responders' => $totalResponders,
            'available_responders' => $availableResponders,

            // Demographics & Hotspots
            'total_residents' => $totalResidents,
            'verified_residents' => $verifiedResidents,
            'pending_residents' => $pendingResidents,
            'top_barangay_name' => $topBarangayName,
            'top_barangay_count' => $topBarangayCount,
        ];
    }

    /**
     * Generate a strictly template-based operational summary, reasoning breakdown,
     * and conditional operational insights driven solely by live database values.
     * Wording remains 100% consistent across refreshes; only database placeholders change.
     */
    protected function generateSummary(): array
    {
        $data = $this->collectOperationalData();
        $dataHash = hash('sha256', (string) json_encode($data));

        // Preserve previous synced timestamp if underlying database metrics have not changed
        $lastState = Cache::get(self::STATE_CACHE_KEY);
        if (is_array($lastState) && ($lastState['data_hash'] ?? null) === $dataHash && !empty($lastState['updated_at'])) {
            $updatedAt = (string) $lastState['updated_at'];
        } else {
            $updatedAt = Carbon::now()->toIso8601String();
            Cache::put(self::STATE_CACHE_KEY, [
                'data_hash' => $dataHash,
                'updated_at' => $updatedAt,
            ], now()->addDays(30));
        }

        return [
            'summary' => $this->generateIntelligentFallback($data),
            'reasoning' => $this->buildOperationalReasoning($data),
            'insights' => $this->buildOperationalInsights($data),
            'data_hash' => $dataHash,
            'updated_at' => $updatedAt,
            'updated_at_human' => Carbon::parse($updatedAt)->diffForHumans(),
            'source' => 'template_engine',
        ];
    }

    /**
     * Build the 5 fixed-template AI Operational Reasoning sections with dynamic database values.
     */
    protected function buildOperationalReasoning(array $d): array
    {
        // 1. Incident Status Analysis
        $incidentStatusText = "MDRRMO Opol has recorded {$d['total_incidents']} emergency incidents, with {$d['active_incidents']} currently active and {$d['resolved_incidents']} successfully resolved, representing a {$d['resolution_rate']}% resolution rate.";

        // 2. Emergency Classification Analysis
        if (!empty($d['top_incident_type']) && $d['top_type_count'] > 0) {
            if (!empty($d['second_incident_type']) && $d['second_type_count'] > 0) {
                $classificationText = "{$d['top_incident_type']} remains the leading emergency category with {$d['top_type_count']} recorded cases, followed by {$d['second_incident_type']} with {$d['second_type_count']} cases.";
            } else {
                $classificationText = "{$d['top_incident_type']} remains the leading emergency category with {$d['top_type_count']} recorded cases, with no secondary emergency category recorded at this time.";
            }
        } else {
            $classificationText = 'No emergency incident classifications have been recorded yet.';
        }

        // 3. Fleet Readiness Analysis
        $fleetDescription = $this->resolveFleetAvailabilityDescription(
            (int) $d['available_ambulances'],
            (int) $d['total_ambulances']
        );
        $fleetText = "{$d['available_ambulances']} out of {$d['total_ambulances']} ambulance units are currently ready for deployment, indicating {$fleetDescription}.";

        // 4. Personnel Availability Analysis
        $personnelDescription = $this->resolvePersonnelAvailabilityDescription(
            (int) $d['available_responders'],
            (int) $d['total_responders']
        );
        $personnelText = "{$d['available_responders']} out of {$d['total_responders']} registered emergency responders are currently on active duty, indicating {$personnelDescription}.";

        // 5. Geographical Incident Analysis
        if (!empty($d['top_barangay_name']) && $d['top_barangay_count'] > 0) {
            $geographicalText = "Barangay {$d['top_barangay_name']} has recorded the highest number of incidents, with {$d['top_barangay_count']} cases, identifying it as the leading area of recorded emergency activity.";
        } else {
            $geographicalText = 'No barangay-level emergency incident activity has been recorded at this time.';
        }

        return [
            [
                'key' => 'incident_status',
                'title' => 'Incident Status Analysis',
                'statement' => $incidentStatusText,
            ],
            [
                'key' => 'emergency_classification',
                'title' => 'Emergency Classification Analysis',
                'statement' => $classificationText,
            ],
            [
                'key' => 'fleet_readiness',
                'title' => 'Fleet Readiness Analysis',
                'statement' => $fleetText,
            ],
            [
                'key' => 'personnel_availability',
                'title' => 'Personnel Availability Analysis',
                'statement' => $personnelText,
            ],
            [
                'key' => 'geographical_incident',
                'title' => 'Geographical Incident Analysis',
                'statement' => $geographicalText,
            ],
        ];
    }

    /**
     * Predefined deterministic descriptions for fleet availability.
     */
    protected function resolveFleetAvailabilityDescription(int $available, int $total): string
    {
        if ($total <= 0) {
            return 'no registered ambulance units available in the fleet';
        }
        if ($available >= $total) {
            return 'full fleet availability for immediate deployment';
        }
        if ($available <= 0) {
            return 'zero ambulance availability requiring immediate attention';
        }
        if (($available / $total) >= 0.5) {
            return 'adequate fleet availability for response operations';
        }

        return 'limited fleet availability';
    }

    /**
     * Predefined deterministic descriptions for responder availability.
     */
    protected function resolvePersonnelAvailabilityDescription(int $available, int $total): string
    {
        if ($total <= 0) {
            return 'no registered emergency responders on record';
        }
        if ($available >= $total) {
            return 'full personnel availability across duty rosters';
        }
        if ($available <= 0) {
            return 'no responders currently available on active duty';
        }
        if (($available / $total) >= 0.5) {
            return 'adequate personnel availability for response operations';
        }

        return 'low responder availability';
    }

    /**
     * Select predefined operational insights strictly when their database conditions are met.
     */
    protected function buildOperationalInsights(array $d): array
    {
        $insights = [];

        // Condition 1: When active incidents exist
        if ((int) $d['active_incidents'] > 0) {
            $insights[] = [
                'key' => 'active_incidents',
                'severity' => 'warning',
                'statement' => 'Active emergency incidents require continued monitoring and appropriate response coordination.',
            ];
        }

        // Condition 2: When ambulance units are unavailable
        $totalAmbulances = (int) $d['total_ambulances'];
        $availableAmbulances = (int) $d['available_ambulances'];
        if ($totalAmbulances === 0 || $availableAmbulances < $totalAmbulances) {
            $insights[] = [
                'key' => 'fleet_availability',
                'severity' => $availableAmbulances === 0 ? 'critical' : 'warning',
                'statement' => 'Ambulance availability requires attention to maintain operational readiness.',
            ];
        }

        // Condition 3: When responder availability is low (< 50% or 0 available)
        $totalResponders = (int) $d['total_responders'];
        $availableResponders = (int) $d['available_responders'];
        if ($totalResponders === 0 || $availableResponders === 0 || ($availableResponders / $totalResponders) < 0.5) {
            $insights[] = [
                'key' => 'responder_availability',
                'severity' => $availableResponders === 0 ? 'critical' : 'warning',
                'statement' => 'Responder availability should be reviewed to support emergency response operations.',
            ];
        }

        // Condition 4: When one barangay has the highest recorded incident count
        if (!empty($d['top_barangay_name']) && (int) $d['top_barangay_count'] > 0) {
            $insights[] = [
                'key' => 'top_barangay',
                'severity' => 'info',
                'statement' => 'Prioritize monitoring and preparedness activities in the barangay with the highest recorded incident concentration.',
            ];
        }

        return $insights;
    }

    /**
     * Deterministic template-based executive operational summary generator.
     * Fully covers Incident Status, Emergency Types, and Dispatch & Fleet Performance.
     */
    protected function generateIntelligentFallback(array $d): string
    {
        // 1. Incident Status Breakdown
        $statusParts = [];
        if ($d['pending_incidents'] > 0) $statusParts[] = "{$d['pending_incidents']} pending verification";
        if ($d['verified_incidents'] > 0) $statusParts[] = "{$d['verified_incidents']} verified";
        if ($d['assigned_incidents'] > 0) $statusParts[] = "{$d['assigned_incidents']} dispatched";
        if ($d['responding_incidents'] > 0) $statusParts[] = "{$d['responding_incidents']} on scene";
        if ($d['cancelled_incidents'] > 0) $statusParts[] = "{$d['cancelled_incidents']} cancelled";

        $statusDetail = !empty($statusParts) ? ' (' . implode(', ', $statusParts) . ')' : '';

        $statusSentence = $d['active_incidents'] > 0
            ? "MDRRMO Opol is currently managing {$d['active_incidents']} active emergency incident" . ($d['active_incidents'] > 1 ? 's' : '') . " out of {$d['total_incidents']} total reported{$statusDetail}, with {$d['resolved_incidents']} resolved cases to date ({$d['resolved_today']} closed today) sustaining a {$d['resolution_rate']}% resolution efficiency."
            : "Emergency operations record zero active incidents across {$d['total_incidents']} total reported cases ({$d['cancelled_incidents']} cancelled), with {$d['resolved_incidents']} successfully resolved cases achieving an overall resolution rate of {$d['resolution_rate']}%.";

        // 2. Emergency Types Distribution (Resolved Cases across the 5 Official MDRRMO Classifications)
        $typesParts = [];
        foreach ($d['emergency_types'] as $typeName => $count) {
            if ($count > 0) {
                $typesParts[] = "{$typeName} ({$count})";
            }
        }
        $typesSentence = !empty($typesParts)
            ? "Resolved incident classifications show " . implode(', ', $typesParts) . ", with {$d['top_incident_type']} forming the predominant emergency category."
            : "Emergency classification readiness remains active across all five official types: Medical Emergency, Fire Emergency, Severe Weather / Flood, Crime & Security, and Search & Rescue.";

        // 3. Dispatch & Fleet Performance
        $dispatchSentence = "Dispatch and fleet performance tracks {$d['active_dispatches']} active deployment" . ($d['active_dispatches'] !== 1 ? 's' : '') . " and {$d['completed_dispatches']} completed dispatches, supported by {$d['available_ambulances']} of {$d['total_ambulances']} ambulance units ready for immediate response alongside {$d['available_responders']} of {$d['total_responders']} emergency responders on active duty.";

        // 4. Geographic Hotspot / Priority Monitoring
        $hotspotSentence = !empty($d['top_barangay_name']) && $d['top_barangay_count'] > 0
            ? "Barangay {$d['top_barangay_name']} remains the primary operational hotspot with {$d['top_barangay_count']} recorded cases, serving as the focal area for rapid-response asset positioning."
            : "Emergency call volume remains evenly distributed across monitored municipal sectors.";

        return "{$statusSentence} {$typesSentence} {$dispatchSentence} {$hotspotSentence}";
    }
}
