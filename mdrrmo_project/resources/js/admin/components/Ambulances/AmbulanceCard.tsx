import AmbulanceStatusBadge from './AmbulanceStatusBadge';
import {
    Ambulance as AmbulanceIcon,
    Building2,
    Pencil,
    Trash2,
    Eye,
} from 'lucide-react';
import { toPascalCase } from '@/shared/utils/utils';

export default function AmbulanceCard({
    ambulance,
    onEdit,
    onDelete,
    onView,
    onQuickStatus,
}: {
    ambulance: any;
    onEdit?: (ambulance: any) => void;
    onDelete?: (ambulance: any) => void;
    onView?: (ambulance: any) => void;
    onQuickStatus?: (ambulance: any, newStatus: string) => void;
}) {
    const isStation =
        ambulance.ambulance_code?.toUpperCase().includes('STATION') ||
        ambulance.ambulance_code?.toUpperCase().includes('WALK-IN') ||
        ambulance.vehicle_type?.toLowerCase().includes('station');

    return (
        <div className="relative group p-4 sm:p-5 rounded-2xl bg-white/95 dark:bg-[#0c1220]/90 backdrop-blur-md border border-slate-200/90 dark:border-white/10 shadow-sm hover:shadow-md hover:border-red-500/40 dark:hover:border-red-500/40 hover:shadow-[0_4px_20px_rgba(246,21,9,0.08)] transition-all duration-200 flex flex-col justify-between gap-4 text-slate-900 dark:text-white">
            {/* Top Bar: Code Badge, Plate, Status */}
            <div>
                <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                        {isStation ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-black uppercase tracking-wider bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30">
                                <Building2 className="w-3.5 h-3.5" />
                                {ambulance.ambulance_code}
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-black uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700/60">
                                <AmbulanceIcon className="w-3.5 h-3.5 text-rose-500" />
                                {ambulance.ambulance_code}
                            </span>
                        )}

                        {/* Plate Pill */}
                        <span className="px-2 py-0.5 rounded font-mono text-[11px] font-bold bg-slate-900 dark:bg-slate-950 text-white border border-slate-800 dark:border-slate-700 tracking-wider">
                            {ambulance.plate_number}
                        </span>
                    </div>

                    <AmbulanceStatusBadge status={ambulance.status} size="sm" />
                </div>

                {/* Vehicle Model & Category */}
                <div className="space-y-1">
                    <h3 className="font-bold text-base text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {toPascalCase(ambulance.vehicle_name) || 'Unnamed Unit'}
                    </h3>
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/60">
                            {toPascalCase(ambulance.vehicle_type) || 'Emergency Fleet'}
                        </span>
                        {isStation && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-500/30">
                                Base Clinic
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {/* Quick Status Bar */}
            <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-700 dark:text-slate-300 font-semibold">Quick Status:</span>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => onQuickStatus?.(ambulance, 'available')}
                            disabled={ambulance.status === 'available'}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                ambulance.status === 'available'
                                    ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                                    : 'text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10'
                            }`}
                        >
                            Ready
                        </button>
                        <button
                            type="button"
                            onClick={() => onQuickStatus?.(ambulance, 'maintenance')}
                            disabled={ambulance.status === 'maintenance'}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                ambulance.status === 'maintenance'
                                    ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30'
                                    : 'text-slate-700 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10'
                            }`}
                        >
                            Service
                        </button>
                    </div>
                </div>

                {/* Bottom Actions */}
                <div className="flex items-center justify-end gap-1.5">
                    {onView && (
                        <button
                            type="button"
                            onClick={() => onView(ambulance)}
                            className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="View vehicle specifications"
                        >
                            <Eye className="w-4 h-4" />
                        </button>
                    )}
                    {onEdit && (
                        <button
                            type="button"
                            onClick={() => onEdit(ambulance)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700/60 transition-all cursor-pointer"
                        >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                        </button>
                    )}
                    {onDelete && !isStation && (
                        <button
                            type="button"
                            onClick={() => onDelete(ambulance)}
                            className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Decommission ambulance"
                        >
                            <Trash2 className="w-4 h-4" />
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
