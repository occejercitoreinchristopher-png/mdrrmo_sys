import { useState, useEffect, useMemo } from 'react';
import { Head, Link, usePage } from '@inertiajs/react';
import AdminLayout from '@/admin/layouts/AdminLayout';
import DispatcherLayout from '@/dispatcher/layouts/DispatcherLayout';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import {
    Search,
    PhoneCall,
    AlertCircle,
    ChevronLeft,
    ChevronRight,
    Loader2,
    ArrowRight,
    Printer,
    SlidersHorizontal,
    X,
    RotateCcw,
    Truck,
    Shield,
    Calendar,
    MapPin,
    Flame,
    Radio,
    ChevronDown,
    ChevronUp,
    FileSpreadsheet,
    Smartphone,
    Users,
    CheckCircle2
} from 'lucide-react';
import { clsx } from 'clsx';
import { printDispatchLogsSummaryReport, printIncidentDetailReport } from '@/shared/utils/printDispatchReports';
import DispatchSummaryPrintModal from './DispatchSummaryPrintModal';

// Debounce hook
function useDebounce<T>(value: T, delay: number): T {
    const [debouncedValue, setDebouncedValue] = useState<T>(value);
    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedValue(value);
        }, delay);
        return () => clearTimeout(handler);
    }, [value, delay]);
    return debouncedValue;
}

interface DispatchLogsIndexProps {
    barangays?: string[];
    initialStatus?: string;
}

const OPOL_BARANGAYS_LIST = [
    'Awang', 'Bagocboc', 'Barra', 'Bonbon', 'Cauyonan',
    'Igpit', 'Limonda', 'Luyongbonbon', 'Malanang',
    'Nangcaon', 'Patag', 'Poblacion', 'Taboc', 'Tingalan'
];

const STATUS_TABS = [
    { value: '', label: 'All Incidents', dotColor: 'bg-slate-400' },
    { value: 'pending', label: 'Pending', dotColor: 'bg-amber-500' },
    { value: 'verified', label: 'Verified', dotColor: 'bg-blue-500' },
    { value: 'assigned', label: 'Assigned', dotColor: 'bg-indigo-500' },
    { value: 'responding', label: 'Responding', dotColor: 'bg-purple-500' },
    { value: 'resolved', label: 'Resolved', dotColor: 'bg-emerald-500' },
    { value: 'cancelled', label: 'Cancelled', dotColor: 'bg-slate-400' },
    { value: 'rejected', label: 'Rejected', dotColor: 'bg-rose-500' },
];

function getChannelMeta(reportSource?: string) {
    const src = String(reportSource || '').toLowerCase();
    if (src === 'walk_in' || src.includes('walk')) {
        return {
            label: 'Walk-In',
            color: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20',
            icon: Users,
        };
    }
    if (src === 'phone_sim' || src === 'dispatcher' || src.includes('phone') || src.includes('call') || src.includes('hotline')) {
        return {
            label: 'Phone/SIM',
            color: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',
            icon: PhoneCall,
        };
    }
    return {
        label: 'Mobile App',
        color: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20',
        icon: Smartphone,
    };
}

