import { Menu, X, LogOut, Clock } from 'lucide-react';
import { Link, usePage, router } from '@inertiajs/react';
import { useState, useEffect } from 'react';
import ThemeToggle from './ThemeToggle';

export default function AdminNavbar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
    const { auth } = usePage().props as any;
    const [currentTime, setCurrentTime] = useState(new Date());
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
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
        month: 'short',
        day: 'numeric',
    });

    const handleLogout = () => {
        router.post('/logout');
    };

    const user = auth?.user;
    const initials = user
        ? `${user.first_name?.[0] ?? ''}${user.last_name?.[0] ?? ''}`.toUpperCase()
        : 'AD';

    return (
        <header className="h-16 bg-gradient-to-r from-slate-900 via-[#0d1527] to-slate-900 border-b border-slate-800/80 flex items-center justify-between px-4 md:px-6 lg:px-8 flex-shrink-0 z-20 text-white shadow-md relative overflow-hidden">
            {/* Subtle luxury ambient glows */}
            <div className="absolute -top-12 -right-12 w-48 h-48 bg-blue-600/10 rounded-full blur-2xl pointer-events-none" />
            <div className="absolute -bottom-12 -left-12 w-48 h-48 bg-red-600/10 rounded-full blur-2xl pointer-events-none" />

            {/* Left Section: Mobile Sidebar Toggle & Live Clock */}
            <div className="flex items-center gap-3 relative z-10">
                <button
                    onClick={onToggle}
                    className="md:hidden p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                >
                    {collapsed ? (
                        <Menu className="w-5 h-5" />
                    ) : (
                        <X className="w-5 h-5" />
                    )}
                </button>

                {/* Live Accurate Real-Time Clock */}
                <div
                    className="hidden sm:flex items-center gap-2 bg-slate-800/70 border border-slate-700/60 rounded-xl px-3 py-1 font-mono text-xs font-semibold text-slate-100 shadow-sm tabular-nums"
                    title="Real-time synchronized local clock"
                >
                    <Clock className="w-3.5 h-3.5 text-[#F61509]" />
                    <span suppressHydrationWarning>{mounted ? `${dateStr} • ${timeStr}` : '—'}</span>
                </div>
            </div>

            {/* Right Section: Theme Toggle & Profile */}
            <div className="flex items-center gap-2 sm:gap-3 relative z-10">
                {/* Theme Mode Toggle (Light / Dark) */}
                <ThemeToggle />

                {/* User Profile Pill */}
                <Link
                    href="/profile"
                    className="flex items-center gap-2.5 pl-3 border-l border-slate-800 group cursor-pointer"
                    title="View My Profile"
                >
                    <div className="hidden md:block text-right">
                        <p className="text-xs sm:text-sm font-semibold text-white group-hover:text-blue-300 transition-colors leading-tight">
                            {user
                                ? `${user.first_name} ${user.last_name}`
                                : 'Administrator'}
                        </p>
                        <p className="text-[11px] sm:text-xs text-slate-300 leading-tight capitalize font-medium mt-0.5">
                            {String(user?.role ?? 'Administrator')}
                        </p>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-slate-800 text-white flex items-center justify-center text-xs font-bold flex-shrink-0 shadow-sm group-hover:scale-105 transition-transform ring-1 ring-white/10 border border-slate-700/60 overflow-hidden">
                        {user?.profile_photo_url ? (
                            <img src={user.profile_photo_url as string} alt="" className="w-full h-full object-cover" />
                        ) : (
                            initials
                        )}
                    </div>
                </Link>

                {/* Logout Button */}
                <button
                    onClick={handleLogout}
                    className="p-2 rounded-xl text-slate-300 hover:text-red-400 hover:bg-white/10 transition-colors cursor-pointer"
                    title="Sign out"
                >
                    <LogOut className="w-4 h-4" />
                </button>
            </div>
        </header>
    );
}
