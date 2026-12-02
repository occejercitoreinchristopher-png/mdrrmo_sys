import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    Sparkles,
    RefreshCw,
    Clock,
    AlertCircle,
    ShieldCheck,
    Activity,
    Tag,
    Ambulance,
    Users,
    MapPin,
    Lightbulb,
    AlertTriangle,
    Info,
    CheckCircle2,
} from 'lucide-react';
import Modal from '@/shared/components/Modal';

export interface OperationalReasoningItem {
    key: string;
    title: string;
    statement: string;
}

export interface OperationalInsightItem {
    key: string;
    severity: 'critical' | 'warning' | 'info' | string;
    statement: string;
}

export interface OperationalSummaryPayload {
    summary?: string;
    reasoning?: OperationalReasoningItem[];
    insights?: OperationalInsightItem[];
    data_hash?: string;
    updated_at?: string;
    updated_at_human?: string;
    source?: string;
    changed?: boolean;
}

interface OperationalSummaryModalProps {
    initialSummary?: OperationalSummaryPayload;
    darkSurface?: boolean;
}

const REASONING_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
    incident_status: Activity,
    emergency_classification: Tag,
    fleet_readiness: Ambulance,
    personnel_availability: Users,
    geographical_incident: MapPin,
};

export default function OperationalSummaryModal({
    initialSummary,
    darkSurface = false,
}: OperationalSummaryModalProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [summary, setSummary] = useState<string>(initialSummary?.summary || '');
    const [reasoning, setReasoning] = useState<OperationalReasoningItem[]>(
        Array.isArray(initialSummary?.reasoning) ? initialSummary.reasoning : []
    );
    const [insights, setInsights] = useState<OperationalInsightItem[]>(
        Array.isArray(initialSummary?.insights) ? initialSummary.insights : []
    );
    const [dataHash, setDataHash] = useState<string>(initialSummary?.data_hash || '');
    const [updatedAt, setUpdatedAt] = useState<string>(initialSummary?.updated_at || '');
    const [loading, setLoading] = useState<boolean>(false);
    const [recentlyUpdated, setRecentlyUpdated] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    const dataHashRef = useRef<string>(dataHash);
    const updateBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        dataHashRef.current = dataHash;
    }, [dataHash]);

    const applyPayloadIfChanged = useCallback((payload: OperationalSummaryPayload, showUpdatedIndicator = false) => {
        if (!payload) return;

        const incomingHash = payload.data_hash || '';
        const hasMissingLocalSections = reasoning.length === 0 && Array.isArray(payload.reasoning) && payload.reasoning.length > 0;
        const hashChanged = Boolean(incomingHash && incomingHash !== dataHashRef.current);

        if (!hashChanged && !hasMissingLocalSections && dataHashRef.current !== '') {
            return;
        }

        if (payload.summary) {
            setSummary(payload.summary);
        }
        if (Array.isArray(payload.reasoning)) {
            setReasoning(payload.reasoning);
        }
        if (Array.isArray(payload.insights)) {
            setInsights(payload.insights);
        }
        if (incomingHash) {
            dataHashRef.current = incomingHash;
            setDataHash(incomingHash);
        }
        if (payload.updated_at) {
            setUpdatedAt(payload.updated_at);
        }
        setError(null);

        if (showUpdatedIndicator && hashChanged) {
            setRecentlyUpdated(true);
            if (updateBannerTimerRef.current) {
                clearTimeout(updateBannerTimerRef.current);
            }
            updateBannerTimerRef.current = setTimeout(() => {
                setRecentlyUpdated(false);
            }, 3000);
        }
    }, [reasoning.length]);

    // Sync from Inertia initialSummary prop ONLY when database hash actually changed
    useEffect(() => {
        if (initialSummary) {
            applyPayloadIfChanged(initialSummary, isOpen);
        }
    }, [initialSummary, isOpen, applyPayloadIfChanged]);

    // Live endpoint helper based on current route
    const getEndpoint = () => {
        if (typeof window !== 'undefined' && window.location.pathname.startsWith('/dispatcher')) {
            return '/dispatcher/dashboard/ai-summary';
        }
        return '/admin/dashboard/ai-summary';
    };

    // Change-only sync: fetches from backend with current data_hash and updates UI ONLY if database values changed
    const checkForDataChanges = useCallback(async (showSpinnerIfEmpty = false, showUpdatedBadge = true) => {
        if (showSpinnerIfEmpty && !summary && reasoning.length === 0) {
            setLoading(true);
        }

        try {
            const currentHash = dataHashRef.current;
            const url = currentHash
                ? `${getEndpoint()}?hash=${encodeURIComponent(currentHash)}`
                : getEndpoint();

            const response = await fetch(url, {
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                },
            });

            if (response.ok) {
                const data: OperationalSummaryPayload = await response.json();
                if (data?.changed !== false || reasoning.length === 0) {
                    applyPayloadIfChanged(data, showUpdatedBadge);
                }
            }
        } catch {
            // Silently retain current template data on network glitch
        } finally {
            setLoading(false);
        }
    }, [summary, reasoning.length, applyPayloadIfChanged]);

    // Sync ONLY when: (1) modal opens, (2) a real-time operational event fires, or (3) a silent hash check detects real DB changes
    useEffect(() => {
        if (!isOpen) return;

        // 1. Quiet check on open (only updates UI if DB data_hash differs)
        checkForDataChanges(true, false);

        // 2. Immediate sync when real-time WebSocket event occurs
        const handleOperationalEvent = () => {
            checkForDataChanges(false, true);
        };
        window.addEventListener('mdrrmo-operational-data-changed', handleOperationalEvent);

        // 3. Silent fallback hash check (does not blink or alter UI unless DB metrics changed)
        const intervalId = setInterval(() => {
            if (typeof document !== 'undefined' && !document.hidden) {
                checkForDataChanges(false, true);
            }
        }, 15000);

        return () => {
            window.removeEventListener('mdrrmo-operational-data-changed', handleOperationalEvent);
            clearInterval(intervalId);
            if (updateBannerTimerRef.current) {
                clearTimeout(updateBannerTimerRef.current);
            }
        };
    }, [isOpen, checkForDataChanges]);

    const formatTimestamp = (dateStr?: string) => {
        if (!dateStr) return 'Just now';
        try {
            const date = new Date(dateStr);
            return date.toLocaleTimeString('en-PH', {
                hour: 'numeric',
                minute: '2-digit',
                second: '2-digit',
                hour12: true,
            });
        } catch {
            return 'Just now';
        }
    };

    const getInsightStyles = (severity: string) => {
        switch (severity) {
            case 'critical':
                return {
                    wrapper:
                        'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-900 dark:text-red-200',
                    iconWrap: 'text-red-600 dark:text-red-400',
                    Icon: AlertCircle,
                };
            case 'warning':
                return {
                    wrapper:
                        'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-950 dark:text-amber-200',
                    iconWrap: 'text-amber-600 dark:text-amber-400',
                    Icon: AlertTriangle,
                };
            default:
                return {
                    wrapper:
                        'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-950 dark:text-blue-200',
                    iconWrap: 'text-blue-600 dark:text-blue-400',
                    Icon: Info,
                };
        }
    };

    return (
        <>
            {/* Native System Header Button (Beside the Live Clock) */}
            <button
                type="button"
                onClick={() => setIsOpen(true)}
                title="Open AI-Powered Operational Summary"
                className={
                    darkSurface
                        ? 'flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 shadow-sm backdrop-blur-md transition-all duration-200 text-left cursor-pointer group'
                        : 'flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/90 border border-slate-300 dark:border-white/10 shadow-xs transition-all duration-200 text-left cursor-pointer group'
                }
            >
                <div
                    className={
                        darkSurface
                            ? 'w-7 h-7 rounded-lg bg-rose-600/20 text-rose-400 border border-rose-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform'
                            : 'w-7 h-7 rounded-lg bg-red-100 text-[#F61509] dark:bg-red-500/20 dark:text-red-400 border border-red-300 dark:border-red-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform'
                    }
                >
                    <Sparkles className={darkSurface ? 'w-3.5 h-3.5 text-rose-400' : 'w-3.5 h-3.5 text-[#F61509] dark:text-red-400'} />
                </div>
                <div>
                    <p
                        className={
                            darkSurface
                                ? 'text-xs font-black leading-none tracking-tight text-white flex items-center gap-1.5'
                                : 'text-xs font-black leading-none tracking-tight text-slate-950 dark:text-white flex items-center gap-1.5'
                        }
                    >
                        <span>AI Summary</span>
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                    </p>
                    <p
                        className={
                            darkSurface
                                ? 'text-[11px] text-slate-300 mt-1 leading-none font-semibold'
                                : 'text-[11px] text-slate-700 dark:text-slate-300 mt-1 leading-none font-semibold'
                        }
                    >
                        Live Operational Insights
                    </p>
                </div>
            </button>

            {/* Standard System Modal matching MDRRMO Design */}
            <Modal
                open={isOpen}
                onClose={() => setIsOpen(false)}
                size="lg"
                title="AI-Powered Operational Summary"
                description="Template-based operational reasoning synchronized with live MDRRMO database records."
            >
                <div className="space-y-4">
                    {/* Executive Operational Badge & Change-Only Auto-Sync Status */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 text-[11px] font-bold uppercase tracking-wider">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Executive Operational Briefing</span>
                        </div>
                        <div
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border transition-colors ${
                                recentlyUpdated
                                    ? 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30'
                                    : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                            }`}
                        >
                            <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                    recentlyUpdated ? 'bg-blue-500 animate-ping' : 'bg-emerald-500'
                                }`}
                            />
                            <span>
                                {recentlyUpdated ? 'Updated with Latest DB Values' : 'Auto-Sync on Data Changes'}
                            </span>
                        </div>
                    </div>

                    {loading && !summary && reasoning.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-10 gap-3 text-slate-500 dark:text-slate-400">
                            <RefreshCw className="w-8 h-8 animate-spin text-red-600 dark:text-red-500" />
                            <p className="text-xs sm:text-sm font-medium animate-pulse text-slate-600 dark:text-slate-300">
                                Loading operational metrics from live database records...
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Executive Summary Paragraph (Fixed Template) */}
                            {summary && (
                                <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                                    <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 font-medium">
                                        {summary}
                                    </p>
                                </div>
                            )}

                            {/* AI Operational Reasoning Section (5 Fixed Templates with Live DB Placeholders) */}
                            {reasoning.length > 0 && (
                                <div className="space-y-2.5">
                                    <div className="flex items-center gap-2 pt-1">
                                        <Sparkles className="w-4 h-4 text-[#F61509] dark:text-red-400 shrink-0" />
                                        <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                                            AI Operational Reasoning
                                        </h3>
                                    </div>

                                    <div className="space-y-2">
                                        {reasoning.map((item) => {
                                            const Icon = REASONING_ICON_MAP[item.key] || Activity;
                                            return (
                                                <div
                                                    key={item.key}
                                                    className="p-3.5 rounded-xl bg-white dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 shadow-2xs"
                                                >
                                                    <div className="flex items-start gap-3">
                                                        <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                                                            <Icon className="w-3.5 h-3.5" />
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <h4 className="text-xs font-extrabold text-slate-950 dark:text-white tracking-tight">
                                                                {item.title}
                                                            </h4>
                                                            <p className="text-xs sm:text-[13px] leading-relaxed text-slate-700 dark:text-slate-300 mt-1 font-medium">
                                                                {item.statement}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Fixed Operational Insights Section (Displayed strictly when conditions are met) */}
                            <div className="space-y-2.5">
                                <div className="flex items-center gap-2 pt-1">
                                    <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                                        Operational Insights
                                    </h3>
                                </div>

                                {insights.length > 0 ? (
                                    <div className="space-y-2">
                                        {insights.map((insight) => {
                                            const { wrapper, iconWrap, Icon } = getInsightStyles(insight.severity);
                                            return (
                                                <div
                                                    key={insight.key}
                                                    className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs sm:text-[13px] font-semibold leading-relaxed ${wrapper}`}
                                                >
                                                    <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconWrap}`} />
                                                    <span>{insight.statement}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2.5 p-3 rounded-xl border bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200 text-xs sm:text-[13px] font-semibold">
                                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                        <span>All monitored operational indicators are currently within normal readiness levels.</span>
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {error && (
                        <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-600 dark:text-amber-400">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Clean Footer Bar (Last Data Update Timestamp & Station Identity) */}
                    <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200/80 dark:border-white/10">
                        <div className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Last Data Sync: {formatTimestamp(updatedAt)}</span>
                        </div>
                        <span className="text-[11px] font-sans font-semibold text-slate-500 dark:text-slate-400">
                            MDRRMO Opol Command Center
                        </span>
                    </div>
                </div>
            </Modal>
        </>
    );
}
