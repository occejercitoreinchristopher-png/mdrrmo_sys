<?php

namespace App\Services;

use App\Models\Incident;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;

class DynamicHeatmapRiskService
{
    /**
     * Default fallback calibration constants (overridden by config/heatmap.php).
     */
    public const DEFAULT_ROLLING_WINDOW_MONTHS = 12;
    public const DEFAULT_HALF_LIFE_DAYS = 180.0;
    public const DEFAULT_SCALE_FACTOR = 5.0;
    public const DEFAULT_PRIORITY_RECENCY_DAYS = 180.0;

    /**
     * Cache key prefix for dynamic risk snapshots.
     */
    public const CACHE_VERSION_KEY = 'mdrrmo_heatmap_dynamic_risk_version';
    public const DAILY_SNAPSHOT_KEY = 'mdrrmo_heatmap_daily_risk_snapshot';

    protected int $rollingWindowMonths;
    protected float $halfLifeDays;
    protected float $scaleFactor;
    protected bool $priorityEscalationEnabled;
    protected float $priorityRecencyDays;

    /** @var array<string, float> */
    protected array $priorityFloors;

    /** @var array<string, float> */
    protected array $thresholds;

    /** @var array<string, string> */
    protected array $colors;

    /** @var array<string, mixed> */
    protected array $adaptiveConfig;

    public function __construct(array $overrides = [])
    {
        $cfg = [];
        try {
            $cfg = config('heatmap', []);
        } catch (\Throwable $e) {
            $cfg = [];
        }

        $this->rollingWindowMonths = max(
            1,
            (int) ($overrides['rolling_window_months'] ?? ($cfg['rolling_window_months'] ?? self::DEFAULT_ROLLING_WINDOW_MONTHS))
        );

        $this->halfLifeDays = max(
            1.0,
            (float) ($overrides['half_life_days'] ?? ($cfg['half_life_days'] ?? self::DEFAULT_HALF_LIFE_DAYS))
        );

        $this->scaleFactor = max(
            0.1,
            (float) ($overrides['scale_factor'] ?? ($cfg['scale_factor'] ?? self::DEFAULT_SCALE_FACTOR))
        );

        $priorityCfg = array_merge(
            [
                'enabled' => false,
                'recency_days' => self::DEFAULT_PRIORITY_RECENCY_DAYS,
                'floors' => [
                    'critical' => 75.0,
                    'high' => 71.0,
                    'moderate_high' => 41.0,
                    'moderate' => 0.0,
                    'low' => 0.0,
                ],
            ],
            is_array($cfg['priority_escalation'] ?? null) ? $cfg['priority_escalation'] : [],
            is_array($overrides['priority_escalation'] ?? null) ? $overrides['priority_escalation'] : []
        );

        $this->priorityEscalationEnabled = (bool) ($priorityCfg['enabled'] ?? false);
        $this->priorityRecencyDays = max(0.0, (float) ($priorityCfg['recency_days'] ?? self::DEFAULT_PRIORITY_RECENCY_DAYS));
        $this->priorityFloors = array_merge(
            [
                'critical' => 75.0,
                'high' => 71.0,
                'moderate_high' => 41.0,
                'moderate' => 0.0,
                'low' => 0.0,
            ],
            is_array($priorityCfg['floors'] ?? null) ? $priorityCfg['floors'] : []
        );

        $this->thresholds = array_merge(
            [
                'low_max' => 20.0,
                'moderate_max' => 40.0,
                'moderate_high_max' => 70.0,
                'high_max' => 100.0,
            ],
            is_array($cfg['thresholds'] ?? null) ? $cfg['thresholds'] : [],
            is_array($overrides['thresholds'] ?? null) ? $overrides['thresholds'] : []
        );

        $this->colors = array_merge(
            [
                'no_incidents' => '#22C55E',
                'low' => '#3B82F6',
                'moderate' => '#FACC15',
                'moderate_high' => '#F97316',
                'high' => '#EF4444',
            ],
            is_array($cfg['colors'] ?? null) ? $cfg['colors'] : [],
            is_array($overrides['colors'] ?? null) ? $overrides['colors'] : []
        );

        $defaultAdaptive = [
            'enable_dataset_adaptation' => true,
            'min_hotspots_for_dataset_adaptation' => 2,
            'dataset_blend_weight' => 0.40,
            'single_type_scale_multiplier' => 0.65,
            'single_type_threshold_multiplier' => 0.85,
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
        ];

        $this->adaptiveConfig = array_replace_recursive(
            $defaultAdaptive,
            is_array($cfg['adaptive_profiles'] ?? null) ? $cfg['adaptive_profiles'] : [],
            is_array($overrides['adaptive_profiles'] ?? null) ? $overrides['adaptive_profiles'] : []
        );
    }

    /**
     * Compute a linear-interpolated percentile from a sorted numeric array.
     *
     * @param array<int, float> $sortedValues
     */
    protected function calculatePercentile(array $sortedValues, float $percentile): float
    {
        $count = count($sortedValues);
        if ($count === 0) {
            return 0.0;
        }
        if ($count === 1) {
            return (float) $sortedValues[0];
        }

        $p = max(0.0, min(1.0, $percentile));
        $index = $p * ($count - 1);
        $lower = (int) floor($index);
        $upper = (int) ceil($index);

        if ($lower === $upper) {
            return (float) $sortedValues[$lower];
        }

        $weight = $index - $lower;

        return ((float) $sortedValues[$lower] * (1.0 - $weight)) + ((float) $sortedValues[$upper] * $weight);
    }

