<?php

use App\Models\Barangay;
use App\Models\HeatmapMitigationLog;
use App\Models\Incident;
use App\Models\IncidentType;
use App\Models\User;
use Carbon\Carbon;

function createAdminUser(): User
{
    return User::factory()->create([
        'role' => 'admin',
        'status' => 'active',
    ]);
}

function createResolvedIncident(array $attributes = []): Incident
{
    $createdAt = $attributes['created_at'] ?? Carbon::now();
    unset($attributes['created_at']);

    $incident = Incident::create(array_merge([
        'incident_status' => 'resolved',
        'is_prank' => false,
        'priority' => 'Moderate',
        'incident_latitude' => 8.5205000,
        'incident_longitude' => 124.5775000,
        'incident_address' => 'Brgy. Poblacion, Opol, Misamis Oriental',
        'incident_description' => 'Test resolved emergency incident',
        'reported_at' => $createdAt,
    ], $attributes));

    $incident->created_at = $createdAt;
    $incident->updated_at = $createdAt;
    $incident->saveQuietly();

    return $incident->fresh();
}

function fetchHeatmapProps(User $user, array $query = []): array
{
    $url = '/admin/accident-heatmap' . (!empty($query) ? '?' . http_build_query($query) : '');

    $response = test()->actingAs($user)->get($url);

    $response->assertOk();
    $page = $response->viewData('page');

    return $page['props'] ?? [];
}

it('defaults to Rolling 12 Months operational baseline and separates All Time historical mode', function () {
    Carbon::setTestNow(Carbon::parse('2026-12-03 12:00:00'));

    $admin = createAdminUser();
    $medical = IncidentType::firstOrCreate(['incident_type_name' => 'Medical Emergency'], ['type_description' => 'Medical']);

    // Recent incident inside Rolling 12 Months (Nov 2026) at Area A
    createResolvedIncident([
        'incident_type_id' => $medical->id,
        'incident_latitude' => 8.5205,
        'incident_longitude' => 124.5775,
        'created_at' => Carbon::parse('2026-11-15 10:00:00'),
    ]);

    // Old incident outside Rolling 12 Months (Jan 2025) at Area B (> 200m away)
    createResolvedIncident([
        'incident_type_id' => $medical->id,
        'incident_latitude' => 8.5255,
        'incident_longitude' => 124.5825,
        'created_at' => Carbon::parse('2025-01-15 10:00:00'),
    ]);

    // Default request -> Rolling 12 Months
    $defaultProps = fetchHeatmapProps($admin);
    expect($defaultProps['filters']['period'])->toBe('rolling_12m');
    expect($defaultProps['assessmentPeriod']['is_rolling_baseline'])->toBeTrue();
    expect($defaultProps['hotspots'])->toHaveCount(1);
    expect($defaultProps['hotspots'][0]['raw_resolved_count'])->toBe(1);
    expect($defaultProps['hotspots'][0]['risk_score_percent'])->toBeGreaterThan(0);

    // All Time mode -> includes historical 2025 incident too
    $allTimeProps = fetchHeatmapProps($admin, ['period' => 'all']);
    expect($allTimeProps['filters']['period'])->toBe('all');
    expect($allTimeProps['assessmentPeriod']['is_historical_mode'])->toBeTrue();
    expect($allTimeProps['hotspots'])->toHaveCount(2);

    // Recent Area A must outrank old Area B
    expect($allTimeProps['hotspots'][0]['raw_risk_score_percent'])
        ->toBeGreaterThan($allTimeProps['hotspots'][1]['raw_risk_score_percent']);

    Carbon::setTestNow();
});

