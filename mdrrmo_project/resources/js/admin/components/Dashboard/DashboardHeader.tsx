import { useState, useEffect } from 'react';
import { usePage } from '@inertiajs/react';
import { Clock } from 'lucide-react';
import { toPascalCase } from '@/shared/utils/utils';
import OperationalSummaryModal from './OperationalSummaryModal';

interface DashboardHeaderProps {
    initialAiSummary?: any;
}

export default function DashboardHeader({ initialAiSummary }: DashboardHeaderProps) {
    const { auth } = usePage().props as any;
    const user = auth?.user;
    const adminName = user?.first_name ? toPascalCase(user.first_name) : 'Admin';

    const [currentTime, setCurrentTime] = useState(new Date());

    useEffect(() => {
        const timer = setInterval(() => setCurrentTime(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);

    const timeStr = currentTime.toLocaleTimeString('en-PH', {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
    });

    const dateStr = currentTime.toLocaleDateString('en-PH', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });

    const hour = currentTime.getHours();
    const greeting =
        hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

    return (
        <div className="mb-6 rounded-3xl p-6 bg-gradient-to-r from-slate-900 via-[#0d1527] to-slate-900 text-white border border-slate-800/80 shadow-xl relative overflow-hidden">
            {/* Decorative glows */}
            <div className="absolute -top-24 -right-24 w-72 h-72 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2">
                    <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black tracking-widest uppercase bg-rose-600/20 text-rose-400 border border-rose-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                            <span>MDRRMO Admin Command</span>
                        </span>
                    </div>
                    <h1 suppressHydrationWarning className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                        {greeting},{' '}
                        <span className="text-[#F61509]">
                            {adminName}
                        </span>
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                        Central administration hub for MDRRMO operations, fleet, and personnel.
                    </p>
                </div>

                {/* AI Summary Button & Live Clock */}
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {/* AI Operational Summary Modal Button */}
                    <OperationalSummaryModal initialSummary={initialAiSummary} darkSurface />

                    {/* Live Clock */}
                    <div className="flex flex-col sm:items-end bg-white/10 border border-white/15 backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-sm">
                        <div className="flex items-center gap-1.5 text-lg sm:text-xl font-black text-white font-mono tabular-nums">
                            <Clock className="w-4 h-4 text-[#F61509]" />
                            <span suppressHydrationWarning>{timeStr}</span>
                        </div>
                        <p suppressHydrationWarning className="text-xs font-semibold text-slate-300 mt-0.5">
                            {dateStr}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