    /**
     * Resolve dynamic, filter- and resolved-incident-adaptive scale factor, percentage thresholds,
     * and aligned priority floors for the active map context.
     *
     * @param array<int, int|string> $selectedYears
     * @param array<int, int|string> $selectedMonths
     * @param array<int, float> $datasetBaseScores Positive base risk scores (0-100) from current map clusters (optional fallback)
     * @param string|null $specificTypeName
     * @param array<int, float> $datasetWeightedScores Positive time-decayed weighted scores from filtered resolved clusters
     * @param int $filteredResolvedCount Total filtered resolved incidents across active clusters
     */
    public function resolveAdaptiveProfile(
        string $period = 'rolling_12m',
        bool $isSpecificSingleType = false,
        array $selectedYears = [],
        array $selectedMonths = [],
        array $datasetBaseScores = [],
        ?string $specificTypeName = null,
        array $datasetWeightedScores = [],
        int $filteredResolvedCount = 0
    ): array {
        $normalizedPeriod = strtolower(trim($period));
        if (!in_array($normalizedPeriod, ['rolling_12m', 'all', 'weekly', 'monthly', 'yearly'], true)) {
            $normalizedPeriod = 'rolling_12m';
        }

        // Determine effective temporal profile key when explicit historical year(s)/month(s) are chosen
        $profileKey = $normalizedPeriod;
        if (!empty($selectedMonths) && count($selectedMonths) <= 2 && count($selectedYears) <= 1) {
            $profileKey = 'monthly';
        } elseif (!empty($selectedYears) && count($selectedYears) === 1 && empty($selectedMonths)) {
            $profileKey = 'yearly';
        } elseif (!empty($selectedYears) && count($selectedYears) > 1) {
            $profileKey = 'all';
        }

        $periodProfiles = $this->adaptiveConfig['periods'] ?? [];
        $baseProfile = $periodProfiles[$profileKey] ?? [
            'scale_factor' => $this->scaleFactor,
            'thresholds' => $this->thresholds,
        ];

        $scaleFactor = max(0.5, (float) ($baseProfile['scale_factor'] ?? $this->scaleFactor));
        $baseThresholds = array_merge(
            $this->thresholds,
            is_array($baseProfile['thresholds'] ?? null) ? $baseProfile['thresholds'] : []
        );

        $lowMax = (float) $baseThresholds['low_max'];
        $modMax = (float) $baseThresholds['moderate_max'];
        $modHighMax = (float) $baseThresholds['moderate_high_max'];

        // Adapt scale & cutoffs when narrowed to a single specific emergency type
        if ($isSpecificSingleType) {
            $scaleMult = max(0.35, min(1.0, (float) ($this->adaptiveConfig['single_type_scale_multiplier'] ?? 0.65)));
            $threshMult = max(0.5, min(1.0, (float) ($this->adaptiveConfig['single_type_threshold_multiplier'] ?? 0.85)));

            $scaleFactor = round(max(1.8, $scaleFactor * $scaleMult), 2);
            $lowMax = round(max(10.0, $lowMax * $threshMult));
            $modMax = round(max($lowMax + 12.0, $modMax * $threshMult));
            $modHighMax = round(max($modMax + 15.0, $modHighMax * $threshMult));
        }

        $enableDatasetAdaptation = (bool) ($this->adaptiveConfig['enable_dataset_adaptation'] ?? true);
        $minHotspots = max(2, (int) ($this->adaptiveConfig['min_hotspots_for_dataset_adaptation'] ?? 2));
        $maxBlend = max(0.0, min(0.6, (float) ($this->adaptiveConfig['dataset_blend_weight'] ?? 0.40)));

        $positiveWeights = array_values(array_filter(
            array_map('floatval', $datasetWeightedScores),
            fn (float $w) => $w > 0.0
        ));
        sort($positiveWeights);

        $isDataAdapted = false;

        // 1. Dynamically adapt saturation ScaleFactor to the actual filtered resolved incident weighted scores
        if ($enableDatasetAdaptation && count($positiveWeights) >= $minHotspots) {
            $p75W = $this->calculatePercentile($positiveWeights, 0.75);
            $empiricalScale = max($scaleFactor * 0.75, min($scaleFactor * 3.0, $p75W / 1.10));
            $scaleAlpha = min(0.45, 0.15 * count($positiveWeights));
            $scaleFactor = round(((1.0 - $scaleAlpha) * $scaleFactor) + ($scaleAlpha * $empiricalScale), 2);
            $isDataAdapted = true;
        }

        // 2. Build live positive scores from adapted scaleFactor (or fallback to provided datasetBaseScores)
        $positiveScores = [];
        if (!empty($positiveWeights)) {
            foreach ($positiveWeights as $w) {
                $positiveScores[] = max(0.0, min(100.0, 100.0 * (1.0 - exp(-($w / $scaleFactor)))));
            }
        } else {
            $positiveScores = array_values(array_filter(
                array_map('floatval', $datasetBaseScores),
                fn (float $s) => $s > 0.0
            ));
        }
        sort($positiveScores);

        // 3. Dynamically adapt percentage cutoffs to the live filtered resolved-incident score distribution
        //    while guaranteeing that a single newly recorded incident (W = 1.0) stays cleanly in the Low tier.
        $singleIncidentScore = 100.0 * (1.0 - exp(-(1.0 / $scaleFactor)));
        $minSafeLowMax = min(35.0, max(10.0, ceil($singleIncidentScore)));

        if ($enableDatasetAdaptation && count($positiveScores) >= $minHotspots && $maxBlend > 0.0) {
            $blend = min($maxBlend, 0.15 * count($positiveScores));
            $p25 = $this->calculatePercentile($positiveScores, 0.25);
            $p50 = $this->calculatePercentile($positiveScores, 0.50);
            $p75 = $this->calculatePercentile($positiveScores, 0.75);

            $blendedLow = ((1.0 - $blend) * $lowMax) + ($blend * $p25);
            $blendedMod = ((1.0 - $blend) * $modMax) + ($blend * $p50);
            $blendedModHigh = ((1.0 - $blend) * $modHighMax) + ($blend * $p75);

            $lowMax = round(max($minSafeLowMax, min(35.0, $blendedLow)));
            $modMax = round(max($lowMax + 12.0, min(60.0, $blendedMod)));
            $modHighMax = round(max($modMax + 15.0, min(85.0, $blendedModHigh)));
            $isDataAdapted = true;
        } else {
            $lowMax = round(max($minSafeLowMax, $lowMax));
            $modMax = round(max($lowMax + 12.0, $modMax));
            $modHighMax = round(max($modMax + 15.0, $modHighMax));
        }

        $thresholds = [
            'low_max' => (float) $lowMax,
            'moderate_max' => (float) $modMax,
            'moderate_high_max' => (float) $modHighMax,
            'high_max' => 100.0,
        ];

        // Align priority minimum floors cleanly to active dynamic percentage bands
        $adaptiveFloors = [
            'critical' => min(98.0, round($modHighMax + 5.0, 1)),
            'high' => min(95.0, round($modHighMax + 1.0, 1)),
            'moderate_high' => min($modHighMax - 1.0, round($modMax + 1.0, 1)),
            'moderate' => 0.0,
            'low' => 0.0,
        ];

        $periodLabel = match ($profileKey) {
            'weekly' => 'Weekly',
            'monthly' => 'Monthly',
            'yearly' => 'Yearly',
            'all' => 'All Time',
            default => "Rolling {$this->rollingWindowMonths}M",
        };
        $scopeLabel = $isSpecificSingleType
            ? ($specificTypeName ? $specificTypeName : 'Single Type')
            : 'All Types';

        return [
            'period_key' => $profileKey,
            'is_specific_single_type' => $isSpecificSingleType,
            'is_data_adapted' => $isDataAdapted,
            'dataset_sample_size' => count($positiveScores),
            'filtered_resolved_count' => $filteredResolvedCount,
            'scale_factor' => $scaleFactor,
            'half_life_days' => $this->halfLifeDays,
            'thresholds' => $thresholds,
            'priority_floors' => $adaptiveFloors,
            'profile_label' => "{$periodLabel} • {$scopeLabel}",
        ];
    }

