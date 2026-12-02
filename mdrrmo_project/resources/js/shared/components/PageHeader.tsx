import { ReactNode } from 'react';

export interface PageHeaderProps {
    category?: string;
    title: string;
    subtitle?: string;
    actions?: ReactNode;
}

export default function PageHeader({ category, title, subtitle, actions }: PageHeaderProps) {
    return (
        <div className="mb-6 rounded-3xl p-6 bg-gradient-to-r from-slate-900 via-[#0d1527] to-slate-900 text-white border border-slate-800/80 shadow-xl relative overflow-hidden">
            {/* Decorative ambient glows matching master command-center banner */}
            <div className="absolute -top-24 -right-24 w-72 h-72 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2">
                    {category && (
                        <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black tracking-widest uppercase bg-rose-600/20 text-rose-400 border border-rose-500/30">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                                <span>{category}</span>
                            </span>
                        </div>
                    )}

                    <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                        {title}
                    </h1>

                    {subtitle && (
                        <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                            {subtitle}
                        </p>
                    )}
                </div>

                {actions && (
                    <div className="shrink-0 flex flex-wrap items-center gap-2">
                        {actions}
                    </div>
                )}
            </div>
        </div>
    );
}
