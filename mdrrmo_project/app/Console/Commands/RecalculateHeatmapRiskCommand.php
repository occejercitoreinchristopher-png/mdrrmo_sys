<?php

namespace App\Console\Commands;

use App\Services\DynamicHeatmapRiskService;
use Illuminate\Console\Command;

class RecalculateHeatmapRiskCommand extends Command
{
    /**
     * The name and signature of the console command.
     */
    protected $signature = 'heatmap:recalculate-risk';

    /**
     * The console command description.
     */
    protected $description = 'Daily recalculation of dynamic time-decay incident heatmap risk scores';

    /**
     * Execute the console command.
     */
    public function handle(DynamicHeatmapRiskService $riskService): int
    {
        $snapshot = $riskService->runDailyRecalculation();

        $this->info(sprintf(
            'Heatmap percentage-based dynamic risk recalculated at %s [%s] (%d qualifying resolved incidents, aggregate weighted score: %.2f, half-life: %.0fd, scale: %.1f).',
            $snapshot['recalculated_at'],
            $snapshot['assessment_period'] ?? 'Rolling 12 Months',
            $snapshot['qualifying_resolved_incidents'],
            $snapshot['aggregate_weighted_score'],
            $snapshot['half_life_days'] ?? 180,
            $snapshot['scale_factor'] ?? 5.0
        ));

        return self::SUCCESS;
    }
}
