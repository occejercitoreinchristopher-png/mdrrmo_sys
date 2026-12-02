<?php

namespace App\Services;

use App\Models\Incident;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;

class DynamicHeatmapRiskService
{
    /**
     * Exponential time-decay constant (~6-month half-life: ln(2) / 6 ≈ 0.1155245).
     */
    public const DECAY_CONSTANT = 0.1155;

    /**
     * Number of days per month used for age calculation: t_i = Days Elapsed / 30.
     */
    public const DAYS_PER_MONTH = 30.0;

    /**
     * Maximum recency window (in months / days) during which High or Moderate-High
     * priority incidents may escalate a cluster's risk rank.
     */
    public const PRIORITY_WINDOW_MONTHS = 6.0;
    public const PRIORITY_WINDOW_DAYS = 180.0;

    /**
     * Cache key prefix for dynamic risk snapshots.
     */
    public const CACHE_VERSION_KEY = 'mdrrmo_heatmap_dynamic_risk_version';
    public const DAILY_SNAPSHOT_KEY = 'mdrrmo_heatmap_daily_risk_snapshot';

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
     * Determine the appropriate reference date based on active date/period filters.
     *
     * Rules:
     * - All Time -> Current date
     * - Weekly / Monthly / Current-Year (ongoing) -> Current date
     * - Completed Historical Year (e.g. 2025) -> December 31 of that year
     * - Completed Historical Month -> Final day of that month
     */
    public function resolveReferenceDate(
        string $period = 'all',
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

            // If viewing a completed historical month, use its final date; otherwise use current date
            if ($endOfMonth->lt($current)) {
                return $endOfMonth;
            }

            return $current;
        }