it('recalculates hotspot percentage scores when filtering by emergency type and time period', function () {
    Carbon::setTestNow(Carbon::parse('2026-12-03 12:00:00'));

    $admin = createAdminUser();
    $medical = IncidentType::firstOrCreate(['incident_type_name' => 'Medical Emergency'], ['type_description' => 'Medical']);
    $fire = IncidentType::firstOrCreate(['incident_type_name' => 'Fire Emergency'], ['type_description' => 'Fire']);

    // Same 20m hotspot: 3 Medical (2 within last 5 days, 1 from 60 days ago) + 1 Fire (today)
    createResolvedIncident(['incident_type_id' => $medical->id, 'created_at' => Carbon::now()->subDays(1)]);
    createResolvedIncident(['incident_type_id' => $medical->id, 'created_at' => Carbon::now()->subDays(3)]);
    createResolvedIncident(['incident_type_id' => $medical->id, 'created_at' => Carbon::now()->subDays(60)]);
    createResolvedIncident(['incident_type_id' => $fire->id, 'created_at' => Carbon::now()->subHours(2)]);

    $allTypes = fetchHeatmapProps($admin);
    $fireOnly = fetchHeatmapProps($admin, ['emergency_types' => ['type_' . $fire->id]]);
    $weekly = fetchHeatmapProps($admin, ['period' => 'weekly']);

    expect($allTypes['hotspots'][0]['raw_resolved_count'])->toBe(4);
    expect($fireOnly['hotspots'][0]['raw_resolved_count'])->toBe(1);
    expect($fireOnly['hotspots'][0]['dominant_emergency_type'])->toBe('Fire Emergency');
    expect($allTypes['hotspots'][0]['raw_risk_score_percent'])
        ->toBeGreaterThan($fireOnly['hotspots'][0]['raw_risk_score_percent']);

    // Weekly filter drops the 60-day-old Medical incident -> 3 incidents remain
    expect($weekly['hotspots'][0]['raw_resolved_count'])->toBe(3);

    Carbon::setTestNow();
});

it('bases hotspot color and risk level strictly on dynamic risk score by default, and removes opt-in priority floor on cancel', function () {
    Carbon::setTestNow(Carbon::parse('2026-12-03 12:00:00'));

    $admin = createAdminUser();
    $medical = IncidentType::firstOrCreate(['incident_type_name' => 'Medical Emergency'], ['type_description' => 'Medical']);

    $highInc = createResolvedIncident([
        'incident_type_id' => $medical->id,
        'priority' => 'High',
        'created_at' => Carbon::now()->subDays(2),
    ]);

    // 1. Default behavior: 1 High-priority incident is NOT forced to High/Red — it strictly follows its dynamic score (Low / Blue)
    $defaultSingle = fetchHeatmapProps($admin);
    expect($defaultSingle['hotspots'][0]['raw_resolved_count'])->toBe(1);
    expect($defaultSingle['hotspots'][0]['highest_priority'])->toBe('High');
    expect($defaultSingle['hotspots'][0]['priority_escalated'])->toBeFalse();
    expect($defaultSingle['hotspots'][0]['risk_level'])->toBe('Low');
    expect($defaultSingle['hotspots'][0]['color'])->toBe('#3B82F6');

    // 2. When opt-in priority escalation is enabled, High floor applies and immediately drops if cancelled
    config()->set('heatmap.priority_escalation.enabled', true);

    createResolvedIncident([
        'incident_type_id' => $medical->id,
        'priority' => 'Low',
        'created_at' => Carbon::now()->subDays(5),
    ]);

    $beforeCancel = fetchHeatmapProps($admin);
    expect($beforeCancel['hotspots'][0]['priority_escalated'])->toBeTrue();
    expect($beforeCancel['hotspots'][0]['risk_level'])->toBe('High');
    expect((float) $beforeCancel['hotspots'][0]['risk_score_percent'])->toBe(71.0);

    // Cancel the High-priority incident
    $highInc->incident_status = 'cancelled';
    $highInc->save();

    $afterCancel = fetchHeatmapProps($admin);
    expect($afterCancel['hotspots'][0]['raw_resolved_count'])->toBe(1);
    expect($afterCancel['hotspots'][0]['priority_escalated'])->toBeFalse();
    expect($afterCancel['hotspots'][0]['risk_level'])->toBe('Low');
    expect((float) $afterCancel['hotspots'][0]['risk_score_percent'])->toBeLessThan(20.0);

    config()->set('heatmap.priority_escalation.enabled', false);
    Carbon::setTestNow();
});

