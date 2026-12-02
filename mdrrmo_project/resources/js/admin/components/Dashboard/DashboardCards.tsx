import { AlertTriangle, Ambulance, CheckCircle2, Shield, TrendingUp } from 'lucide-react';
import { clsx } from 'clsx';
import AnimatedCounter from '@/shared/components/AnimatedCounter';

export interface DashboardStats {
    total_users?: number;
    users_trend?: number | null;
    total_incidents?: number;
    active_incidents?: number;
    pending_incidents?: number;
    pending_dispatch?: number;
    resolved_incidents?: number;
    resolved_today?: number;
    resolution_rate?: number;
    incidents_trend?: number | null;
    total_residents?: number;
    verified_residents?: number;
    pending_residents?: number;
    total_ambulances?: number;
    available_ambulances?: number;
    total_dispatches?: number;
    active_dispatches?: number;
    completed_dispatches?: number;
    total_responders?: number;
    available_responders?: number;
    total_patients?: number;
    total_pcrs?: number;
    [key: string]: any;
}

interface DashboardStatCardsProps {
    stats?: DashboardStats;
}

export default function DashboardStatCards({ stats = {} }: DashboardStatCardsProps) {
    const totalResidents = stats.total_residents ?? 0;
    const verifiedResidents = stats.verified_residents ?? 0;

    const totalAmbulances = stats.total_ambulances ?? 0;
    const availableAmbulances = stats.available_ambulances ?? 0;

    const totalResponders = stats.total_responders ?? 0;
    const availableResponders = stats.available_responders ?? 0;

    const totalIncidents = stats.total_incidents ?? 0;
    const resolvedIncidents = stats.resolved_incidents ?? 0;
    const unresolvedIncidents = Math.max(0, totalIncidents - resolvedIncidents);

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* CARD 1: Resident App Users */}
            <div className="relative overflow-hidden rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#0b1120] text-slate-900 dark:text-white border border-slate-200/90 dark:border-white/10 shadow-xs flex flex-col justify-center group animate-in fade-in-50 slide-in-from-bottom-2 duration-500 hover:border-rose-500/30 transition-all">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Resident App Users
                </span>
                <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
                        <AnimatedCounter value={totalResidents} duration={900} />
                    </span>
                    <span className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
                        registered residents
                    </span>
                </div>
            </div>

            {/* CARD 2: Ambulances Ready */}
            <div className="relative overflow-hidden rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#0b1120] text-slate-900 dark:text-white border border-slate-200/90 dark:border-white/10 shadow-xs flex flex-col justify-center group animate-in fade-in-50 slide-in-from-bottom-2 duration-500 delay-75 hover:border-rose-500/30 transition-all">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Ambulances Ready
                </span>
                <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
                        <AnimatedCounter value={availableAmbulances} duration={800} />
                    </span>
                    <span className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
                        / <AnimatedCounter value={totalAmbulances} duration={800} /> fleet units
                    </span>
                </div>
            </div>

            {/* CARD 3: Responders on Duty */}
            <div className="relative overflow-hidden rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#0b1120] text-slate-900 dark:text-white border border-slate-200/90 dark:border-white/10 shadow-xs flex flex-col justify-center group animate-in fade-in-50 slide-in-from-bottom-2 duration-500 delay-150 hover:border-rose-500/30 transition-all">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Responders on Duty
                </span>
                <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
                        <AnimatedCounter value={availableResponders} duration={800} />
                    </span>
                    <span className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
                        / <AnimatedCounter value={totalResponders} duration={800} /> personnel
                    </span>
                </div>
            </div>

            {/* CARD 4: Resolved Incidents */}
            <div className="relative overflow-hidden rounded-2xl p-5 sm:p-6 bg-white dark:bg-[#0b1120] text-slate-900 dark:text-white border border-slate-200/90 dark:border-white/10 shadow-xs flex flex-col justify-center group animate-in fade-in-50 slide-in-from-bottom-2 duration-500 delay-200 hover:border-rose-500/30 transition-all">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Resolved Incidents
                </span>
                <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
                        <AnimatedCounter value={resolvedIncidents} duration={1000} />
                    </span>
                </div>
            </div>
        </div>
    );
}