        // 2. Specific historical year(s) without specific month filter
        if (!empty($years)) {
            $targetYear = max($years);
            $endOfYear = Carbon::create($targetYear, 12, 31, 23, 59, 59, $current->getTimezone());

            // Completed historical year (e.g., 2025 when current year is 2026) -> Dec 31 of selected year
            if ($targetYear < (int) $current->year) {
                return $endOfYear;
            }

            // Current ongoing year -> use current date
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

        // 4. All Time, Weekly, Monthly, or Yearly (ongoing) -> actual current date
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
     */
    public function isQualifyingIncident(array $inc): bool
    {
        // Manual pins never contribute to dynamic resolved incident risk
        if (!empty($inc['is_manual_pin'])) {
            return false;
        }

        // Exclude prank reports
        if (!empty($inc['is_prank'])) {
            return false;
        }

        // Strictly Resolved incidents only
        $status = strtolower(trim((string) ($inc['status'] ?? ($inc['incident_status'] ?? ''))));
        if ($status !== 'resolved') {
            return false;
        }

        // Valid GPS coordinates within geographic range
        if (!$this->hasValidCoordinates($inc['latitude'] ?? null, $inc['longitude'] ?? null)) {
            return false;
        }

        // Valid emergency type
        $typeName = trim((string) ($inc['incident_type'] ?? ''));
        $typeId = $inc['incident_type_id'] ?? null;
        if ($typeName === '' && empty($typeId)) {
            return false;
        }

        // Valid recorded date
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
     * Calculate incident age in months relative to the reference date:
     *   t_i = max(0, Days Elapsed / 30)
     */
    public function calculateAgeInMonths(Carbon $incidentDate, Carbon $referenceDate): float
    {
        $secondsElapsed = $incidentDate->diffInSeconds($referenceDate, false);
        if ($secondsElapsed <= 0) {
            return 0.0;
        }

        $daysElapsed = $secondsElapsed / 86400.0;

        return max(0.0, $daysElapsed / self::DAYS_PER_MONTH);
    }

    /**
     * Exponential time-decay weight:
     *   w_i = exp(-0.1155 * t_i)
     *
     * Decays smoothly toward zero over time and is never manually forced to zero.
     */
    public function calculateIncidentWeight(Carbon $incidentDate, Carbon $referenceDate): float
    {
        $ageMonths = $this->calculateAgeInMonths($incidentDate, $referenceDate);

        return exp(-self::DECAY_CONSTANT * $ageMonths);
    }

    /**
     * Classify a cluster's dynamic weighted risk score into CountRank (0..4)
     * using adaptive thresholds based on whether 1 specific emergency type is active.
     */
    public function classifyWeightedScore(float $weightedScore, bool $isSpecificSingleType = false): int
    {
        if ($weightedScore <= 0.0) {
            return 0; // No Incidents
        }

        if ($isSpecificSingleType) {
            // Specific Single Emergency Type Thresholds:
            // 0 -> 0 | >0 to <1.5 -> Low (1) | 1.5 to <2.5 -> Moderate (2) | 2.5 to <3.5 -> Mod-High (3) | >=3.5 -> High (4)
            if ($weightedScore >= 3.5) {
                return 4;
            }
            if ($weightedScore >= 2.5) {
                return 3;
            }
            if ($weightedScore >= 1.5) {
                return 2;
            }

            return 1;
        }

        // All / Multiple Emergency Types Thresholds:
        // 0 -> 0 | >0 to <2.5 -> Low (1) | 2.5 to <4.5 -> Moderate (2) | 4.5 to <8.5 -> Mod-High (3) | >=8.5 -> High (4)
        if ($weightedScore >= 8.5) {
            return 4;
        }
        if ($weightedScore >= 4.5) {
            return 3;
        }
        if ($weightedScore >= 2.5) {
            return 2;
        }

        return 1;
    }

    /**
     * Evaluate time-aware incident priority rank for a single qualifying incident.
     *
     * Rules:
     * - Only High (rank 4) and Moderate-High (rank 3) priority incidents recorded within
     *   the most recent 6 months relative to the reference date may escalate risk rank.
     * - Incidents older than 6 months return 0 (they still contribute decayed weight w_i).
     */
    public function evaluateIncidentPriorityRank(array $inc, Carbon $incidentDate, Carbon $referenceDate): int
    {
        $ageMonths = $this->calculateAgeInMonths($incidentDate, $referenceDate);
        if ($ageMonths > self::PRIORITY_WINDOW_MONTHS) {
            return 0;
        }

        $priority = strtolower(trim((string) ($inc['priority'] ?? '')));
        if ($priority === '') {
            return 0;
        }

        // Moderate-High check MUST come before High check
        if (str_contains($priority, 'mod-high') || str_contains($priority, 'moderate-high') || str_contains($priority, 'moderate high')) {
            return 3;
        }

        if (str_contains($priority, 'high') || str_contains($priority, 'critical')) {
            return 4;
        }

        return 0;
    }

    /**
     * Evaluate complete dynamic time-decay risk metrics for a single 20-meter spatial cluster.
     *
     * Returns:
     * - raw_resolved_count (int)
     * - dynamic_risk_score (float, rounded to 2 decimal places)
     * - count_rank (int, 0..4)
     * - priority_rank (int, 0..4)
     * - effective_rank (int, 0..4)
     * - risk_level (string: 'No Incidents' | 'Low' | 'Moderate' | 'Moderate-High' | 'High')
     * - level (string: 'NO INCIDENTS' | 'LOW RISK' | 'MODERATE RISK' | 'MODERATE-HIGH RISK' | 'HIGH RISK')
     * - classification (string)
     * - color (string hex)
     * - intensity / intensity_class / badge_text
     * - reference_date (ISO string)
     */
    public function evaluateClusterRisk(
        array $clusterIncidents,
        Carbon $referenceDate,
        bool $isSpecificSingleType = false
    ): array {
        $rawResolvedCount = 0;
        $weightedTotal = 0.0;
        $priorityRank = 0;

        foreach ($clusterIncidents as $inc) {
            if (!$this->isQualifyingIncident($inc)) {
                continue;
            }

            $incidentDate = $this->extractIncidentDate($inc);
            if ($incidentDate === null) {
                continue;
            }

            // Skip incidents recorded after the historical reference date
            if ($incidentDate->gt($referenceDate)) {
                continue;
            }

            $rawResolvedCount++;
            $weightedTotal += $this->calculateIncidentWeight($incidentDate, $referenceDate);

            $incPriorityRank = $this->evaluateIncidentPriorityRank($inc, $incidentDate, $referenceDate);
            if ($incPriorityRank > $priorityRank) {
                $priorityRank = $incPriorityRank;
            }
        }

        if ($rawResolvedCount === 0) {
            $countRank = 0;
            $priorityRank = 0;
            $effectiveRank = 0;
            $roundedScore = 0.0;
        } else {
            $countRank = $this->classifyWeightedScore($weightedTotal, $isSpecificSingleType);
            // Pure Dynamic Risk Score classification: color and risk level strictly match the Dynamic Risk Score legend thresholds
            $effectiveRank = $countRank;
            $roundedScore = round($weightedTotal, 2);
        }

        $presentation = $this->mapRankToPresentation($effectiveRank);

        return array_merge($presentation, [
            'raw_resolved_count' => $rawResolvedCount,
            'dynamic_risk_score' => $roundedScore,
            'raw_weighted_score' => $weightedTotal,
            'count_rank' => $countRank,
            'priority_rank' => $priorityRank,
            'effective_rank' => $effectiveRank,
            'reference_date' => $referenceDate->toIso8601String(),
            'is_specific_type_threshold' => $isSpecificSingleType,
        ]);
    }

    /**
     * Map an effective risk rank (0..4) to canonical labels, badge text, and existing map colors.
     */
    public function mapRankToPresentation(int $effectiveRank): array
    {
        if ($effectiveRank >= 4) {
            return [
                'risk_level' => 'High',
                'level' => 'HIGH RISK',
                'classification' => 'High Risk Area',
                'color' => '#EF4444',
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
                'color' => '#F97316',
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
                'color' => '#FACC15',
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
                'color' => '#3B82F6',
                'intensity' => 'Moderate',
                'intensity_class' => 'moderate',
                'badge_text' => 'Low',
            ];
        }

        return [
            'risk_level' => 'No Incidents',
            'level' => 'NO INCIDENTS',
            'classification' => 'No Incidents',
            'color' => '#22C55E',
            'intensity' => 'Moderate',
            'intensity_class' => 'moderate',
            'badge_text' => 'No Incidents',
        ];
    }

    /**
     * Daily scheduled recalculation: refreshes cached version & computes fresh baseline summary
     * of qualifying resolved incidents so time-decay reflects elapsed days even without new reports.
     */
    public function runDailyRecalculation(): array
    {
        self::invalidateCache();

        $referenceDate = Carbon::now();

        $qualifyingIncidents = Incident::with('incidentType')
            ->where('is_prank', false)
            ->where('incident_status', 'resolved')
            ->whereNotNull('incident_latitude')
            ->whereNotNull('incident_longitude')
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
            if ($date && $date->lte($referenceDate)) {
                $validCount++;
                $totalWeight += $this->calculateIncidentWeight($date, $referenceDate);
            }
        }

        $snapshot = [
            'recalculated_at' => $referenceDate->toIso8601String(),
            'qualifying_resolved_incidents' => $validCount,
            'aggregate_weighted_score' => round($totalWeight, 2),
        ];

        try {
            Cache::put(self::DAILY_SNAPSHOT_KEY, $snapshot, now()->addHours(26));
        } catch (\Throwable $e) {
            // ignore cache write issue
        }

        return $snapshot;
    }
}