    /**
     * Create a new service instance configured with an active adaptive profile.
     */
    public function withAdaptiveProfile(array $profile): self
    {
        return new self([
            'rolling_window_months' => $this->rollingWindowMonths,
            'half_life_days' => $this->halfLifeDays,
            'scale_factor' => (float) ($profile['scale_factor'] ?? $this->scaleFactor),
            'priority_escalation' => [
                'enabled' => $this->priorityEscalationEnabled,
                'recency_days' => $this->priorityRecencyDays,
                'floors' => is_array($profile['priority_floors'] ?? null)
                    ? $profile['priority_floors']
                    : $this->priorityFloors,
            ],
            'thresholds' => is_array($profile['thresholds'] ?? null)
                ? $profile['thresholds']
                : $this->thresholds,
            'colors' => $this->colors,
            'adaptive_profiles' => $this->adaptiveConfig,
        ]);
    }

    /**
     * Build a structured dynamic legend payload for the frontend map legend & filter dropdown.
     *
     * @param array<string, int> $tierCounts
     * @param array<string, float> $tierAvgScores
     */
    public function buildLegendPayload(
        array $profile,
        array $tierCounts = [],
        int $zeroIncidentBarangaysCount = 0,
        array $tierAvgScores = []
    ): array {
        $t = $profile['thresholds'] ?? $this->thresholds;
        $lowMax = (int) round((float) ($t['low_max'] ?? 20));
        $modMax = (int) round((float) ($t['moderate_max'] ?? 40));
        $modHighMax = (int) round((float) ($t['moderate_high_max'] ?? 70));

        $counts = [
            'high' => (int) ($tierCounts['high'] ?? 0),
            'moderate_high' => (int) ($tierCounts['moderate_high'] ?? 0),
            'moderate' => (int) ($tierCounts['moderate'] ?? 0),
            'low' => (int) ($tierCounts['low'] ?? 0),
            'no_incidents' => (int) ($tierCounts['no_incidents'] ?? 0),
            'zero_incident_barangays' => $zeroIncidentBarangaysCount,
            'total_hotspots' => (int) ($tierCounts['total_hotspots'] ?? 0),
        ];

        $avgScores = [
            'high' => round((float) ($tierAvgScores['high'] ?? 0.0), 1),
            'moderate_high' => round((float) ($tierAvgScores['moderate_high'] ?? 0.0), 1),
            'moderate' => round((float) ($tierAvgScores['moderate'] ?? 0.0), 1),
            'low' => round((float) ($tierAvgScores['low'] ?? 0.0), 1),
            'no_incidents' => 0.0,
        ];

        $fmtPct = static function (float $val): string {
            if ($val <= 0.0) {
                return '0%';
            }
            return fmod($val, 1.0) == 0.0 ? ((int) $val . '%') : (number_format($val, 1) . '%');
        };

        return [
            'profile_label' => (string) ($profile['profile_label'] ?? "Rolling {$this->rollingWindowMonths}M • All Types"),
            'period_key' => (string) ($profile['period_key'] ?? 'rolling_12m'),
            'is_specific_single_type' => (bool) ($profile['is_specific_single_type'] ?? false),
            'is_data_adapted' => (bool) ($profile['is_data_adapted'] ?? false),
            'dataset_sample_size' => (int) ($profile['dataset_sample_size'] ?? 0),
            'filtered_resolved_count' => (int) ($profile['filtered_resolved_count'] ?? 0),
            'scale_factor' => (float) ($profile['scale_factor'] ?? $this->scaleFactor),
            'half_life_days' => (float) ($profile['half_life_days'] ?? $this->halfLifeDays),
            'thresholds' => [
                'low_max' => $lowMax,
                'moderate_max' => $modMax,
                'moderate_high_max' => $modHighMax,
                'high_max' => 100,
            ],
            'tier_counts' => $counts,
            'tier_avg_scores' => $avgScores,
            'tiers' => [
                [
                    'key' => 'high',
                    'label' => 'High',
                    'range_label' => $fmtPct($avgScores['high']),
                    'threshold_label' => "{$modHighMax}%+",
                    'avg_score_percent' => $avgScores['high'],
                    'color' => $this->colors['high'],
                    'count' => $counts['high'],
                ],
                [
                    'key' => 'moderate_high',
                    'label' => 'Moderate-High',
                    'range_label' => $fmtPct($avgScores['moderate_high']),
                    'threshold_label' => "{$modMax}%+",
                    'avg_score_percent' => $avgScores['moderate_high'],
                    'color' => $this->colors['moderate_high'],
                    'count' => $counts['moderate_high'],
                ],
                [
                    'key' => 'moderate',
                    'label' => 'Moderate',
                    'range_label' => $fmtPct($avgScores['moderate']),
                    'threshold_label' => "{$lowMax}%+",
                    'avg_score_percent' => $avgScores['moderate'],
                    'color' => $this->colors['moderate'],
                    'count' => $counts['moderate'],
                ],
                [
                    'key' => 'low',
                    'label' => 'Low',
                    'range_label' => $fmtPct($avgScores['low']),
                    'threshold_label' => "1% – {$lowMax}%",
                    'avg_score_percent' => $avgScores['low'],
                    'color' => $this->colors['low'],
                    'count' => $counts['low'],
                ],
                [
                    'key' => 'no_incidents',
                    'label' => 'No Incidents',
                    'range_label' => '0%',
                    'threshold_label' => '0%',
                    'avg_score_percent' => 0.0,
                    'color' => $this->colors['no_incidents'],
                    'count' => $counts['zero_incident_barangays'],
                ],
            ],
        ];
    }

