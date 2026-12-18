import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
    X,
    ClipboardList,
    Plus,
    Trash2,
    TrendingDown,
    TrendingUp,
    Minus,
    Calendar,
    Building2,
    MapPin,
    CheckCircle2,
    Clock,
    ShieldCheck,
    Info,
} from 'lucide-react';

export interface MitigationLogRecord {
    id: number;
    title: string;
    description?: string | null;
    hotspot_key?: string | null;
    location_name?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    barangay_id?: number | null;
    barangay_name?: string | null;
    intervention_type: string;
    implementation_date: string;
    implementation_date_formatted?: string | null;
    completion_date?: string | null;
    completion_date_formatted?: string | null;
    responsible_office: string;
    status: 'planned' | 'in_progress' | 'completed';
    remarks?: string | null;
    created_by_name?: string | null;
    created_at?: string | null;
    evaluation?: {
        scope: string;
        window_days: number;
        incidents_before_180d: number;
        incidents_after_180d: number;
        incidents_before_total: number;
        incidents_after_total: number;
        change_percent: number | null;
        trend_status: 'pending_implementation' | 'decreased' | 'increased' | 'unchanged';
    };
}

export interface MitigationPrefill {
    hotspot_key?: string;
    location_name?: string;
    barangay_name?: string;
    latitude?: number;
    longitude?: number;
}

interface MitigationLogModalProps {
    isOpen: boolean;
    onClose: () => void;
    userRole: string;
    opolBarangays: string[];
    interventionTypes: string[];
    mitigations: MitigationLogRecord[];
    onMitigationsChange: (next: MitigationLogRecord[]) => void;
    prefill?: MitigationPrefill | null;
}

