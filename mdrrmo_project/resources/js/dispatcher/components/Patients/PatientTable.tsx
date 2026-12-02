import React, { useState, useMemo, useEffect } from 'react';
import { router } from '@inertiajs/react';
import {
    Search,
    X,
    RotateCcw,
    ChevronRight,
    Copy,
    Check,
    UserCheck,
} from 'lucide-react';
import PageHeader from '@/shared/components/PageHeader';
import Card from '@/shared/components/Card';
import Button from '@/shared/components/Button';
import Pagination from '@/shared/components/Pagination';
import Select from '@/shared/components/Select';
import { toPascalCase } from '@/shared/utils/utils';
import { PatientRecord } from './usePatientsQuery';
import IdentifyPatientModal from './IdentifyPatientModal';

interface PatientSummary {
    total: number;
    identified: number;
    unidentified: number;
    pcr_records: number;
}

interface PatientTableProps {
    patients?: PatientRecord[];
    pagination?: any;
    filters?: {
        search?: string;
        status?: string;
    };
    summary?: PatientSummary;
}

const STATUS_OPTIONS = [
    { value: '', label: 'All Patients' },
    { value: 'identified', label: 'Identified Only' },
    { value: 'unidentified', label: 'Unidentified / Trauma' },
];

function formatHomeAddress(barangay?: string | null, address?: string | null): string {
    const rawBrgy = (barangay || '').trim();
    const rawAddr = (address || '').trim();

    if (!rawBrgy && !rawAddr) {
        return '—';
    }

    const cleanBrgy = rawBrgy.replace(/^(brgy\.?|barangay)\s*/i, '').trim();
    const formattedBrgy = cleanBrgy ? `Brgy. ${toPascalCase(cleanBrgy)}` : '';

    if (!rawAddr) {
        return formattedBrgy || '—';
    }

    if (!cleanBrgy) {
        return toPascalCase(rawAddr);
    }

    const addrCleaned = rawAddr.replace(/^(brgy\.?|barangay)\s*/i, '').trim();
    if (addrCleaned.toLowerCase() === cleanBrgy.toLowerCase()) {
        return formattedBrgy;
    }

    const regex = new RegExp(`\\b${cleanBrgy}\\b`, 'i');
    if (regex.test(rawAddr)) {
        const deduplicated = rawAddr.replace(
            new RegExp(`(\\b(?:Brgy\\.?|Barangay)?\\s*${cleanBrgy}\\b[\\s,]*){2,}`, 'gi'),
            `Brgy. ${toPascalCase(cleanBrgy)}, `
        ).replace(/,\s*$/, '').trim();
        return toPascalCase(deduplicated);
    }

    return `${toPascalCase(rawAddr)}, ${formattedBrgy}`;
}

