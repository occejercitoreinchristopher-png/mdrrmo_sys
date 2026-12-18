<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Strict 3NF table for recording MDRRMO risk-reduction / mitigation interventions.
     * IMPORTANT: Recording a mitigation intervention NEVER artificially reduces any
     * hotspot's calculated risk score; it is strictly for operational tracking and
     * before-vs-after incident trend evaluation.
     */
    public function up(): void
    {
        Schema::create('heatmap_mitigation_logs', function (Blueprint $table) {
            $table->id();
            $table->string('title', 150);
            $table->text('description')->nullable();
            $table->string('hotspot_key', 100)->nullable()->index();
            $table->string('location_name', 255)->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->foreignId('barangay_id')->nullable()->constrained('barangays')->nullOnDelete();
            $table->string('intervention_type', 100);
            $table->date('implementation_date')->index();
            $table->date('completion_date')->nullable();
            $table->string('responsible_office', 150);
            $table->string('status', 30)->default('planned')->index();
            $table->text('remarks')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('heatmap_mitigation_logs');
    }
};