it('moves the Rolling 12-Month baseline forward automatically as current date advances', function () {
    $admin = createAdminUser();
    $medical = IncidentType::firstOrCreate(['incident_type_name' => 'Medical Emergency'], ['type_description' => 'Medical']);

    createResolvedIncident([
        'incident_type_id' => $medical->id,
        'created_at' => Carbon::parse('2026-01-10 09:00:00'),
    ]);

    Carbon::setTestNow(Carbon::parse('2026-12-03 12:00:00'));
    $props2026 = fetchHeatmapProps($admin);
    expect($props2026['hotspots'])->toHaveCount(1);

    // Advance 3 months into 2027 -> Jan 2026 incident falls outside Rolling 12 Months
    Carbon::setTestNow(Carbon::parse('2027-03-03 12:00:00'));
    $props2027 = fetchHeatmapProps($admin);
    expect($props2027['hotspots'])->toHaveCount(0);

    Carbon::setTestNow();
});

it('logs mitigation interventions with before-vs-after incident trends without ever reducing hotspot risk scores', function () {
    Carbon::setTestNow(Carbon::parse('2026-12-03 12:00:00'));

    $admin = createAdminUser();
    $barangay = Barangay::firstOrCreate(['barangay_name' => 'Poblacion']);
    $medical = IncidentType::firstOrCreate(['incident_type_name' => 'Medical Emergency'], ['type_description' => 'Medical']);

    // 3 incidents BEFORE implementation date (2026-09-01), 1 incident AFTER implementation date
    createResolvedIncident(['incident_type_id' => $medical->id, 'created_at' => Carbon::parse('2026-07-10 08:00:00')]);
    createResolvedIncident(['incident_type_id' => $medical->id, 'created_at' => Carbon::parse('2026-08-05 08:00:00')]);
    createResolvedIncident(['incident_type_id' => $medical->id, 'created_at' => Carbon::parse('2026-08-20 08:00:00')]);
    createResolvedIncident(['incident_type_id' => $medical->id, 'created_at' => Carbon::parse('2026-10-15 08:00:00')]);

    $beforeMitigation = fetchHeatmapProps($admin);
    $scoreBefore = $beforeMitigation['hotspots'][0]['raw_risk_score_percent'];
    $levelBefore = $beforeMitigation['hotspots'][0]['risk_level'];

    // Record a Completed mitigation intervention at the exact hotspot coordinates
    $postResponse = $this->actingAs($admin)->postJson('/admin/accident-heatmap/mitigations', [
        'title' => 'Solar Streetlights & Rumble Strips Installed',
        'description' => 'Installed 6 solar streetlights along curved highway approach.',
        'hotspot_key' => $beforeMitigation['hotspots'][0]['cluster_key'],
        'location_name' => 'Poblacion Highway Curve',
        'latitude' => 8.5205,
        'longitude' => 124.5775,
        'barangay_id' => $barangay->id,
        'intervention_type' => 'Street Lighting & Visibility',
        'implementation_date' => '2026-09-01',
        'completion_date' => '2026-09-10',
        'responsible_office' => 'MDRRMO Opol',
        'status' => 'completed',
        'remarks' => 'Joint project with Municipal Engineering Office',
    ]);

    $postResponse->assertCreated();
    $mitigation = $postResponse->json('mitigation');

    // Verify before-vs-after incident trend evaluation
    expect($mitigation['evaluation']['incidents_before_180d'])->toBe(3);
    expect($mitigation['evaluation']['incidents_after_180d'])->toBe(1);
    expect($mitigation['evaluation']['trend_status'])->toBe('decreased');

    // CRITICAL INTEGRITY CHECK: Hotspot risk score MUST remain completely unchanged!
    $afterMitigation = fetchHeatmapProps($admin);
    expect($afterMitigation['hotspots'][0]['raw_risk_score_percent'])->toBe($scoreBefore);
    expect($afterMitigation['hotspots'][0]['risk_level'])->toBe($levelBefore);
    expect($afterMitigation['mitigations'])->toHaveCount(1);

    // Update & delete mitigation endpoints work cleanly
    $patchResponse = $this->actingAs($admin)->patchJson("/admin/accident-heatmap/mitigations/{$mitigation['id']}", [
        'status' => 'in_progress',
        'remarks' => 'Adding additional reflective markers',
    ]);
    $patchResponse->assertOk();
    expect($patchResponse->json('mitigation.status'))->toBe('in_progress');

    $deleteResponse = $this->actingAs($admin)->deleteJson("/admin/accident-heatmap/mitigations/{$mitigation['id']}");
    $deleteResponse->assertOk();
    expect(HeatmapMitigationLog::count())->toBe(0);

    Carbon::setTestNow();
});

