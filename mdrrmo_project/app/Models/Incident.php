<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Incident extends Model
{
    protected $guarded = [];

    public const OPOL_BARANGAYS = [
        'Awang', 'Bagocboc', 'Barra', 'Bonbon', 'Cauyonan',
        'Igpit', 'Limonda', 'Luyongbonbon', 'Malanang',
        'Nangcaon', 'Patag', 'Poblacion', 'Taboc', 'Tingalan'
    ];

    protected static ?array $cachedGeojson = null;

    protected $appends = [
        'location', 
        'barangay', 
        'pcr_chief_complaint', 
        'pcr_chief_complaints', 
        'description', 
        'chief_complaint', 
        'place_of_incident',
        'location_code',
    ];

    public function getDescriptionAttribute(): ?string
    {
        $desc = $this->attributes['incident_description'] ?? null;
        if (! $desc) {
            return null;
        }

        // If it starts with "[Chief Complaint]", strip the bracketed chief complaint so only the actual narrative description remains:
        if (preg_match('/^\[(.*?)\]\s*(.*)$/s', $desc, $matches)) {
            $pureDesc = trim($matches[2]);
            return $pureDesc !== '' ? $pureDesc : null;
        }

        // If it is the legacy auto-generated phone boilerplate, don't return it as user-entered description:
        if (str_starts_with($desc, 'Reported via Phone/SIM Call') || str_starts_with($desc, 'Reported via Phone')) {
            return null;
        }

        return $desc;
    }

    public function getChiefComplaintAttribute(): ?string
    {
        if (! empty($this->pcr_chief_complaint)) {
            return $this->pcr_chief_complaint;
        }

        if (! empty($this->attributes['reported_chief_complaint'])) {
            return $this->attributes['reported_chief_complaint'];
        }

        $desc = $this->attributes['incident_description'] ?? null;
        if ($desc && preg_match('/^\[(.*?)\]/', $desc, $matches) && ! empty(trim($matches[1]))) {
            return trim($matches[1]);
        }

        return null;
    }

    public function getPlaceOfIncidentAttribute(): ?string
    {
        return $this->attributes['incident_address'] ?? null;
    }

    public function setDescriptionAttribute($value): void
    {
        $this->attributes['incident_description'] = $value;
    }

    public function setNotesAttribute($value): void
    {
        if (\Illuminate\Support\Facades\Schema::hasColumn('incidents', 'notes')) {
            $this->attributes['notes'] = $value;
        } elseif (\Illuminate\Support\Facades\Schema::hasColumn('incidents', 'verification_remarks')) {
            $this->attributes['verification_remarks'] = mb_substr((string) $value, 0, 100);
        }
    }

    public function setChiefComplaintAttribute($value): void
    {
        $existing = $this->attributes['incident_description'] ?? '';
        if (empty($existing)) {
            $this->attributes['incident_description'] = "[{$value}]";
        } elseif (! str_contains($existing, "[{$value}]")) {
            $this->attributes['incident_description'] = "[{$value}] {$existing}";
        }
    }

    public function setPlaceOfIncidentAttribute($value): void
    {
        if (empty($this->attributes['incident_address'])) {
            $this->attributes['incident_address'] = $value;
        }
    }

    public function setLocationAttribute($value): void
    {
        $this->attributes['incident_address'] = $value;
    }

    public function setLatitudeAttribute($value): void
    {
        $this->attributes['incident_latitude'] = $value;
    }

    public function setLongitudeAttribute($value): void
    {
        $this->attributes['incident_longitude'] = $value;
    }

    public function setReportedByIdAttribute($value): void
    {
        $this->attributes['resident_id'] = $value;
    }

    protected static function booted(): void
    {
        static::creating(function ($incident) {
            if (empty($incident->reported_at)) {
                $incident->reported_at = now();
            }
            if (empty($incident->incident_type_id)) {
                $type = IncidentType::first() ?? IncidentType::create([
                    'incident_type_name' => 'Medical Emergency',
                    'type_description' => 'General Medical Emergency',
                ]);
                $incident->incident_type_id = $type->id;
            }
        });

        static::saved(function () {
            \App\Services\OperationalSummaryService::invalidateCache();
            \App\Services\DynamicHeatmapRiskService::invalidateCache();
        });

        static::deleted(function () {
            \App\Services\OperationalSummaryService::invalidateCache();
            \App\Services\DynamicHeatmapRiskService::invalidateCache();
        });
    }

    public function locationCode()
    {
        return $this->belongsTo(LocationCode::class, 'location_code_id');
    }

    public function getAttribute($key)
    {
        if ($key === 'locationCode') {
            return $this->getRelationValue('locationCode');
        }

        return parent::getAttribute($key);
    }

    public function getLocationCodeAttribute(): ?string
    {
        return $this->getRelationValue('locationCode')?->location_code;
    }

    public function setLocationCodeAttribute($value): void
    {
        if ($value) {
            $loc = LocationCode::where('location_code', $value)->first();
            if ($loc) {
                $this->attributes['location_code_id'] = $loc->id;
            }
        }
    }

    public function setLocationCodeIdAttribute($value): void
    {
        $this->attributes['location_code_id'] = $value;
    }

    public static function formatCleanPlaceOfIncident(?string $rawLocation, ?string $fallbackBarangay = null): string
    {
        $text = trim((string) $rawLocation);

        $hasCodeOrPole = preg_match('/\b(pole|post|streetlight|marker|code|sl-|mkr-|brg-|jcb|lr\d|ir\d|steel|concrete|wood|\d{1,3}ft)\b/i', $text)
            || preg_match('/#[0-9]+/i', $text)
            || preg_match('/\b\d{2,4}-\d{3,6}\b/', $text)
            || preg_match('/\/(steel|concrete|wood)/i', $text);
        $hasCoordinates = preg_match('/\b-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}\b/', $text);
        $isCodeOnly = ! empty($text) && strlen($text) <= 15 && preg_match('/^[A-Z0-9@#_-]+$/i', $text);

        $detectedBarangay = trim((string) $fallbackBarangay);
        foreach (self::OPOL_BARANGAYS as $b) {
            if (stripos($text, $b) !== false || (!empty($detectedBarangay) && stripos($detectedBarangay, $b) !== false)) {
                $detectedBarangay = $b;
                break;
            }
        }
        if (stripos($text, 'luyongbon') !== false) {
            $detectedBarangay = 'Luyongbonbon';
        }

        if ($hasCodeOrPole || $hasCoordinates || $isCodeOnly) {
            if (! empty($detectedBarangay)) {
                return "Barangay {$detectedBarangay}, Opol, Misamis Oriental";
            }
            return 'Opol, Misamis Oriental';
        }

        if (! empty($text)) {
            $clean = preg_replace('/Northern Mindanao/i', 'Misamis Oriental', $text);
            $clean = preg_replace('/,\s*Philippines/i', '', $clean);
            $clean = trim($clean);
            if (! empty($detectedBarangay) && stripos($clean, $detectedBarangay) === false) {
                $clean = "Barangay {$detectedBarangay}, {$clean}";
            }
            if (stripos($clean, 'opol') === false) {
                $clean .= ', Opol, Misamis Oriental';
            } elseif (stripos($clean, 'misamis oriental') === false) {
                $clean .= ', Misamis Oriental';
            }
            return $clean;
        }

        if (! empty($detectedBarangay)) {
            return "Barangay {$detectedBarangay}, Opol, Misamis Oriental";
        }

        return 'Opol, Misamis Oriental';
    }

    public function getLocationAttribute(): ?string
    {
        try {
            $bName = $this->barangay;
            if (!empty($this->incident_address)) {
                return self::formatCleanPlaceOfIncident($this->incident_address, $bName);
            }
            if ($bName) {
                return "Barangay {$bName}, Opol, Misamis Oriental";
            }
            return 'Opol, Misamis Oriental';
        } catch (\Throwable $e) {
            return $this->attributes['incident_address'] ?? 'Opol, Misamis Oriental';
        }
    }

    public function getBarangayAttribute(): ?string
    {
        try {
            // 1. Resolve directly from actual incident coordinates (Point-in-Polygon)
            $fromCoords = self::resolveBarangayFromCoordinates($this->incident_latitude, $this->incident_longitude);
            if ($fromCoords) {
                return $fromCoords;
            }

            // 2. Resolve from registered official location code marker
            if ($this->locationCode?->barangay?->barangay_name) {
                return $this->locationCode->barangay->barangay_name;
            }

            // 3. Resolve from textual address of incident scene
            $fullText = $this->incident_address ?? '';
            if (!empty($fullText)) {
                if (stripos($fullText, 'luyong') !== false) {
                    return 'Luyongbonbon';
                }
                foreach (self::OPOL_BARANGAYS as $bName) {
                    if ($bName !== 'Luyongbonbon' && stripos($fullText, $bName) !== false) {
                        return $bName;
                    }
                }
            }

            // 4. Fallback to reporter's registered home barangay only if scene location is unspecified
            if ($this->resident?->residentProfile?->barangay?->barangay_name) {
                return $this->resident->residentProfile->barangay->barangay_name;
            }
        } catch (\Throwable $e) {
            // Safe fallback
        }

        return null;
    }

    public function getPcrChiefComplaintAttribute(): ?string
    {
        if ($this->relationLoaded('dispatches')) {
            foreach ($this->dispatches as $d) {
                if ($d->relationLoaded('patientCareRecords') && $d->patientCareRecords->isNotEmpty()) {
                    foreach ($d->patientCareRecords as $rec) {
                        if ($rec->chief_complaint) return $rec->chief_complaint;
                    }
                } elseif ($d->relationLoaded('patientCareRecord') && $d->patientCareRecord?->chief_complaint) {
                    return $d->patientCareRecord->chief_complaint;
                }
            }
        }
        return null;
    }

    public function getPcrChiefComplaintsAttribute(): array
    {
        if ($this->relationLoaded('dispatches')) {
            $complaints = [];
            foreach ($this->dispatches as $d) {
                if ($d->relationLoaded('patientCareRecords') && $d->patientCareRecords->isNotEmpty()) {
                    foreach ($d->patientCareRecords as $rec) {
                        if ($rec->chief_complaint) $complaints[] = $rec->chief_complaint;
                    }
                } elseif ($d->relationLoaded('patientCareRecord') && $d->patientCareRecord?->chief_complaint) {
                    $complaints[] = $d->patientCareRecord->chief_complaint;
                }
            }
            return array_values(array_unique(array_filter($complaints)));
        }
        return [];
    }

    protected static function resolveBarangayFromCoordinates($lat, $lng): ?string
    {
        if (!$lat || !$lng || (float)$lat == 0 || (float)$lng == 0) {
            return null;
        }

        if (self::$cachedGeojson === null) {
            $path = resource_path('data/opol_barangays.json');
            if (file_exists($path)) {
                self::$cachedGeojson = json_decode(file_get_contents($path), true);
            } else {
                self::$cachedGeojson = [];
            }
        }

        if (empty(self::$cachedGeojson['features'])) {
            return null;
        }

        $pt = [(float)$lng, (float)$lat];

        foreach (self::$cachedGeojson['features'] as $feature) {
            $rawName = strtolower(trim($feature['properties']['name'] ?? ''));
            $normName = match ($rawName) {
                'luyong-bonbon', 'luyong bonbon' => 'Luyongbonbon',
                default => ucfirst($rawName),
            };

            $geometry = $feature['geometry'] ?? null;
            if (!$geometry) continue;

            $type = $geometry['type'] ?? '';
            $coords = $geometry['coordinates'] ?? [];

            if ($type === 'Polygon') {
                if (isset($coords[0]) && self::isPointInPolygon($pt, $coords[0])) {
                    return $normName;
                }
            } elseif ($type === 'MultiPolygon') {
                foreach ($coords as $poly) {
                    if (isset($poly[0]) && self::isPointInPolygon($pt, $poly[0])) {
                        return $normName;
                    }
                }
            }
        }

        return null;
    }

    protected static function isPointInPolygon(array $point, array $polygon): bool
    {
        $x = $point[0];
        $y = $point[1];
        $inside = false;
        $n = count($polygon);
        for ($i = 0, $j = $n - 1; $i < $n; $j = $i++) {
            $xi = $polygon[$i][0];
            $yi = $polygon[$i][1];
            $xj = $polygon[$j][0];
            $yj = $polygon[$j][1];
            $intersect = (($yi > $y) != ($yj > $y))
                && ($x < ($xj - $xi) * ($y - $yi) / ($yj - $yi) + $xi);
            if ($intersect) {
                $inside = !$inside;
            }
        }
        return $inside;
    }

    protected function casts(): array
    {
        return [
            'reported_at' => 'datetime',
            'verified_at' => 'datetime',
            'resolved_at' => 'datetime',
            'is_prank' => 'boolean',
        ];
    }

    public static function getPrankHistoryForReporter(?int $residentId, ?string $phoneNumber): array
    {
        if (! $residentId && ! $phoneNumber) {
            return [
                'has_prank_history' => false,
                'prank_count' => 0,
                'latest_prank' => null,
            ];
        }

        $query = self::where('is_prank', true);
        if ($residentId && $phoneNumber) {
            $query->where(function ($q) use ($residentId, $phoneNumber) {
                $q->where('resident_id', $residentId)
                  ->orWhere('caller_phone_number', $phoneNumber);
            });
        } elseif ($residentId) {
            $query->where('resident_id', $residentId);
        } else {
            $query->where('caller_phone_number', $phoneNumber);
        }

        $pranks = $query->latest('reported_at')->get();
        $latest = $pranks->first();

        return [
            'has_prank_history' => $pranks->isNotEmpty(),
            'prank_count' => $pranks->count(),
            'latest_prank' => $latest ? [
                'id' => $latest->id,
                'reported_at' => $latest->reported_at?->toIso8601String(),
                'formatted_date' => $latest->reported_at ? $latest->reported_at->format('M d, Y, h:i A') : $latest->created_at->format('M d, Y, h:i A'),
                'time_ago' => $latest->reported_at?->diffForHumans() ?? $latest->created_at->diffForHumans(),
                'rejection_reason' => $latest->rejection_reason,
                'rejection_category' => $latest->rejection_category,
                'place_of_incident' => $latest->place_of_incident ?? $latest->incident_address ?? 'Location not specified',
            ] : null,
        ];
    }

    public function resident()
    {
        return $this->belongsTo(User::class, 'resident_id');
    }

    public function incidentType()
    {
        return $this->belongsTo(IncidentType::class);
    }

    public function verifiedBy()
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    public function dispatches()
    {
        return $this->hasMany(Dispatch::class);
    }

    public function patientCareRecords()
    {
        return $this->hasManyThrough(PatientCareRecord::class, Dispatch::class);
    }

    public function images()
    {
        return $this->hasMany(IncidentImage::class);
    }

    public function dispatchLogs()
    {
        return $this->hasMany(DispatchLog::class);
    }

    public function toArray(): array
    {
        $array = parent::toArray();

        // Ensure location_code is always a string and not the LocationCode model object
        if (isset($array['location_code']) && is_array($array['location_code'])) {
            $loc = $array['location_code'];
            $array['location_code'] = $loc['location_code'] ?? ($loc['code'] ?? null);
            $array['location_code_details'] = $loc;
        }

        // Ensure barangay is always a string and not a Barangay model object
        if (isset($array['barangay']) && is_array($array['barangay'])) {
            $b = $array['barangay'];
            $array['barangay'] = $b['barangay_name'] ?? ($b['name'] ?? null);
        }

        return $array;
    }
}