    /**
     * Expose active risk model configuration for UI legend, tooltips, and diagnostics.
     */
    public function getPublicConfig(): array
    {
        return [
            'rolling_window_months' => $this->rollingWindowMonths,
            'half_life_days' => $this->halfLifeDays,
            'scale_factor' => $this->scaleFactor,
            'priority_escalation' => [
                'enabled' => $this->priorityEscalationEnabled,
                'recency_days' => $this->priorityRecencyDays,
                'floors' => $this->priorityFloors,
            ],
            'thresholds' => $this->thresholds,
            'colors' => $this->colors,
        ];
    }

    /**
     * Invalidate cached heatmap risk calculations whenever incident records change
     * or when the daily scheduler runs.
     */
    public static function invalidateCache(): void
    {
        try {
            Cache::put(self::CACHE_VERSION_KEY, Carbon::now()->format('YmdHisu'), now()->addDays(7));
            Cache::forget(self::DAILY_SNAPSHOT_KEY);
        } catch (\Throwable $e) {
            // Safely ignore transient cache driver issues
        }
    }

    /**
     * Current cache version key (includes today's date so time-decay refreshes automatically every day).
     */
    public static function getCacheVersion(): string
    {
        $today = Carbon::now()->format('Y-m-d');
        try {
            $ver = Cache::get(self::CACHE_VERSION_KEY, 'v1');
            return "{$today}_{$ver}";
        } catch (\Throwable $e) {
            return "{$today}_v1";
        }
    }

