<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Rolling Operational Assessment Window (Months)
    |--------------------------------------------------------------------------
    | Default operational risk window for the MDRRMO Incident Heatmap.
    | Older incidents outside this rolling window do not contribute to the
    | default current operational risk score (preserved in "All Time" mode).
    */
    'rolling_window_months' => (int) env('HEATMAP_ROLLING_WINDOW_MONTHS', 12),

    /*
    |--------------------------------------------------------------------------
    | Exponential Time-Decay Half-Life (Days)
    |--------------------------------------------------------------------------
    | Weight_i = 2^(-Age_i / HalfLife)
    | Initial configurable testing baseline: 180 days (~6 months).
    | - Age 0 days   -> Weight 1.00
    | - Age 180 days -> Weight 0.50
    | - Age 360 days -> Weight 0.25
    */
    'half_life_days' => (float) env('HEATMAP_HALF_LIFE_DAYS', 180.0),

    /*
    |--------------------------------------------------------------------------
    | Saturation Normalization Scale Factor
    |--------------------------------------------------------------------------
    | RiskScore = 100 * (1 - exp(-WeightedIncidentScore / ScaleFactor))
    | Produces a bounded 0-100% relative operational risk intensity index
    | (NOT a probability of an accident).
    |
    | Calibration preview with ScaleFactor = 5.0 (brand-new incidents):
    |   W = 0.0 ->   0.0% (No Incidents)
    |   W = 1.0 ->  18.1% (Low)
    |   W = 2.0 ->  33.0% (Moderate)
    |   W = 3.0 ->  45.1% (Moderate-High)
    |   W = 5.0 ->  63.2% (Moderate-High)
    |   W = 7.0 ->  75.3% (High)
    |   W = 10.0 -> 86.5% (High)
    |   W = 20.0 -> 98.2% (High)
    */
    'scale_factor' => (float) env('HEATMAP_SCALE_FACTOR', 5.0),

    /*
    |--------------------------------------------------------------------------
    | Priority Escalation (Optional Minimum Risk Floor - Disabled by Default)
    |--------------------------------------------------------------------------
    | By default, hotspot risk scores, levels, and map colors are driven
    | strictly by the time-decayed Weighted Incident Score (so a single
    | High-priority incident is NOT forced to Red/High Risk).
    | Set HEATMAP_PRIORITY_ESCALATION_ENABLED=true only if you want recent
    | High/Critical priority incidents to enforce a minimum risk floor.
    */
    'priority_escalation' => [
        'enabled' => (bool) env('HEATMAP_PRIORITY_ESCALATION_ENABLED', false),
        'recency_days' => (float) env('HEATMAP_PRIORITY_RECENCY_DAYS', 180.0),
        'floors' => [
            'critical' => (float) env('HEATMAP_PRIORITY_FLOOR_CRITICAL', 75.0),
            'high' => (float) env('HEATMAP_PRIORITY_FLOOR_HIGH', 71.0),
            'moderate_high' => (float) env('HEATMAP_PRIORITY_FLOOR_MODERATE_HIGH', 41.0),
            'moderate' => (float) env('HEATMAP_PRIORITY_FLOOR_MODERATE', 0.0),
            'low' => (float) env('HEATMAP_PRIORITY_FLOOR_LOW', 0.0),
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Percentage-Based Risk Classification Thresholds (0-100%)
    |--------------------------------------------------------------------------
    | Default operational baseline (Rolling 12 Months, All Emergency Types):
    | - 0%              -> No Incidents  (#22C55E Green)
    | - > 0% to 20%     -> Low           (#3B82F6 Blue)
    | - > 20% to 40%    -> Moderate      (#FACC15 Yellow)
    | - > 40% to 70%    -> Moderate-High (#F97316 Orange)
    | - > 70% to 100%   -> High          (#EF4444 Red)
    */
    'thresholds' => [
        'low_max' => (float) env('HEATMAP_THRESHOLD_LOW_MAX', 20.0),
        'moderate_max' => (float) env('HEATMAP_THRESHOLD_MODERATE_MAX', 40.0),
        'moderate_high_max' => (float) env('HEATMAP_THRESHOLD_MODERATE_HIGH_MAX', 70.0),
        'high_max' => 100.0,
    ],

    /*
    |--------------------------------------------------------------------------
    | Adaptive Filter Profiles (Dynamic Thresholds & Saturation Scale)
    |--------------------------------------------------------------------------
    | Risk scale and percentage band cutoffs dynamically adapt to the active
    | assessment period (Weekly, Monthly, Yearly, Rolling 12M, All Time),
    | single-emergency-type filtering, and live hotspot score distribution.
    */
    'adaptive_profiles' => [
        'enable_dataset_adaptation' => (bool) env('HEATMAP_ENABLE_DATASET_ADAPTATION', true),
        'min_hotspots_for_dataset_adaptation' => (int) env('HEATMAP_MIN_HOTSPOTS_ADAPTATION', 2),
        'dataset_blend_weight' => (float) env('HEATMAP_DATASET_BLEND_WEIGHT', 0.40),
        'single_type_scale_multiplier' => (float) env('HEATMAP_SINGLE_TYPE_SCALE_MULTIPLIER', 0.65),
        'single_type_threshold_multiplier' => (float) env('HEATMAP_SINGLE_TYPE_THRESHOLD_MULTIPLIER', 0.85),
        'periods' => [
            'weekly' => [
                'scale_factor' => 3.0,
                'thresholds' => ['low_max' => 30.0, 'moderate_max' => 50.0, 'moderate_high_max' => 65.0, 'high_max' => 100.0],
            ],
            'monthly' => [
                'scale_factor' => 3.8,
                'thresholds' => ['low_max' => 25.0, 'moderate_max' => 45.0, 'moderate_high_max' => 68.0, 'high_max' => 100.0],
            ],
            'yearly' => [
                'scale_factor' => 4.6,
                'thresholds' => ['low_max' => 21.0, 'moderate_max' => 42.0, 'moderate_high_max' => 70.0, 'high_max' => 100.0],
            ],
            'rolling_12m' => [
                'scale_factor' => 5.0,
                'thresholds' => ['low_max' => 20.0, 'moderate_max' => 40.0, 'moderate_high_max' => 70.0, 'high_max' => 100.0],
            ],
            'all' => [
                'scale_factor' => 6.5,
                'thresholds' => ['low_max' => 18.0, 'moderate_max' => 38.0, 'moderate_high_max' => 72.0, 'high_max' => 100.0],
            ],
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Risk Level Color Mapping (Preserved MDRRMO Palette)
    |--------------------------------------------------------------------------
    */
    'colors' => [
        'no_incidents' => '#22C55E',
        'low' => '#3B82F6',
        'moderate' => '#FACC15',
        'moderate_high' => '#F97316',
        'high' => '#EF4444',
    ],

    /*
    |--------------------------------------------------------------------------
    | Spatial Clustering Parameters (Preserved 20m / 30% Overlap Rule)
    |--------------------------------------------------------------------------
    */
    'clustering' => [
        'radius_meters' => (float) env('HEATMAP_CLUSTER_RADIUS_METERS', 20.0),
        'min_overlap_ratio' => (float) env('HEATMAP_CLUSTER_MIN_OVERLAP_RATIO', 0.30),
    ],
];