export default function DispatchLogsIndex({ barangays = OPOL_BARANGAYS_LIST, initialStatus = '' }: DispatchLogsIndexProps) {
    const { auth } = usePage<any>().props;
    const isAdmin = auth?.user?.role === 'admin';
    const Layout = isAdmin ? AdminLayout : DispatcherLayout;
    const baseUrl = isAdmin ? '/admin/dispatch-logs' : '/dispatcher/dispatch-logs';
    const apiEndpoint = isAdmin ? '/admin/dispatch-logs/api/fetch' : '/dispatcher/dispatch-logs/api/fetch';

    // Helper to get initial param from props or URL
    const getInitialParam = (key: string, fallback: string = '') => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            const val = params.get(key);
            if (val !== null && val !== undefined) return val;
        }
        return fallback;
    };

    // Filter states
    const [searchTerm, setSearchTerm] = useState(() => getInitialParam('search', ''));
    const debouncedSearch = useDebounce(searchTerm, 250);
    const [status, setStatus] = useState(() => initialStatus || getInitialParam('status', ''));
    const [priority, setPriority] = useState(() => getInitialParam('priority', ''));
    const [dateFilter, setDateFilter] = useState(() => getInitialParam('date', ''));
    const [startDate, setStartDate] = useState(() => getInitialParam('start_date', ''));
    const [endDate, setEndDate] = useState(() => getInitialParam('end_date', ''));
    const [barangay, setBarangay] = useState(() => getInitialParam('barangay', ''));
    const [reportSource, setReportSource] = useState(() => getInitialParam('report_source', ''));
    const [hasDispatches, setHasDispatches] = useState(() => getInitialParam('has_dispatches', ''));
    const [page, setPage] = useState(() => {
        const p = getInitialParam('page', '1');
        return parseInt(p, 10) || 1;
    });

    useEffect(() => {
        if (initialStatus) {
            setStatus(initialStatus);
        }
    }, [initialStatus]);

    // Keep browser URL synchronized with active filters without page reload
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (status) url.searchParams.set('status', status); else url.searchParams.delete('status');
            if (priority) url.searchParams.set('priority', priority); else url.searchParams.delete('priority');
            if (barangay) url.searchParams.set('barangay', barangay); else url.searchParams.delete('barangay');
            if (dateFilter) url.searchParams.set('date', dateFilter); else url.searchParams.delete('date');
            if (startDate) url.searchParams.set('start_date', startDate); else url.searchParams.delete('start_date');
            if (endDate) url.searchParams.set('end_date', endDate); else url.searchParams.delete('end_date');
            if (reportSource) url.searchParams.set('report_source', reportSource); else url.searchParams.delete('report_source');
            if (hasDispatches) url.searchParams.set('has_dispatches', hasDispatches); else url.searchParams.delete('has_dispatches');
            if (debouncedSearch) url.searchParams.set('search', debouncedSearch); else url.searchParams.delete('search');
            if (page > 1) url.searchParams.set('page', String(page)); else url.searchParams.delete('page');

            window.history.replaceState({}, '', url.toString());
        }
    }, [status, priority, barangay, dateFilter, startDate, endDate, reportSource, hasDispatches, debouncedSearch, page]);

    // Handle browser back/forward buttons (popstate)
    useEffect(() => {
        const onPopState = () => {
            if (typeof window !== 'undefined') {
                const params = new URLSearchParams(window.location.search);
                setStatus(params.get('status') || '');
                setPriority(params.get('priority') || '');
                setBarangay(params.get('barangay') || '');
                setDateFilter(params.get('date') || '');
                setStartDate(params.get('start_date') || '');
                setEndDate(params.get('end_date') || '');
                setReportSource(params.get('report_source') || '');
                setHasDispatches(params.get('has_dispatches') || '');
                setSearchTerm(params.get('search') || '');
                setPage(parseInt(params.get('page') || '1', 10) || 1);
            }
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, []);

    // Advanced secondary filter collapse toggle
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const [isPrinting, setIsPrinting] = useState(false);
    const [printDataset, setPrintDataset] = useState<any[]>([]);
    const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

    // Reset page on filter changes
    useEffect(() => {
        setPage(1);
    }, [debouncedSearch, status, priority, dateFilter, startDate, endDate, barangay, reportSource, hasDispatches]);

    // Active filters count
    const activeFiltersCount = useMemo(() => {
        let count = 0;
        if (debouncedSearch.trim()) count++;
        if (status) count++;
        if (priority) count++;
        if (dateFilter) count++;
        if (startDate || endDate) count++;
        if (barangay) count++;
        if (reportSource) count++;
        if (hasDispatches) count++;
        return count;
    }, [debouncedSearch, status, priority, dateFilter, startDate, endDate, barangay, reportSource, hasDispatches]);

    const fetchLogs = async ({ queryKey }: any) => {
        const [_key, params] = queryKey;
        const response = await axios.get(apiEndpoint, {
            params: {
                search: params.search,
                status: params.status,
                priority: params.priority,
                date: params.date,
                start_date: params.startDate,
                end_date: params.endDate,
                barangay: params.barangay,
                report_source: params.reportSource,
                has_dispatches: params.hasDispatches,
                page: params.pageNum,
                per_page: 15
            }
        });
        return response.data;
    };

    const { data, isLoading, isError, refetch, isFetching } = useQuery({
        queryKey: [
            'dispatchLogs',
            {
                search: debouncedSearch,
                status,
                priority,
                date: dateFilter,
                startDate,
                endDate,
                barangay,
                reportSource,
                hasDispatches,
                pageNum: page
            }
        ],
        queryFn: fetchLogs,
        placeholderData: (previousData) => previousData,
        staleTime: 5000,
        refetchInterval: 15000, // automatic background sync fallback
        retry: 1,
    });

    // Automatic Real-Time WebSockets Listener (Echo)
    // Instantly refreshes when a dispatch or incident event occurs anywhere in the system
    useEffect(() => {
        // @ts-ignore
        if (typeof window !== 'undefined' && window.Echo) {
            // @ts-ignore
            const channel = window.Echo.private('dispatcher');

            const handleRealtimeUpdate = () => {
                refetch();
            };

            const realtimeEvents = [
                'IncidentCreated',
                'IncidentVerified',
                'IncidentRejected',
                'IncidentCancelled',
                'DispatchCreated',
                'DispatchAccepted',
                'DispatchStatusUpdated',
                'DispatchCompleted',
                'ResponderStatusUpdated',
                'PatientCareRecordSubmitted'
            ];

            realtimeEvents.forEach((eventName) => {
                channel.listen(eventName, handleRealtimeUpdate);
                channel.listen(`.${eventName}`, handleRealtimeUpdate);
            });

            return () => {
                realtimeEvents.forEach((eventName) => {
                    channel.stopListening(eventName);
                    channel.stopListening(`.${eventName}`);
                });
            };
        }
    }, [refetch]);

    const clearAllFilters = () => {
        setSearchTerm('');
        setStatus('');
        setPriority('');
        setDateFilter('');
        setStartDate('');
        setEndDate('');
        setBarangay('');
        setReportSource('');
        setHasDispatches('');
        setPage(1);
    };

    const handleOpenPrintPreview = async () => {
        if (!data?.total || data.total === 0) return;

        setIsPrinting(true);
        try {
            let recordsToPrint = data.data || [];

            // If total matching records exceed current page (15), fetch all filtered records so report preview is complete!
            if (data.total > recordsToPrint.length) {
                const response = await axios.get(apiEndpoint, {
                    params: {
                        search: debouncedSearch,
                        status,
                        priority,
                        date: dateFilter,
                        start_date: startDate,
                        end_date: endDate,
                        barangay,
                        report_source: reportSource,
                        has_dispatches: hasDispatches,
                        page: 1,
                        per_page: Math.min(data.total, 500)
                    }
                });
                if (response.data?.data && Array.isArray(response.data.data)) {
                    recordsToPrint = response.data.data;
                }
            }

            setPrintDataset(recordsToPrint);
            setIsPrintModalOpen(true);
        } catch (err) {
            console.error('Failed to fetch full print dataset, falling back to loaded records:', err);
            setPrintDataset(data.data || []);
            setIsPrintModalOpen(true);
        } finally {
            setIsPrinting(false);
        }
    };

    return (
        <Layout title="Dispatch Logs & Incident Audit">
            <Head title="Dispatch Logs & Audit Trail" />

            <div className="space-y-6">

                {/* Command-Center Header Banner */}
                <div className="rounded-3xl p-6 bg-gradient-to-r from-slate-900 via-[#0d1527] to-slate-900 text-white border border-slate-800/80 shadow-xl relative overflow-hidden">
                    {/* Decorative glows */}
                    <div className="absolute -top-24 -right-24 w-72 h-72 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
                    <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />

                    <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                        <div className="space-y-2">
                            <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black tracking-widest uppercase bg-rose-600/20 text-rose-400 border border-rose-500/30">
                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                                    <span>Operations Fleet &amp; Incident Audit</span>
                                </span>
                            </div>

                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
                                <PhoneCall className="w-6 h-6 text-[#F61509] shrink-0" />
                                <span>Dispatch Logs &amp; Audit Trail</span>
                            </h1>

                            <p className="text-xs sm:text-sm text-slate-300 mt-0.5 max-w-2xl">
                                Monitor complete operational incident history, responder team deployments, and chronological audit trail.
                            </p>
                        </div>

                        {/* Top Action Buttons */}
                        <div className="shrink-0">
                            <button
                                type="button"
                                onClick={handleOpenPrintPreview}
                                disabled={!data?.data || data.data.length === 0 || isPrinting}
                                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F61509] hover:bg-[#d91207] text-white font-bold text-xs sm:text-sm shadow-lg shadow-red-600/30 transition-all cursor-pointer active:scale-95 border border-red-400/30 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isPrinting ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                                ) : (
                                    <Printer className="w-4 h-4" />
                                )}
                                <span>{isPrinting ? 'Preparing Preview...' : 'Print Summary Report'}</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* UNIFIED COMMAND FILTERS CARD */}
                <div className="rounded-3xl bg-gradient-to-r from-slate-900 via-[#0d1527] to-slate-900 border border-slate-800/80 shadow-2xl relative overflow-hidden flex flex-col text-white">
                    {/* Decorative glows */}
                    <div className="absolute -top-32 -right-32 w-80 h-80 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
                    <div className="absolute -bottom-32 -left-32 w-80 h-80 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />

                    {/* 1. Status Filter Segmented Control Tabs */}
                    <div className="p-3 sm:px-5 sm:py-3.5 border-b border-slate-800/80 bg-slate-950/40 relative z-10">
                        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-800/70 border border-slate-700/50 overflow-x-auto scrollbar-none py-0.5">
                            {STATUS_TABS.map((tab) => {
                                const isSelected = status === tab.value;
                                return (
                                    <button
                                        key={tab.value}
                                        type="button"
                                        onClick={() => setStatus(tab.value)}
                                        className={clsx(
                                            'inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer select-none',
                                            isSelected
                                                ? 'bg-[#F61509] text-white shadow-sm shadow-red-600/30'
                                                : 'text-slate-400 hover:text-white hover:bg-white/5'
                                        )}
                                    >
                                        <span className={clsx('w-2 h-2 rounded-full shrink-0', tab.dotColor)} />
                                        <span>{tab.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* 2. Main Filters Toolbar (Search + Select Controls) */}
                    <div className="p-4 sm:p-5 space-y-4 relative z-10">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">

                            {/* Search Field (takes 5 columns on desktop) */}
                            <div className="lg:col-span-5 relative w-full">
                                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    type="text"
                                    placeholder="Search reference #, caller, phone, or location..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="w-full pl-10 pr-9 py-2.5 bg-slate-800/60 border border-slate-700/60 rounded-xl text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/30 transition-all shadow-xs"
                                />
                                {searchTerm && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchTerm('')}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                )}
                                {isFetching && (
                                    <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#F61509] animate-spin" />
                                )}
                            </div>

                            {/* Priority Select (takes 2 columns) */}
                            <div className="lg:col-span-2">
                                <select
                                    value={priority}
                                    onChange={(e) => setPriority(e.target.value)}
                                    className="w-full px-3 py-2.5 bg-slate-800/60 border border-slate-700/60 rounded-xl text-xs sm:text-sm font-medium text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/30 transition-all cursor-pointer shadow-xs"
                                >
                                    <option value="" className="bg-slate-900 text-slate-200">All Priorities</option>
                                    <option value="Critical" className="bg-slate-900 text-slate-200">🔴 Critical</option>
                                    <option value="High" className="bg-slate-900 text-slate-200">🟠 High Priority</option>
                                    <option value="Moderate" className="bg-slate-900 text-slate-200">🟡 Moderate</option>
                                </select>
                            </div>

                            {/* Barangay Select (takes 2 columns) */}
                            <div className="lg:col-span-2">
                                <select
                                    value={barangay}
                                    onChange={(e) => setBarangay(e.target.value)}
                                    className="w-full px-3 py-2.5 bg-slate-800/60 border border-slate-700/60 rounded-xl text-xs sm:text-sm font-medium text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/30 transition-all cursor-pointer shadow-xs"
                                >
                                    <option value="" className="bg-slate-900 text-slate-200">All 14 Barangays</option>
                                    {barangays.map((b) => (
                                        <option key={b} value={b} className="bg-slate-900 text-slate-200">
                                            Brgy. {b}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Timeframe Presets Select (takes 2 columns) */}
                            <div className="lg:col-span-2">
                                <select
                                    value={dateFilter}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setDateFilter(val);
                                        if (val !== 'custom') {
                                            setStartDate('');
                                            setEndDate('');
                                        }
                                    }}
                                    className="w-full px-3 py-2.5 bg-slate-800/60 border border-slate-700/60 rounded-xl text-xs sm:text-sm font-medium text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/30 transition-all cursor-pointer shadow-xs"
                                >
                                    <option value="" className="bg-slate-900 text-slate-200">All Time</option>
                                    <option value="today" className="bg-slate-900 text-slate-200">Today</option>
                                    <option value="yesterday" className="bg-slate-900 text-slate-200">Yesterday</option>
                                    <option value="this_week" className="bg-slate-900 text-slate-200">This Week</option>
                                    <option value="this_month" className="bg-slate-900 text-slate-200">This Month</option>
                                    <option value="this_year" className="bg-slate-900 text-slate-200">This Year</option>
                                    <option value="custom" className="bg-slate-900 text-slate-200">📅 Custom Date Range...</option>
                                </select>
                            </div>

                            {/* More Filters Toggle Button (takes 1 column) */}
                            <div className="lg:col-span-1 flex items-center justify-end">
                                <button
                                    type="button"
                                    onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                                    className={clsx(
                                        'w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all border cursor-pointer',
                                        showAdvancedFilters || reportSource || hasDispatches || startDate || endDate
                                            ? 'bg-red-500/20 text-red-400 border-red-500/30'
                                            : 'bg-slate-800/60 text-slate-300 border-slate-700/60 hover:text-white hover:bg-slate-700/50'
                                    )}
                                    title="Toggle additional filter options"
                                >
                                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                                    <span className="hidden xl:inline">More</span>
                                    {showAdvancedFilters ? (
                                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                </button>
                            </div>

                        </div>

                        {/* 3. Expandable Secondary Filters Strip (Channel, Fleet & Custom Date) */}
                        {(showAdvancedFilters || dateFilter === 'custom' || startDate || endDate || reportSource || hasDispatches) && (
                            <div className="pt-3 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-950/40 p-3 rounded-xl animate-fadeIn">
                                {/* Report Channel */}
                                <div>
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                        Report Channel
                                    </label>
                                    <select
                                        value={reportSource}
                                        onChange={(e) => setReportSource(e.target.value)}
                                        className="w-full text-xs sm:text-sm px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/30 cursor-pointer shadow-xs"
                                    >
                                        <option value="" className="bg-slate-900 text-slate-200">All Report Channels</option>
                                        <option value="mobile_app" className="bg-slate-900 text-slate-200">Citizen Mobile App</option>
                                        <option value="phone_call" className="bg-slate-900 text-slate-200">Phone / SIM Hotline</option>
                                        <option value="walk_in" className="bg-slate-900 text-slate-200">Walk-in / Direct</option>
                                    </select>
                                </div>

                                {/* Fleet Assignment */}
                                <div>
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                        Fleet Assignment
                                    </label>
                                    <select
                                        value={hasDispatches}
                                        onChange={(e) => setHasDispatches(e.target.value)}
                                        className="w-full text-xs sm:text-sm px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/30 cursor-pointer shadow-xs"
                                    >
                                        <option value="" className="bg-slate-900 text-slate-200">All Fleet Dispatches</option>
                                        <option value="yes" className="bg-slate-900 text-slate-200">With Assigned Ambulance</option>
                                        <option value="no" className="bg-slate-900 text-slate-200">No Dispatches Yet</option>
                                    </select>
                                </div>

                                {/* Custom Start Date */}
                                <div>
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                        From (Start Date)
                                    </label>
                                    <input
                                        type="date"
                                        title="Start Date"
                                        value={startDate}
                                        onChange={(e) => {
                                            setStartDate(e.target.value);
                                            setDateFilter('custom');
                                        }}
                                        className="w-full text-xs sm:text-sm px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/30 shadow-xs"
                                    />
                                </div>

                                {/* Custom End Date */}
                                <div>
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                        To (End Date)
                                    </label>
                                    <input
                                        type="date"
                                        title="End Date"
                                        value={endDate}
                                        onChange={(e) => {
                                            setEndDate(e.target.value);
                                            setDateFilter('custom');
                                        }}
                                        className="w-full text-xs sm:text-sm px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 text-slate-200 focus:outline-none focus:ring-2 focus:ring-red-500/30 shadow-xs"
                                    />
                                </div>
                            </div>
                        )}

                        {/* 4. Active Filter Chips & Counter Strip */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs text-slate-400">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span>
                                    Showing <strong className="text-white font-semibold">{data?.data?.length || 0}</strong> of <strong className="text-white font-semibold">{data?.total || 0}</strong> records
                                </span>

                                {activeFiltersCount > 0 && (
                                    <>
                                        <span className="text-slate-600">|</span>

                                        {status && (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-red-500/20 text-red-400 border border-red-500/30">
                                                <span>Status: <strong className="capitalize">{status}</strong></span>
                                                <button type="button" onClick={() => setStatus('')} className="hover:opacity-75 cursor-pointer">
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </span>
                                        )}

                                        {priority && (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                                                <span>Priority: <strong>{priority}</strong></span>
                                                <button type="button" onClick={() => setPriority('')} className="hover:opacity-75 cursor-pointer">
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </span>
                                        )}

                                        {barangay && (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-rose-500/20 text-rose-400 border border-rose-500/30">
                                                <MapPin className="w-3 h-3" />
                                                <span>Brgy: <strong>{barangay}</strong></span>
                                                <button type="button" onClick={() => setBarangay('')} className="hover:opacity-75 cursor-pointer">
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </span>
                                        )}

                                        {dateFilter && dateFilter !== 'custom' && (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                                <Calendar className="w-3 h-3" />
                                                <span className="capitalize">Range: <strong>{dateFilter.replace('_', ' ')}</strong></span>
                                                <button type="button" onClick={() => setDateFilter('')} className="hover:opacity-75 cursor-pointer">
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </span>
                                        )}

                                        {(startDate || endDate) && (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                                <Calendar className="w-3 h-3" />
                                                <span>Dates: <strong>{startDate || 'Any'} ~ {endDate || 'Now'}</strong></span>
                                                <button type="button" onClick={() => { setStartDate(''); setEndDate(''); if (dateFilter === 'custom') setDateFilter(''); }} className="hover:opacity-75 cursor-pointer">
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </span>
                                        )}

                                        {reportSource && (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                                                <span>Source: <strong className="capitalize">{reportSource.replace('_', ' ')}</strong></span>
                                                <button type="button" onClick={() => setReportSource('')} className="hover:opacity-75 cursor-pointer">
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </span>
                                        )}

                                        {hasDispatches && (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-blue-500/20 text-blue-400 border border-blue-500/30">
                                                <Truck className="w-3 h-3" />
                                                <span>Fleet: <strong>{hasDispatches === 'yes' ? 'Dispatched' : 'None'}</strong></span>
                                                <button type="button" onClick={() => setHasDispatches('')} className="hover:opacity-75 cursor-pointer">
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </span>
                                        )}
                                    </>
                                )}
                            </div>

                            {activeFiltersCount > 0 && (
                                <button
                                    type="button"
                                    onClick={clearAllFilters}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-400 hover:text-red-300 transition-colors cursor-pointer"
                                >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Reset All Filters</span>
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {/* FULL-WIDTH DATA TABLE CARD */}
                <div className="rounded-3xl bg-white/95 dark:bg-[#0c1220]/90 backdrop-blur-md border border-slate-200/90 dark:border-white/10 shadow-sm overflow-hidden relative text-slate-900 dark:text-white transition-all duration-200">
                    {isLoading && (
                        <div className="absolute inset-0 z-20 bg-white/70 dark:bg-slate-950/60 backdrop-blur-sm flex items-center justify-center">
                            <Loader2 className="w-8 h-8 text-[#F61509] animate-spin" />
                        </div>
                    )}

                    <div className="overflow-x-auto min-h-[440px] relative z-10">
                        <table className="w-full text-sm text-left border-collapse">
                            <thead className="text-[10px] uppercase font-bold text-slate-700 dark:text-slate-300 tracking-wider bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-200/90 dark:border-white/10">
                                <tr>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Incident ID</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Emergency Type</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Barangay</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Date Reported</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Caller</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Status</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Priority</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Dispatcher</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Verified Time</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Resources</th>
                                    <th className="px-4 py-3.5 font-bold whitespace-nowrap">Last Action</th>
                                    <th className="px-4 py-3.5 font-bold text-right whitespace-nowrap">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                                {isError && (
                                    <tr>
                                        <td colSpan={12} className="px-5 py-12 text-center text-rose-600 dark:text-rose-400 font-medium">
                                            Failed to load dispatch logs. Please check your connection and try again.
                                        </td>
                                    </tr>
                                )}

                                {!isError && data?.data?.length === 0 ? (
                                    <tr>
                                        <td colSpan={12} className="px-5 py-16 text-center">
                                            <div className="inline-flex flex-col items-center">
                                                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3 text-slate-400">
                                                    <AlertCircle className="w-6 h-6" />
                                                </div>
                                                <span className="text-slate-900 dark:text-white font-semibold text-sm">
                                                    No incident records match your criteria
                                                </span>
                                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                                                    Try clearing or adjusting the selected status tabs, priority, date range, or keywords.
                                                </p>
                                                {activeFiltersCount > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={clearAllFilters}
                                                        className="mt-3 text-xs font-semibold text-[#F61509] hover:underline cursor-pointer"
                                                    >
                                                        Reset All Filters
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    data?.data?.map((incident: any) => {
                                        const logs = incident.dispatch_logs || [];
                                        const latestLog = logs[0] || null;
                                        const verifiedBy = incident.verified_by_user || incident.verified_by || incident.verifiedBy;
                                        const dispatcher = latestLog?.user
                                            ? `${latestLog.user.first_name} ${latestLog.user.last_name}`
                                            : (verifiedBy ? `${verifiedBy.first_name} ${verifiedBy.last_name}` : '—');

                                        const isPending = incident.incident_status === 'pending';
                                        const verificationLog = [...logs].reverse().find(l => l.new_status === 'verified');

                                        const dispatches = incident.dispatches || [];
                                        const ambulances = dispatches.map((d: any) => d.ambulance?.plate_number).filter(Boolean).join(', ');
                                        const crewCount = dispatches.reduce((acc: number, d: any) => acc + (d.crew?.length || 0), 0);

                                        const caller = incident.caller_name || (incident.resident ? `${incident.resident.first_name} ${incident.resident.last_name}` : 'Public Caller');
                                        const phone = incident.caller_phone_number || incident.resident?.phone_number;

                                        const barangayDisplay = (typeof incident.barangay === 'object' ? incident.barangay?.barangay_name || incident.barangay?.name : incident.barangay) || '—';

                                        return (
                                            <tr key={incident.id} className="hover:bg-slate-50/90 dark:hover:bg-white/[0.04] transition-colors group">
                                                {/* 1. Incident ID */}
                                                <td className="px-4 py-4 align-top whitespace-nowrap">
                                                    <div className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                                        {incident.reference_number || `#${incident.id}`}
                                                    </div>
                                                    <div className="mt-1">
                                                        {(() => {
                                                            const channel = getChannelMeta(incident.report_source);
                                                            const ChannelIcon = channel.icon;
                                                            return (
                                                                <span className={clsx(
                                                                    "inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border tracking-wider uppercase",
                                                                    channel.color
                                                                )}>
                                                                    <ChannelIcon className="w-2.5 h-2.5" />
                                                                    <span>{channel.label}</span>
                                                                </span>
                                                            );
                                                        })()}
                                                    </div>
                                                </td>

                                                {/* 2. Emergency Type */}
                                                <td className="px-4 py-4 align-top">
                                                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                                        {incident.incident_type?.incident_type_name || incident.incident_type?.name || 'Emergency'}
                                                    </span>
                                                </td>

                                                {/* 3. Barangay (Dedicated Column - Barangay Only) */}
                                                <td className="px-4 py-4 align-top whitespace-nowrap">
                                                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                                                        <MapPin className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0" />
                                                        <span>
                                                            {barangayDisplay}
                                                        </span>
                                                    </div>
                                                </td>

                                                {/* 4. Date Reported */}
                                                <td className="px-4 py-4 align-top whitespace-nowrap">
                                                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                                        {new Date(incident.created_at).toLocaleDateString()}
                                                    </div>
                                                    <div className="text-[10px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                                                        {new Date(incident.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                    </div>
                                                </td>

                                                {/* 5. Caller */}
                                                <td className="px-4 py-4 align-top">
                                                    <div className="text-xs text-slate-900 dark:text-white font-semibold truncate max-w-[140px]" title={caller}>
                                                        {caller}
                                                    </div>
                                                    {phone && (
                                                        <div className="text-[10px] text-slate-700 dark:text-slate-300 font-mono font-medium mt-0.5">
                                                            {phone}
                                                        </div>
                                                    )}
                                                </td>

                                                {/* 6. Status */}
                                                <td className="px-4 py-4 align-top whitespace-nowrap">
                                                    <span className={clsx(
                                                        "inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold ring-1 ring-inset uppercase",
                                                        isPending ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 ring-amber-500/30' :
                                                            incident.incident_status === 'verified' ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400 ring-blue-500/30' :
                                                                incident.incident_status === 'assigned' || incident.incident_status === 'responding' ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 ring-indigo-500/30' :
                                                                    incident.incident_status === 'resolved' ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 ring-emerald-500/30' :
                                                                        incident.incident_status === 'cancelled' ? 'bg-slate-100 dark:bg-slate-700/40 text-slate-600 dark:text-slate-300 ring-slate-300 dark:ring-slate-600/30' :
                                                                            incident.incident_status === 'rejected' ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 ring-rose-500/30' :
                                                                                'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 ring-slate-300 dark:ring-slate-700/30'
                                                    )}>
                                                        {incident.incident_status}
                                                    </span>
                                                </td>

                                                {/* 7. Priority */}
                                                <td className="px-4 py-4 align-top whitespace-nowrap">
                                                    {incident.priority ? (
                                                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                                                            <span
                                                                className={clsx(
                                                                    'w-2 h-2 rounded-full shrink-0',
                                                                    incident.priority.toLowerCase() === 'critical' ? 'bg-red-500' :
                                                                        incident.priority.toLowerCase() === 'high' ? 'bg-amber-500' : 'bg-blue-500'
                                                                )}
                                                            />
                                                            <span>{incident.priority}</span>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                                                    )}
                                                </td>

                                                {/* 8. Dispatcher (Clean Name) */}
                                                <td className="px-5 py-4 align-top whitespace-nowrap">
                                                    <div className="text-[13.5px] font-medium text-slate-800 dark:text-slate-200">
                                                        {dispatcher}
                                                    </div>
                                                </td>

                                                {/* 9. Verified Time (Dedicated Column) */}
                                                <td className="px-5 py-4 align-top whitespace-nowrap">
                                                    {verificationLog ? (
                                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 shadow-xs">
                                                            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                                            <span>{new Date(verificationLog.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">—</span>
                                                    )}
                                                </td>

                                                {/* 10. Resources */}
                                                <td className="px-5 py-4 align-top">
                                                    {dispatches.length > 0 ? (
                                                        <div className="text-xs space-y-0.5">
                                                            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                                                                <Truck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                                                <span>{ambulances || 'Assigned'}</span>
                                                            </div>
                                                            <div className="text-[11px] text-slate-700 dark:text-slate-300 font-medium pl-5">
                                                                {crewCount} Responders
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-slate-600 dark:text-slate-400 font-medium italic">No dispatches</span>
                                                    )}
                                                </td>

                                                {/* 11. Last Action */}
                                                <td className="px-5 py-4 align-top whitespace-nowrap">
                                                    {latestLog ? (
                                                        <>
                                                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                                                {latestLog.action?.name}
                                                            </div>
                                                            <div className="text-[10px] text-slate-600 dark:text-slate-300 mt-0.5 font-medium">
                                                                {new Date(latestLog.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <span className="text-xs text-slate-600 dark:text-slate-400 font-medium italic">
                                                            {incident.incident_status === 'rejected' ? 'Rejected' : incident.incident_status === 'cancelled' ? 'Cancelled' : 'Reported'}
                                                        </span>
                                                    )}
                                                </td>

                                                {/* 12. Action buttons */}
                                                <td className="px-5 py-4 align-top text-right whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => printIncidentDetailReport(incident, { preparedBy: auth?.user ? `${auth.user.first_name} ${auth.user.last_name}` : dispatcher })}
                                                            title="Print Incident Report"
                                                            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700/60 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-all shadow-xs cursor-pointer active:scale-95"
                                                        >
                                                            <Printer className="w-3.5 h-3.5" />
                                                        </button>

                                                        <Link
                                                            href={typeof window !== 'undefined' && window.location.search ? `${baseUrl}/${incident.id}${window.location.search}` : (status ? `${baseUrl}/${incident.id}?status=${encodeURIComponent(status)}` : `${baseUrl}/${incident.id}`)}
                                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F61509] hover:bg-[#d91207] text-white font-bold text-xs rounded-xl shadow-md shadow-red-600/30 transition-all border border-red-400/30 active:scale-95 group-hover:scale-105"
                                                        >
                                                            <span>View History</span>
                                                            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                                                        </Link>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pagination */}
                    {data?.last_page > 1 && (
                        <div className="px-5 py-3.5 border-t border-slate-200/90 dark:border-white/10 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/50 relative z-10">
                            <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">
                                Showing <span className="font-semibold text-slate-900 dark:text-white">{data.from}</span> to <span className="font-semibold text-slate-900 dark:text-white">{data.to}</span> of <span className="font-semibold text-slate-900 dark:text-white">{data.total}</span> entries
                            </span>

                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => setPage(p => Math.max(1, p - 1))}
                                    disabled={page === 1}
                                    className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </button>

                                <div className="flex gap-1">
                                    {data.links?.filter((l: any) => !l.label.includes('Previous') && !l.label.includes('Next')).map((link: any, index: number) => {
                                        const pageNum = parseInt(link.label);
                                        if (isNaN(pageNum)) return (
                                            <span key={index} className="px-2.5 py-1 text-xs text-slate-400 dark:text-slate-500">...</span>
                                        );
                                        return (
                                            <button
                                                key={index}
                                                type="button"
                                                onClick={() => setPage(pageNum)}
                                                className={clsx(
                                                    "px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer",
                                                    link.active
                                                        ? "bg-[#F61509] text-white shadow-xs font-bold"
                                                        : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                                                )}
                                            >
                                                {pageNum}
                                            </button>
                                        );
                                    })}
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setPage(p => Math.min(data.last_page, p + 1))}
                                    disabled={page === data.last_page}
                                    className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    )}
                </div>

            </div>

            {/* Official Dispatch Summary Print Preview Modal */}
            <DispatchSummaryPrintModal
                isOpen={isPrintModalOpen}
                onClose={() => setIsPrintModalOpen(false)}
                incidents={printDataset}
                totalCount={data?.total || printDataset.length}
                filters={{
                    search: debouncedSearch,
                    status,
                    priority,
                    barangay,
                    date: dateFilter,
                    startDate,
                    endDate,
                    reportSource,
                    hasDispatches,
                }}
                currentUser={auth?.user}
            />
        </Layout>
    );
}