export default function PatientTable({
    patients = [],
    pagination = null,
    filters = {},
    summary,
}: PatientTableProps) {
    const [search, setSearch] = useState(filters?.search || '');
    const [debouncedSearch, setDebouncedSearch] = useState(search);
    const [statusFilter, setStatusFilter] = useState(filters?.status || '');
    const [copiedId, setCopiedId] = useState<number | null>(null);
    const [identifyingPatient, setIdentifyingPatient] = useState<PatientRecord | null>(null);

    // Debounce search input (300ms)
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search);
        }, 300);
        return () => clearTimeout(timer);
    }, [search]);

    // Client-side reactive filter for 0ms instantaneous UI updates
    const displayedPatients = useMemo(() => {
        let list = [...patients];

        if (debouncedSearch.trim()) {
            const q = debouncedSearch.toLowerCase().trim();
            list = list.filter((p) => {
                const name = (p.full_name || `${p.first_name} ${p.last_name}`).toLowerCase();
                const phone = (p.contact_number || '').toLowerCase();
                const barangay = (p.barangay || '').toLowerCase();
                const address = (p.address || '').toLowerCase();
                const id = String(p.id);
                return (
                    name.includes(q) ||
                    phone.includes(q) ||
                    barangay.includes(q) ||
                    address.includes(q) ||
                    id === q ||
                    `#${id}`.includes(q)
                );
            });
        }

        if (statusFilter) {
            if (statusFilter === 'unidentified') {
                list = list.filter((p) => Boolean(p.is_unidentified));
            } else if (statusFilter === 'identified') {
                list = list.filter((p) => !p.is_unidentified);
            }
        }

        return list;
    }, [patients, debouncedSearch, statusFilter]);

    const handleClearFilters = () => {
        setSearch('');
        setDebouncedSearch('');
        setStatusFilter('');
    };

    const isFiltered = Boolean(debouncedSearch || statusFilter);

    const handleCopyPhone = (e: React.MouseEvent, id: number, phone: string) => {
        e.stopPropagation();
        if (!phone) return;
        try {
            if (navigator?.clipboard?.writeText) {
                navigator.clipboard.writeText(phone).then(() => {
                    setCopiedId(id);
                    setTimeout(() => setCopiedId(null), 2000);
                });
            } else {
                const ta = document.createElement('textarea');
                ta.value = phone;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
                setCopiedId(id);
                setTimeout(() => setCopiedId(null), 2000);
            }
        } catch {}
    };

    return (
        <div className="w-full space-y-4 pb-12">
            {/* 1. Page Header */}
            <PageHeader
                category="Clinical Care Registry"
                title="Patient Management"
                subtitle="Master clinical directory of patient records, identity resolution, and emergency care history."
            />

            {/* Main Synchronized DataTable Card (Full Width matching Incident Records) */}
            <Card padding={false} className="w-full bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-sm overflow-hidden">
                {/* Search & Filter Toolbar Header */}
                <div className="p-4 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-slate-800/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <h4 className="font-black text-sm text-slate-900 dark:text-white tracking-tight">
                            Master Patient Directory
                        </h4>
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-white/5 font-mono">
                            <span>Showing {displayedPatients.length} of {summary?.total ?? patients.length}</span>
                        </span>
                    </div>

                    <div className="flex items-center flex-wrap gap-2.5 w-full lg:w-auto">
                        {/* Debounced Search */}
                        <div className="relative flex-1 sm:w-72 min-w-[200px]">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500 dark:text-slate-400 pointer-events-none" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search patient, phone, address..."
                                className="w-full bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 rounded-xl pl-9 pr-9 py-2 text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none focus:ring-1 focus:ring-blue-500/40 focus:border-blue-500 transition-all shadow-xs"
                            />
                            {search && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearch('');
                                        setDebouncedSearch('');
                                    }}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>

                        {/* Identification Status Filter */}
                        <div className="w-48 sm:w-56">
                            <Select
                                id="patient-status-filter"
                                value={statusFilter}
                                onChange={setStatusFilter}
                                options={STATUS_OPTIONS}
                                placeholder={null}
                                className="text-xs h-9 py-1.5"
                            />
                        </div>

                        {/* Reset Button */}
                        {isFiltered && (
                            <button
                                type="button"
                                onClick={handleClearFilters}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                                title="Reset search and filters"
                            >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Reset</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Table */}
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead>
                            <tr className="border-b border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-slate-800/60">
                                <th className="px-6 py-4 text-xs uppercase tracking-wider font-bold text-slate-700 dark:text-slate-300 w-20 whitespace-nowrap">
                                    #
                                </th>
                                <th className="px-6 py-4 text-xs uppercase tracking-wider font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                    Patient Profile
                                </th>
                                <th className="px-6 py-4 text-xs uppercase tracking-wider font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                    Contact Number
                                </th>
                                <th className="px-6 py-4 text-xs uppercase tracking-wider font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                    Home Address
                                </th>
                                <th className="px-6 py-4 text-xs uppercase tracking-wider font-bold text-slate-700 dark:text-slate-300 text-center whitespace-nowrap">
                                    Care Records
                                </th>
                                <th className="px-6 py-4 text-right text-xs uppercase tracking-wider font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-white/5">
                            {displayedPatients.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="py-16 text-center text-slate-500 dark:text-slate-400">
                                        <div className="flex flex-col items-center justify-center gap-1.5">
                                            <p className="text-base font-semibold text-slate-900 dark:text-white">
                                                No Patients Found
                                            </p>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                                                {isFiltered
                                                    ? 'No patient records matched your search or status filter.'
                                                    : 'There are no patient records currently registered in the system.'}
                                            </p>
                                            {isFiltered && (
                                                <button
                                                    type="button"
                                                    onClick={handleClearFilters}
                                                    className="mt-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                                >
                                                    Clear all filters
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                displayedPatients.map((patient) => {
                                    const fullName = toPascalCase(
                                        patient.full_name || `${patient.first_name} ${patient.last_name}`
                                    );
                                    const initials = `${patient.first_name?.[0] || 'P'}${patient.last_name?.[0] || ''}`.toUpperCase();
                                    const homeAddress = formatHomeAddress(patient.barangay, patient.address);

                                    const pcrCount = patient.care_records_count ?? 0;

                                    return (
                                        <tr
                                            key={patient.id}
                                            onClick={() => router.get(`/dispatcher/patients/${patient.id}`)}
                                            className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer group"
                                        >
                                            {/* ID */}
                                            <td className="px-6 py-4.5 font-mono text-xs text-slate-700 dark:text-slate-300 font-bold">
                                                #{patient.id}
                                            </td>

                                            {/* Patient Profile */}
                                            <td className="px-6 py-4.5">
                                                <div className="flex items-center gap-3.5">
                                                    <div
                                                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 shadow-xs font-bold text-xs ${
                                                            patient.is_unidentified
                                                                ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30'
                                                                : 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 border-slate-200/80 dark:border-white/10'
                                                        }`}
                                                    >
                                                        {initials}
                                                    </div>
                                                    <div>
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <p className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors capitalize">
                                                                {fullName}
                                                            </p>
                                                        </div>
                                                        <p className="text-xs font-medium text-slate-700 dark:text-slate-300 capitalize mt-0.5">
                                                            {patient.gender ? patient.gender : 'Gender unrecorded'}
                                                            {patient.age !== null && patient.age !== undefined
                                                                ? ` • ${patient.age} yrs`
                                                                : ''}
                                                        </p>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Contact Number */}
                                            <td className="px-6 py-4.5 text-xs font-mono font-semibold">
                                                {patient.contact_number ? (
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="text-slate-900 dark:text-slate-100">
                                                            {patient.contact_number}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={(e) =>
                                                                handleCopyPhone(e, patient.id, patient.contact_number!)
                                                            }
                                                            className="p-1 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                                                            title="Copy phone number"
                                                        >
                                                            {copiedId === patient.id ? (
                                                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                                            ) : (
                                                                <Copy className="w-3.5 h-3.5" />
                                                            )}
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="text-slate-600 dark:text-slate-400">—</span>
                                                )}
                                            </td>

                                            {/* Home Address */}
                                            <td className="px-6 py-4.5 text-xs text-slate-800 dark:text-slate-200 max-w-sm">
                                                <span className="break-words leading-relaxed block font-medium" title={homeAddress}>
                                                    {homeAddress}
                                                </span>
                                            </td>

                                            {/* Care Records */}
                                            <td className="px-6 py-4.5 text-center">
                                                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-white/5 text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-white/10">
                                                    {pcrCount} {pcrCount === 1 ? 'PCR' : 'PCRs'}
                                                </span>
                                            </td>

                                            {/* Actions */}
                                            <td className="px-6 py-4.5 text-right">
                                                <div
                                                    className="flex items-center justify-end gap-1.5"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    {patient.is_unidentified && (
                                                        <Button
                                                            size="sm"
                                                            variant="secondary"
                                                            onClick={() => setIdentifyingPatient(patient)}
                                                            className="text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 cursor-pointer px-3 py-1.5"
                                                        >
                                                            <UserCheck className="w-3.5 h-3.5 mr-1" />
                                                            <span>Identify</span>
                                                        </Button>
                                                    )}
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => router.get(`/dispatcher/patients/${patient.id}`)}
                                                        className="text-slate-800 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors px-3 py-1.5"
                                                    >
                                                        <span>Details</span>
                                                        <ChevronRight className="w-3.5 h-3.5" />
                                                    </Button>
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
                {pagination && pagination.last_page > 1 && !debouncedSearch && (
                    <div className="p-4 border-t border-slate-200/80 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02]">
                        <Pagination
                            {...pagination}
                            onPageChange={(page) =>
                                router.get(
                                    window.location.pathname,
                                    { page, ...(statusFilter ? { status: statusFilter } : {}) },
                                    { preserveState: true, preserveScroll: true }
                                )
                            }
                        />
                    </div>
                )}
            </Card>

            {/* Identify Patient Modal */}
            {identifyingPatient && (
                <IdentifyPatientModal
                    open={Boolean(identifyingPatient)}
                    onClose={() => setIdentifyingPatient(null)}
                    patient={identifyingPatient}
                />
            )}
        </div>
    );
}