    /**
     * Resolve the complete operational/historical assessment window and reference date.
     *
     * Rules:
     * - Default operational risk mode: `rolling_12m` (most recent 12 months through current date).
     * - Historical mode: `all` (All Time, unbounded start, decayed relative to current date).
     * - Preset modes: `weekly` (7d), `monthly` (30d), `yearly` (current calendar year).
     * - Explicit year(s) / month(s): completed historical year/month uses its final date as reference
     *   and does NOT clip against the rolling 12-month window.
     */
    public function resolveAssessmentWindow(
        string $period = 'rolling_12m',
        array $selectedYears = [],
        array $selectedMonths = [],
        ?Carbon $now = null
    ): array {
        $current = ($now ? $now->copy() : Carbon::now());
        $normalizedPeriod = strtolower(trim($period));
        if (!in_array($normalizedPeriod, ['rolling_12m', 'all', 'weekly', 'monthly', 'yearly'], true)) {
            $normalizedPeriod = 'rolling_12m';
        }

        $years = array_values(array_filter(array_map('intval', $selectedYears), fn ($y) => $y >= 2000 && $y <= 2100));
        $months = array_values(array_filter(array_map('intval', $selectedMonths), fn ($m) => $m >= 1 && $m <= 12));

        $referenceDate = $this->resolveReferenceDate($normalizedPeriod, $years, $months, $current);

        // When explicit historical years or months are selected, evaluate the selected historical slice
        if (!empty($years) || !empty($months)) {
            $parts = [];
            if (!empty($years)) {
                sort($years);
                $parts[] = count($years) === 1 ? "Year {$years[0]}" : ('Years ' . implode(', ', $years));
            }
            if (!empty($months)) {
                sort($months);
                $monthNames = array_map(
                    fn ($m) => Carbon::create(2000, $m, 1)->format('M'),
                    $months
                );
                $parts[] = implode(', ', $monthNames);
            }

            return [
                'period' => $normalizedPeriod,
                'window_start' => null,
                'window_end' => $referenceDate,
                'reference_date' => $referenceDate,
                'label' => implode(' • ', $parts),
                'is_rolling_baseline' => false,
                'is_historical_mode' => true,
            ];
        }

        if ($normalizedPeriod === 'rolling_12m') {
            $windowStart = $current->copy()->subMonths($this->rollingWindowMonths)->startOfDay();
            $label = sprintf(
                'Rolling %d Months (%s – %s)',
                $this->rollingWindowMonths,
                $windowStart->format('M Y'),
                $current->format('M Y')
            );

            return [
                'period' => 'rolling_12m',
                'window_start' => $windowStart,
                'window_end' => $current,
                'reference_date' => $current,
                'label' => $label,
                'is_rolling_baseline' => true,
                'is_historical_mode' => false,
            ];
        }

        if ($normalizedPeriod === 'weekly') {
            $windowStart = $current->copy()->subDays(7)->startOfDay();
            return [
                'period' => 'weekly',
                'window_start' => $windowStart,
                'window_end' => $current,
                'reference_date' => $current,
                'label' => 'Last 7 Days (Weekly)',
                'is_rolling_baseline' => false,
                'is_historical_mode' => false,
            ];
        }

        if ($normalizedPeriod === 'monthly') {
            $windowStart = $current->copy()->subDays(30)->startOfDay();
            return [
                'period' => 'monthly',
                'window_start' => $windowStart,
                'window_end' => $current,
                'reference_date' => $current,
                'label' => 'Last 30 Days (Monthly)',
                'is_rolling_baseline' => false,
                'is_historical_mode' => false,
            ];
        }

        if ($normalizedPeriod === 'yearly') {
            $windowStart = $current->copy()->startOfYear();
            return [
                'period' => 'yearly',
                'window_start' => $windowStart,
                'window_end' => $current,
                'reference_date' => $current,
                'label' => "Current Year ({$current->year})",
                'is_rolling_baseline' => false,
                'is_historical_mode' => false,
            ];
        }

        // 'all' -> Separate Historical Analysis Mode
        return [
            'period' => 'all',
            'window_start' => null,
            'window_end' => $current,
            'reference_date' => $current,
            'label' => 'All Time (Historical)',
            'is_rolling_baseline' => false,
            'is_historical_mode' => true,
        ];
    }

    /**
     * Determine the appropriate reference date based on active date/period filters.
     *
     * Rules:
     * - Rolling 12 Months / All Time / Weekly / Monthly / Current Year -> Current date
     * - Completed Historical Year (e.g. 2025) -> December 31 of that year
     * - Completed Historical Month -> Final day of that month
     */
    public function resolveReferenceDate(
        string $period = 'rolling_12m',
        array $selectedYears = [],
        array $selectedMonths = [],
        ?Carbon $now = null
    ): Carbon {
        $current = ($now ? $now->copy() : Carbon::now());

        $years = array_values(array_filter(array_map('intval', $selectedYears), fn ($y) => $y >= 2000 && $y <= 2100));
        $months = array_values(array_filter(array_map('intval', $selectedMonths), fn ($m) => $m >= 1 && $m <= 12));

        // 1. Specific historical year + specific month(s)
        if (!empty($years) && !empty($months)) {
            $targetYear = max($years);
            $targetMonth = max($months);
            $endOfMonth = Carbon::create($targetYear, $targetMonth, 1, 23, 59, 59, $current->getTimezone())->endOfMonth();

            if ($endOfMonth->lt($current)) {
                return $endOfMonth;
            }

            return $current;
        }

        // 2. Specific historical year(s) without specific month filter
        if (!empty($years)) {
            $targetYear = max($years);
            $endOfYear = Carbon::create($targetYear, 12, 31, 23, 59, 59, $current->getTimezone());

            if ($targetYear < (int) $current->year) {
                return $endOfYear;
            }

            return $current;
        }

        // 3. Specific month(s) without specific year (interpreted in current year)
        if (!empty($months)) {
            $targetMonth = max($months);
            $endOfMonth = Carbon::create((int) $current->year, $targetMonth, 1, 23, 59, 59, $current->getTimezone())->endOfMonth();

            if ($endOfMonth->lt($current)) {
                return $endOfMonth;
            }

            return $current;
        }

        // 4. Rolling 12M, All Time, Weekly, Monthly, or Yearly (ongoing) -> current date
        return $current;
    }

    /**
     * Validate whether coordinates lie within valid geographic bounds and are not (0, 0).
     */
    public function hasValidCoordinates($latitude, $longitude): bool
    {
        if ($latitude === null || $longitude === null || !is_numeric($latitude) || !is_numeric($longitude)) {
            return false;
        }

        $lat = (float) $latitude;
        $lng = (float) $longitude;

        if ($lat < -90.0 || $lat > 90.0 || $lng < -180.0 || $lng > 180.0) {
            return false;
        }

        if (abs($lat) < 0.000001 && abs($lng) < 0.000001) {
            return false;
        }

        return true;
    }

    /**
     * Determine whether an incident record qualifies to contribute to dynamic risk scoring.
     *
     * Only qualifying Resolved incidents with valid GPS, valid emergency type,
     * valid recorded date, and non-prank status contribute.
     * Cancelled, rejected, pending, unverified, and prank incidents are excluded.
     */
    public function isQualifyingIncident(array $inc): bool
    {
        if (!empty($inc['is_manual_pin'])) {
            return false;
        }

        if (!empty($inc['is_prank'])) {
            return false;
        }

        $status = strtolower(trim((string) ($inc['status'] ?? ($inc['incident_status'] ?? ''))));
        if ($status !== 'resolved') {
            return false;
        }

        if (!$this->hasValidCoordinates($inc['latitude'] ?? null, $inc['longitude'] ?? null)) {
            return false;
        }

        $typeName = trim((string) ($inc['incident_type'] ?? ''));
        $typeId = $inc['incident_type_id'] ?? null;
        if ($typeName === '' && empty($typeId)) {
            return false;
        }

        if ($this->extractIncidentDate($inc) === null) {
            return false;
        }

        return true;
    }

