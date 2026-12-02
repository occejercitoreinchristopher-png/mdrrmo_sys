import React, { useState, useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';

interface SearchInputProps {
    placeholder?: string;
    value?: string;
    onChange?: (value: string) => void;
    debounce?: number;
    className?: string;
    inputClassName?: string;
    variant?: 'default' | 'command-center';
}

export default function SearchInput({
    placeholder = 'Search...',
    value = '',
    onChange,
    debounce = 300,
    className = '',
    inputClassName = '',
    variant = 'default',
}: SearchInputProps) {
    const [localValue, setLocalValue] = useState(value || '');
    const timerRef = useRef<any>(null);

    useEffect(() => {
        setLocalValue(value || '');
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setLocalValue(val);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
            onChange?.(val);
        }, debounce);
    };

    const handleClear = () => {
        setLocalValue('');
        onChange?.('');
    };

    const isCommandCenter = variant === 'command-center';

    return (
        <div className={`relative ${className}`}>
            <Search
                className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${
                    isCommandCenter ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                }`}
            />
            <input
                type="text"
                value={localValue}
                onChange={handleChange}
                placeholder={placeholder}
                className={
                    inputClassName
                        ? inputClassName
                        : isCommandCenter
                        ? 'w-full bg-slate-800/60 border border-slate-700/60 rounded-xl pl-10 pr-9 py-2.5 text-xs sm:text-sm font-medium text-white placeholder:text-slate-300 outline-none focus:outline-none focus:ring-2 focus:ring-red-500/30 transition-all shadow-xs'
                        : 'w-full bg-white dark:bg-white/5 border border-slate-300 dark:border-white/10 shadow-sm dark:shadow-none rounded-xl pl-9 pr-9 py-2.5 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/40 transition-all duration-200'
                }
            />
            {localValue && (
                <button
                    onClick={handleClear}
                    className={`absolute right-3 top-1/2 -translate-y-1/2 transition-colors ${
                        isCommandCenter
                            ? 'text-slate-400 hover:text-white'
                            : 'text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                >
                    <X className="w-3.5 h-3.5" />
                </button>
            )}
        </div>
    );
}
