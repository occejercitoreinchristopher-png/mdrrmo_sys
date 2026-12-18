<?php

use App\Services\DynamicHeatmapRiskService;
use Carbon\Carbon;

function makeIncident(array $overrides = []): array
{
    return array_merge([
        'id' => 1,
        'status' => 'resolved',
        'is_prank' => false,
        'is_manual_pin' => false,
        'latitude' => 8.5205,
        'longitude' => 124.5775,
        'incident_type_id' => 1,
        'incident_type' => 'Medical Emergency',
        'priority' => 'Moderate',
        'recorded_at' => Carbon::parse('2026-12-01 12:00:00')->toIso8601String(),
    ], $overrides);
}

it('returns 0% and No Incidents (Green) when a hotspot has zero qualifying incidents', function () {
    $service = new DynamicHeatmapRiskService();
    $ref = Carbon::parse('2026-12-01 12:00:00');

    $result = $service->evaluateClusterRisk([], $ref);

    expect($result['raw_resolved_count'])->toBe(0);
    expect($result['weighted_incident_score'])->toBe(0.0);
    expect($result['risk_score_percent'])->toBe(0.0);
    expect($result['raw_risk_score_percent'])->toBe(0.0);
    expect($result['effective_rank'])->toBe(0);
    expect($result['risk_level'])->toBe('No Incidents');
    expect($result['color'])->toBe('#22C55E');
});

it('weights recent incidents higher than older incidents using half-life exponential decay', function () {
    $service = new DynamicHeatmapRiskService([
        'half_life_days' => 180.0,
        'scale_factor' => 5.0,
    ]);
    $ref = Carbon::parse('2026-12-01 12:00:00');

    // Exact half-life checkpoints: 0d -> 1.00, 180d -> 0.50, 360d -> 0.25
    expect(round($service->calculateIncidentWeight($ref->copy(), $ref), 6))->toBe(1.0);
    expect(round($service->calculateIncidentWeight($ref->copy()->subDays(180), $ref), 6))->toBe(0.5);
    expect(round($service->calculateIncidentWeight($ref->copy()->subDays(360), $ref), 6))->toBe(0.25);

    $recentCluster = [
        makeIncident(['id' => 1, 'recorded_at' => $ref->copy()->subDays(5)->toIso8601String()]),
        makeIncident(['id' => 2, 'recorded_at' => $ref->copy()->subDays(10)->toIso8601String()]),
        makeIncident(['id' => 3, 'recorded_at' => $ref->copy()->subDays(15)->toIso8601String()]),
    ];

    $olderCluster = [
        makeIncident(['id' => 4, 'recorded_at' => $ref->copy()->subDays(220)->toIso8601String()]),
        makeIncident(['id' => 5, 'recorded_at' => $ref->copy()->subDays(250)->toIso8601String()]),
        makeIncident(['id' => 6, 'recorded_at' => $ref->copy()->subDays(300)->toIso8601String()]),
    ];

    $recentRisk = $service->evaluateClusterRisk($recentCluster, $ref);
    $olderRisk = $service->evaluateClusterRisk($olderCluster, $ref);

    expect($recentRisk['raw_resolved_count'])->toBe(3);
    expect($olderRisk['raw_resolved_count'])->toBe(3);
    expect($recentRisk['weighted_incident_score'])->toBeGreaterThan($olderRisk['weighted_incident_score']);
    expect($recentRisk['raw_risk_score_percent'])->toBeGreaterThan($olderRisk['raw_risk_score_percent']);
});

it('monotonically decreases weighted score and percentage score as incident age increases', function () {
    $service = new DynamicHeatmapRiskService(['half_life_days' => 180.0, 'scale_factor' => 5.0]);
    $ref = Carbon::parse('2026-12-01 12:00:00');
    $ages = [0, 30, 90, 180, 270, 360, 540];

    $prevWeight = INF;
    $prevPercent = INF;

    foreach ($ages as $days) {
        $eval = $service->evaluateClusterRisk(
            [makeIncident(['recorded_at' => $ref->copy()->subDays($days)->toIso8601String()])],
            $ref
        );

        expect($eval['raw_weighted_score'])->toBeLessThan($prevWeight);
        expect($eval['raw_risk_score_percent'])->toBeLessThan($prevPercent);
        expect($eval['raw_risk_score_percent'])->toBeGreaterThan(0.0);

        $prevWeight = $eval['raw_weighted_score'];
        $prevPercent = $eval['raw_risk_score_percent'];
    }
});