    /**
     * Extract the authoritative recorded timestamp for an incident.
     */
    public function extractIncidentDate(array $inc): ?Carbon
    {
        $raw = $inc['recorded_at'] ?? $inc['created_at'] ?? $inc['reported_at_iso'] ?? $inc['reported_at'] ?? null;
        if (empty($raw)) {
            return null;
        }

        try {
            return $raw instanceof Carbon ? $raw->copy() : Carbon::parse($raw);
        } catch (\Throwable $e) {
            return null;
        }
    }

    /**
     * Calculate incident age in days relative to the reference date (clamped >= 0).
     */
    public function calculateAgeInDays(Carbon $incidentDate, Carbon $referenceDate): float
    {
        $secondsElapsed = $incidentDate->diffInSeconds($referenceDate, false);
        if ($secondsElapsed <= 0) {
            return 0.0;
        }

        return max(0.0, $secondsElapsed / 86400.0);
    }

    /**
     * Exponential half-life time-decay weight:
     *   Weight_i = 2^(-Age_i / HalfLife)
     *
     * - Newly recorded incident (Age = 0d) -> 1.00
     * - After 1 HalfLife (e.g. 180d)       -> 0.50
     * - After 2 HalfLives (e.g. 360d)      -> 0.25
     */
    public function calculateIncidentWeight(Carbon $incidentDate, Carbon $referenceDate): float
    {
        $ageDays = $this->calculateAgeInDays($incidentDate, $referenceDate);

        return pow(2.0, -($ageDays / $this->halfLifeDays));
    }

    /**
     * Saturation-based percentage normalization (0-100% relative operational risk index):
     *   RiskScore = 100 * (1 - exp(-WeightedIncidentScore / ScaleFactor))
     *
     * Bounded strictly within [0.0, 100.0] with full floating-point precision preserved internally.
     */
    public function normalizeWeightedScore(float $weightedScore): float
    {
        if ($weightedScore <= 0.0) {
            return 0.0;
        }

        $score = 100.0 * (1.0 - exp(-($weightedScore / $this->scaleFactor)));

        return max(0.0, min(100.0, $score));
    }

    /**
     * Normalize raw priority strings into canonical key, display label, and rank (0..4).
     */
    public function normalizePriority(?string $rawPriority): array
    {
        $p = strtolower(trim((string) $rawPriority));
        if ($p === '') {
            return ['key' => 'none', 'label' => 'None', 'rank' => 0];
        }

        // Moderate-High check MUST come before High and Moderate checks
        if (str_contains($p, 'mod-high') || str_contains($p, 'moderate-high') || str_contains($p, 'moderate high')) {
            return ['key' => 'moderate_high', 'label' => 'Moderate-High', 'rank' => 3];
        }

        if (str_contains($p, 'critical')) {
            return ['key' => 'critical', 'label' => 'Critical', 'rank' => 4];
        }

        if (str_contains($p, 'high')) {
            return ['key' => 'high', 'label' => 'High', 'rank' => 4];
        }

        if (str_contains($p, 'mod') || str_contains($p, 'medium')) {
            return ['key' => 'moderate', 'label' => 'Moderate', 'rank' => 2];
        }

        if (str_contains($p, 'low')) {
            return ['key' => 'low', 'label' => 'Low', 'rank' => 1];
        }

        return ['key' => 'moderate', 'label' => ucfirst($p), 'rank' => 2];
    }

    /**
     * Evaluate non-stacking Priority Escalation Minimum Risk Floor for a cluster.
     *
     * Rules:
     * - Mathematically separate from exponential time-decay weighting.
     * - Only qualifying incidents within the configurable recency window trigger a floor.
     * - Multiple High-priority incidents NEVER stack: the single highest applicable floor is used.
     * - Removing/cancelling/rejecting the responsible incident immediately removes the floor.
     *
     * @param array<int, array{incident: array, date: Carbon}> $qualifyingEntries
     */
    public function evaluatePriorityEscalation(array $qualifyingEntries, Carbon $referenceDate): array
    {
        $highestPriorityRank = 0;
        $highestPriorityKey = 'none';
        $highestPriorityLabel = 'None';

        $activeFloorRank = 0;
        $activeFloorPercent = 0.0;
        $activeFloorLabel = 'None';

        foreach ($qualifyingEntries as $entry) {
            $inc = $entry['incident'];
            /** @var Carbon $incDate */
            $incDate = $entry['date'];

            $norm = $this->normalizePriority($inc['priority'] ?? null);
            if ($norm['rank'] > $highestPriorityRank) {
                $highestPriorityRank = $norm['rank'];
                $highestPriorityKey = $norm['key'];
                $highestPriorityLabel = $norm['label'];
            }

            if (!$this->priorityEscalationEnabled) {
                continue;
            }

            $ageDays = $this->calculateAgeInDays($incDate, $referenceDate);
            if ($ageDays > $this->priorityRecencyDays) {
                continue;
            }

            $floor = (float) ($this->priorityFloors[$norm['key']] ?? 0.0);
            $floor = max(0.0, min(100.0, $floor));

            if ($floor > $activeFloorPercent) {
                $activeFloorPercent = $floor;
                $activeFloorRank = $norm['rank'];
                $activeFloorLabel = $norm['label'];
            }
        }

        return [
            'highest_priority' => $highestPriorityLabel,
            'highest_priority_key' => $highestPriorityKey,
            'highest_priority_rank' => $highestPriorityRank,
            'priority_rank' => $activeFloorRank,
            'priority_floor_percent' => $activeFloorPercent,
            'priority_floor_source' => $activeFloorPercent > 0.0 ? $activeFloorLabel : null,
        ];
    }

