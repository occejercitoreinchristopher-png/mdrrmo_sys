<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class HeatmapMitigationLog extends Model
{
    public const STATUSES = [
        'planned',
        'in_progress',
        'completed',
    ];

    public const INTERVENTION_TYPES = [
        'Road Signage & Warning Markers',
        'Street Lighting & Visibility',
        'Traffic Calming / Speed Control',
        'Drainage & Flood Control',
        'Slope Stabilization / Riprap',
        'Patrol & Traffic Enforcement',
        'Community Drill & Safety Campaign',
        'Road Engineering / Widening',
        'Other Mitigation Measure',
    ];

    protected $table = 'heatmap_mitigation_logs';

    protected $fillable = [
        'title',
        'description',
        'hotspot_key',
        'location_name',
        'latitude',
        'longitude',
        'barangay_id',
        'intervention_type',
        'implementation_date',
        'completion_date',
        'responsible_office',
        'status',
        'remarks',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'latitude' => 'float',
            'longitude' => 'float',
            'implementation_date' => 'date',
            'completion_date' => 'date',
        ];
    }

    public function barangay()
    {
        return $this->belongsTo(Barangay::class);
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