it('clamps extreme incident counts strictly within 0-100% and never exceeds 100%', function () {
    $service = new DynamicHeatmapRiskService(['half_life_days' => 180.0, 'scale_factor' => 5.0]);
    $ref = Carbon::parse('2026-12-01 12:00:00');

    $massiveCluster = [];
    for ($i = 1; $i <= 500; $i++) {
        $massiveCluster[] = makeIncident([
            'id' => $i,
            'recorded_at' => $ref->copy()->subHours($i)->toIso8601String(),
        ]);
    }

    $result = $service->evaluateClusterRisk($massiveCluster, $ref);

    expect($result['raw_resolved_count'])->toBe(500);
    expect($result['raw_risk_score_percent'])->toBeLessThanOrEqual(100.0);
    expect($result['raw_risk_score_percent'])->toBeGreaterThan(99.9);
    expect($result['risk_score_percent'])->toBeLessThanOrEqual(100.0);
    expect($result['risk_score_percent'])->toBeGreaterThanOrEqual(0.0);
    expect($result['risk_level'])->toBe('High');
    expect($result['color'])->toBe('#EF4444');
});

it('excludes cancelled, rejected, pending, unverified, prank, invalid-coord, and manual pin records', function () {
    $service = new DynamicHeatmapRiskService();
    $ref = Carbon::parse('2026-12-01 12:00:00');

    $nonQualifying = [
        makeIncident(['id' => 1, 'status' => 'cancelled', 'priority' => 'High']),
        makeIncident(['id' => 2, 'status' => 'rejected', 'priority' => 'Critical']),
        makeIncident(['id' => 3, 'status' => 'pending', 'priority' => 'High']),
        makeIncident(['id' => 4, 'status' => 'unverified', 'priority' => 'High']),
        makeIncident(['id' => 5, 'status' => 'resolved', 'is_prank' => true, 'priority' => 'High']),
        makeIncident(['id' => 6, 'status' => 'resolved', 'is_manual_pin' => true, 'priority' => 'High']),
        makeIncident(['id' => 7, 'status' => 'resolved', 'latitude' => 0, 'longitude' => 0, 'priority' => 'High']),
    ];

    $result = $service->evaluateClusterRisk($nonQualifying, $ref);

    expect($result['raw_resolved_count'])->toBe(0);
    expect($result['risk_score_percent'])->toBe(0.0);
    expect($result['priority_escalated'])->toBeFalse();
    expect($result['risk_level'])->toBe('No Incidents');
});

it('colors and classifies a single High-priority incident strictly by its dynamic risk score by default', function () {
    $service = new DynamicHeatmapRiskService();
    $ref = Carbon::parse('2026-12-01 12:00:00');

    $singleHigh = [makeIncident(['id' => 1, 'priority' => 'High', 'recorded_at' => $ref->toIso8601String()])];
    $eval = $service->evaluateClusterRisk($singleHigh, $ref);

    expect($eval['raw_resolved_count'])->toBe(1);
    expect($eval['highest_priority'])->toBe('High');
    expect($eval['priority_escalated'])->toBeFalse();
    expect($eval['risk_score_percent'])->toBeLessThanOrEqual(20.0);
    expect($eval['risk_level'])->toBe('Low');
    expect($eval['color'])->toBe('#3B82F6');
});