    /**
     * Classify an unrounded percentage risk score (0-100%) into canonical rank (0..4).
     *
     * Thresholds (configurable via config/heatmap.php):
     * - 0%            -> 0 (No Incidents)
     * - > 0% to 20%   -> 1 (Low)
     * - > 20% to 40%  -> 2 (Moderate)
     * - > 40% to 70%  -> 3 (Moderate-High)
     * - > 70% to 100% -> 4 (High)
     */
    public function classifyRiskPercentage(float $rawRiskScorePercent): int
    {
        if ($rawRiskScorePercent <= 0.0) {
            return 0;
        }

        if ($rawRiskScorePercent <= $this->thresholds['low_max']) {
            return 1;
        }

        if ($rawRiskScorePercent <= $this->thresholds['moderate_max']) {
            return 2;
        }

        if ($rawRiskScorePercent <= $this->thresholds['moderate_high_max']) {
            return 3;
        }

        return 4;
    }

    /**
     * Round the final percentage score cleanly for UI display while keeping it
     * strictly consistent with its classified percentage threshold band.
     */
    public function formatDisplayPercentage(float $rawRiskScorePercent, int $effectiveRank): float
    {
        if ($rawRiskScorePercent <= 0.0 || $effectiveRank === 0) {
            return 0.0;
        }

        $rounded = round(max(0.0, min(100.0, $rawRiskScorePercent)), 1);

        if ($effectiveRank === 1 && $rounded <= 0.0) {
            return 0.1;
        }
        if ($effectiveRank === 2 && $rounded <= $this->thresholds['low_max']) {
            return round($this->thresholds['low_max'] + 0.1, 1);
        }
        if ($effectiveRank === 3 && $rounded <= $this->thresholds['moderate_max']) {
            return round($this->thresholds['moderate_max'] + 0.1, 1);
        }
        if ($effectiveRank === 4 && $rounded <= $this->thresholds['moderate_high_max']) {
            return round($this->thresholds['moderate_high_max'] + 0.1, 1);
        }

        return min(100.0, $rounded);
    }

    /**
     * Evaluate complete percentage-based dynamic risk metrics for a single geographical hotspot cluster.
     *
     * Steps:
     * 1. Validate qualifying resolved incidents within [windowStart, referenceDate].
     * 2. Compute exponential time-decay weights: Weight_i = 2^(-Age_i / HalfLife).
     * 3. Sum WeightedIncidentScore = SUM(Weight_i).
     * 4. Normalize to 0-100%: BaseScore = 100 * (1 - exp(-WeightedIncidentScore / ScaleFactor)).
     * 5. Apply separate, non-stacking Priority Escalation floor:
     *    FinalScore = clamp(max(BaseScore, PriorityFloor), 0, 100).
     * 6. Classify into percentage-based risk levels using full internal precision.
     */
    public function evaluateClusterRisk(
        array $clusterIncidents,
        Carbon $referenceDate,
        ?Carbon $windowStart = null,
        ?string $assessmentPeriodLabel = null
    ): array {
        $rawResolvedCount = 0;
        $weightedTotal = 0.0;
        $qualifyingEntries = [];

        foreach ($clusterIncidents as $inc) {
            if (!$this->isQualifyingIncident($inc)) {
                continue;
            }

            $incidentDate = $this->extractIncidentDate($inc);
            if ($incidentDate === null) {
                continue;
            }

            // Skip incidents recorded after the reference date
            if ($incidentDate->gt($referenceDate)) {
                continue;
            }

            // Skip incidents older than the active assessment window (e.g., outside Rolling 12 Months)
            if ($windowStart !== null && $incidentDate->lt($windowStart)) {
                continue;
            }

            $rawResolvedCount++;
            $weightedTotal += $this->calculateIncidentWeight($incidentDate, $referenceDate);
            $qualifyingEntries[] = [
                'incident' => $inc,
                'date' => $incidentDate,
            ];
        }

        if ($rawResolvedCount === 0) {
            $baseRiskPercent = 0.0;
            $priorityFloorPercent = 0.0;
            $finalRawPercent = 0.0;
            $displayPercent = 0.0;
            $countRank = 0;
            $priorityRank = 0;
            $effectiveRank = 0;
            $priorityEscalated = false;
            $highestPriority = 'None';
            $priorityFloorSource = null;
            $roundedWeightedScore = 0.0;
        } else {
            $baseRiskPercent = $this->normalizeWeightedScore($weightedTotal);
            $countRank = $this->classifyRiskPercentage($baseRiskPercent);

            $priorityEval = $this->evaluatePriorityEscalation($qualifyingEntries, $referenceDate);
            $priorityFloorPercent = (float) $priorityEval['priority_floor_percent'];
            $priorityRank = (int) $priorityEval['priority_rank'];
            $highestPriority = (string) $priorityEval['highest_priority'];
            $priorityFloorSource = $priorityEval['priority_floor_source'];

            $finalRawPercent = max(0.0, min(100.0, max($baseRiskPercent, $priorityFloorPercent)));
            $priorityEscalated = $priorityFloorPercent > $baseRiskPercent && $priorityFloorPercent > 0.0;

            $effectiveRank = $this->classifyRiskPercentage($finalRawPercent);
            $displayPercent = $this->formatDisplayPercentage($finalRawPercent, $effectiveRank);
            $roundedWeightedScore = round($weightedTotal, 2);
        }

        $presentation = $this->mapRankToPresentation($effectiveRank);

        return array_merge($presentation, [
            'raw_resolved_count' => $rawResolvedCount,
            'actual_incident_count' => $rawResolvedCount,
            'weighted_incident_score' => $roundedWeightedScore,
            'dynamic_risk_score' => $roundedWeightedScore,
            'raw_weighted_score' => $weightedTotal,
            'base_risk_score_percent' => round($baseRiskPercent, 1),
            'raw_base_risk_score_percent' => $baseRiskPercent,
            'priority_floor_percent' => round($priorityFloorPercent, 1),
            'priority_escalated' => $priorityEscalated,
            'priority_floor_source' => $priorityFloorSource,
            'highest_priority' => $highestPriority,
            'raw_risk_score_percent' => $finalRawPercent,
            'risk_score_percent' => $displayPercent,
            'count_rank' => $countRank,
            'priority_rank' => $priorityRank,
            'effective_rank' => $effectiveRank,
            'reference_date' => $referenceDate->toIso8601String(),
            'window_start' => $windowStart?->toIso8601String(),
            'assessment_period' => $assessmentPeriodLabel ?? "Rolling {$this->rollingWindowMonths} Months",
        ]);
    }