const DEFAULT_INTERVENTION_TYPES = [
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

export default function MitigationLogModal({
    isOpen,
    onClose,
    userRole,
    opolBarangays,
    interventionTypes,
    mitigations,
    onMitigationsChange,
    prefill = null,
}: MitigationLogModalProps) {
    const typeOptions = interventionTypes.length > 0 ? interventionTypes : DEFAULT_INTERVENTION_TYPES;
    const [activeTab, setActiveTab] = useState<'list' | 'create'>(prefill ? 'create' : 'list');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [submitting, setSubmitting] = useState(false);
    const [updatingId, setUpdatingId] = useState<number | null>(null);
    const [deletingId, setDeletingId] = useState<number | null>(null);

    // Form state
    const [title, setTitle] = useState('');
    const [interventionType, setInterventionType] = useState(typeOptions[0]);
    const [barangayName, setBarangayName] = useState('');
    const [locationName, setLocationName] = useState('');
    const [hotspotKey, setHotspotKey] = useState('');
    const [latitude, setLatitude] = useState('');
    const [longitude, setLongitude] = useState('');
    const [implementationDate, setImplementationDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [completionDate, setCompletionDate] = useState('');
    const [responsibleOffice, setResponsibleOffice] = useState('MDRRMO Opol');
    const [status, setStatus] = useState<'planned' | 'in_progress' | 'completed'>('planned');
    const [description, setDescription] = useState('');
    const [remarks, setRemarks] = useState('');

    useEffect(() => {
        if (!isOpen) return;
        if (prefill) {
            setActiveTab('create');
            setHotspotKey(prefill.hotspot_key || '');
            setLocationName(prefill.location_name || '');
            setBarangayName(prefill.barangay_name || '');
            setLatitude(prefill.latitude !== undefined ? String(prefill.latitude) : '');
            setLongitude(prefill.longitude !== undefined ? String(prefill.longitude) : '');
        } else {
            setActiveTab('list');
        }
    }, [isOpen, prefill]);

    if (!isOpen) return null;

    const apiPrefix = userRole === 'admin' ? '/admin' : '/dispatcher';
    const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';

    const resetForm = () => {
        setTitle('');
        setInterventionType(typeOptions[0]);
        setBarangayName('');
        setLocationName('');
        setHotspotKey('');
        setLatitude('');
        setLongitude('');
        setImplementationDate(new Date().toISOString().slice(0, 10));
        setCompletionDate('');
        setResponsibleOffice('MDRRMO Opol');
        setStatus('planned');
        setDescription('');
        setRemarks('');
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() || !responsibleOffice.trim() || !implementationDate) {
            toast.error('Please fill in the required intervention fields.');
            return;
        }

        setSubmitting(true);
        try {
            const payload: Record<string, any> = {
                title: title.trim(),
                intervention_type: interventionType,
                barangay_name: barangayName || null,
                location_name: locationName.trim() || null,
                hotspot_key: hotspotKey.trim() || null,
                latitude: latitude.trim() !== '' ? Number(latitude) : null,
                longitude: longitude.trim() !== '' ? Number(longitude) : null,
                implementation_date: implementationDate,
                completion_date: completionDate || null,
                responsible_office: responsibleOffice.trim(),
                status,
                description: description.trim() || null,
                remarks: remarks.trim() || null,
            };

            const resp = await fetch(`${apiPrefix}/accident-heatmap/mitigations`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                    'X-Requested-With': 'XMLHttpRequest',
                },
                body: JSON.stringify(payload),
            });

            const data = await resp.json();
            if (!resp.ok) {
                toast.error(data?.message || 'Failed to save mitigation log.');
                return;
            }

            if (data?.mitigation) {
                onMitigationsChange([data.mitigation, ...mitigations]);
            }
            toast.success('Mitigation intervention logged. Hotspot risk scores remain strictly evidence-based.');
            resetForm();
            setActiveTab('list');
        } catch (err) {
            console.error('Failed to store mitigation log:', err);
            toast.error('Network error while saving mitigation intervention.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleStatusUpdate = async (log: MitigationLogRecord, nextStatus: 'planned' | 'in_progress' | 'completed') => {
        setUpdatingId(log.id);
        try {
            const resp = await fetch(`${apiPrefix}/accident-heatmap/mitigations/${log.id}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                    'X-Requested-With': 'XMLHttpRequest',
                },
                body: JSON.stringify({
                    status: nextStatus,
                    completion_date:
                        nextStatus === 'completed' && !log.completion_date
                            ? new Date().toISOString().slice(0, 10)
                            : log.completion_date,
                }),
            });

            const data = await resp.json();
            if (!resp.ok) {
                toast.error(data?.message || 'Failed to update status.');
                return;
            }

            if (data?.mitigation) {
                onMitigationsChange(mitigations.map((m) => (m.id === log.id ? data.mitigation : m)));
            }
            toast.success('Mitigation status updated.');
        } catch (err) {
            console.error('Failed to update mitigation:', err);
            toast.error('Network error while updating mitigation.');
        } finally {
            setUpdatingId(null);
        }
    };

    const handleDelete = async (id: number) => {
        setDeletingId(id);
        try {
            const resp = await fetch(`${apiPrefix}/accident-heatmap/mitigations/${id}`, {
                method: 'DELETE',
                headers: {
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                    'X-Requested-With': 'XMLHttpRequest',
                },
            });

            if (!resp.ok) {
                toast.error('Failed to delete mitigation log.');
                return;
            }

            onMitigationsChange(mitigations.filter((m) => m.id !== id));
            toast.success('Mitigation intervention removed.');
        } catch (err) {
            console.error('Failed to delete mitigation:', err);
            toast.error('Network error while deleting mitigation.');
        } finally {
            setDeletingId(null);
        }
    };

    const filteredMitigations = mitigations.filter((m) =>
        statusFilter === 'all' ? true : m.status === statusFilter
    );

    const statusBadgeStyle = (st: string) => {
        if (st === 'completed') {
            return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
        }
        if (st === 'in_progress') {
            return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
        }
        return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
    };

    const formatStatusLabel = (st: string) => {
        if (st === 'in_progress') return 'In Progress';
        if (st === 'completed') return 'Completed';
        return 'Planned';
    };

    return (
        <div
            className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
            onClick={onClose}
        >
            <div
                className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl overflow-hidden"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-slate-950/60 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                            <ClipboardList className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                                Mitigation &amp; Risk-Reduction Intervention Log
                            </h2>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                Track safety interventions and compare incident trends before vs. after implementation.
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 hover:bg-rose-500/15 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Integrity Notice Banner */}
                <div className="px-5 py-2.5 bg-blue-50/90 dark:bg-blue-500/10 border-b border-blue-200/80 dark:border-blue-500/20 flex items-center gap-2 text-[11px] text-blue-900 dark:text-blue-200">
                    <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>
                        <strong>Evidence-Based Scoring Policy:</strong> Logging a mitigation never artificially reduces a
                        hotspot&apos;s calculated percentage risk score. Risk scores decrease naturally only as incident
                        activity declines over time.
                    </span>
                </div>

                {/* Tabs + Filter */}
                <div className="px-5 py-3 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
                    <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                        <button
                            type="button"
                            onClick={() => setActiveTab('list')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                activeTab === 'list'
                                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                        >
                            Logged Interventions ({mitigations.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('create')}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                activeTab === 'create'
                                    ? 'bg-indigo-600 text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                        >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Record Intervention</span>
                        </button>
                    </div>

                    {activeTab === 'list' && (
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                        >
                            <option value="all">All Statuses</option>
                            <option value="planned">Planned</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                        </select>
                    )}
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5">
                    {activeTab === 'list' ? (
                        filteredMitigations.length === 0 ? (
                            <div className="py-12 text-center">
                                <ShieldCheck className="w-10 h-10 text-slate-400 mx-auto mb-2.5" />
                                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                                    No mitigation interventions recorded yet.
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
                                    Log road safety measures, signage, street lighting, or drainage improvements to monitor before-vs-after incident trends.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('create')}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>Record First Intervention</span>
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {filteredMitigations.map((log) => {
                                    const evalData = log.evaluation;
                                    return (
                                        <div
                                            key={log.id}
                                            className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
                                        >
                                            <div className="flex flex-wrap items-start justify-between gap-2">
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-2 mb-1">
                                                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                                                            {log.title}
                                                        </span>
                                                        <span
                                                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${statusBadgeStyle(
                                                                log.status
                                                            )}`}
                                                        >
                                                            {formatStatusLabel(log.status)}
                                                        </span>
                                                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                                                            {log.intervention_type}
                                                        </span>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                                                        {(log.barangay_name || log.location_name) && (
                                                            <span className="inline-flex items-center gap-1">
                                                                <MapPin className="w-3.5 h-3.5 text-rose-500" />
                                                                <span>
                                                                    {log.barangay_name ? `Brgy. ${log.barangay_name}` : ''}
                                                                    {log.barangay_name && log.location_name ? ' • ' : ''}
                                                                    {log.location_name || ''}
                                                                </span>
                                                            </span>
                                                        )}
                                                        <span className="inline-flex items-center gap-1">
                                                            <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                                                            <span>{log.responsible_office}</span>
                                                        </span>
                                                        <span className="inline-flex items-center gap-1">
                                                            <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                                                            <span>
                                                                Implemented: {log.implementation_date_formatted || log.implementation_date}
                                                                {log.completion_date_formatted
                                                                    ? ` • Completed: ${log.completion_date_formatted}`
                                                                    : ''}
                                                            </span>
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    <select
                                                        value={log.status}
                                                        disabled={updatingId === log.id}
                                                        onChange={(e) =>
                                                            handleStatusUpdate(
                                                                log,
                                                                e.target.value as 'planned' | 'in_progress' | 'completed'
                                                            )
                                                        }
                                                        className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                                    >
                                                        <option value="planned">Planned</option>
                                                        <option value="in_progress">In Progress</option>
                                                        <option value="completed">Completed</option>
                                                    </select>
                                                    <button
                                                        type="button"
                                                        disabled={deletingId === log.id}
                                                        onClick={() => handleDelete(log.id)}
                                                        className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 transition-colors cursor-pointer"
                                                        title="Delete intervention log"
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </div>

                                            {log.description && (
                                                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                                    {log.description}
                                                </p>
                                            )}

                                            {evalData && (
                                                <div className="p-3 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                                                    <div>
                                                        <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 block">
                                                            Before Implementation ({evalData.window_days}d)
                                                        </span>
                                                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                                                            {evalData.incidents_before_180d}{' '}
                                                            <span className="text-[11px] font-medium text-slate-500">
                                                                resolved ({evalData.incidents_before_total} total)
                                                            </span>
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 block">
                                                            After Implementation ({evalData.window_days}d)
                                                        </span>
                                                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                                                            {evalData.incidents_after_180d}{' '}
                                                            <span className="text-[11px] font-medium text-slate-500">
                                                                resolved ({evalData.incidents_after_total} total)
                                                            </span>
                                                        </span>
                                                    </div>
                                                    <div className="flex flex-col justify-center">
                                                        <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 block">
                                                            Observed Trend ({evalData.scope})
                                                        </span>
                                                        <div className="flex items-center gap-1.5 mt-0.5">
                                                            {evalData.trend_status === 'decreased' ? (
                                                                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                                                    <TrendingDown className="w-3.5 h-3.5" />
                                                                    Decreased
                                                                    {evalData.change_percent !== null
                                                                        ? ` (${evalData.change_percent}%)`
                                                                        : ''}
                                                                </span>
                                                            ) : evalData.trend_status === 'increased' ? (
                                                                <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 dark:text-rose-400">
                                                                    <TrendingUp className="w-3.5 h-3.5" />
                                                                    Increased
                                                                    {evalData.change_percent !== null
                                                                        ? ` (+${evalData.change_percent}%)`
                                                                        : ''}
                                                                </span>
                                                            ) : evalData.trend_status === 'pending_implementation' ? (
                                                                <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400">
                                                                    <Clock className="w-3.5 h-3.5" />
                                                                    Scheduled / Pending
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">
                                                                    <Minus className="w-3.5 h-3.5" />
                                                                    No Change
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {log.remarks && (
                                                <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                                                    Remarks: {log.remarks}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="md:col-span-2">
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Intervention Title <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        maxLength={150}
                                        value={title}
                                        onChange={(e) => setTitle(e.target.value)}
                                        placeholder="e.g., Installed Solar Streetlights & Curve Warning Signage"
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Intervention Type <span className="text-rose-500">*</span>
                                    </label>
                                    <select
                                        value={interventionType}
                                        onChange={(e) => setInterventionType(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                    >
                                        {typeOptions.map((t) => (
                                            <option key={t} value={t}>
                                                {t}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Barangay
                                    </label>
                                    <select
                                        value={barangayName}
                                        onChange={(e) => setBarangayName(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                    >
                                        <option value="">Select Barangay (optional)</option>
                                        {opolBarangays.map((b) => (
                                            <option key={b} value={b}>
                                                Brgy. {b}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Location / Hotspot Description
                                    </label>
                                    <input
                                        type="text"
                                        maxLength={255}
                                        value={locationName}
                                        onChange={(e) => setLocationName(e.target.value)}
                                        placeholder="e.g., National Highway Junction near Public Market"
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Responsible Office / Personnel <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        maxLength={150}
                                        value={responsibleOffice}
                                        onChange={(e) => setResponsibleOffice(e.target.value)}
                                        placeholder="e.g., MDRRMO Opol / Municipal Engineering Office"
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Implementation Date <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="date"
                                        required
                                        value={implementationDate}
                                        onChange={(e) => setImplementationDate(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Completion Date (optional)
                                    </label>
                                    <input
                                        type="date"
                                        value={completionDate}
                                        onChange={(e) => setCompletionDate(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Status <span className="text-rose-500">*</span>
                                    </label>
                                    <select
                                        value={status}
                                        onChange={(e) =>
                                            setStatus(e.target.value as 'planned' | 'in_progress' | 'completed')
                                        }
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                    >
                                        <option value="planned">Planned</option>
                                        <option value="in_progress">In Progress</option>
                                        <option value="completed">Completed</option>
                                    </select>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                            Latitude (opt.)
                                        </label>
                                        <input
                                            type="number"
                                            step="any"
                                            value={latitude}
                                            onChange={(e) => setLatitude(e.target.value)}
                                            placeholder="8.5200"
                                            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white font-mono"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                            Longitude (opt.)
                                        </label>
                                        <input
                                            type="number"
                                            step="any"
                                            value={longitude}
                                            onChange={(e) => setLongitude(e.target.value)}
                                            placeholder="124.5770"
                                            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white font-mono"
                                        />
                                    </div>
                                </div>

                                <div className="md:col-span-2">
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Intervention Details / Description
                                    </label>
                                    <textarea
                                        rows={2}
                                        value={description}
                                        onChange={(e) => setDescription(e.target.value)}
                                        placeholder="Describe the engineering, signage, visibility, or operational action taken..."
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                    />
                                </div>

                                <div className="md:col-span-2">
                                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                        Remarks / Follow-up Notes
                                    </label>
                                    <input
                                        type="text"
                                        value={remarks}
                                        onChange={(e) => setRemarks(e.target.value)}
                                        placeholder="Optional coordination notes or inspection schedule"
                                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('list')}
                                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                                >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>{submitting ? 'Saving...' : 'Save Intervention Log'}</span>
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
}