it('applies documented non-stacking priority minimum risk floor when enabled and removes it when High incident is removed', function () {
    $service = new DynamicHeatmapRiskService([
        'half_life_days' => 180.0,
        'scale_factor' => 5.0,
        'priority_escalation' => [
            'enabled' => true,
            'recency_days' => 180.0,
            'floors' => [
                'critical' => 75.0,
                'high' => 71.0,
                'moderate_high' => 41.0,
                'moderate' => 0.0,
                'low' => 0.0,
            ],
        ],
    ]);
    $ref = Carbon::parse('2026-12-01 12:00:00');

    $oneHigh = [makeIncident(['id' => 1, 'priority' => 'High', 'recorded_at' => $ref->toIso8601String()])];
    $twoHigh = [
        makeIncident(['id' => 1, 'priority' => 'High', 'recorded_at' => $ref->toIso8601String()]),
        makeIncident(['id' => 2, 'priority' => 'High', 'recorded_at' => $ref->toIso8601String()]),
    ];

    $evalOne = $service->evaluateClusterRisk($oneHigh, $ref);
    $evalTwo = $service->evaluateClusterRisk($twoHigh, $ref);

    // Base score for 1 incident (~18.1%) escalated to 71.0% floor -> High Risk (>70%)
    expect($evalOne['priority_escalated'])->toBeTrue();
    expect($evalOne['priority_floor_percent'])->toBe(71.0);
    expect($evalOne['risk_score_percent'])->toBe(71.0);
    expect($evalOne['risk_level'])->toBe('High');

    // Duplicate High incidents must NEVER stack priority floors (still 71.0%, bounded <= 100%)
    expect($evalTwo['priority_floor_percent'])->toBe(71.0);
    expect($evalTwo['risk_score_percent'])->toBe(71.0);
    expect($evalTwo['risk_score_percent'])->toBeLessThanOrEqual(100.0);

    // Cancelling the High incident while leaving a Moderate incident immediately removes escalation
    $afterCancel = [
        makeIncident(['id' => 1, 'status' => 'cancelled', 'priority' => 'High', 'recorded_at' => $ref->toIso8601String()]),
        makeIncident(['id' => 3, 'status' => 'resolved', 'priority' => 'Moderate', 'recorded_at' => $ref->toIso8601String()]),
    ];
    $evalAfter = $service->evaluateClusterRisk($afterCancel, $ref);

    expect($evalAfter['priority_escalated'])->toBeFalse();
    expect($evalAfter['priority_floor_percent'])->toBe(0.0);
    expect($evalAfter['risk_level'])->toBe('Low');
    expect($evalAfter['risk_score_percent'])->toBeLessThan(20.0);
});

it('classifies percentage risk tiers accurately and maps preserved colors', function () {
    $service = new DynamicHeatmapRiskService();

    expect($service->classifyRiskPercentage(0.0))->toBe(0);
    expect($service->classifyRiskPercentage(0.1))->toBe(1);
    expect($service->classifyRiskPercentage(20.0))->toBe(1);
    expect($service->classifyRiskPercentage(20.1))->toBe(2);
    expect($service->classifyRiskPercentage(40.0))->toBe(2);
    expect($service->classifyRiskPercentage(40.1))->toBe(3);
    expect($service->classifyRiskPercentage(70.0))->toBe(3);
    expect($service->classifyRiskPercentage(70.1))->toBe(4);
    expect($service->classifyRiskPercentage(100.0))->toBe(4);

    expect($service->mapRankToPresentation(0)['color'])->toBe('#22C55E');
    expect($service->mapRankToPresentation(1)['color'])->toBe('#3B82F6');
    expect($service->mapRankToPresentation(2)['color'])->toBe('#FACC15');
    expect($service->mapRankToPresentation(3)['color'])->toBe('#F97316');
    expect($service->mapRankToPresentation(4)['color'])->toBe('#EF4444');
});

it('advances the rolling 12-month window as time moves forward and drops aged-out incidents', function () {
    $service = new DynamicHeatmapRiskService(['rolling_window_months' => 12]);

    $incidentOnJan2026 = makeIncident([
        'id' => 10,
        'recorded_at' => Carbon::parse('2026-01-15 08:00:00')->toIso8601String(),
    ]);

    // In Dec 2026: Jan 15, 2026 IS inside Rolling 12 Months (Dec 2025 – Dec 2026)
    $dec2026 = $service->resolveAssessmentWindow('rolling_12m', [], [], Carbon::parse('2026-12-10 12:00:00'));
    $evalDec = $service->evaluateClusterRisk([$incidentOnJan2026], $dec2026['reference_date'], $dec2026['window_start'], $dec2026['label']);
    expect($evalDec['raw_resolved_count'])->toBe(1);
    expect($evalDec['risk_score_percent'])->toBeGreaterThan(0.0);

    // In Feb 2027: Jan 15, 2026 is OUTSIDE Rolling 12 Months (Feb 2026 – Feb 2027) -> drops to 0%
    $feb2027 = $service->resolveAssessmentWindow('rolling_12m', [], [], Carbon::parse('2027-02-10 12:00:00'));
    $evalFeb = $service->evaluateClusterRisk([$incidentOnJan2026], $feb2027['reference_date'], $feb2027['window_start'], $feb2027['label']);
    expect($evalFeb['raw_resolved_count'])->toBe(0);
    expect($evalFeb['risk_score_percent'])->toBe(0.0);

    // In All Time (Historical) in Feb 2027: Jan 15, 2026 IS still included historically
    $allTimeFeb = $service->resolveAssessmentWindow('all', [], [], Carbon::parse('2027-02-10 12:00:00'));
    $evalAllTime = $service->evaluateClusterRisk([$incidentOnJan2026], $allTimeFeb['reference_date'], $allTimeFeb['window_start'], $allTimeFeb['label']);
    expect($evalAllTime['raw_resolved_count'])->toBe(1);
    expect($evalAllTime['risk_score_percent'])->toBeGreaterThan(0.0);
});