    /**
     * Map an effective risk rank (0..4) to canonical labels, badge text, and preserved map colors.
     */
    public function mapRankToPresentation(int $effectiveRank): array
    {
        if ($effectiveRank >= 4) {
            return [
                'risk_level' => 'High',
                'level' => 'HIGH RISK',
                'classification' => 'High Risk Area',
                'color' => $this->colors['high'],
                'intensity' => 'Critical',
                'intensity_class' => 'critical',
                'badge_text' => 'High',
            ];
        }

        if ($effectiveRank === 3) {
            return [
                'risk_level' => 'Moderate-High',
                'level' => 'MODERATE-HIGH RISK',
                'classification' => 'Moderate-High Risk Area',
                'color' => $this->colors['moderate_high'],
                'intensity' => 'High',
                'intensity_class' => 'high',
                'badge_text' => 'Moderate-High',
            ];
        }

        if ($effectiveRank === 2) {
            return [
                'risk_level' => 'Moderate',
                'level' => 'MODERATE RISK',
                'classification' => 'Moderate Risk Area',
                'color' => $this->colors['moderate'],
                'intensity' => 'Moderate',
                'intensity_class' => 'moderate',
                'badge_text' => 'Moderate',
            ];
        }

        if ($effectiveRank === 1) {
            return [
                'risk_level' => 'Low',
                'level' => 'LOW RISK',
                'classification' => 'Low Risk Area',
                'color' => $this->colors['low'],
                'intensity' => 'Moderate',
                'intensity_class' => 'moderate',
                'badge_text' => 'Low',
            ];
        }

        return [
            'risk_level' => 'No Incidents',
            'level' => 'NO INCIDENTS',
            'classification' => 'No Incidents',
            'color' => $this->colors['no_incidents'],
            'intensity' => 'Moderate',
            'intensity_class' => 'moderate',
            'badge_text' => 'No Incidents',
        ];
    }

    /**
     * Daily scheduled recalculation: refreshes cached version & computes fresh rolling 12-month
     * operational baseline snapshot so time-decay and rolling window boundaries update automatically.
     */
    public function runDailyRecalculation(?Carbon $now = null): array
    {
        self::invalidateCache();

        $window = $this->resolveAssessmentWindow('rolling_12m', [], [], $now);
        /** @var Carbon $referenceDate */
        $referenceDate = $window['reference_date'];
        /** @var Carbon $windowStart */
        $windowStart = $window['window_start'];

        $qualifyingIncidents = Incident::with('incidentType')
            ->where('is_prank', false)
            ->where('incident_status', 'resolved')
            ->whereNotNull('incident_latitude')
            ->whereNotNull('incident_longitude')
            ->where('created_at', '>=', $windowStart)
            ->where('created_at', '<=', $referenceDate)
            ->get();

        $totalWeight = 0.0;
        $validCount = 0;

        foreach ($qualifyingIncidents as $inc) {
            $item = [
                'status' => $inc->incident_status,
                'is_prank' => (bool) $inc->is_prank,
                'latitude' => $inc->incident_latitude,
                'longitude' => $inc->incident_longitude,
                'incident_type_id' => $inc->incident_type_id,
                'incident_type' => $inc->incidentType?->incident_type_name ?? $inc->incidentType?->name ?? '',
                'created_at' => $inc->created_at?->toISOString(),
                'reported_at' => $inc->reported_at,
                'priority' => $inc->priority,
            ];

            if (!$this->isQualifyingIncident($item)) {
                continue;
            }

            $date = $this->extractIncidentDate($item);
            if ($date && $date->gte($windowStart) && $date->lte($referenceDate)) {
                $validCount++;
                $totalWeight += $this->calculateIncidentWeight($date, $referenceDate);
            }
        }

        $snapshot = [
            'recalculated_at' => $referenceDate->toIso8601String(),
            'assessment_period' => $window['label'],
            'window_start' => $windowStart->toIso8601String(),
            'qualifying_resolved_incidents' => $validCount,
            'aggregate_weighted_score' => round($totalWeight, 2),
            'half_life_days' => $this->halfLifeDays,
            'scale_factor' => $this->scaleFactor,
        ];

        try {
            Cache::put(self::DAILY_SNAPSHOT_KEY, $snapshot, now()->addHours(26));
        } catch (\Throwable $e) {
            // ignore cache write issue
        }

        return $snapshot;
    }
}
