import { useMemo } from 'react';
import { Head, Link, usePage } from '@inertiajs/react';
import AdminLayout from '@/admin/layouts/AdminLayout';
import DispatcherLayout from '@/dispatcher/layouts/DispatcherLayout';
import {
    ArrowLeft,
    Clock,
    Info,
    Truck,
    CheckCircle2,
    UserCircle,
    MapPin,
    AlertCircle,
    Printer,
    Phone,
    User,
    Shield,
    XCircle,
    Radio,
    ChevronRight,
    ExternalLink,
    AlertTriangle,
    FileText,
    Users,
    Activity,
    Image as ImageIcon,
    Smartphone,
} from 'lucide-react';
import { clsx } from 'clsx';
import { printIncidentDetailReport } from '@/shared/utils/printDispatchReports';

export default function DispatchLogShow({ incident, fromStatus }: any) {
    const { auth } = usePage<any>().props;
    const isAdmin = auth?.user?.role === 'admin';
    const Layout = isAdmin ? AdminLayout : DispatcherLayout;

    // Preserve filter parameters when navigating back
    const backHref = useMemo(() => {
        const base = isAdmin ? '/admin/dispatch-logs' : '/dispatcher/dispatch-logs';
        if (typeof window !== 'undefined' && window.location.search) {
            return `${base}${window.location.search}`;
        }
        if (fromStatus) {
            return `${base}?status=${encodeURIComponent(fromStatus)}`;
        }
        return base;
    }, [isAdmin, fromStatus]);

    // Dispatches & crew
    const dispatches = incident.dispatches || [];
    const ambulances = dispatches.map((d: any) => d.ambulance?.plate_number).filter(Boolean).join(', ');
    const responderCount = dispatches.reduce((acc: number, d: any) => acc + (d.crew?.length || 0), 0);

    // Handler / Dispatcher
    const logs = incident.dispatch_logs || [];
    const latestLog = logs.length > 0 ? logs[logs.length - 1] : null;
    const verifiedBy = incident.verified_by_user || incident.verified_by || incident.verifiedBy;
    const handlerUser = latestLog?.user || verifiedBy || incident.dispatches?.[0]?.dispatcher;
    const dispatcher = handlerUser ? `${handlerUser.first_name} ${handlerUser.last_name}` : 'MDRRMO Dispatcher';

    // Caller / Reporter
    const resident = incident.resident;
    const callerName = incident.caller_name || (resident ? `${resident.first_name} ${resident.last_name}` : 'Public / Unspecified Caller');
    const callerPhone = incident.caller_phone_number || resident?.phone_number || 'N/A';

    // Channel metadata with specific branding, icons, and remarks
    const channelMeta = useMemo(() => {
        const src = String(incident.report_source || '').toLowerCase();
        if (src === 'walk_in' || src.includes('walk')) {
            return {
                label: 'Walk-In',
                fullLabel: 'Walk-In / Station Clinic',
                color: 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
                bannerBadge: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35',
                timelineBadge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
                icon: Users,
                eventTitle: 'Walk-In Incident Reported',
                remarksFallback: 'Walk-in emergency reported directly at MDRRMO station / clinic.',
            };
        }
        if (src === 'phone_sim' || src === 'dispatcher' || src.includes('phone') || src.includes('call') || src.includes('hotline')) {
            return {
                label: 'Phone/SIM Call',
                fullLabel: 'Phone / SIM Call-In',
                color: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
                bannerBadge: 'bg-amber-500/20 text-amber-200 border-amber-400/35',
                timelineBadge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
                icon: Phone,
                eventTitle: 'Phone/SIM Call Intake',
                remarksFallback: 'Emergency call received via Phone/SIM hotline and verified upon creation.',
            };
        }
        return {
            label: 'Mobile App',
            fullLabel: 'OpolResq Mobile App',
            color: 'bg-sky-50 text-sky-800 border-sky-300 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
            bannerBadge: 'bg-sky-500/20 text-sky-200 border-sky-400/35',
            timelineBadge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
            icon: Smartphone,
            eventTitle: 'Mobile App Incident Reported',
            remarksFallback: 'Emergency incident reported directly via OpolResq Resident Mobile App.',
        };
    }, [incident.report_source]);

    const isPhoneSim = channelMeta.label === 'Phone/SIM Call';

    // Status & Priority
    const status = incident.incident_status || 'pending';
    const priority = incident.priority || 'Moderate';

    // Synthesized Chronological Timeline (ensures timeline is NEVER empty)
    const timeline = useMemo(() => {
        const events: any[] = [];

        // 1. Initial Report
        const ChannelIcon = channelMeta.icon;
        events.push({
            id: 'evt-reported',
            time: incident.reported_at || incident.created_at,
            title: channelMeta.eventTitle,
            actor: callerName + (callerPhone !== 'N/A' ? ` (${callerPhone})` : ''),
            isSystem: false,
            badgeColor: channelMeta.timelineBadge,
            statusChange: { from: null, to: channelMeta.label === 'Phone/SIM Call' ? 'verified' : 'pending' },
            remarks: incident.incident_description || incident.chief_complaint || channelMeta.remarksFallback,
            icon: ChannelIcon
        });

        // 2. Verification (for Resident submissions that underwent separate review)
        if (!isPhoneSim && (incident.verified_at || incident.verified_by)) {
            events.push({
                id: 'evt-verified',
                time: incident.verified_at || incident.created_at,
                title: status === 'rejected' ? 'Evaluation & Rejection' : 'Incident Verified & Triaged',
                actor: verifiedBy ? `${verifiedBy.first_name} ${verifiedBy.last_name}` : 'Dispatcher',
                isSystem: false,
                badgeColor: status === 'rejected'
                    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
                    : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
                statusChange: { from: 'pending', to: status === 'rejected' ? 'rejected' : 'verified' },
                remarks: incident.verification_remarks || (status === 'rejected' ? `Rejected: ${incident.rejection_reason || 'N/A'}` : 'Location and validity verified by dispatcher.'),
                icon: status === 'rejected' ? XCircle : CheckCircle2
            });
        }

        // 3. Dispatches
        dispatches.forEach((d: any, index: number) => {
            const ambPlate = d.ambulance?.plate_number ? `Unit ${d.ambulance.plate_number}` : 'Ambulance Unit';
            if (d.assigned_at || d.created_at) {
                events.push({
                    id: `evt-dispatch-${d.id || index}`,
                    time: d.assigned_at || d.created_at,
                    title: `Emergency Unit Dispatched (${ambPlate})`,
                    actor: d.dispatcher ? `${d.dispatcher.first_name} ${d.dispatcher.last_name}` : dispatcher,
                    isSystem: false,
                    badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
                    statusChange: { from: 'verified', to: 'assigned' },
                    remarks: `Assigned ${ambPlate} with driver ${d.driver ? `${d.driver.first_name} ${d.driver.last_name}` : 'Assigned Driver'} and ${d.crew?.length || 0} crew members.`,
                    icon: Truck
                });
            }
            if (d.arrived_at) {
                events.push({
                    id: `evt-arrived-${d.id || index}`,
                    time: d.arrived_at,
                    title: `Unit Arrived On Scene (${ambPlate})`,
                    actor: d.driver ? `${d.driver.first_name} ${d.driver.last_name}` : 'Ambulance Crew',
                    isSystem: false,
                    badgeColor: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30',
                    statusChange: { from: 'assigned', to: 'responding' },
                    remarks: 'Ambulance arrived at the incident site. Responders commenced triage/care.',
                    icon: MapPin
                });
            }
            if (d.completed_at && d.dispatch_status === 'completed') {
                events.push({
                    id: `evt-complete-${d.id || index}`,
                    time: d.completed_at,
                    title: `Dispatch Mission Concluded (${ambPlate})`,
                    actor: dispatcher,
                    isSystem: false,
                    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
                    statusChange: { from: 'responding', to: 'completed' },
                    remarks: 'Patient transported / incident care concluded successfully.',
                    icon: CheckCircle2
                });
            }
        });

        // 4. Audit dispatch_logs records
        logs.forEach((log: any) => {
            events.push({
                id: `evt-audit-${log.id}`,
                time: log.created_at,
                title: log.action?.name || 'Audit Action',
                actor: log.user ? `${log.user.first_name} ${log.user.last_name}` : 'System Automated',
                isSystem: log.action?.is_system_action ?? false,
                badgeColor: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-700/60 dark:text-slate-200 dark:border-slate-600',
                statusChange: { from: log.previous_status, to: log.new_status },
                remarks: log.remarks || '',
                icon: Activity
            });
        });

        // 5. Final resolution / rejection if not already explicitly present
        if (status === 'rejected') {
            const hasRejection = events.some(e => e.title.includes('Reject'));
            if (!hasRejection) {
                events.push({
                    id: 'evt-final-rejected',
                    time: incident.resolved_at || incident.updated_at,
                    title: 'Incident Rejected',
                    actor: verifiedBy ? `${verifiedBy.first_name} ${verifiedBy.last_name}` : dispatcher,
                    isSystem: false,
                    badgeColor: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
                    statusChange: { from: null, to: 'rejected' },
                    remarks: `Reason: ${incident.rejection_reason || 'N/A'} (Category: ${(incident.rejection_category || 'other').replace(/_/g, ' ')}${incident.is_prank ? ' - Flagged as Prank' : ''})`,
                    icon: XCircle
                });
            }
        } else if (status === 'resolved') {
            const hasResolved = events.some(e => e.title.includes('Resolved') || e.title.includes('Concluded'));
            if (!hasResolved) {
                events.push({
                    id: 'evt-final-resolved',
                    time: incident.resolved_at || incident.updated_at,
                    title: 'Incident Closed & Resolved',
                    actor: dispatcher,
                    isSystem: false,
                    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
                    statusChange: { from: null, to: 'resolved' },
                    remarks: 'All emergency response actions completed and incident closed.',
                    icon: CheckCircle2
                });
            }
        }

        // Sort chronologically
        events.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
        return events;
    }, [incident, callerName, callerPhone, dispatcher, dispatches, logs, status, verifiedBy]);

    const handlePrint = () => {
        printIncidentDetailReport(incident, {
            preparedBy: auth?.user ? `${auth.user.first_name} ${auth.user.last_name}` : dispatcher
        });
    };

    return (
        <Layout title={`Incident Log #${incident.id}`}>
            <Head title={`Dispatch Log Details - ${incident.reference_number || incident.id}`} />

            <div className="space-y-6">
                {/* Command-Center Header Banner (Master Reference Design) */}
                <div className="rounded-3xl p-6 bg-gradient-to-r from-slate-900 via-[#0d1527] to-slate-900 text-white border border-slate-800/80 shadow-xl relative overflow-hidden">
                    {/* Decorative ambient glows */}
                    <div className="absolute -top-24 -right-24 w-72 h-72 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
                    <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />

                    <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                        <div className="flex items-start gap-4 min-w-0">
                            <Link
                                href={backHref}
                                className="mt-0.5 p-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 hover:text-white transition-all shadow-sm shrink-0 backdrop-blur-md"
                                title="Back to Dispatch Logs"
                            >
                                <ArrowLeft className="w-5 h-5" />
                            </Link>

                            <div className="space-y-2 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black tracking-widest uppercase bg-rose-600/20 text-rose-400 border border-rose-500/30">
                                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                                        <span>Dispatch Logs &amp; Audit Trail</span>
                                    </span>

                                    <span
                                        className={clsx(
                                            'inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-extrabold border uppercase tracking-wider',
                                            status === 'pending'
                                                ? 'bg-amber-500/20 text-amber-200 border-amber-400/35'
                                                : status === 'verified'
                                                ? 'bg-blue-500/20 text-blue-200 border-blue-400/35'
                                                : status === 'assigned' || status === 'responding'
                                                ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/35'
                                                : status === 'resolved'
                                                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                                                : status === 'rejected'
                                                ? 'bg-rose-500/20 text-rose-200 border-rose-400/35'
                                                : 'bg-white/10 text-slate-200 border-white/20'
                                        )}
                                    >
                                        {status}
                                    </span>

                                    <span
                                        className={clsx(
                                            'inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-extrabold border uppercase tracking-wider',
                                            priority?.toLowerCase() === 'critical'
                                                ? 'bg-rose-500/20 text-rose-200 border-rose-400/35'
                                                : priority?.toLowerCase() === 'high'
                                                ? 'bg-orange-500/20 text-orange-200 border-orange-400/35'
                                                : 'bg-sky-500/20 text-sky-200 border-sky-400/35'
                                        )}
                                    >
                                        {priority} Priority
                                    </span>

                                    <span
                                        className={clsx(
                                            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold border uppercase tracking-wider',
                                            channelMeta.bannerBadge
                                        )}
                                    >
                                        <channelMeta.icon className="w-3 h-3" />
                                        <span>{channelMeta.label}</span>
                                    </span>
                                </div>

                                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                                    Incident History {incident.reference_number || `#${incident.id}`}
                                </h1>

                                <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                                    Review complete incident details, responder dispatch activities, and chronological event records.
                                </p>
                            </div>
                        </div>

                        {/* Print Official Incident Report Button */}
                        <div className="shrink-0">
                            <button
                                type="button"
                                onClick={handlePrint}
                                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F61509] hover:bg-[#d91207] text-white font-bold text-xs sm:text-sm shadow-lg shadow-red-600/30 transition-all cursor-pointer active:scale-95 border border-red-400/30"
                            >
                                <Printer className="w-4 h-4" />
                                <span>Print Official Incident Report</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Main Two-Column Content Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                    {/* Left Column: Incident Information, Reporter & Location, Dispatch Operations */}
                    <div className="space-y-6">
                        {/* Card 1: Incident Information */}
                        <div className="rounded-3xl bg-white/95 dark:bg-[#0c1220]/90 backdrop-blur-md border border-slate-200/90 dark:border-white/10 shadow-sm p-5 sm:p-6 text-slate-900 dark:text-white transition-all duration-200">
                            <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-200/80 dark:border-white/10">
                                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                                    <Info className="w-4 h-4" />
                                </div>
                                <div>
                                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                                        Incident Information
                                    </h2>
                                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                        Core details &amp; classification
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-4 text-xs">
                                <div>
                                    <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
                                        Incident Type
                                    </span>
                                    <span className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                                        {incident.incident_type?.name || incident.incident_type?.incident_type_name || 'Emergency Incident'}
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                                    <div>
                                        <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                                            Reported At
                                        </span>
                                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 font-mono">
                                            <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                            <span>
                                                {incident.reported_at
                                                    ? new Date(incident.reported_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
                                                    : new Date(incident.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                                            </span>
                                        </span>
                                    </div>
                                    <div>
                                        <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                                            Report Channel
                                        </span>
                                        <span
                                            className={clsx(
                                                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border',
                                                channelMeta.color
                                            )}
                                        >
                                            <channelMeta.icon className="w-3.5 h-3.5 shrink-0" />
                                            <span>{channelMeta.fullLabel}</span>
                                        </span>
                                    </div>
                                </div>

                                <div className="pt-1">
                                    <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                                        Narrative / Description
                                    </span>
                                    <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/10 text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 font-medium leading-relaxed">
                                        {incident.incident_description || incident.chief_complaint || 'No detailed narrative recorded.'}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Card 2: Reporter & Location */}
                        <div className="rounded-3xl bg-white/95 dark:bg-[#0c1220]/90 backdrop-blur-md border border-slate-200/90 dark:border-white/10 shadow-sm p-5 sm:p-6 text-slate-900 dark:text-white transition-all duration-200">
                            <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-200/80 dark:border-white/10">
                                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                                    <MapPin className="w-4 h-4" />
                                </div>
                                <div>
                                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                                        Reporter &amp; Location
                                    </h2>
                                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                        Caller origin and exact coordinates
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-4 text-xs">
                                <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-white/10 space-y-2">
                                    <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                                        Caller / Reporter
                                    </span>
                                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                                        <User className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                                        <span>{callerName}</span>
                                        {resident && (
                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                                                Resident
                                            </span>
                                        )}
                                    </div>
                                    {callerPhone !== 'N/A' && (
                                        <div className="flex items-center gap-2 text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 pl-6">
                                            <Phone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                            <span>{callerPhone}</span>
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                                        Incident Location
                                    </span>
                                    {(() => {
                                        const primaryPlace = typeof incident.place_of_incident === 'string' ? incident.place_of_incident.trim() : '';
                                        const secondaryAddress = (
                                            typeof incident.incident_address === 'string'
                                                ? incident.incident_address
                                                : (typeof incident.location === 'object'
                                                    ? incident.location?.location_name || incident.location?.name
                                                    : (typeof incident.location === 'string' ? incident.location : ''))
                                        )?.trim() || '';

                                        const isDifferent = secondaryAddress && primaryPlace && secondaryAddress.toLowerCase() !== primaryPlace.toLowerCase();
                                        const displayLocation = primaryPlace || secondaryAddress || 'Location Not Specified';

                                        return (
                                            <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-white/10 space-y-1.5">
                                                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                                                    {displayLocation}
                                                </div>
                                                {isDifferent && (
                                                    <div className="text-slate-700 dark:text-slate-300 text-xs font-medium">
                                                        {secondaryAddress}
                                                    </div>
                                                )}
                                                <div className="text-xs font-medium text-slate-600 dark:text-slate-300 pt-0.5">
                                                    Barangay:{' '}
                                                    <strong className="font-bold text-slate-900 dark:text-white">
                                                        {(typeof incident.barangay === 'object' ? incident.barangay?.barangay_name || incident.barangay?.name : incident.barangay) || 'Opol'}
                                                    </strong>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </div>

                                {incident.incident_latitude && incident.incident_longitude && (
                                    <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3">
                                        <div>
                                            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider block">
                                                Exact Coordinates
                                            </span>
                                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5 block">
                                                {Number(incident.incident_latitude).toFixed(6)}, {Number(incident.incident_longitude).toFixed(6)}
                                            </span>
                                        </div>
                                        <a
                                            href={`https://maps.google.com/?q=${incident.incident_latitude},${incident.incident_longitude}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors shrink-0"
                                            title="View on Google Maps"
                                        >
                                            <ExternalLink className="w-4 h-4" />
                                        </a>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Card 3: Dispatch Operations */}
                        <div className="rounded-3xl bg-white/95 dark:bg-[#0c1220]/90 backdrop-blur-md border border-slate-200/90 dark:border-white/10 shadow-sm p-5 sm:p-6 text-slate-900 dark:text-white transition-all duration-200">
                            <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-200/80 dark:border-white/10">
                                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200/80 dark:border-indigo-500/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                                    <Truck className="w-4 h-4" />
                                </div>
                                <div>
                                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                                        Dispatch Operations
                                    </h2>
                                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                        Personnel &amp; ambulance assignment
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-4 text-xs">
                                <div>
                                    <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                                        Handled By
                                    </span>
                                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                                        <UserCircle className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                        <span>{dispatcher}</span>
                                    </div>
                                </div>

                                <div>
                                    <div className="flex justify-between items-center mb-2">
                                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                                            Assigned Units ({dispatches.length})
                                        </span>
                                        <span className="font-bold text-slate-800 dark:text-slate-200">
                                            {responderCount} Responders
                                        </span>
                                    </div>

                                    {dispatches.length === 0 ? (
                                        <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 font-medium italic text-center">
                                            {status === 'rejected'
                                                ? 'No units dispatched (Incident was rejected/cancelled).'
                                                : 'No ambulance units assigned yet.'}
                                        </div>
                                    ) : (
                                        <div className="space-y-2.5">
                                            {dispatches.map((d: any, idx: number) => {
                                                const amb = d.ambulance;
                                                return (
                                                    <div
                                                        key={d.id || idx}
                                                        className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-white/10 space-y-1.5"
                                                    >
                                                        <div className="flex justify-between items-center gap-2">
                                                            <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                                                <Truck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                                                {amb?.plate_number ? `Ambulance ${amb.plate_number}` : 'Medical Unit'}
                                                            </span>
                                                            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 uppercase">
                                                                {d.dispatch_status}
                                                            </span>
                                                        </div>
                                                        {d.driver && (
                                                            <div className="text-xs text-slate-600 dark:text-slate-300">
                                                                Driver:{' '}
                                                                <strong className="font-bold text-slate-900 dark:text-white">
                                                                    {d.driver.first_name} {d.driver.last_name}
                                                                </strong>
                                                            </div>
                                                        )}
                                                        {d.crew && d.crew.length > 0 && (
                                                            <div className="text-xs text-slate-600 dark:text-slate-300">
                                                                Crew:{' '}
                                                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                                                    {d.crew.map((c: any) => `${c.first_name} ${c.last_name}`).join(', ')}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>

                                {/* Rejection Details Box if rejected */}
                                {status === 'rejected' && (
                                    <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30">
                                        <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-300 font-bold mb-1.5">
                                            <XCircle className="w-4 h-4" />
                                            <span>Rejection Audit Trail</span>
                                        </div>
                                        <div className="text-xs text-rose-900 dark:text-rose-200 space-y-1">
                                            <div>
                                                Category: <strong className="uppercase">{(incident.rejection_category || 'Other').replace(/_/g, ' ')}</strong>
                                            </div>
                                            <div>
                                                Prank Flag: <strong>{incident.is_prank ? 'Yes (Prank)' : 'No'}</strong>
                                            </div>
                                            <div>
                                                Reason: <strong>{incident.rejection_reason || 'N/A'}</strong>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Right Column: Complete Chronological Dispatch Timeline */}
                    <div className="lg:col-span-2">
                        <div className="rounded-3xl bg-white/95 dark:bg-[#0c1220]/90 backdrop-blur-md border border-slate-200/90 dark:border-white/10 shadow-sm p-5 sm:p-6 text-slate-900 dark:text-white transition-all duration-200">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-200/80 dark:border-white/10">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                                        <Clock className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                                            Chronological Dispatch Timeline
                                        </h2>
                                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                            Sequential lifecycle events and official audit ledger
                                        </p>
                                    </div>
                                </div>
                                <span className="inline-flex items-center self-start sm:self-auto text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200/90 dark:border-white/10 font-mono">
                                    {timeline.length} Recorded {timeline.length === 1 ? 'Event' : 'Events'}
                                </span>
                            </div>

                            {/* Timeline Tree */}
                            <div className="relative border-l-2 border-slate-200 dark:border-slate-700/80 ml-4 pl-7 space-y-5 pb-2">
                                {timeline.map((evt: any) => {
                                    const IconComponent = evt.icon || Activity;
                                    return (
                                        <div key={evt.id} className="relative group">
                                            {/* Node Icon on timeline connector */}
                                            <div
                                                className={clsx(
                                                    'absolute -left-[47px] top-1 w-9 h-9 rounded-xl border-2 border-white dark:border-[#0c1220] flex items-center justify-center shadow-sm transition-transform group-hover:scale-105',
                                                    evt.badgeColor
                                                )}
                                            >
                                                <IconComponent className="w-4 h-4" />
                                            </div>

                                            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-white/10 p-4 sm:p-5 transition-all hover:border-slate-300 dark:hover:border-white/20">
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <h3 className="text-sm sm:text-[15px] font-extrabold text-slate-900 dark:text-white tracking-tight">
                                                            {evt.title}
                                                        </h3>
                                                        {evt.isSystem && (
                                                            <span className="text-[10px] uppercase font-bold text-slate-700 dark:text-slate-300 bg-slate-200/90 dark:bg-slate-700 px-2 py-0.5 rounded-md">
                                                                Automated
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900/70 px-2.5 py-1 rounded-lg border border-slate-200/80 dark:border-white/10 self-start sm:self-auto whitespace-nowrap">
                                                        <Clock className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                                                        {new Date(evt.time).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
                                                    </span>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 dark:text-slate-300 mb-3">
                                                    <div className="flex items-center gap-1.5">
                                                        <UserCircle className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                                        <span>
                                                            Recorded by:{' '}
                                                            <strong className="font-bold text-slate-900 dark:text-white">
                                                                {evt.actor}
                                                            </strong>
                                                        </span>
                                                    </div>

                                                    {/* Status Badge transition if present */}
                                                    {evt.statusChange && (evt.statusChange.from || evt.statusChange.to) && (
                                                        <div className="flex items-center gap-1.5">
                                                            {evt.statusChange.from && (
                                                                <span className="px-2 py-0.5 rounded-md bg-slate-200/90 dark:bg-slate-700/80 text-slate-800 dark:text-slate-200 font-bold text-[10px] uppercase tracking-wider">
                                                                    {evt.statusChange.from}
                                                                </span>
                                                            )}
                                                            {evt.statusChange.from && evt.statusChange.to && (
                                                                <ChevronRight className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                                                            )}
                                                            {evt.statusChange.to && (
                                                                <span className="px-2.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-extrabold text-[10px] uppercase tracking-wider">
                                                                    {evt.statusChange.to}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Event Remarks */}
                                                {evt.remarks && (
                                                    <div className="text-xs sm:text-[13px] font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-[#0c1220]/80 p-3.5 rounded-xl border border-slate-200/80 dark:border-white/10 leading-relaxed">
                                                        {evt.remarks}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </Layout>
    );
}