it('produces deterministic identical results across repeated calculations', function () {
    $service = new DynamicHeatmapRiskService();
    $ref = Carbon::parse('2026-12-03 15:00:00');
    $incidents = [
        makeIncident(['id' => 1, 'recorded_at' => '2026-11-20 09:00:00', 'priority' => 'Moderate']),
        makeIncident(['id' => 2, 'recorded_at' => '2026-09-10 14:30:00', 'priority' => 'Moderate-High']),
        makeIncident(['id' => 3, 'recorded_at' => '2026-06-05 18:15:00', 'priority' => 'Low']),
    ];

    $first = $service->evaluateClusterRisk($incidents, $ref);
    $second = $service->evaluateClusterRisk($incidents, $ref);

    expect($first)->toEqual($second);
});

it('dynamically adapts scale factor and percentage thresholds across periods, single emergency type, and live datasets', function () {
    $service = new DynamicHeatmapRiskService();

    $rollingAll = $service->resolveAdaptiveProfile('rolling_12m', false);
    $weeklyAll = $service->resolveAdaptiveProfile('weekly', false);
    $allTimeAll = $service->resolveAdaptiveProfile('all', false);
    $rollingSingle = $service->resolveAdaptiveProfile('rolling_12m', true, [], [], [], 'Fire Emergency');

    // Weekly uses tighter scale & lower thresholds than Rolling 12M; All Time uses broader scale & higher thresholds
    expect($weeklyAll['scale_factor'])->toBeLessThan($rollingAll['scale_factor']);
    expect($allTimeAll['scale_factor'])->toBeGreaterThan($rollingAll['scale_factor']);
    expect($weeklyAll['thresholds']['moderate_high_max'])->toBeLessThan($rollingAll['thresholds']['moderate_high_max']);
    expect($allTimeAll['thresholds']['moderate_high_max'])->toBeGreaterThan($rollingAll['thresholds']['moderate_high_max']);

    // Single emergency type adapts downward relative to all types
    expect($rollingSingle['scale_factor'])->toBeLessThan($rollingAll['scale_factor']);
    expect($rollingSingle['thresholds']['moderate_high_max'])->toBeLessThan($rollingAll['thresholds']['moderate_high_max']);
    expect($rollingSingle['profile_label'])->toContain('Fire Emergency');

    // Dataset quartile calibration activates when >= 2 positive hotspot scores/weights are present
    $heavyWeights = $service->resolveAdaptiveProfile('yearly', false, [], [], [], null, [2.0, 5.0, 9.0, 14.0], 30);
    $lightWeights = $service->resolveAdaptiveProfile('yearly', false, [], [], [], null, [1.0, 1.0, 1.5, 2.0], 6);

    expect($heavyWeights['is_data_adapted'])->toBeTrue();
    expect($lightWeights['is_data_adapted'])->toBeTrue();
    expect($heavyWeights['scale_factor'])->toBeGreaterThan($lightWeights['scale_factor']);
    expect($heavyWeights['thresholds']['moderate_high_max'])
        ->toBeGreaterThan($lightWeights['thresholds']['moderate_high_max']);

    // Single isolated incident stays cleanly in Low tier across Weekly, Monthly, Yearly, Rolling 12M, and All Time
    foreach (['weekly', 'monthly', 'yearly', 'rolling_12m', 'all'] as $pKey) {
        $prof = $service->resolveAdaptiveProfile($pKey, false);
        $adapted = $service->withAdaptiveProfile($prof);
        $ref = Carbon::parse('2026-12-03 12:00:00');
        $eval = $adapted->evaluateClusterRisk([makeIncident(['recorded_at' => $ref->toIso8601String()])], $ref);
        expect($eval['risk_level'])->toBe('Low');
    }

    // Strict ordering is always preserved: 0 < low_max < moderate_max < moderate_high_max < 100
    foreach ([$rollingAll, $weeklyAll, $allTimeAll, $rollingSingle, $heavyWeights, $lightWeights] as $p) {
        $t = $p['thresholds'];
        expect($t['low_max'])->toBeGreaterThan(0);
        expect($t['moderate_max'])->toBeGreaterThan($t['low_max']);
        expect($t['moderate_high_max'])->toBeGreaterThan($t['moderate_max']);
        expect($t['moderate_high_max'])->toBeLessThan(100);
    }
});