it('runs the daily heatmap recalculation command cleanly', function () {
    $this->artisan('heatmap:recalculate-risk')
        ->assertSuccessful();
});

it('returns dynamic adaptive riskLegend thresholds and live tier counts that adapt to period, type, and dataset', function () {
    Carbon::setTestNow(Carbon::parse('2026-12-03 12:00:00'));

    $admin = createAdminUser();
    $medical = IncidentType::firstOrCreate(['incident_type_name' => 'Medical Emergency'], ['type_description' => 'Medical']);
    $fire = IncidentType::firstOrCreate(['incident_type_name' => 'Fire Emergency'], ['type_description' => 'Fire']);

    // Create 4 distinct hotspots (> 200m apart) so dataset-adaptive calibration also engages
    createResolvedIncident(['incident_type_id' => $medical->id, 'incident_latitude' => 8.5205, 'incident_longitude' => 124.5775, 'created_at' => Carbon::now()->subDays(1)]);
    createResolvedIncident(['incident_type_id' => $medical->id, 'incident_latitude' => 8.5255, 'incident_longitude' => 124.5775, 'created_at' => Carbon::now()->subDays(2)]);
    createResolvedIncident(['incident_type_id' => $medical->id, 'incident_latitude' => 8.5305, 'incident_longitude' => 124.5775, 'created_at' => Carbon::now()->subDays(3)]);
    createResolvedIncident(['incident_type_id' => $fire->id, 'incident_latitude' => 8.5355, 'incident_longitude' => 124.5775, 'created_at' => Carbon::now()->subDays(1)]);

    $rollingAll = fetchHeatmapProps($admin);
    $weeklyAll = fetchHeatmapProps($admin, ['period' => 'weekly']);
    $allTimeAll = fetchHeatmapProps($admin, ['period' => 'all']);
    $fireOnly = fetchHeatmapProps($admin, ['emergency_types' => ['type_' . $fire->id]]);

    // Live tier counts reflect actual hotspots on the map
    expect($rollingAll['riskLegend']['tier_counts']['total_hotspots'])->toBe(4);
    expect($rollingAll['riskLegend']['is_data_adapted'])->toBeTrue();
    expect($fireOnly['riskLegend']['tier_counts']['total_hotspots'])->toBe(1);
    expect($fireOnly['riskLegend']['profile_label'])->toContain('Fire Emergency');

    // Dynamic scale & hotspot percentage scores adapt across Weekly, Rolling 12M, All Time, and Single Emergency Type
    expect($weeklyAll['riskLegend']['scale_factor'])->toBeLessThan($rollingAll['riskLegend']['scale_factor']);
    expect($allTimeAll['riskLegend']['scale_factor'])->toBeGreaterThan($rollingAll['riskLegend']['scale_factor']);
    expect($fireOnly['riskLegend']['scale_factor'])->toBeLessThan($rollingAll['riskLegend']['scale_factor']);
    expect($weeklyAll['hotspots'][0]['raw_risk_score_percent'])
        ->toBeGreaterThan($rollingAll['hotspots'][0]['raw_risk_score_percent']);
    expect($rollingAll['hotspots'][0]['raw_risk_score_percent'])
        ->toBeGreaterThan($allTimeAll['hotspots'][0]['raw_risk_score_percent']);
    expect($rollingAll['riskLegend']['filtered_resolved_count'])->toBe(4);
    expect($fireOnly['riskLegend']['filtered_resolved_count'])->toBe(1);

    // Live average risk score per tier reflects actual hotspots in that tier (0% for empty tiers)
    expect($rollingAll['riskLegend']['tier_avg_scores']['low'])->toBeGreaterThan(10.0);
    expect((float) $rollingAll['riskLegend']['tier_avg_scores']['high'])->toBe(0.0);
    expect($weeklyAll['riskLegend']['tier_avg_scores']['low'])
        ->toBeGreaterThan($rollingAll['riskLegend']['tier_avg_scores']['low']);

    Carbon::setTestNow();
});
