import { router, usePage } from '@inertiajs/react';
import {
    LayoutDashboard,
    Shield,
    AlertTriangle,
    Truck,
    Heart,
    ClipboardList,
    Siren,
    Users,
    User,
    ChevronDown,
    MapPinned,
    PanelLeft,
    PanelLeftClose,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import { clsx } from 'clsx';

// Scoped load of Inter font for enterprise sidebar typography
if (typeof document !== 'undefined' && !document.getElementById('inter-font-sidebar')) {
    const link = document.createElement('link');
    link.id = 'inter-font-sidebar';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';
    document.head.appendChild(link);
}

interface SubItem {
    label: string;
    icon: any;
    href: string;
    badge?: number;
}

interface NavItemProps {
    icon: any;
    label: string;
    href: string;
    active: boolean;
    badge?: number;
    subItems?: SubItem[];
    currentUrl: string;
    collapsed: boolean;
}

function NavItem({ icon: Icon, label, href, active, badge, subItems, currentUrl, collapsed }: NavItemProps) {
    const checkSubActive = (subHref: string) => {
        if (!currentUrl) return false;
        if (currentUrl === subHref) return true;
        if (subHref.includes('?')) {
            const [, query] = subHref.split('?');
            if (currentUrl.includes(query)) return true;
            if (subHref === '/dispatcher/incidents?status=active' && (currentUrl === '/dispatcher/incidents' || currentUrl === '/dispatcher/incidents/')) {
                return true;
            }
        }
        return false;
    };

    const isSubActive = subItems?.some(sub => checkSubActive(sub.href)) ?? false;
    const [isOpen, setIsOpen] = useState(isSubActive);

    useEffect(() => {
        if (isSubActive) {
            setIsOpen(true);
        }
    }, [isSubActive]);

    const isDirectActive = active;

    const content = (
        <>
            <Icon
                className={clsx(
                    'w-4 h-4 shrink-0 transition-colors',
                    isDirectActive
                        ? 'text-white'
                        : isSubActive
                            ? 'text-red-400'
                            : 'text-slate-300 group-hover:text-white'
                )}
            />
            {!collapsed && (
                <>
                    <span
                        className={clsx(
                            'truncate flex-1 text-left text-[14px] leading-none transition-all',
                            isDirectActive
                                ? 'font-bold text-white'
                                : isSubActive
                                    ? 'font-bold text-white'
                                    : 'font-semibold text-slate-200 group-hover:text-white'
                        )}
                    >
                        {label}
                    </span>
                    {badge !== undefined && badge > 0 && (
                        <span
                            className={clsx(
                                'px-2 py-0.5 text-xs font-black rounded-full transition-colors leading-none shrink-0',
                                isDirectActive
                                    ? 'bg-white text-[#F61509] shadow-xs'
                                    : 'bg-[#F61509] text-white shadow-sm shadow-red-500/50 border border-red-400/40'
                            )}
                        >
                            {badge}
                        </span>
                    )}
                    {subItems && (
                        <ChevronDown
                            className={clsx(
                                'w-3.5 h-3.5 text-slate-300 transition-transform duration-200 shrink-0 ml-1',
                                isOpen ? 'rotate-180 text-white' : ''
                            )}
                        />
                    )}
                </>
            )}

            {/* Collapsed Tooltip */}
            {collapsed && (
                <div className="absolute left-full ml-2.5 px-2.5 py-1.5 bg-slate-900 text-slate-100 text-xs font-medium rounded-md shadow-xl z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 border border-slate-800 whitespace-nowrap">
                    {label}
                    {badge !== undefined && badge > 0 && ` (${badge})`}
                    <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-slate-900" />
                </div>
            )}
        </>
    );

    const btnClass = clsx(
        'flex items-center transition-all duration-150 group relative outline-none cursor-pointer select-none text-left',
        collapsed
            ? 'w-9 h-9 mx-auto justify-center rounded-lg'
            : 'w-full gap-2.5 px-2.5 py-2 rounded-xl',
        isDirectActive
            ? 'bg-[#F61509] text-white font-bold shadow-md shadow-red-600/30'
            : isSubActive
                ? 'bg-slate-800 text-white font-bold border border-slate-700/80 shadow-xs'
                : 'text-slate-200 hover:text-white hover:bg-white/10 font-semibold'
    );

    return (
        <div className="flex flex-col w-full">
            {subItems && !collapsed ? (
                <button type="button" onClick={() => setIsOpen(!isOpen)} className={btnClass}>
                    {content}
                </button>
            ) : (
                <button
                    type="button"
                    onMouseEnter={() => {
                        try {
                            // @ts-ignore
                            if (typeof router.prefetch === 'function') {
                                // @ts-ignore
                                router.prefetch(href);
                            }
                        } catch { }
                    }}
                    onClick={(e) => {
                        if (e.ctrlKey || e.metaKey) {
                            window.open(href, '_blank');
                        } else {
                            router.visit(href);
                        }
                    }}
                    className={btnClass}
                    title={collapsed ? label : undefined}
                >
                    {content}
                </button>
            )}

            {/* SubItems (Submenu tree when expanded) */}
            {subItems && !collapsed && (
                <div
                    className={clsx(
                        'flex flex-col overflow-hidden transition-all duration-200 ease-in-out pl-3.5 pr-1',
                        isOpen ? 'max-h-60 opacity-100 mt-1' : 'max-h-0 opacity-0'
                    )}
                >
                    <div className="border-l border-slate-200 dark:border-slate-800 ml-2 pl-2.5 space-y-1 py-0.5">
                        {subItems.map((subItem) => {
                            const subActive = checkSubActive(subItem.href);
                            const SubIcon = subItem.icon;
                            return (
                                <button
                                    type="button"
                                    key={subItem.href}
                                    onClick={(e) => {
                                        if (e.ctrlKey || e.metaKey) {
                                            window.open(subItem.href, '_blank');
                                        } else {
                                            router.visit(subItem.href);
                                        }
                                    }}
                                    className={clsx(
                                        'w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13.5px] transition-all duration-150 cursor-pointer text-left',
                                        subActive
                                            ? 'bg-[#F61509] text-white font-bold shadow-md shadow-red-600/30 ring-1 ring-red-400/40'
                                            : 'text-slate-200 hover:text-white hover:bg-white/10 font-semibold'
                                    )}
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <SubIcon
                                            className={clsx(
                                                'w-4 h-4 shrink-0 transition-colors',
                                                subActive ? 'text-white' : 'text-slate-300 group-hover:text-white'
                                            )}
                                        />
                                        <span className="truncate leading-none">{subItem.label}</span>
                                    </div>
                                    {subItem.badge !== undefined && subItem.badge > 0 && (
                                        <span
                                            className={clsx(
                                                'px-2 py-0.5 text-xs font-black rounded-full leading-none shrink-0',
                                                subActive
                                                    ? 'bg-white text-[#F61509] shadow-xs'
                                                    : 'bg-[#F61509] text-white shadow-sm shadow-red-500/40 border border-red-400/30'
                                            )}
                                        >
                                            {subItem.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}

function NavGroup({ group, items, currentUrl, collapsed, index }: any) {
    return (
        <div className={clsx(collapsed ? 'mb-2' : 'mb-4', index === 0 ? 'mt-0.5' : '')}>
            {collapsed ? (
                index > 0 && <div className="w-6 h-px bg-slate-700 mx-auto my-2" />
            ) : (
                <p className="text-[11px] font-black text-slate-300 uppercase tracking-widest px-3 mb-1.5 select-none">
                    {group}
                </p>
            )}
            <div className={clsx(collapsed ? 'space-y-1' : 'space-y-0.5')}>
                {items.map((item: any) => (
                    <NavItem
                        key={item.label}
                        {...item}
                        active={!item.subItems && (
                            currentUrl === item.href ||
                            (item.href !== '/dispatcher/dashboard' && currentUrl.startsWith(item.href + '/')) ||
                            (item.href && item.href.includes('?') && currentUrl.includes(item.href.split('?')[1]))
                        )}
                        currentUrl={currentUrl}
                        collapsed={collapsed}
                    />
                ))}
            </div>
        </div>
    );
}

export default function DispatcherSidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
    const { url, props } = usePage();
    const incidentCounts = (props.incident_counts as any) || { active: 0, history: 0 };

    const navigation = [
        {
            group: 'Main',
            items: [
                { label: 'Dashboard', icon: LayoutDashboard, href: '/dispatcher/dashboard' },
            ],
        },
        {
            group: 'Incident Response',
            items: [
                {
                    label: 'Emergency Queue',
                    icon: AlertTriangle,
                    href: '/dispatcher/incidents',
                    badge: incidentCounts.active,
                    subItems: [
                        { label: 'Active Incidents', icon: Siren, href: '/dispatcher/incidents?status=active', badge: incidentCounts.active },
                        { label: 'Incident Heatmap', icon: MapPinned, href: '/dispatcher/accident-heatmap' },
                        { label: 'Incident Records', icon: ClipboardList, href: '/dispatcher/incidents?status=history' },
                    ]
                },
                { label: 'Dispatch Center', icon: Truck, href: '/dispatcher/dispatches' },
                { label: 'Responders', icon: Shield, href: '/dispatcher/responders' },
            ],
        },
        {
            group: 'Registry',
            items: [
                { label: 'Residents', icon: Users, href: '/dispatcher/residents' },
                { label: 'Patients', icon: Heart, href: '/dispatcher/patients' },
            ],
        },
        {
            group: 'Account',
            items: [
                { label: 'Profile', icon: User, href: '/profile' },
            ],
        },
    ];

    return (
        <aside
            className={clsx(
                "h-full flex flex-col bg-gradient-to-b from-slate-900 via-[#0d1527] to-slate-900 border-r border-slate-800/80 transition-all duration-200 ease-in-out relative shrink-0 z-30 select-none font-['Inter',-apple-system,BlinkMacSystemFont,sans-serif] antialiased text-white overflow-hidden shadow-2xl",
                collapsed ? 'w-[68px]' : 'w-[260px]'
            )}
        >
            {/* Subtle luxury ambient glows */}
            <div className="absolute -top-24 -left-24 w-60 h-60 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -right-24 w-60 h-60 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

            {/* Header: Brand Seal & Collapse Button */}
            <div
                className={clsx(
                    'h-15 flex items-center border-b border-slate-800/80 shrink-0 relative z-10',
                    collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
                )}
            >
                <div className="flex items-center gap-2.5 overflow-hidden">
                    <div className="w-8 h-8 flex items-center justify-center shrink-0">
                        <img
                            src="/images/opol-logo.png"
                            alt="MDRRMO Opol"
                            className="w-full h-full object-contain drop-shadow-xs"
                        />
                    </div>

                    {!collapsed && (
                        <div className="overflow-hidden min-w-0">
                            <div className="flex items-center gap-1.5">
                                <span className="text-[16px] font-bold text-white tracking-tight uppercase leading-none">
                                    MDRRMO
                                </span>
                                <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-red-600/30 text-red-400 font-mono uppercase tracking-wider border border-red-500/40">
                                    CAD
                                </span>
                            </div>
                            <p className="text-[12px] text-slate-300 font-semibold tracking-normal truncate leading-none mt-1">
                                Dispatcher Panel
                            </p>
                        </div>
                    )}
                </div>

                {/* Collapse Button INSIDE Sidebar Panel when Expanded */}
                {!collapsed && (
                    <button
                        type="button"
                        onClick={onToggle}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                        title="Collapse sidebar"
                    >
                        <PanelLeftClose className="w-4 h-4" />
                    </button>
                )}
            </div>

            {/* Expand Toggle Button INSIDE Sidebar Panel when Collapsed */}
            {collapsed && (
                <div className="py-2 px-2 border-b border-slate-800/80 flex justify-center relative z-10">
                    <button
                        type="button"
                        onClick={onToggle}
                        className="w-9 h-9 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer group relative"
                        title="Expand sidebar"
                    >
                        <PanelLeft className="w-4 h-4" />
                        <div className="absolute left-full ml-2.5 px-2.5 py-1.5 bg-slate-900 text-slate-100 text-xs font-medium rounded-md shadow-xl z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 border border-slate-800 whitespace-nowrap">
                            Expand sidebar
                            <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-slate-900" />
                        </div>
                    </button>
                </div>
            )}

            {/* Navigation Scrollable Body */}
            <div
                className={clsx(
                    'flex-1 overflow-y-auto scrollbar-thin scrollbar-track-transparent scrollbar-thumb-slate-800 relative z-10',
                    collapsed ? 'px-2 py-3' : 'px-2.5 py-3.5'
                )}
            >
                {navigation.map((section, idx) => (
                    <NavGroup
                        key={section.group}
                        {...section}
                        currentUrl={url}
                        collapsed={collapsed}
                        index={idx}
                    />
                ))}
            </div>
        </aside>
    );
}
