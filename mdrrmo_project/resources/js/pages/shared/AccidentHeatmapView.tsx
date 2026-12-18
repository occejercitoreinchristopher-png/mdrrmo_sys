import { useState, useRef, useEffect, useMemo, Fragment } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import { toast } from 'sonner';
import { intersect } from '@turf/intersect';
import { union } from '@turf/union';
import { featureCollection, polygon } from '@turf/helpers';
import DispatcherLayout from '@/dispatcher/layouts/DispatcherLayout';
import AdminLayout from '@/admin/layouts/AdminLayout';
import PageHeader from '@/shared/components/PageHeader';
import { printPatientCareRecord } from '@/dispatcher/utils/printPatientCareRecord';
import MultiSelectFilterCombobox from '@/dispatcher/components/Incidents/MultiSelectFilterCombobox';
import ManualPinModal, { getRiskColorHex } from '@/shared/components/ManualPinModal';
import MitigationLogModal, {
    type MitigationLogRecord,
    type MitigationPrefill,
} from '@/shared/components/MitigationLogModal';
import { OPOL_LANDMARKS } from '@/dispatcher/data/opolLandmarks';
import { useAppearance } from '@/shared/contexts/ThemeContext';
import Map, { Source, Layer, Marker, type MapRef } from 'react-map-gl/mapbox';
import 'mapbox-gl/dist/mapbox-gl.css';
import {
    Flame,
    MapPin,
    AlertTriangle,
    Activity,
    Calendar,
    Clock,
    Search,
    Filter,
    RotateCcw,
    Maximize2,
    Minimize2,
    ChevronLeft,
    ChevronRight,
    Layers,
    Eye,
    EyeOff,
    Navigation,
    Shield,
    TrendingUp,
    BarChart3,
    PieChart,
    ArrowLeft,
    CheckCircle2,
    Info,
    ExternalLink,
    X,
    Building2,
    AlertCircle,
    Compass,
    Radio,
    Phone,
    User,
    Truck,
    CloudRain,
    LifeBuoy,
    Camera,
    Copy,
    Check,
    FileText,
    Smartphone,
    PhoneCall,
    UserCheck,
    HeartPulse,
    Users,
    Plus,
    Trash2,
    Shapes,
    ClipboardList,
} from 'lucide-react';
import {
    OFFICIAL_EMERGENCY_TYPES,
    NEUTRAL_GRAY_COLOR,
    NEUTRAL_GRAY_NAME,
    getOfficialEmergencyType,
    getEmergencyTypeColor,
    getEmergencyTypeBadge,
} from '@/shared/constants/emergencyTypes';

interface IncidentRecord {
    id: number;
    incident_id: number;
    incident_number?: string;
    incident_type: string;
    incident_type_id: number | null;
    type_filter_key?: string | null;
    is_manual_pin?: boolean;
    manual_pin_id?: number | null;
    area_name?: string | null;
    geometry_type?: 'POINT' | 'POLYGON' | string;
    risk_level?: string | null;
    polygon_coordinates?: Array<[number, number]> | null;
    status: string;
    is_prank?: boolean;
    priority: string;
    address: string;
    purok_or_location?: string;
    barangay: string;
    description: string;
    chief_complaint: string;
    latitude: number | null;
    longitude: number | null;
    has_coords: boolean;
    created_at: string | null;
    recorded_at?: string | null;
    formatted_date: string;
    incident_date?: string;
    incident_time?: string;
    time_ago: string;
    caller_name?: string;
    caller_phone?: string;
    report_source?: string;
    verified_by?: string | null;
    verification_remarks?: string | null;
    reported_at?: string | null;
    verified_at?: string | null;
    resolved_at?: string | null;
    images?: Array<{
        id: number;
        image_path: string;
        url: string;
        source_role?: 'responder' | 'resident';
        source_label?: string;
        uploaded_by?: string | null;
        captured_at?: string | null;
        is_grayscale?: boolean;
        is_manual_pin_image?: boolean;
    }>;
    dispatches?: Array<{
        id: number;
        status: string;
        ambulance_unit: string;
        ambulance_plate: string;
        driver_name: string;
        crew_members: string[];
        pcr_patient?: string | null;
        pcr_hospital?: string | null;
        pcr_condition?: string | null;
        dispatched_at?: string | null;
        arrived_at?: string | null;
        completed_at?: string | null;
    }>;
    patients?: Array<{
        id: number;
        pcr_id: number;
        patient_id?: number | null;
        name: string;
        gender?: string;
        birthdate?: string | null;
        age?: number | null;
        address?: string;
        is_unidentified?: boolean;
        chief_complaint?: string;
        destination_hospital?: string | null;
        disposition?: string;
        ambulance_unit?: string | null;
        responders?: string | null;
        pcr_record?: any;
    }>;
}

interface HotspotRecord {
    cluster_key: string;
    cluster_id?: string;
    hotspot_code?: string;
    latitude: number;
    longitude: number;
    visual_latitude?: number;
    visual_longitude?: number;
    seed_latitude?: number;
    seed_longitude?: number;
    location_name: string;
    barangay: string;
    incident_type?: string;
    incident_type_id?: number | null;
    unique_types?: string[];
    incident_count: number;
    raw_resolved_count?: number;
    actual_incident_count?: number;
    weighted_incident_score?: number;
    dynamic_risk_score?: number;
    raw_weighted_score?: number;
    base_risk_score_percent?: number;
    priority_floor_percent?: number;
    priority_escalated?: boolean;
    priority_floor_source?: string | null;
    highest_priority?: string;
    raw_risk_score_percent?: number;
    risk_score_percent?: number;
    count_rank?: number;
    priority_rank?: number;
    effective_rank?: number;
    risk_level?: string;
    reference_date?: string;
    assessment_period?: string;
    most_common_type: string;
    dominant_emergency_type?: string;
    classification?: string;
    intensity: 'Critical' | 'High' | 'Moderate';
    intensity_class: 'critical' | 'high' | 'moderate';
    color: string;
    badge_text?: string;
    level?: string;
    radius_meters?: number;
    incident_ids: number[];
    incidents?: IncidentRecord[];
    recent_incidents: Array<{
        id: number;
        type: string;
        date: string;
        status: string;
    }>;
    meets_threshold: boolean;
    rank?: number;
    highest_manual_risk?: string | null;
    risk_record?: any;
    superseded_manual_areas?: IncidentRecord[];
    union_geometry?: any;
    latest_incident_id?: number;
    latest_incident_timestamp?: number;
    earliest_incident_timestamp?: number;
    earliest_incident_id?: number;
    is_manual?: boolean;
}

interface AnalyticsData {
    by_barangay: {
        labels: string[];
        series: number[];
    };
    by_type: {
        labels: string[];
        series: number[];
    };
    monthly_trend: {
        categories: string[];
        series: number[];
    };
}

interface AccidentHeatmapProps {
    incidents?: IncidentRecord[];
    hotspots?: HotspotRecord[];
    analytics?: AnalyticsData;
    barangayGeojson?: any;
    municipalBoundaryGeojson?: any;
    barangayIncidentCounts?: Record<string, number>;
    incidentTypes?: Array<{ id: number; incident_type_name: string }>;
    customPinTypes?: string[];
    availableYears?: number[];
    opolBarangays?: string[];
    filters?: {
        period?: string;
        years?: string[];
        months?: string[];
        barangays?: string[];
        emergency_types?: string[];
        status?: string;
        min_threshold?: number | string;
    };
    assessmentPeriod?: {
        period: string;
        label: string;
        window_start?: string | null;
        reference_date?: string;
        is_rolling_baseline?: boolean;
        is_historical_mode?: boolean;
    };
    riskConfig?: {
        rolling_window_months?: number;
        half_life_days?: number;
        scale_factor?: number;
        priority_escalation?: {
            enabled?: boolean;
            recency_days?: number;
            floors?: Record<string, number>;
        };
        thresholds?: {
            low_max?: number;
            moderate_max?: number;
            moderate_high_max?: number;
            high_max?: number;
        };
        colors?: Record<string, string>;
    };
    riskLegend?: {
        profile_label: string;
        period_key: string;
        is_specific_single_type: boolean;
        is_data_adapted: boolean;
        dataset_sample_size: number;
        filtered_resolved_count?: number;
        scale_factor: number;
        half_life_days: number;
        thresholds: {
            low_max: number;
            moderate_max: number;
            moderate_high_max: number;
            high_max: number;
        };
        tier_counts: {
            high: number;
            moderate_high: number;
            moderate: number;
            low: number;
            no_incidents: number;
            zero_incident_barangays: number;
            total_hotspots: number;
        };
        tier_avg_scores?: {
            high: number;
            moderate_high: number;
            moderate: number;
            low: number;
            no_incidents: number;
        };
        tiers: Array<{
            key: string;
            label: string;
            range_label: string;
            threshold_label?: string;
            avg_score_percent?: number;
            color: string;
            count: number;
        }>;
    };
    mitigations?: MitigationLogRecord[];
    interventionTypes?: string[];
    totalIncidentsCount?: number;
    validCoordinatesCount?: number;
    missingCoordinatesCount?: number;
    referenceDate?: string;
    userRole?: string;
}

const MONTH_OPTIONS = [
    { value: '1', label: 'January' },
    { value: '2', label: 'February' },
    { value: '3', label: 'March' },
    { value: '4', label: 'April' },
    { value: '5', label: 'May' },
    { value: '6', label: 'June' },
    { value: '7', label: 'July' },
    { value: '8', label: 'August' },
    { value: '9', label: 'September' },
    { value: '10', label: 'October' },
    { value: '11', label: 'November' },
    { value: '12', label: 'December' },
];

const OPOL_CENTER = {
    longitude: 124.577,
    latitude: 8.520,
    zoom: 12.4,
};

/**
 * =========================================================================
 * SMART OVERLAP-BASED CLUSTER CIRCLE MERGING CONFIGURATION
 * =========================================================================
 * - Radius: Initial 20-meter circle radius per incident
 * - Overlap Threshold: Initial 30% (0.30) area overlap relative to circle area
 * - Strict Rule: Original incident GPS coordinates are NEVER modified.
 * =========================================================================
 */
export const DEFAULT_CLUSTER_CIRCLE_RADIUS_METERS = 20.0;
export const DEFAULT_CLUSTER_MIN_OVERLAP_RATIO = 0.30;
export const DEFAULT_POLYGON_CIRCLE_MERGE_THRESHOLD = 0.60;

/**
 * Calculates the exact analytical intersection area (m²) and overlap ratio
 * between two geographic circles of radii r1 and r2 (in meters) separated by distance d (in meters).
 * Returns overlap ratio relative to the smaller circle's area (0.0 to 1.0) and whether they should merge.
 *
 * Mathematical formula (exact analytical circle-circle intersection):
 * - If d >= r1 + r2: overlap = 0.0 (0%) -> shouldMerge: false
 * - If d <= |r1 - r2|: overlap = 1.0 (100%) -> shouldMerge: true
 * - If |r1 - r2| < d < r1 + r2:
 *     d1 = (r1^2 - r2^2 + d^2) / (2d)
 *     d2 = d - d1
 *     A_inter = r1^2 * acos(d1/r1) - d1*sqrt(r1^2 - d1^2) + r2^2 * acos(d2/r2) - d2*sqrt(r2^2 - d2^2)
 *     ratio = A_inter / (pi * min(r1, r2)^2)
 *     shouldMerge = ratio >= minOverlapRatio (default 0.30 / 30%)
 */
export function calculateCircleOverlapRatio(
    distanceMeters: number,
    r1: number = DEFAULT_CLUSTER_CIRCLE_RADIUS_METERS,
    r2: number = DEFAULT_CLUSTER_CIRCLE_RADIUS_METERS,
    minOverlapRatio: number = DEFAULT_CLUSTER_MIN_OVERLAP_RATIO
): {
    intersectionAreaM2: number;
    overlapRatio: number;
    linearOverlapRatio: number;
    effectiveOverlapRatio: number;
    shouldMerge: boolean;
} {
    if (distanceMeters >= r1 + r2) {
        return {
            intersectionAreaM2: 0,
            overlapRatio: 0,
            linearOverlapRatio: 0,
            effectiveOverlapRatio: 0,
            shouldMerge: false,
        };
    }
    const rMin = Math.min(r1, r2);
    const smallerArea = Math.PI * rMin * rMin;

    if (distanceMeters <= Math.abs(r1 - r2)) {
        return {
            intersectionAreaM2: smallerArea,
            overlapRatio: 1.0,
            linearOverlapRatio: 1.0,
            effectiveOverlapRatio: 1.0,
            shouldMerge: true,
        };
    }

    const d = distanceMeters;
    const d1 = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
    const d2 = d - d1;

    const cos1 = Math.max(-1, Math.min(1, d1 / r1));
    const cos2 = Math.max(-1, Math.min(1, d2 / r2));

    const term1 = r1 * r1 * Math.acos(cos1);
    const term2 = d1 * Math.sqrt(Math.max(0, r1 * r1 - d1 * d1));
    const term3 = r2 * r2 * Math.acos(cos2);
    const term4 = d2 * Math.sqrt(Math.max(0, r2 * r2 - d2 * d2));

    const intersectionAreaM2 = Math.max(0, term1 - term2 + term3 - term4);
    const overlapRatio = Math.max(0, Math.min(1, intersectionAreaM2 / smallerArea));

    // Linear diameter overlap relative to smaller circle's diameter (2 * rMin)
    // Ensures that visually apparent overlapping circles (e.g. 15.3m overlap on 40m diameter = 38.4%)
    // correctly trigger merge when either area overlap OR linear overlap meets the threshold (default >= 30%)
    const linearOverlapMeters = Math.max(0, r1 + r2 - d);
    const linearOverlapRatio = Math.max(0, Math.min(1, linearOverlapMeters / (2 * rMin)));

    const effectiveOverlapRatio = Math.max(overlapRatio, linearOverlapRatio);
    const shouldMerge = effectiveOverlapRatio >= minOverlapRatio;

    return {
        intersectionAreaM2,
        overlapRatio,
        linearOverlapRatio,
        effectiveOverlapRatio,
        shouldMerge,
    };
}

/**
 * Convert local meter offsets (dx, dy) to delta latitude and longitude at a given latitude.
 */
function metersToDeltaLatLng(dxMeters: number, dyMeters: number, atLat: number): { dLat: number; dLng: number } {
    const earthRadius = 6371000;
    const dLat = (dyMeters / earthRadius) * (180 / Math.PI);
    const latRad = (atLat * Math.PI) / 180;
    const dLng = (dxMeters / (earthRadius * Math.cos(latRad))) * (180 / Math.PI);
    return { dLat, dLng };
}

/**
 * Convert delta latitude and longitude to local meter offsets (dx, dy) at a given latitude.
 */
function deltaLatLngToMeters(dLat: number, dLng: number, atLat: number): { dx: number; dy: number } {
    const earthRadius = 6371000;
    const dy = (dLat * Math.PI / 180) * earthRadius;
    const latRad = (atLat * Math.PI) / 180;
    const dx = (dLng * Math.PI / 180) * earthRadius * Math.cos(latRad);
    return { dx, dy };
}

/**
 * Translate a GeoJSON Polygon or MultiPolygon geometry by [dLng, dLat]
 */
function translateGeometry(geom: any, dLng: number, dLat: number): any {
    if (!geom || (dLng === 0 && dLat === 0)) return geom;
    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
        return {
            ...geom,
            coordinates: geom.coordinates.map((ring: number[][]) =>
                ring.map(([lng, lat]) => [lng + dLng, lat + dLat])
            ),
        };
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
        return {
            ...geom,
            coordinates: geom.coordinates.map((poly: number[][][]) =>
                poly.map((ring: number[][]) =>
                    ring.map(([lng, lat]) => [lng + dLng, lat + dLat])
                )
            ),
        };
    }
    return geom;
}

/**
 * Simple Ray-Casting algorithm to check if a point [lng, lat] is inside a polygon ring
 */
function isPointInPolygon(point: [number, number], ring: number[][]): boolean {
    if (!ring || ring.length < 3) return false;
    const [x, y] = point;
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
        if (intersect) inside = !inside;
    }
    return inside;
}

/**
 * Accurately compute metric area in square meters (m²) for a GeoJSON Polygon or MultiPolygon
 * using local geodesic projection and the Shoelace formula.
 * Prevents distortion and inaccuracies caused by directly treating degrees as meters.
 */
function computeGeometryAreaM2(
    geometry: { type: string; coordinates: any } | null | undefined,
    centerLng: number,
    centerLat: number
): number {
    if (!geometry) return 0;
    const earthRadius = 6371000;
    const latRad = (centerLat * Math.PI) / 180;
    const cosLat = Math.cos(latRad);
    const mPerDegLat = (Math.PI / 180) * earthRadius;
    const mPerDegLng = mPerDegLat * cosLat;

    const ringArea = (ring: [number, number][]): number => {
        if (!ring || ring.length < 3) return 0;
        let area = 0;
        const n = ring.length;
        for (let i = 0; i < n - 1; i++) {
            const x1 = (ring[i][0] - centerLng) * mPerDegLng;
            const y1 = (ring[i][1] - centerLat) * mPerDegLat;
            const x2 = (ring[i + 1][0] - centerLng) * mPerDegLng;
            const y2 = (ring[i + 1][1] - centerLat) * mPerDegLat;
            area += x1 * y2 - x2 * y1;
        }
        return Math.abs(area) / 2;
    };

    if (geometry.type === 'Polygon') {
        const rings = geometry.coordinates as [number, number][][];
        if (!rings || rings.length === 0) return 0;
        let total = ringArea(rings[0]);
        for (let i = 1; i < rings.length; i++) {
            total -= ringArea(rings[i]);
        }
        return Math.max(0, total);
    } else if (geometry.type === 'MultiPolygon') {
        const polys = geometry.coordinates as [number, number][][][];
        let total = 0;
        for (const polyCoords of polys) {
            if (!polyCoords || polyCoords.length === 0) continue;
            let polyArea = ringArea(polyCoords[0]);
            for (let i = 1; i < polyCoords.length; i++) {
                polyArea -= ringArea(polyCoords[i]);
            }
            total += Math.max(0, polyArea);
        }
        return Math.max(0, total);
    }
    return 0;
}

/**
 * Check if the hazard/emergency types match for absorption
 * If polygon is "All Hazards", it absorbs all incidents.
 * If polygon type matches incident type (e.g. "Vehicular Accident"), it absorbs.
 */
function isHazardTypeMatch(polygonType?: string, incidentType?: string): boolean {
    if (!polygonType || !incidentType) return true;
    const p = polygonType.toLowerCase().trim();
    const i = incidentType.toLowerCase().trim();
    if (
        p === 'all' ||
        p === 'all hazards' ||
        p === 'all emergency types' ||
        i === 'all' ||
        i === 'all hazards' ||
        i === 'all emergency types'
    ) {
        return true;
    }
    if (p === i) return true;
    // Substring / common terms match
    if (p.includes('vehicular') && i.includes('vehicular')) return true;
    if (p.includes('medical') && i.includes('medical')) return true;
    if (p.includes('fire') && i.includes('fire')) return true;
    if (p.includes('flood') && i.includes('flood')) return true;
    if (p.includes('landslide') && i.includes('landslide')) return true;
    return false;
}

/**
 * Format a newly created manual pin/polygon API response into an IncidentRecord
 * for 0ms instantaneous optimistic rendering on the map
 */
function formatManualPinRecord(pin: any): IncidentRecord {
    const isPoly = (pin?.geometry_type || '').toUpperCase() === 'POLYGON';
    const typeName =
        pin?.incident_type?.incident_type_name ||
        pin?.incident_type?.name ||
        pin?.custom_pin_type ||
        'Custom Hazard';
    let brgyName = pin?.barangay?.barangay_name || pin?.barangay_name || '';
    if (!brgyName && pin?.pin_address) {
        const addrLower = String(pin.pin_address).toLowerCase();
        const opolList = [
            'awang', 'bagocboc', 'barra', 'bonbon', 'cauyonan',
            'igpit', 'limonda', 'luyongbonbon', 'malanang',
            'nangcaon', 'patag', 'poblacion', 'taboc', 'tingalan'
        ];
        if (addrLower.includes('luyong')) {
            brgyName = 'Luyongbonbon';
        } else {
            for (const b of opolList) {
                if (addrLower.includes(b)) {
                    brgyName = b.charAt(0).toUpperCase() + b.slice(1);
                    break;
                }
            }
        }
    }
    brgyName = brgyName || 'Opol';
    const rawCoords = pin?.polygon_coordinates;
    let parsedCoords: Array<[number, number]> | null = null;
    if (Array.isArray(rawCoords)) {
        parsedCoords = rawCoords;
    } else if (typeof rawCoords === 'string') {
        try {
            parsedCoords = JSON.parse(rawCoords);
        } catch {
            parsedCoords = null;
        }
    }

    let lat = pin?.pin_latitude !== null && pin?.pin_latitude !== undefined ? Number(pin.pin_latitude) : null;
    let lng = pin?.pin_longitude !== null && pin?.pin_longitude !== undefined ? Number(pin.pin_longitude) : null;
    if ((lat === null || lng === null) && parsedCoords && parsedCoords.length > 0) {
        let sumLat = 0;
        let sumLng = 0;
        let count = 0;
        parsedCoords.forEach((pt) => {
            if (Array.isArray(pt) && pt.length >= 2) {
                sumLng += Number(pt[0]);
                sumLat += Number(pt[1]);
                count++;
            }
        });
        if (count > 0) {
            lat = Number((sumLat / count).toFixed(7));
            lng = Number((sumLng / count).toFixed(7));
        }
    }

    const areaName = pin?.area_name || (isPoly ? `${typeName} Zone` : `${typeName} Pin`);
    const prefixCode = isPoly ? 'POLY-' : 'PIN-';
    const pinIdNum = Number(pin?.id || Date.now());

    return {
        id: -1 * pinIdNum,
        incident_id: -1 * pinIdNum,
        incident_number: `${prefixCode}${String(pinIdNum).padStart(4, '0')}`,
        incident_type: typeName,
        incident_type_id: pin?.incident_type_id ? Number(pin.incident_type_id) : null,
        type_filter_key: pin?.incident_type_id ? `type_${pin.incident_type_id}` : `custom_${typeName}`,
        priority: pin?.risk_level || 'Moderate',
        status: 'manual_pin',
        address: pin?.pin_address || areaName,
        purok_or_location: pin?.pin_address || areaName,
        barangay: brgyName,
        description: pin?.pin_description || '',
        chief_complaint: pin?.pin_description || areaName,
        latitude: lat !== null ? lat : OPOL_CENTER.latitude,
        longitude: lng !== null ? lng : OPOL_CENTER.longitude,
        has_coords: lat !== null && lng !== null,
        created_at: pin?.created_at || new Date().toISOString(),
        formatted_date: 'Just now',
        incident_date: 'Today',
        incident_time: 'Just now',
        time_ago: 'Just now',
        caller_name: pin?.creator?.name || 'MDRRMO Personnel',
        caller_phone: '',
        report_source: 'manual_pin',
        verified_by: null,
        verification_remarks: 'Manual incident-prone area added by MDRRMO',
        reported_at: 'Just now',
        verified_at: null,
        resolved_at: null,
        images: Array.isArray(pin?.images)
            ? pin.images.map((img: any) => ({
                id: img.id,
                image_path: img.pin_image_path || '',
                url: img.url || (img.pin_image_path ? `/storage/${img.pin_image_path}` : ''),
                source_role: 'responder' as const,
                source_label: 'Manual Pin Photo',
                is_manual_pin_image: true,
                is_grayscale: Boolean(img.is_grayscale),
            }))
            : [],
        dispatches: [],
        patients: [],
        is_manual_pin: true,
        manual_pin_id: pinIdNum,
        geometry_type: isPoly ? 'POLYGON' : 'POINT',
        area_name: areaName,
        polygon_coordinates: parsedCoords,
        risk_level: pin?.risk_level || 'Moderate',
    };
}

export default function AccidentHeatmapView({
    incidents = [],
    hotspots = [],
    analytics,
    barangayGeojson = null,
    municipalBoundaryGeojson = null,
    barangayIncidentCounts,
    incidentTypes = [],
    customPinTypes = [],
    availableYears = [],
    opolBarangays = [],
    filters = {},
    assessmentPeriod,
    riskConfig,
    riskLegend,
    mitigations = [],
    interventionTypes = [],
    totalIncidentsCount = 0,
    validCoordinatesCount = 0,
    missingCoordinatesCount = 0,
    referenceDate,
    userRole = 'dispatcher',
}: AccidentHeatmapProps) {
    const mapRef = useRef<MapRef>(null);
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const inspectorScrollRef = useRef<HTMLDivElement>(null);

    // Sync theme with app Light/Dark mode toggle
    const { theme } = useAppearance();
    const isDark = theme === 'dark';

    // Multi-Select Filter states (Rolling 12 Months is default operational baseline)
    const [selectedPeriod, setSelectedPeriod] = useState<string>(filters.period || 'rolling_12m');
    const [selectedYears, setSelectedYears] = useState<string[]>(filters.years || []);
    const [selectedMonths, setSelectedMonths] = useState<string[]>(filters.months || []);
    const [selectedBarangays, setSelectedBarangays] = useState<string[]>(filters.barangays || []);
    const [selectedEmergencyTypes, setSelectedEmergencyTypes] = useState<string[]>(filters.emergency_types || []);
    const [selectedStatus, setSelectedStatus] = useState<string>(filters.status || 'resolved');
    const [minThreshold, setMinThreshold] = useState<number | string>(filters.min_threshold ?? 1);
    // Configurable Smart Cluster Parameters (Adjustable 20m radius & 30% overlap ratio)
    const [clusterRadiusMeters] = useState<number>(DEFAULT_CLUSTER_CIRCLE_RADIUS_METERS);
    const [polygonCircleCoverageThreshold] = useState<number>(DEFAULT_POLYGON_CIRCLE_MERGE_THRESHOLD);
    const [isManualModalOpen, setIsManualModalOpen] = useState(false);
    const [manualModalCenter, setManualModalCenter] = useState<{ latitude: number; longitude: number; zoom: number } | null>(null);
    const [isMitigationModalOpen, setIsMitigationModalOpen] = useState(false);
    const [mitigationPrefill, setMitigationPrefill] = useState<MitigationPrefill | null>(null);
    const [localMitigations, setLocalMitigations] = useState<MitigationLogRecord[]>(mitigations);

    useEffect(() => {
        setLocalMitigations(mitigations);
    }, [mitigations]);

    const assessmentPeriodLabel =
        assessmentPeriod?.label ||
        (selectedPeriod === 'all'
            ? 'All Time (Historical)'
            : selectedPeriod === 'weekly'
                ? 'Last 7 Days (Weekly)'
                : selectedPeriod === 'monthly'
                    ? 'Last 30 Days (Monthly)'
                    : selectedPeriod === 'yearly'
                        ? `Current Year (${new Date().getFullYear()})`
                        : 'Rolling 12 Months');

    const formatPercentDisplay = (val?: number | null): string => {
        if (val === undefined || val === null || isNaN(Number(val))) return '0%';
        const num = Number(val);
        if (num <= 0) return '0%';
        return Number.isInteger(num) ? `${num}%` : `${num.toFixed(1)}%`;
    };

    // Dynamic, backend-computed thresholds & live tier counts (adapts to period, emergency type, & live dataset)
    const dynLowMax = Math.round(Number(riskLegend?.thresholds?.low_max ?? riskConfig?.thresholds?.low_max ?? 20));
    const dynModMax = Math.round(Number(riskLegend?.thresholds?.moderate_max ?? riskConfig?.thresholds?.moderate_max ?? 40));
    const dynModHighMax = Math.round(
        Number(riskLegend?.thresholds?.moderate_high_max ?? riskConfig?.thresholds?.moderate_high_max ?? 70)
    );
    const dynTierCounts = riskLegend?.tier_counts ?? {
        high: activeHotspotsCountFallback('high'),
        moderate_high: activeHotspotsCountFallback('moderate_high'),
        moderate: activeHotspotsCountFallback('moderate'),
        low: activeHotspotsCountFallback('low'),
        no_incidents: 0,
        zero_incident_barangays: 0,
        total_hotspots: hotspots.length,
    };
    const dynTierAvgScores = riskLegend?.tier_avg_scores ?? {
        high: activeHotspotsAvgFallback('high'),
        moderate_high: activeHotspotsAvgFallback('moderate_high'),
        moderate: activeHotspotsAvgFallback('moderate'),
        low: activeHotspotsAvgFallback('low'),
        no_incidents: 0,
    };
    function activeHotspotsCountFallback(tier: 'high' | 'moderate_high' | 'moderate' | 'low'): number {
        return hotspots.filter((h) => {
            const r = h.effective_rank ?? 0;
            if (tier === 'high') return r >= 4;
            if (tier === 'moderate_high') return r === 3;
            if (tier === 'moderate') return r === 2;
            return r === 1;
        }).length;
    }
    function activeHotspotsAvgFallback(tier: 'high' | 'moderate_high' | 'moderate' | 'low'): number {
        const matched = hotspots.filter((h) => {
            const r = h.effective_rank ?? 0;
            if (tier === 'high') return r >= 4;
            if (tier === 'moderate_high') return r === 3;
            if (tier === 'moderate') return r === 2;
            return r === 1;
        });
        if (matched.length === 0) return 0;
        const sum = matched.reduce((acc, h) => acc + Number(h.raw_risk_score_percent ?? h.risk_score_percent ?? 0), 0);
        return Math.round((sum / matched.length) * 10) / 10;
    }

    const handleOpenManualModal = () => {
        let target = {
            latitude: viewState.latitude ?? OPOL_CENTER.latitude,
            longitude: viewState.longitude ?? OPOL_CENTER.longitude,
            zoom: viewState.zoom ?? 14.5,
        };
        if (mapRef.current) {
            try {
                const center = mapRef.current.getCenter();
                const zoom = mapRef.current.getZoom();
                if (center && typeof center.lat === 'number' && typeof center.lng === 'number') {
                    target = {
                        latitude: center.lat,
                        longitude: center.lng,
                        zoom: typeof zoom === 'number' ? zoom : target.zoom,
                    };
                }
            } catch {
                // fallback to viewState
            }
        }
        setManualModalCenter(target);
        setIsManualModalOpen(true);
    };

    const [deletingPinId, setDeletingPinId] = useState<number | null>(null);
    const [confirmDeletePin, setConfirmDeletePin] = useState<IncidentRecord | null>(null);

    // Reactive local incidents state allowing instant optimistic additions and deletions without page refresh
    const [localIncidents, setLocalIncidents] = useState<IncidentRecord[]>(incidents);

    useEffect(() => {
        setLocalIncidents(incidents);
    }, [incidents]);

    // Keep local filter state synced if server props update
    useEffect(() => {
        setSelectedPeriod(filters.period || 'rolling_12m');
        setSelectedYears(Array.isArray(filters.years) ? filters.years : []);
        setSelectedMonths(Array.isArray(filters.months) ? filters.months : []);
        setSelectedBarangays(Array.isArray(filters.barangays) ? filters.barangays : []);
        setSelectedEmergencyTypes(Array.isArray(filters.emergency_types) ? filters.emergency_types : []);
        setSelectedStatus(filters.status || 'resolved');
        setMinThreshold(filters.min_threshold !== undefined && filters.min_threshold !== null ? filters.min_threshold : 1);
    }, [
        filters.period,
        JSON.stringify(filters.years || []),
        JSON.stringify(filters.months || []),
        JSON.stringify(filters.barangays || []),
        JSON.stringify(filters.emergency_types || []),
        filters.status,
        filters.min_threshold,
    ]);

    // Map view and layer controls
    const [viewState, setViewState] = useState(OPOL_CENTER);
    const [mapStyleType, setMapStyleType] = useState<'tactical' | 'satellite' | 'streets'>('tactical');
    const [showBarangayBoundaries, setShowBarangayBoundaries] = useState(true);
    const [showRiskZones, setShowRiskZones] = useState(true);

    // Dynamic Zoom-Based Incident Visualization threshold
    // When zoomed in close to street/building level (zoom >= 15.5), individual incident markers are displayed with official colors and legend is hidden
    const ZOOM_IN_THRESHOLD = 15.5;
    const isZoomedIn = (viewState.zoom ?? OPOL_CENTER.zoom) >= ZOOM_IN_THRESHOLD;
    const [legendMode, setLegendMode] = useState<'emergency_types' | 'risk_zones'>('emergency_types');

    // Resolve Mapbox style URL based on active mode and current theme
    const getMapStyleUrl = () => {
        if (mapStyleType === 'satellite') return 'mapbox://styles/mapbox/satellite-streets-v12';
        if (mapStyleType === 'streets') return 'mapbox://styles/mapbox/streets-v12';
        return theme === 'dark' ? 'mapbox://styles/mapbox/dark-v11' : 'mapbox://styles/mapbox/light-v11';
    };
    const [hoveredBarangay, setHoveredBarangay] = useState<{
        hotspotCode?: string;
        barangayName: string;
        locationName?: string;
        normName: string;
        riskLevel: string;
        riskColor: string;
        riskLabel: string;
        riskBadgeBg: string;
        riskTextColor: string;
        incidentCount: number;
        rawResolvedCount?: number;
        weightedIncidentScore?: number;
        dynamicRiskScore?: number;
        riskScorePercent?: number;
        baseRiskScorePercent?: number;
        priorityFloorPercent?: number;
        priorityEscalated?: boolean;
        highestPriority?: string;
        assessmentPeriod?: string;
        effectiveRank?: number;
        dominantType: string;
        typeBreakdown: Array<{ type: string; count: number; color: string }>;
        radiusMeters?: number;
        incidents?: IncidentRecord[];
        isPinned?: boolean;
        isManual?: boolean;
    } | null>(null);
    const hoveredBarangayRef = useRef<any>(null);
    const [selectedHotspot, setSelectedHotspot] = useState<HotspotRecord | null>(null);
    const [activeIncidentIdx, setActiveIncidentIdx] = useState<number>(0);
    const [lightboxState, setLightboxState] = useState<{
        images: Array<{
            id?: number;
            url: string;
            source_role?: 'responder' | 'resident';
            source_label?: string;
            uploaded_by?: string | null;
            captured_at?: string | null;
            is_grayscale?: boolean;
            is_manual_pin_image?: boolean;
        }>;
        index: number;
    } | null>(null);
    const [grayscaleOverrides, setGrayscaleOverrides] = useState<Record<string, boolean>>({});
    const [copiedCoord, setCopiedCoord] = useState(false);
    const [isFullScreen, setIsFullScreen] = useState(false);
    const [isMapFullscreen, setIsMapFullscreen] = useState(false);

    const toggleMapFullscreen = () => {
        if (!document.fullscreenElement) {
            mapContainerRef.current?.requestFullscreen().catch(() => {});
            setIsMapFullscreen(true);
        } else {
            document.exitFullscreen().catch(() => {});
            setIsMapFullscreen(false);
        }
    };

    useEffect(() => {
        const handleFsChange = () => {
            setIsMapFullscreen(!!document.fullscreenElement);
            setTimeout(() => mapRef.current?.resize(), 100);
        };
        document.addEventListener('fullscreenchange', handleFsChange);
        return () => document.removeEventListener('fullscreenchange', handleFsChange);
    }, []);

    const getPhotoKey = (img?: { id?: number; url?: string; is_manual_pin_image?: boolean } | null) =>
        img?.id
            ? `${img.is_manual_pin_image ? 'manual_' : 'inc_'}${img.id}`
            : `url_${img?.url || ''}`;

    const isPhotoGrayscale = (
        img?: { id?: number; url?: string; is_grayscale?: boolean; is_manual_pin_image?: boolean } | null
    ): boolean => {
        if (!img) return false;
        const key = getPhotoKey(img);
        if (Object.prototype.hasOwnProperty.call(grayscaleOverrides, key)) {
            return grayscaleOverrides[key];
        }
        return Boolean(img.is_grayscale);
    };

    const togglePhotoGrayscale = async (
        img?: { id?: number; url?: string; is_grayscale?: boolean; is_manual_pin_image?: boolean } | null
    ) => {
        if (!img) return;
        const key = getPhotoKey(img);
        const nextVal = !isPhotoGrayscale(img);

        // Instant optimistic UI update for this specific photo only
        setGrayscaleOverrides((prev) => ({ ...prev, [key]: nextVal }));

        // Persist in DB (supports both IncidentImage and HeatmapManualPinImage)
        if (img.id) {
            try {
                const csrfToken =
                    document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
                const prefix = userRole === 'admin' ? '/admin' : '/dispatcher';
                const endpoint = img.is_manual_pin_image
                    ? `${prefix}/accident-heatmap/manual-pin-images/${img.id}/grayscale`
                    : `${prefix}/incident-images/${img.id}/grayscale`;
                await fetch(endpoint, {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-CSRF-TOKEN': csrfToken,
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    body: JSON.stringify({ is_grayscale: nextVal }),
                });
            } catch (err) {
                console.error('Failed to persist photo grayscale preference:', err);
            }
        }
    };

    // Keyboard navigation for photo enlarger lightbox (< / > / Esc) & Fullscreen exit (Esc)
    useEffect(() => {
        if (!lightboxState && !isFullScreen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (lightboxState) {
                if (e.key === 'Escape') {
                    setLightboxState(null);
                } else if (e.key === 'ArrowRight' && lightboxState.images.length > 1) {
                    setLightboxState((prev) =>
                        prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null
                    );
                } else if (e.key === 'ArrowLeft' && lightboxState.images.length > 1) {
                    setLightboxState((prev) =>
                        prev ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length } : null
                    );
                }
            } else if (isFullScreen && e.key === 'Escape') {
                setIsFullScreen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [lightboxState, isFullScreen]);

    // Build query params payload for server-synced multi-select filters
    const buildFilterParams = (overrides: Record<string, any> = {}) => {
        const nextPeriod = overrides.period !== undefined ? overrides.period : selectedPeriod;
        const nextYears: string[] = overrides.years !== undefined ? overrides.years : selectedYears;
        const nextMonths: string[] = overrides.months !== undefined ? overrides.months : selectedMonths;
        const nextBarangays: string[] = overrides.barangays !== undefined ? overrides.barangays : selectedBarangays;
        const nextTypes: string[] =
            overrides.emergency_types !== undefined ? overrides.emergency_types : selectedEmergencyTypes;
        const nextStatus = overrides.status !== undefined ? overrides.status : selectedStatus;
        const nextThreshold = overrides.min_threshold !== undefined ? overrides.min_threshold : minThreshold;

        const params: Record<string, any> = {
            period: nextPeriod,
            status: nextStatus,
            min_threshold: nextThreshold,
        };
        if (nextYears.length > 0) params.years = nextYears;
        if (nextMonths.length > 0) params.months = nextMonths;
        if (nextBarangays.length > 0) params.barangays = nextBarangays;
        if (nextTypes.length > 0) params.emergency_types = nextTypes;
        return params;
    };

    // Realtime Automatic Updates via WebSocket (Echo private-dispatcher channel) & Polling Heartbeat
    useEffect(() => {
        if (typeof window === 'undefined' || !(window as any).Echo) return;

        // @ts-ignore
        const channel = (window as any).Echo.private('dispatcher');
        if (!channel) return;

        const handleRealtimeIncidentUpdate = (eventName: string, payload?: any) => {
            console.log(`[Incident Heatmap] Realtime event: ${eventName}, automatically recalculating 20m clusters...`, payload);
            router.reload({
                only: [
                    'incidents',
                    'hotspots',
                    'analytics',
                    'customPinTypes',
                    'availableYears',
                    'totalIncidentsCount',
                    'validCoordinatesCount',
                    'referenceDate',
                    'assessmentPeriod',
                    'riskConfig',
                    'riskLegend',
                    'mitigations',
                ],
                data: buildFilterParams(),
            });
        };

        const liveEvents = [
            'IncidentCreated',
            'IncidentVerified',
            'IncidentCancelled',
            'IncidentRejected',
            'IncidentUpdated',
            'DispatchCreated',
            'DispatchCompleted',
            'ResidentCalledResponder',
        ];

        liveEvents.forEach((ev) => {
            channel.listen(ev, (data: any) => handleRealtimeIncidentUpdate(ev, data));
            channel.listen(`.${ev}`, (data: any) => handleRealtimeIncidentUpdate(`.${ev}`, data));
        });

        // 30-second automated heartbeat refresh to guarantee zero stale data
        const heartbeat = setInterval(() => {
            router.reload({
                only: [
                    'incidents',
                    'hotspots',
                    'analytics',
                    'customPinTypes',
                    'availableYears',
                    'totalIncidentsCount',
                    'validCoordinatesCount',
                    'referenceDate',
                    'assessmentPeriod',
                    'riskConfig',
                    'riskLegend',
                    'mitigations',
                ],
                data: buildFilterParams(),
            });
        }, 30000);

        return () => {
            liveEvents.forEach((ev) => {
                channel.stopListening(ev);
                channel.stopListening(`.${ev}`);
            });
            clearInterval(heartbeat);
        };
    }, [
        selectedPeriod,
        JSON.stringify(selectedYears),
        JSON.stringify(selectedMonths),
        JSON.stringify(selectedBarangays),
        JSON.stringify(selectedEmergencyTypes),
        selectedStatus,
        minThreshold,
    ]);

    // Auto-resize Mapbox canvas whenever container geometry changes (fullscreen, sidebar, or right-panel width toggle)
    useEffect(() => {
        if (!mapContainerRef.current) return;
        const observer = new ResizeObserver(() => {
            mapRef.current?.resize();
        });
        observer.observe(mapContainerRef.current);

        const timer1 = setTimeout(() => mapRef.current?.resize(), 150);
        const timer2 = setTimeout(() => mapRef.current?.resize(), 400);

        return () => {
            observer.disconnect();
            clearTimeout(timer1);
            clearTimeout(timer2);
        };
    }, [isFullScreen, Boolean(selectedHotspot)]);

    // Handle filter application via Inertia router
    const applyFilters = (overrides: Record<string, any> = {}) => {
        const params = buildFilterParams(overrides);

        const currentRoute =
            typeof window !== 'undefined' && window.location.pathname
                ? window.location.pathname
                : userRole === 'admin'
                    ? '/admin/accident-heatmap'
                    : '/dispatcher/accident-heatmap';

        router.get(currentRoute, params, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const handleResetFilters = () => {
        setSelectedPeriod('rolling_12m');
        setSelectedYears([]);
        setSelectedMonths([]);
        setSelectedBarangays([]);
        setSelectedEmergencyTypes([]);
        setSelectedStatus('resolved');
        setMinThreshold(1);
        setSelectedHotspot(null);

        const currentRoute =
            typeof window !== 'undefined' && window.location.pathname
                ? window.location.pathname
                : userRole === 'admin'
                    ? '/admin/accident-heatmap'
                    : '/dispatcher/accident-heatmap';

        router.get(currentRoute, {}, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const handleDeleteManualPin = async (pinRecord: IncidentRecord) => {
        // STRICT SAFETY GUARD: Real system incidents from SIM or App can NEVER be deleted!
        if (!pinRecord.is_manual_pin || !pinRecord.manual_pin_id) {
            toast.error('Official emergency reports from SIM or Resident App cannot be deleted. Only manual prone areas/pins can be removed.');
            return;
        }

        const manualPinId = pinRecord.manual_pin_id;

        // 1. INSTANT OPTIMISTIC REMOVAL:
        // Only remove the manual pin record from local state (system incidents are NEVER touched)
        setLocalIncidents((prev) =>
            prev.filter((i) => !(i.is_manual_pin && (i.manual_pin_id === manualPinId || i.id === pinRecord.id)))
        );
        setConfirmDeletePin(null);
        setSelectedHotspot(null);
        setActiveIncidentIdx(0);
        setDeletingPinId(manualPinId);

        try {
            const csrfToken =
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
            const prefix = userRole === 'admin' ? '/admin' : '/dispatcher';
            const resp = await fetch(`${prefix}/accident-heatmap/manual-pins/${manualPinId}`, {
                method: 'DELETE',
                headers: {
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
                    'X-Requested-With': 'XMLHttpRequest',
                },
            });
            if (resp.ok) {
                toast.success('Successfully deleted.');
                // Re-sync with server in background (router.reload automatically preserves state & scroll)
                router.reload({
                    only: ['incidents', 'hotspots', 'analytics', 'barangayIncidentCounts', 'referenceDate'],
                });
            } else {
                // If deletion failed on server, restore from server props
                setLocalIncidents(incidents);
                toast.error('Failed to delete manual pin. Please try again.');
            }
        } catch (err) {
            console.error('Failed to delete manual pin:', err);
            setLocalIncidents(incidents);
            toast.error('Network error while deleting manual pin.');
        } finally {
            setDeletingPinId(null);
        }
    };

    // Multi-Select Filter Option Lists
    const yearFilterOptions = useMemo(() => {
        const list = availableYears.length > 0 ? availableYears : [new Date().getFullYear()];
        return list.map((yr) => ({ value: String(yr), label: String(yr) }));
    }, [availableYears]);

    const barangayFilterOptions = useMemo(
        () => opolBarangays.map((b) => ({ value: b, label: `Brgy. ${b}` })),
        [opolBarangays]
    );

    const emergencyTypeFilterOptions = useMemo(() => {
        const standard = incidentTypes.map((t) => ({
            value: `type_${t.id}`,
            label: t.incident_type_name,
        }));
        const custom = customPinTypes.map((c) => ({
            value: `custom_${c}`,
            label: `${c} (Manual Pin)`,
        }));
        return [...standard, ...custom];
    }, [incidentTypes, customPinTypes]);

    // Human-readable summary of active filters (displayed inside ManualPinModal map)
    const activeFilterSummary = useMemo(() => {
        const parts: string[] = [];
        if (selectedPeriod === 'rolling_12m') {
            parts.push('Rolling 12 Months');
        } else if (selectedPeriod !== 'all') {
            parts.push(
                selectedPeriod === 'weekly'
                    ? 'Weekly'
                    : selectedPeriod === 'monthly'
                        ? 'Monthly'
                        : 'Yearly'
            );
        } else {
            parts.push('All Time (Historical)');
        }
        if (selectedYears.length > 0) parts.push(`Year: ${selectedYears.join(', ')}`);
        if (selectedMonths.length > 0) {
            const labels = selectedMonths.map(
                (m) => MONTH_OPTIONS.find((o) => o.value === m)?.label?.slice(0, 3) || m
            );
            parts.push(`Month: ${labels.join(', ')}`);
        }
        if (selectedBarangays.length > 0) parts.push(`Brgy: ${selectedBarangays.join(', ')}`);
        if (selectedEmergencyTypes.length > 0) {
            const labels = selectedEmergencyTypes.map(
                (v) => emergencyTypeFilterOptions.find((o) => o.value === v)?.label || v
            );
            parts.push(`Type: ${labels.join(', ')}`);
        }
        return parts.length > 0 ? parts.join(' • ') : 'All Time • All Barangays • All Types';
    }, [
        selectedPeriod,
        selectedYears,
        selectedMonths,
        selectedBarangays,
        selectedEmergencyTypes,
        emergencyTypeFilterOptions,
    ]);

    // 1. Reactive Active Incidents (Real Incidents + Manual Pins) matching all Multi-Select filters
    const activeIncidents = useMemo(() => {
        return localIncidents.filter((inc) => {
            const st = (inc.status || '').toLowerCase();
            if (st === 'cancelled' || st === 'rejected') {
                return false;
            }

            // Multi-Select Emergency Type Filter (supports DB incident_type_id AND custom manual pin types)
            if (selectedEmergencyTypes.length > 0) {
                const incKey =
                    inc.type_filter_key ||
                    (inc.incident_type_id ? `type_${inc.incident_type_id}` : `custom_${inc.incident_type}`);
                const matched = selectedEmergencyTypes.some(
                    (sel) => sel.toLowerCase() === String(incKey).toLowerCase()
                );
                if (!matched) return false;
            }

            // Multi-Select Barangay Filter (Strict Exact Match with spatial boundary & address resolution for manual pins)
            if (selectedBarangays.length > 0) {
                const cleanBrgy = (str: string) =>
                    (str || '').toLowerCase().replace(/^(brgy\.?|barangay)\s*/i, '').replace(/[^a-z0-9]/g, '');
                const incBrgy = cleanBrgy(inc.barangay);
                let matchedBrgy = selectedBarangays.some((b) => cleanBrgy(b) === incBrgy);

                // For manual pins, also support spatial coordinates or address check against filtered barangays
                if (!matchedBrgy && inc.is_manual_pin) {
                    const text = `${inc.address || ''} ${inc.area_name || ''} ${inc.purok_or_location || ''}`.toLowerCase();
                    matchedBrgy = selectedBarangays.some((b) => {
                        const targetNorm = cleanBrgy(b);
                        if (targetNorm === 'luyongbonbon' && text.includes('luyong')) return true;
                        if (targetNorm !== 'bonbon' && text.includes(targetNorm)) return true;

                        // Spatial point check against barangayGeojson
                        if (barangayGeojson?.features && typeof inc.latitude === 'number' && typeof inc.longitude === 'number') {
                            for (const feat of barangayGeojson.features) {
                                const fName = cleanBrgy(feat.properties?.name || feat.properties?.barangay_name || '');
                                if (fName === targetNorm) {
                                    const geom = feat.geometry;
                                    const pt: [number, number] = [inc.longitude, inc.latitude];
                                    if (geom.type === 'Polygon') {
                                        for (const ring of geom.coordinates) {
                                            if (isPointInPolygon(pt, ring)) return true;
                                        }
                                    } else if (geom.type === 'MultiPolygon') {
                                        for (const poly of geom.coordinates) {
                                            for (const ring of poly) {
                                                if (isPointInPolygon(pt, ring)) return true;
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // Spatial polygon vertex check against barangayGeojson
                        if (Array.isArray(inc.polygon_coordinates) && barangayGeojson?.features) {
                            for (const feat of barangayGeojson.features) {
                                const fName = cleanBrgy(feat.properties?.name || feat.properties?.barangay_name || '');
                                if (fName === targetNorm) {
                                    const geom = feat.geometry;
                                    for (const [vLng, vLat] of inc.polygon_coordinates) {
                                        const pt: [number, number] = [vLng, vLat];
                                        if (geom.type === 'Polygon') {
                                            for (const ring of geom.coordinates) {
                                                if (isPointInPolygon(pt, ring)) return true;
                                            }
                                        } else if (geom.type === 'MultiPolygon') {
                                            for (const poly of geom.coordinates) {
                                                for (const ring of poly) {
                                                    if (isPointInPolygon(pt, ring)) return true;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        return false;
                    });
                }

                if (!matchedBrgy) return false;
            }

            // Multi-Select Year & Month Filters
            if (inc.created_at && (selectedYears.length > 0 || selectedMonths.length > 0)) {
                const dt = new Date(inc.created_at);
                if (!Number.isNaN(dt.getTime())) {
                    if (selectedYears.length > 0 && !selectedYears.includes(String(dt.getFullYear()))) {
                        return false;
                    }
                    if (selectedMonths.length > 0 && !selectedMonths.includes(String(dt.getMonth() + 1))) {
                        return false;
                    }
                }
            }

            // Status Filter (applies to regular incidents; manual pins stay visible)
            if (selectedStatus && selectedStatus !== 'all' && !inc.is_manual_pin) {
                if (inc.status !== selectedStatus) {
                    return false;
                }
            }

            return true;
        });
    }, [localIncidents, selectedEmergencyTypes, selectedBarangays, selectedYears, selectedMonths, selectedStatus, barangayGeojson]);

    // Haversine distance in meters (matches backend AccidentHeatmapController)
    const haversineMeters = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
        const R = 6371000;
        const dLat = ((lat2 - lat1) * Math.PI) / 180;
        const dLon = ((lon2 - lon1) * Math.PI) / 180;
        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos((lat1 * Math.PI) / 180) *
            Math.cos((lat2 * Math.PI) / 180) *
            Math.sin(dLon / 2) *
            Math.sin(dLon / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    // True ONLY when exactly 1 specific Emergency Type is checked;
    // False when "All" (0 checked) OR 2+ Emergency Types are checked!
    const isSpecificEmergencyType = selectedEmergencyTypes.length === 1;

    // Centralized color mapper for official MDRRMO emergency types
    const getTypeBadgeColor = (type: string) => {
        const badge = getEmergencyTypeBadge(type);
        return {
            bg: `${badge.bg} ${badge.border} ${badge.text}`,
            dot: `bg-[${badge.hex}]`,
            hex: badge.hex,
            name: badge.name,
        };
    };

    // Valid incidents with coordinates for individual incident markers (when zoomed in)
    const validMarkerIncidents = useMemo(() => {
        return activeIncidents.filter(
            (inc) =>
                typeof inc.latitude === 'number' &&
                typeof inc.longitude === 'number' &&
                !isNaN(inc.latitude) &&
                !isNaN(inc.longitude) &&
                inc.latitude !== 0 &&
                inc.longitude !== 0
        );
    }, [activeIncidents]);

    // Breakdown counts for Official MDRRMO Emergency Types legend (when zoomed out)
    const emergencyTypeStats = useMemo(() => {
        const counts: Record<string, number> = {
            'Medical Emergency': 0,
            'Fire Emergency': 0,
            'Severe Weather / Flood': 0,
            'Crime & Security': 0,
            'Search & Rescue': 0,
        };
        let unclassifiedCount = 0;

        activeIncidents.forEach((inc) => {
            const official = getOfficialEmergencyType(inc);
            if (official) {
                counts[official.name] = (counts[official.name] || 0) + 1;
            } else {
                unclassifiedCount++;
            }
        });

        return { counts, unclassifiedCount, total: activeIncidents.length };
    }, [activeIncidents]);

    const getRiskScore = (lvl?: string | null): number => {
        if (!lvl) return 0;
        const l = lvl.toLowerCase().trim();
        if (l.includes('high') && !l.includes('mod')) return 4;
        if (l.includes('mod-high') || l.includes('moderate-high')) return 3;
        if (l.includes('mod')) return 2;
        if (l.includes('low')) return 1;
        return 0;
    };

    /**
     * Generate a 20-meter circular buffer polygon around a geographic [lng, lat] point.
     * Uses geodesic spherical earth formula with 36 vertices.
     */
    const create20mCirclePolygon = (lng: number, lat: number, radiusMeters = 20, steps = 36) => {
        const earthRadius = 6371000;
        const latRad = (lat * Math.PI) / 180;
        const dLat = (radiusMeters / earthRadius) * (180 / Math.PI);
        const dLng = ((radiusMeters / earthRadius) * (180 / Math.PI)) / Math.cos(latRad);

        const ring: [number, number][] = [];
        for (let i = 0; i < steps; i++) {
            const angle = (i / steps) * 2 * Math.PI;
            ring.push([
                Number((lng + dLng * Math.cos(angle)).toFixed(7)),
                Number((lat + dLat * Math.sin(angle)).toFixed(7)),
            ]);
        }
        ring.push(ring[0]);
        return polygon([ring]);
    };

    // =========================================================================
    // AUTHORITATIVE BACKEND HOTSPOTS WITH MAPBOX 20M UNION GEOMETRY
    // Laravel backend (AccidentHeatmapController + DynamicHeatmapRiskService)
    // is the single source of truth for spatial clustering, time-decay,
    // percentage risk scores (0-100%), priority floors, risk levels, and rank.
    // The frontend ONLY generates Turf 20m circle union shapes for map display.
    // =========================================================================
    const activeHotspots = useMemo<HotspotRecord[]>(() => {
        if (!Array.isArray(hotspots) || hotspots.length === 0) {
            return [];
        }

        const circleRadiusMeters = clusterRadiusMeters;

        return hotspots.map((spot, idx) => {
            const spotIncidents = Array.isArray(spot.incidents) ? spot.incidents : [];
            const validCoords = spotIncidents.filter(
                (inc) =>
                    typeof inc.latitude === 'number' &&
                    typeof inc.longitude === 'number' &&
                    !isNaN(inc.latitude) &&
                    !isNaN(inc.longitude)
            );

            const radiusM = Number(spot.radius_meters) || circleRadiusMeters;
            let unionGeometry: any = spot.union_geometry || null;

            if (!unionGeometry) {
                const dLat = (spot.visual_latitude ?? spot.latitude) - spot.latitude;
                const dLng = (spot.visual_longitude ?? spot.longitude) - spot.longitude;

                if (validCoords.length <= 1) {
                    const centerLng = spot.visual_longitude ?? spot.longitude;
                    const centerLat = spot.visual_latitude ?? spot.latitude;
                    unionGeometry = create20mCirclePolygon(centerLng, centerLat, radiusM).geometry;
                } else {
                    const circlePolys = validCoords.map((inc) =>
                        create20mCirclePolygon(Number(inc.longitude), Number(inc.latitude), radiusM)
                    );
                    let mergedFeature: any = circlePolys[0];
                    unionGeometry = circlePolys[0].geometry;
                    for (let k = 1; k < circlePolys.length; k++) {
                        try {
                            const u = union(featureCollection([mergedFeature, circlePolys[k]]));
                            if (u && u.geometry) {
                                mergedFeature = u;
                                unionGeometry = u.geometry;
                            }
                        } catch {
                            // Keep partial union if a geometric degeneracy occurs
                        }
                    }
                    if (dLat !== 0 || dLng !== 0) {
                        unionGeometry = translateGeometry(unionGeometry, dLng, dLat);
                    }
                }
            }

            const rankNum = spot.rank ?? idx + 1;
            const hotspotCode =
                spot.hotspot_code || `HOTSPOT #${String(rankNum).padStart(2, '0')}`;

            return {
                ...spot,
                rank: rankNum,
                hotspot_code: hotspotCode,
                union_geometry: unionGeometry,
                is_manual:
                    spot.is_manual ??
                    (spotIncidents.length > 0 && spotIncidents.every((i) => Boolean(i.is_manual_pin))),
            };
        });
    }, [hotspots, clusterRadiusMeters]);

    // Set of manual pin IDs (polygons and points) that are absorbed/superseded by a NEWER manual polygon area of matching emergency type
    const absorbedManualPinIds = useMemo(() => {
        // Collect all manual polygons sorted by manual_pin_id descending (NEWEST FIRST)
        const polyRecords = activeIncidents
            .filter(
                (inc) =>
                    inc.is_manual_pin &&
                    inc.geometry_type === 'POLYGON' &&
                    Array.isArray(inc.polygon_coordinates) &&
                    inc.polygon_coordinates.length >= 3
            )
            .sort((a, b) => (b.manual_pin_id || 0) - (a.manual_pin_id || 0));

        if (polyRecords.length === 0) return new Set<number>();

        const absorbedIds = new Set<number>();

        for (let i = 0; i < polyRecords.length; i++) {
            const newer = polyRecords[i];
            const newerId = newer.manual_pin_id || 0;
            if (absorbedIds.has(newerId)) continue; // Skip if this newer polygon was itself absorbed by an even newer one

            const ring = newer.polygon_coordinates!;

            // 1. Check all older manual polygons (created before 'newer')
            for (let j = i + 1; j < polyRecords.length; j++) {
                const older = polyRecords[j];
                const olderId = older.manual_pin_id || 0;
                if (absorbedIds.has(olderId)) continue;

                if (!isHazardTypeMatch(newer.incident_type, older.incident_type)) continue;

                // Older polygon is absorbed if its centroid is inside newer polygon,
                // or if newer centroid is inside older polygon,
                // or if any vertex overlaps
                const olderCentroidInNewer =
                    typeof older.longitude === 'number' &&
                    typeof older.latitude === 'number' &&
                    isPointInPolygon([older.longitude, older.latitude], ring);

                const newerCentroidInOlder =
                    typeof newer.longitude === 'number' &&
                    typeof newer.latitude === 'number' &&
                    older.polygon_coordinates &&
                    isPointInPolygon([newer.longitude, newer.latitude], older.polygon_coordinates);

                let vertexOverlap = false;
                if (!olderCentroidInNewer && !newerCentroidInOlder && older.polygon_coordinates) {
                    vertexOverlap = older.polygon_coordinates.some((pt) =>
                        Array.isArray(pt) && pt.length >= 2 && isPointInPolygon([pt[0], pt[1]], ring)
                    );
                }

                if (olderCentroidInNewer || newerCentroidInOlder || vertexOverlap) {
                    absorbedIds.add(olderId);
                }
            }

            // 2. Check all older manual POINT pins inside this newer polygon
            activeIncidents.forEach((inc) => {
                if (
                    inc.is_manual_pin &&
                    inc.geometry_type === 'POINT' &&
                    (inc.manual_pin_id || 0) < newerId &&
                    !absorbedIds.has(inc.manual_pin_id || 0)
                ) {
                    if (
                        isHazardTypeMatch(newer.incident_type, inc.incident_type) &&
                        typeof inc.longitude === 'number' &&
                        typeof inc.latitude === 'number' &&
                        isPointInPolygon([inc.longitude, inc.latitude], ring)
                    ) {
                        absorbedIds.add(inc.manual_pin_id || 0);
                    }
                }
            });
        }

        return absorbedIds;
    }, [activeIncidents]);

    // =========================================================================
    // 60% COVERAGE-BASED POLYGON-TO-CIRCLE MERGING ENGINE
    // - Evaluates whether an active manually drawn polygon covers >= 60% of an incident circle.
    // - Calculates actual geographical intersection area in square meters using geodesic projection.
    // - Combines circle and polygon into one continuous visual shape via Turf union.
    // - Excludes merged circles from standalone circle rendering (absorbedHotspotClusterKeys).
    // - If coverage < 60%, keeps circle and polygon completely separate.
    // - Preserves original incident GPS coordinates & manual polygon DB records without modification.
    // =========================================================================
    const {
        savedPronePolygonsGeojson,
        absorbedHotspotClusterKeys,
        hotspotToParentPolygonMap,
    } = useMemo(() => {
        const polyRecords = activeIncidents.filter(
            (inc) =>
                inc.is_manual_pin &&
                inc.geometry_type === 'POLYGON' &&
                !absorbedManualPinIds.has(inc.manual_pin_id || 0) &&
                Array.isArray(inc.polygon_coordinates) &&
                inc.polygon_coordinates.length >= 3
        );

        if (polyRecords.length === 0) {
            return {
                savedPronePolygonsGeojson: { type: 'FeatureCollection' as const, features: [] },
                absorbedHotspotClusterKeys: new Set<string>(),
                hotspotToParentPolygonMap: {} as Record<string, IncidentRecord>,
            };
        }

        // Prepare Turf polygon features for each active manual prone area
        const polyFeatures = polyRecords.map((rec) => {
            let ring = [...rec.polygon_coordinates!];
            if (
                ring[0][0] !== ring[ring.length - 1][0] ||
                ring[0][1] !== ring[ring.length - 1][1]
            ) {
                ring.push(ring[0]);
            }
            return {
                record: rec,
                turfFeature: polygon([ring]),
                assignedSpots: [] as { spot: HotspotRecord; spotFeature: any }[],
            };
        });

        const absorbedKeys = new Set<string>();
        const parentMap: Record<string, IncidentRecord> = {};

        // For each active hotspot circle/cluster, evaluate geographical coverage against manual polygons
        activeHotspots.forEach((spot) => {
            const spotLng = spot.visual_longitude ?? spot.longitude;
            const spotLat = spot.visual_latitude ?? spot.latitude;

            let spotFeature: any = null;
            if (spot.union_geometry) {
                spotFeature = {
                    type: 'Feature' as const,
                    properties: {},
                    geometry: spot.union_geometry,
                };
            } else {
                spotFeature = create20mCirclePolygon(spotLng, spotLat, spot.radius_meters || 20, 36);
            }

            const spotArea = computeGeometryAreaM2(spotFeature.geometry, spotLng, spotLat);
            if (spotArea <= 0) return;

            // 1. Calculate individual coverage percentage for each polygon
            let bestPolyIdx = -1;
            let maxIndividualCoverage = 0;
            const intersectingPolys: { idx: number; interGeom: any; area: number; coverage: number }[] = [];

            polyFeatures.forEach((pf, pIdx) => {
                try {
                    const inter = intersect(featureCollection([pf.turfFeature, spotFeature]));
                    if (inter && inter.geometry) {
                        const interArea = computeGeometryAreaM2(inter.geometry, spotLng, spotLat);
                        const coverage = interArea / spotArea;
                        if (coverage > 0) {
                            intersectingPolys.push({ idx: pIdx, interGeom: inter, area: interArea, coverage });
                            if (coverage > maxIndividualCoverage) {
                                maxIndividualCoverage = coverage;
                                bestPolyIdx = pIdx;
                            }
                        }
                    }
                } catch {
                    // Geometric degenerate fallback
                }
            });

            let shouldMerge = false;
            let targetPolyIdx = -1;

            if (maxIndividualCoverage >= polygonCircleCoverageThreshold) {
                // Scenario A: Individual polygon covers >= 60% of circle
                shouldMerge = true;
                targetPolyIdx = bestPolyIdx;
            } else if (intersectingPolys.length > 1) {
                // Scenario B: Multiple polygons intersect circle. Check combined coverage without double counting.
                try {
                    let combinedInter: any = intersectingPolys[0].interGeom;
                    for (let k = 1; k < intersectingPolys.length; k++) {
                        const u = union(featureCollection([combinedInter, intersectingPolys[k].interGeom]));
                        if (u) combinedInter = u;
                    }
                    const combinedArea = combinedInter ? computeGeometryAreaM2(combinedInter.geometry, spotLng, spotLat) : 0;
                    const combinedCoverage = combinedArea / spotArea;

                    if (combinedCoverage >= polygonCircleCoverageThreshold) {
                        shouldMerge = true;
                        // Assign to polygon with largest intersection share
                        targetPolyIdx = bestPolyIdx;
                    }
                } catch {
                    // Fallback
                }
            }

            if (shouldMerge && targetPolyIdx >= 0) {
                absorbedKeys.add(spot.cluster_key);
                parentMap[spot.cluster_key] = polyFeatures[targetPolyIdx].record;
                polyFeatures[targetPolyIdx].assignedSpots.push({ spot, spotFeature });
            }
        });

        // Generate combined visualization geometry: Polygon unioned with all assigned >= 60% circles
        const features = polyFeatures.map((pf) => {
            const rec = pf.record;
            let currentGeomFeature: any = pf.turfFeature;

            // Sequentially union each >= 60% covered circle into derived visualization geometry
            pf.assignedSpots.forEach(({ spotFeature }) => {
                try {
                    const u = union(featureCollection([currentGeomFeature, spotFeature]));
                    if (u && u.geometry) {
                        currentGeomFeature = u;
                    }
                } catch (err) {
                    console.warn('Turf union error when merging circle into polygon:', err);
                }
            });

            const color = getRiskColorHex(rec.risk_level);
            return {
                type: 'Feature' as const,
                properties: {
                    id: rec.id,
                    incident_id: rec.incident_id,
                    manual_pin_id: rec.manual_pin_id,
                    area_name: rec.area_name || rec.incident_type,
                    incident_type: rec.incident_type,
                    risk_level: rec.risk_level || 'Moderate',
                    barangay: rec.barangay,
                    description: rec.description,
                    color: color,
                    merged_circle_count: pf.assignedSpots.length,
                },
                geometry: currentGeomFeature.geometry,
            };
        });

        return {
            savedPronePolygonsGeojson: {
                type: 'FeatureCollection' as const,
                features,
            },
            absorbedHotspotClusterKeys: absorbedKeys,
            hotspotToParentPolygonMap: parentMap,
        };
    }, [
        activeIncidents,
        activeHotspots,
        absorbedManualPinIds,
        polygonCircleCoverageThreshold,
    ]);

    // Active high-risk manual prone areas (Pins and Polygons) that are not absorbed
    const manualHighProneAreas = useMemo(() => {
        return activeIncidents.filter(
            (inc): inc is IncidentRecord & { latitude: number; longitude: number } =>
                Boolean(inc.is_manual_pin) &&
                !absorbedManualPinIds.has(inc.manual_pin_id || 0) &&
                String(inc.risk_level || inc.priority || '').toLowerCase() === 'high' &&
                typeof inc.latitude === 'number' &&
                typeof inc.longitude === 'number' &&
                inc.latitude !== 0 &&
                inc.longitude !== 0
        );
    }, [activeIncidents, absorbedManualPinIds]);

    // GeoJSON Feature Collection for 20-Meter Cluster Monochromatic Radial Glows from activeHotspots
    // AND Confirmed Zero-Incident Monitored Coverage Areas (GREEN #22C55E)
    // STRICT RULE: All overlays are strictly clipped to official Opol Municipal Boundary (NEVER CROSSES BORDER)
    const clippedRiskZonesGeojson = useMemo(() => {
        const steps = 48;
        const earthRadius = 6371000;

        const normalize = (name: string) =>
            (name || '')
                .toLowerCase()
                .replace(/^(brgy\.?|barangay)\s*/i, '')
                .replace(/[^a-z0-9]/g, '');

        // Helper: Check if a point [lng, lat] is strictly inside official Opol Municipal Boundary
        const findOpolBarangayFeature = (lng: number, lat: number, preferredName?: string) => {
            if (!barangayGeojson?.features?.length) return null;
            const pt: [number, number] = [lng, lat];

            // 1. If preferred barangay name provided, try matching by name first
            if (preferredName) {
                const targetNorm = normalize(preferredName);
                const named = barangayGeojson.features.find((f: any) => {
                    const raw = f.properties?.name || f.properties?.barangay_name || '';
                    return normalize(raw) === targetNorm;
                });
                if (named) {
                    const geom = named.geometry;
                    if (geom?.type === 'Polygon') {
                        for (const ring of geom.coordinates) {
                            if (isPointInPolygon(pt, ring)) return named;
                        }
                    } else if (geom?.type === 'MultiPolygon') {
                        for (const poly of geom.coordinates) {
                            for (const ring of poly) {
                                if (isPointInPolygon(pt, ring)) return named;
                            }
                        }
                    }
                }
            }

            // 2. Spatial search across all 14 official Opol barangay polygons
            for (const feat of barangayGeojson.features) {
                const geom = feat.geometry;
                if (!geom) continue;
                if (geom.type === 'Polygon') {
                    for (const ring of geom.coordinates) {
                        if (isPointInPolygon(pt, ring)) return feat;
                    }
                } else if (geom.type === 'MultiPolygon') {
                    for (const poly of geom.coordinates) {
                        for (const ring of poly) {
                            if (isPointInPolygon(pt, ring)) return feat;
                        }
                    }
                }
            }
            return null;
        };

        // 1. Process Active Hotspot Features (Risk Levels: High, Mod-High, Moderate, Low)
        const hotspotFeatures = activeHotspots
            .map((spot) => {
                if (absorbedHotspotClusterKeys.has(spot.cluster_key)) {
                    return null;
                }

                // Strictly ensure spot is inside Opol Municipal Boundary
                const checkLng = spot.visual_longitude ?? spot.longitude;
                const checkLat = spot.visual_latitude ?? spot.latitude;
                const brgyFeature =
                    findOpolBarangayFeature(checkLng, checkLat, spot.barangay) ||
                    findOpolBarangayFeature(spot.longitude, spot.latitude, spot.barangay);
                if (!brgyFeature) {
                    return null; // Reject points outside Opol!
                }

                let finalGeometry: any = null;

                if (spot.union_geometry) {
                    finalGeometry = spot.union_geometry;
                } else {
                    const radiusM = spot.radius_meters || 20;
                    const latRad = (spot.latitude * Math.PI) / 180;
                    const dLat = (radiusM / earthRadius) * (180 / Math.PI);
                    const dLng = ((radiusM / earthRadius) * (180 / Math.PI)) / Math.cos(latRad);

                    const ring: [number, number][] = [];
                    for (let i = 0; i <= steps; i++) {
                        const angle = (i / steps) * 2 * Math.PI;
                        ring.push([
                            spot.longitude + dLng * Math.cos(angle),
                            spot.latitude + dLat * Math.sin(angle),
                        ]);
                    }
                    finalGeometry = {
                        type: 'Polygon' as const,
                        coordinates: [ring],
                    };
                }

                const typeFreq: Record<string, number> = {};
                spot.incidents?.forEach((i) => {
                    const t = i.incident_type || 'Unspecified';
                    typeFreq[t] = (typeFreq[t] || 0) + 1;
                });
                const breakdown = Object.entries(typeFreq)
                    .map(([tName, c]) => ({
                        type: tName,
                        count: c,
                        color: getTypeBadgeColor(tName).hex,
                    }))
                    .sort((a, b) => b.count - a.count);

                const dominant = breakdown.length > 0 ? breakdown[0] : null;
                const rawBrgy = (spot.barangay || '').trim();
                const brgyName = rawBrgy && rawBrgy.toLowerCase() !== 'opol'
                    ? (rawBrgy.toLowerCase().startsWith('brgy') ? rawBrgy : `Brgy. ${rawBrgy}`)
                    : `Brgy. ${brgyFeature.properties?.name ? (brgyFeature.properties.name.charAt(0).toUpperCase() + brgyFeature.properties.name.slice(1)) : 'Area'}`;

                // Clip against the official Opol barangay boundary polygon so NO color ever spills outside Opol!
                try {
                    const spotPoly = {
                        type: 'Feature' as const,
                        properties: {},
                        geometry: finalGeometry,
                    };
                    const clipped = intersect(featureCollection([spotPoly as any, brgyFeature]));
                    if (clipped?.geometry) {
                        finalGeometry = clipped.geometry;
                    } else {
                        return null; // outside Opol, omit!
                    }
                } catch {
                    // Fallback to unclipped polygon if geometric degenerate
                }

                const isRedSpot = (spot.effective_rank ?? 0) >= 4 || spot.color === '#EF4444';

                return {
                    type: 'Feature' as const,
                    properties: {
                        cluster_key: spot.cluster_key,
                        hotspot_code: spot.hotspot_code || `HOTSPOT #${String(spot.rank ?? 1).padStart(2, '0')}`,
                        color: spot.color || '#3B82F6',
                        risk_level: spot.risk_level || spot.badge_text || 'No Incidents',
                        risk_level_upper: spot.level || 'NO INCIDENTS',
                        risk_color: spot.color || '#3B82F6',
                        incident_count: spot.raw_resolved_count ?? spot.incident_count,
                        raw_resolved_count: spot.raw_resolved_count ?? spot.incident_count,
                        weighted_incident_score: spot.weighted_incident_score ?? spot.dynamic_risk_score ?? 0,
                        dynamic_risk_score: spot.weighted_incident_score ?? spot.dynamic_risk_score ?? 0,
                        risk_score_percent: spot.risk_score_percent ?? 0,
                        base_risk_score_percent: spot.base_risk_score_percent ?? 0,
                        priority_floor_percent: spot.priority_floor_percent ?? 0,
                        priority_escalated: Boolean(spot.priority_escalated),
                        highest_priority: spot.highest_priority || 'None',
                        assessment_period: spot.assessment_period || assessmentPeriodLabel,
                        effective_rank: spot.effective_rank ?? 0,
                        visual_latitude: spot.visual_latitude ?? spot.latitude,
                        visual_longitude: spot.visual_longitude ?? spot.longitude,
                        latitude: spot.latitude,
                        longitude: spot.longitude,
                        barangay_name: brgyName,
                        location_name: spot.location_name,
                        dominant_type: spot.dominant_emergency_type || (dominant ? dominant.type : spot.incident_type || 'None'),
                        type_breakdown_json: JSON.stringify(breakdown),
                        radius_meters: spot.radius_meters || 20,
                        classification: spot.classification,
                        is_red: isRedSpot,
                        is_merged: (spot.raw_resolved_count ?? spot.incident_count ?? 1) > 1,
                        is_zero_incident: (spot.raw_resolved_count ?? spot.incident_count ?? 0) === 0,
                        is_manual: Boolean(
                            spot.incidents?.some((i: any) => i.is_manual_pin) ||
                            spot.cluster_key?.startsWith('poly_') ||
                            (spot as any).is_manual
                        ),
                    },
                    geometry: finalGeometry,
                };
            })
            .filter(Boolean) as any[];

        return {
            type: 'FeatureCollection' as const,
            features: hotspotFeatures,
        };
    }, [
        activeHotspots,
        barangayGeojson,
        municipalBoundaryGeojson,
        absorbedHotspotClusterKeys,
        isSpecificEmergencyType,
    ]);

    // =========================================================================
    // OPTION B: ALL-BARANGAY GREEN BASE WITH 20-METER INCIDENT OVERLAYS ON TOP
    // 1. All barangays in Opol Municipality display subtle transparent GREEN fill (#22C55E).
    // 2. Incident-prone spots display localized 20-meter risk circles (Blue, Yellow, Orange, Red)
    //    rendered ON TOP of the green base with solid opacity (0.90) so NO green shows through.
    // =========================================================================
    const zeroIncidentBarangaysGeojson = useMemo(() => {
        if (!barangayGeojson?.features?.length) {
            return { type: 'FeatureCollection' as const, features: [] };
        }

        const normalize = (name: string) =>
            (name || '')
                .toLowerCase()
                .replace(/^(brgy\.?|barangay)\s*/i, '')
                .replace(/[^a-z0-9]/g, '');

        const features = barangayGeojson.features
            .map((feat: any) => {
                const rawName = feat.properties?.name || feat.properties?.barangay_name || '';
                const normName = normalize(rawName);
                if (!normName) return null;

                // If user filtered by specific barangays, respect the filter
                if (selectedBarangays.length > 0) {
                    const isSelected = selectedBarangays.some((b) => normalize(b) === normName);
                    if (!isSelected) return null;
                }

                // Determine incident count using actual database records and barangay relationships
                let matchingIncidentsCount = 0;
                if (barangayIncidentCounts && Object.keys(barangayIncidentCounts).length > 0) {
                    const matchedKey = Object.keys(barangayIncidentCounts).find(
                        (k) => normalize(k) === normName
                    );
                    if (matchedKey) {
                        matchingIncidentsCount = Number(barangayIncidentCounts[matchedKey]) || 0;
                    }
                } else {
                    // Fallback: Count actual system incidents in this barangay (exclude manual pins)
                    matchingIncidentsCount = activeIncidents.filter((inc) => {
                        if (inc.is_manual_pin) return false;
                        const incBrgy = normalize(inc.barangay);
                        if (incBrgy === normName) return true;
                        if (normName === 'luyongbonbon' && (inc.barangay || '').toLowerCase().includes('luyong')) return true;
                        return false;
                    }).length;
                }

                // In Option B: ALL barangays within Opol have the green polygon fill,
                // and 20-meter incident circles appear on top of it.
                const isZero = matchingIncidentsCount === 0;
                const displayName = `Brgy. ${rawName.charAt(0).toUpperCase() + rawName.slice(1)}`;
                return {
                    type: 'Feature' as const,
                    id: feat.id || normName,
                    properties: {
                        id: feat.id || normName,
                        barangay_name: rawName,
                        display_name: displayName,
                        color: '#22C55E',
                        fill_color: '#22C55E',
                        risk_level: isZero ? 'NO INCIDENTS' : `${matchingIncidentsCount} INCIDENTS`,
                        incident_count: matchingIncidentsCount,
                        classification: isZero ? 'No Incidents (Monitored Area)' : `Monitored Barangay Area (${matchingIncidentsCount} records)`,
                        is_zero_incident: isZero,
                    },
                    geometry: feat.geometry,
                };
            })
            .filter(Boolean);

        return {
            type: 'FeatureCollection' as const,
            features,
        };
    }, [barangayGeojson, barangayIncidentCounts, activeIncidents, selectedBarangays]);

    // Keep inspected cluster synced if activeHotspots updates (e.g., when changing filters)
    const activeSelectedHotspot = useMemo(() => {
        if (!selectedHotspot) return null;
        return (
            activeHotspots.find((h) => h.cluster_key === selectedHotspot.cluster_key) ||
            selectedHotspot
        );
    }, [selectedHotspot, activeHotspots]);

    // Parent manual polygon if current activeSelectedHotspot is absorbed inside one (via >= 60% coverage merge)
    const parentManualPolygon = useMemo(() => {
        if (!activeSelectedHotspot) return null;
        return hotspotToParentPolygonMap[activeSelectedHotspot.cluster_key] || null;
    }, [activeSelectedHotspot, hotspotToParentPolygonMap]);

    // Incidents inside the currently clicked pin/cluster, sorted NEWEST FIRST (latest first, oldest last)
    const inspectedIncidents = useMemo<IncidentRecord[]>(() => {
        if (!activeSelectedHotspot) return [];

        let list: IncidentRecord[] = [];
        if (activeSelectedHotspot.incidents && activeSelectedHotspot.incidents.length > 0) {
            list = [...activeSelectedHotspot.incidents];
        } else if (activeSelectedHotspot.incident_ids && activeSelectedHotspot.incident_ids.length > 0) {
            const idSet = new Set(activeSelectedHotspot.incident_ids);
            list = activeIncidents.filter((i) => idSet.has(i.id));
        }

        // Latest (most recent) incident first, earliest/oldest incident last
        return list.sort((a, b) => {
            const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (timeB !== timeA) return timeB - timeA;
            return b.id - a.id;
        });
    }, [activeSelectedHotspot, activeIncidents]);

    // Clamp activeIncidentIdx whenever inspectedIncidents length changes
    const safeIncidentIdx =
        inspectedIncidents.length > 0
            ? Math.min(activeIncidentIdx, inspectedIncidents.length - 1)
            : 0;
    const currentInspectedIncident: IncidentRecord | null =
        inspectedIncidents.length > 0 ? inspectedIncidents[safeIncidentIdx] : null;
    const isInspectingPin = Boolean(activeSelectedHotspot && currentInspectedIncident);

    // Always scroll the right-panel Incident Details back to top when switching incidents (< / >) or pins
    useEffect(() => {
        if (inspectorScrollRef.current) {
            inspectorScrollRef.current.scrollTop = 0;
        }
    }, [safeIncidentIdx, activeSelectedHotspot?.cluster_key]);

    // Filter GeoJSON boundary for filtered/selected barangays to highlight perimeter border
    const highlightedBarangayGeojson = useMemo(() => {
        if (!barangayGeojson?.features) return null;
        if (!selectedBarangays || selectedBarangays.length === 0) {
            return null;
        }

        const normalize = (name: string) =>
            (name || '')
                .toLowerCase()
                .replace(/^(brgy\.?|barangay)\s*/i, '')
                .replace(/[^a-z0-9]/g, '');

        const normalizedSelected = selectedBarangays.map(normalize);

        const matchingFeatures = barangayGeojson.features.filter((f: any) => {
            const rawName = f.properties?.name || f.properties?.barangay_name || '';
            const name = normalize(rawName);
            return normalizedSelected.includes(name);
        });

        if (matchingFeatures.length === 0) return null;

        return {
            type: 'FeatureCollection' as const,
            features: matchingFeatures,
        };
    }, [barangayGeojson, selectedBarangays]);

    // Automatically fly / fit map bounds to the filtered barangay(s)
    useEffect(() => {
        if (!highlightedBarangayGeojson?.features?.length || !mapRef.current) return;

        let minLng = Infinity;
        let maxLng = -Infinity;
        let minLat = Infinity;
        let maxLat = -Infinity;
        let hasValidCoords = false;

        const processCoord = (coord: any) => {
            if (Array.isArray(coord) && typeof coord[0] === 'number') {
                const [lng, lat] = coord;
                if (!isNaN(lng) && !isNaN(lat) && lng > 0 && lat > 0) {
                    minLng = Math.min(minLng, lng);
                    maxLng = Math.max(maxLng, lng);
                    minLat = Math.min(minLat, lat);
                    maxLat = Math.max(maxLat, lat);
                    hasValidCoords = true;
                }
            } else if (Array.isArray(coord)) {
                coord.forEach(processCoord);
            }
        };

        highlightedBarangayGeojson.features.forEach((f: any) => {
            if (f.geometry?.coordinates) {
                processCoord(f.geometry.coordinates);
            }
        });

        if (hasValidCoords && isFinite(minLng) && isFinite(maxLng)) {
            mapRef.current.fitBounds(
                [
                    [minLng, minLat],
                    [maxLng, maxLat],
                ],
                {
                    padding: { top: 70, bottom: 70, left: 60, right: 360 },
                    duration: 1200,
                    maxZoom: 15.5,
                }
            );
        }
    }, [highlightedBarangayGeojson]);

    // Pin and synchronize on-map floating popup with the selected cluster's incidents
    const pinHotspotPopup = (spot: HotspotRecord) => {
        setLegendMode('risk_zones');
        let clusterIncidents: IncidentRecord[] = [];
        if (spot.incidents && spot.incidents.length > 0) {
            clusterIncidents = [...spot.incidents];
        } else if (spot.incident_ids && spot.incident_ids.length > 0) {
            const idSet = new Set(spot.incident_ids);
            clusterIncidents = activeIncidents.filter((i) => idSet.has(i.id));
        }
        clusterIncidents.sort((a, b) => {
            const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (timeB !== timeA) return timeB - timeA;
            return b.id - a.id;
        });

        const typeFreq: Record<string, number> = {};
        clusterIncidents.forEach((i) => {
            typeFreq[i.incident_type] = (typeFreq[i.incident_type] || 0) + 1;
        });
        const breakdown = Object.entries(typeFreq)
            .map(([tName, c]) => ({
                type: tName,
                count: c,
                color: getTypeBadgeColor(tName).hex,
            }))
            .sort((a, b) => b.count - a.count);

        const rawBrgy = (spot.barangay || '').trim();
        const brgyLabel = rawBrgy && rawBrgy.toLowerCase() !== 'opol'
            ? (rawBrgy.toLowerCase().startsWith('brgy') ? rawBrgy : `Brgy. ${rawBrgy}`)
            : 'Barangay Area';

        const resolvedCount = spot.raw_resolved_count ?? spot.incident_count ?? 0;
        const weightedScore = spot.weighted_incident_score ?? spot.dynamic_risk_score ?? 0;
        const riskPercent = spot.risk_score_percent ?? 0;
        const canonicalRiskLevel = spot.risk_level || spot.badge_text || 'No Incidents';

        const pinData = {
            hotspotCode: spot.hotspot_code || (spot.rank ? `HOTSPOT #${String(spot.rank).padStart(2, '0')}` : undefined),
            barangayName: brgyLabel,
            locationName: spot.location_name || '',
            normName: spot.cluster_key,
            riskLevel: canonicalRiskLevel,
            riskColor: spot.color,
            riskLabel: canonicalRiskLevel,
            riskBadgeBg: 'bg-slate-700/60',
            riskTextColor: 'text-white',
            incidentCount: resolvedCount,
            rawResolvedCount: resolvedCount,
            weightedIncidentScore: weightedScore,
            dynamicRiskScore: weightedScore,
            riskScorePercent: riskPercent,
            baseRiskScorePercent: spot.base_risk_score_percent ?? riskPercent,
            priorityFloorPercent: spot.priority_floor_percent ?? 0,
            priorityEscalated: Boolean(spot.priority_escalated),
            highestPriority: spot.highest_priority || 'None',
            assessmentPeriod: spot.assessment_period || assessmentPeriodLabel,
            effectiveRank: spot.effective_rank ?? 0,
            dominantType: spot.dominant_emergency_type || spot.most_common_type || spot.incident_type || 'Emergency',
            typeBreakdown: breakdown,
            radiusMeters: spot.radius_meters || 20,
            incidents: clusterIncidents,
            isPinned: true,
            isManual: Boolean(
                spot.incidents?.some((i) => i.is_manual_pin) ||
                clusterIncidents.some((i) => i.is_manual_pin) ||
                spot.cluster_key?.startsWith('poly_') ||
                (spot as any).is_manual
            ),
        };
        hoveredBarangayRef.current = pinData;
        setHoveredBarangay(pinData);
    };

    // Fly/zoom in to clicked pin or Ranked Hotspot and open inline Right Panel inspector
    const focusHotspotOnMap = (spot: HotspotRecord) => {
        setSelectedHotspot(spot);
        setActiveIncidentIdx(0);
        setCopiedCoord(false);
        pinHotspotPopup(spot);
        mapRef.current?.flyTo({
            center: [spot.longitude, spot.latitude],
            zoom: 17,
            duration: 1000,
            essential: true,
        });
    };

    // Close inline Right Panel inspector, restore Ranked Hotspots, and zoom back out to Opol overview
    const closeInspectorPanel = () => {
        setSelectedHotspot(null);
        setActiveIncidentIdx(0);
        setCopiedCoord(false);
        if (hoveredBarangayRef.current) {
            hoveredBarangayRef.current = null;
            setHoveredBarangay(null);
        }
        mapRef.current?.flyTo({
            center: [OPOL_CENTER.longitude, OPOL_CENTER.latitude],
            zoom: OPOL_CENTER.zoom,
            duration: 1000,
            essential: true,
        });
    };

    // Reset map view to full extent of Opol municipality
    const resetMapView = () => {
        closeInspectorPanel();
    };

    // Select and inspect individual incident marker clicked on the map (linked to authoritative backend hotspot)
    const handleIncidentMarkerClick = (inc: IncidentRecord) => {
        setLegendMode('emergency_types');
        const parentHotspot = activeHotspots.find(
            (s) =>
                (Array.isArray(s.incident_ids) && s.incident_ids.includes(inc.id)) ||
                (Array.isArray(s.incidents) && s.incidents.some((i) => i.id === inc.id))
        );

        if (parentHotspot) {
            const sortedIncidents = [...(parentHotspot.incidents || [])].sort((a, b) => {
                const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
                const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
                if (timeB !== timeA) return timeB - timeA;
                return b.id - a.id;
            });
            const targetIdx = Math.max(0, sortedIncidents.findIndex((i) => i.id === inc.id));
            setSelectedHotspot(parentHotspot);
            setActiveIncidentIdx(targetIdx);
            setCopiedCoord(false);
            pinHotspotPopup(parentHotspot);
            return;
        }

        const official = getOfficialEmergencyType(inc);
        const color = official ? official.hex : NEUTRAL_GRAY_COLOR;
        const typeName = official ? official.name : inc.incident_type || 'Unclassified';

        const spot: HotspotRecord = {
            cluster_key: `inc_${inc.id}`,
            latitude: inc.latitude || OPOL_CENTER.latitude,
            longitude: inc.longitude || OPOL_CENTER.longitude,
            location_name: inc.area_name || inc.address || inc.purok_or_location || typeName,
            barangay: inc.barangay || 'Opol',
            incident_type: inc.incident_type,
            incident_type_id: inc.incident_type_id,
            most_common_type: typeName,
            dominant_emergency_type: typeName,
            incident_count: inc.status === 'resolved' ? 1 : 0,
            raw_resolved_count: inc.status === 'resolved' ? 1 : 0,
            weighted_incident_score: 0,
            risk_score_percent: 0,
            highest_priority: inc.priority || 'None',
            assessment_period: assessmentPeriodLabel,
            intensity: 'Moderate',
            intensity_class: 'moderate',
            color: color,
            incident_ids: [inc.id],
            incidents: [inc],
            recent_incidents: [
                {
                    id: inc.id,
                    type: inc.incident_type,
                    date: (inc as any).formatted_date || '',
                    status: inc.status,
                },
            ],
            badge_text: typeName,
            meets_threshold: true,
        };

        setSelectedHotspot(spot);
        setActiveIncidentIdx(0);
        setCopiedCoord(false);

        const pinData = {
            barangayName: inc.barangay || 'Opol Area',
            locationName: inc.area_name || inc.address || inc.purok_or_location || '',
            normName: `inc_${inc.id}`,
            riskLevel: inc.risk_level || 'No Incidents',
            riskColor: color,
            riskLabel: inc.risk_level || 'No Incidents',
            riskBadgeBg: 'bg-slate-700/60',
            riskTextColor: 'text-white',
            incidentCount: inc.status === 'resolved' ? 1 : 0,
            rawResolvedCount: inc.status === 'resolved' ? 1 : 0,
            weightedIncidentScore: 0,
            dynamicRiskScore: 0,
            riskScorePercent: 0,
            highestPriority: inc.priority || 'None',
            assessmentPeriod: assessmentPeriodLabel,
            effectiveRank: 0,
            dominantType: typeName,
            typeBreakdown: [{ type: typeName, count: 1, color: color }],
            radiusMeters: 15,
            incidents: [inc],
            isPinned: true,
        };
        hoveredBarangayRef.current = pinData;
        setHoveredBarangay(pinData);
    };

    // Helper to format cluster header label ensuring Barangay is prominently displayed
    const getClusterBarangayLabel = (spot: HotspotRecord) => {
        const rawBrgy = (spot.barangay || '').trim();
        const hasSpecificBrgy = rawBrgy && rawBrgy.toLowerCase() !== 'opol';
        const brgyPrefix = hasSpecificBrgy ? `Brgy. ${rawBrgy}` : 'Brgy. Poblacion';

        const loc = (spot.location_name || '').trim();
        const isGeneric =
            !loc ||
            loc.toLowerCase() === 'opol' ||
            loc.toLowerCase().includes('opol, misamis oriental') ||
            loc.toLowerCase() === rawBrgy.toLowerCase() ||
            loc.toLowerCase() === `brgy. ${rawBrgy}`.toLowerCase();

        if (!isGeneric) {
            return `${brgyPrefix} • ${loc}`;
        }

        return brgyPrefix;
    };

    // =========================================================================
    // LOCALIZED INCIDENT RISK ZONES (CLIPPED TO BARANGAY BOUNDARY)
    // =========================================================================
    const onMapMouseMove = (evt: any) => {
        // If user pinned a popup via click, don't dismiss or override on simple hover movement
        if (hoveredBarangayRef.current?.isPinned) {
            return;
        }

        // 1. Check if hovering over a saved manual prone polygon area
        const proneFeature = evt.features && evt.features.find((f: any) => f.layer?.id === 'saved-prone-polygons-fill');
        if (proneFeature && proneFeature.properties) {
            const id = Number(proneFeature.properties.id);
            const key = `poly_${id}`;
            if (hoveredBarangayRef.current?.normName === key) {
                return;
            }

            const matched = activeIncidents.find((i) => i.id === id);
            if (matched) {
                const ring = matched.polygon_coordinates || [];
                const absorbed = ring.length >= 3
                    ? activeIncidents.filter(
                        (other) =>
                            !other.is_manual_pin &&
                            typeof other.latitude === 'number' &&
                            typeof other.longitude === 'number' &&
                            isPointInPolygon([other.longitude, other.latitude], ring) &&
                            isHazardTypeMatch(matched.incident_type, other.incident_type)
                    )
                    : [];

                const incidentsToShow = [matched, ...absorbed];
                const spotColor = getRiskColorHex(matched.risk_level);
                const proneData = {
                    barangayName: matched.barangay || 'Barangay Area',
                    locationName: matched.area_name || matched.address || 'Prone Area Zone',
                    normName: key,
                    riskLevel: matched.risk_level || 'Moderate',
                    riskColor: spotColor,
                    riskLabel: matched.risk_level || 'Moderate',
                    riskBadgeBg: 'bg-slate-700/60',
                    riskTextColor: 'text-white',
                    incidentCount: absorbed.length,
                    rawResolvedCount: absorbed.length,
                    dynamicRiskScore: 0,
                    dominantType: matched.incident_type || 'General Emergency',
                    typeBreakdown: [
                        {
                            type: matched.incident_type,
                            count: incidentsToShow.length,
                            color: spotColor,
                        },
                    ],
                    radiusMeters: undefined,
                    incidents: incidentsToShow,
                    isPinned: false,
                    isManual: true,
                };
                hoveredBarangayRef.current = proneData;
                setHoveredBarangay(proneData);
                return;
            }
        }

        if (!showRiskZones) {
            if (hoveredBarangayRef.current) {
                hoveredBarangayRef.current = null;
                setHoveredBarangay(null);
            }
            return;
        }

        // 2. Check if hovering over localized incident risk circle
        const feature = evt.features && evt.features.find((f: any) => f.layer?.id === 'clipped-risk-fill');
        if (feature && feature.properties) {
            const p = feature.properties;
            const key = p.cluster_key;
            if (hoveredBarangayRef.current?.normName === key) {
                return;
            }

            if (p.is_zero_incident || Number(p.incident_count) === 0) {
                const zeroData = {
                    barangayName: p.barangay_name || 'Barangay Area',
                    locationName: p.location_name || 'Monitored Coverage Area',
                    normName: key,
                    riskLevel: 'No Incidents',
                    riskColor: '#22C55E',
                    riskLabel: 'No Incidents',
                    riskBadgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                    riskTextColor: 'text-emerald-300',
                    incidentCount: 0,
                    rawResolvedCount: 0,
                    dynamicRiskScore: 0,
                    effectiveRank: 0,
                    dominantType: 'Zero Incidents Recorded',
                    typeBreakdown: [{ type: 'No Incidents', count: 0, color: '#22C55E' }],
                    radiusMeters: Number(p.radius_meters) || 20,
                    incidents: [],
                    isPinned: false,
                };
                hoveredBarangayRef.current = zeroData;
                setHoveredBarangay(zeroData);
                return;
            }

            const matchedSpot = activeHotspots.find((s) => s.cluster_key === key);
            let clusterIncidents: IncidentRecord[] = [];
            if (matchedSpot) {
                if (matchedSpot.incidents && matchedSpot.incidents.length > 0) {
                    clusterIncidents = [...matchedSpot.incidents];
                } else if (matchedSpot.incident_ids && matchedSpot.incident_ids.length > 0) {
                    const idSet = new Set(matchedSpot.incident_ids);
                    clusterIncidents = activeIncidents.filter((i) => idSet.has(i.id));
                }
            }

            clusterIncidents.sort((a, b) => {
                const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
                const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
                if (timeB !== timeA) return timeB - timeA;
                return b.id - a.id;
            });

            let breakdown: Array<{ type: string; count: number; color: string }> = [];
            try {
                if (p.type_breakdown_json) {
                    breakdown = JSON.parse(p.type_breakdown_json);
                }
            } catch {
                breakdown = [];
            }

            const resolvedCount = Number(p.raw_resolved_count ?? p.incident_count ?? 0);
            const weightedScore = Number(
                p.weighted_incident_score ?? p.dynamic_risk_score ?? matchedSpot?.weighted_incident_score ?? 0
            );
            const riskPercent = Number(p.risk_score_percent ?? matchedSpot?.risk_score_percent ?? 0);
            const riskLevelLabel = p.risk_level || matchedSpot?.risk_level || 'Low';

            const data = {
                hotspotCode: p.hotspot_code || matchedSpot?.hotspot_code,
                barangayName: p.barangay_name || 'Barangay Area',
                locationName: p.location_name || '',
                normName: key,
                riskLevel: riskLevelLabel,
                riskColor: p.risk_color || '#3B82F6',
                riskLabel: riskLevelLabel,
                riskBadgeBg: 'bg-slate-700/60',
                riskTextColor: 'text-white',
                incidentCount: resolvedCount,
                rawResolvedCount: resolvedCount,
                weightedIncidentScore: weightedScore,
                dynamicRiskScore: weightedScore,
                riskScorePercent: riskPercent,
                baseRiskScorePercent: Number(p.base_risk_score_percent ?? matchedSpot?.base_risk_score_percent ?? riskPercent),
                priorityFloorPercent: Number(p.priority_floor_percent ?? matchedSpot?.priority_floor_percent ?? 0),
                priorityEscalated: Boolean(p.priority_escalated ?? matchedSpot?.priority_escalated),
                highestPriority: p.highest_priority || matchedSpot?.highest_priority || 'None',
                assessmentPeriod: p.assessment_period || matchedSpot?.assessment_period || assessmentPeriodLabel,
                effectiveRank: Number(p.effective_rank ?? matchedSpot?.effective_rank ?? 0),
                dominantType: p.dominant_type || matchedSpot?.dominant_emergency_type || 'None',
                typeBreakdown: breakdown,
                radiusMeters: Number(p.radius_meters) || 20,
                incidents: clusterIncidents,
                isPinned: false,
                isManual: Boolean(
                    p.is_manual ||
                    matchedSpot?.incidents?.some((i) => i.is_manual_pin) ||
                    clusterIncidents.some((i) => i.is_manual_pin) ||
                    key?.startsWith('poly_')
                ),
            };

            hoveredBarangayRef.current = data;
            setHoveredBarangay(data);
            return;
        }

        if (hoveredBarangayRef.current && !hoveredBarangayRef.current.isPinned) {
            hoveredBarangayRef.current = null;
            setHoveredBarangay(null);
        }
    };

    const onMapMouseLeave = () => {
        if (hoveredBarangayRef.current?.isPinned) {
            return;
        }
        if (hoveredBarangayRef.current) {
            hoveredBarangayRef.current = null;
            setHoveredBarangay(null);
        }
    };

    const inspectProneArea = (inc: IncidentRecord) => {
        // Collect all active system incidents (non-manual pins) inside this polygon area or merged into it via 60% coverage
        const ring = inc.polygon_coordinates || [];
        const insideIncidents = ring.length >= 3
            ? activeIncidents.filter(
                (other) =>
                    !other.is_manual_pin &&
                    typeof other.latitude === 'number' &&
                    typeof other.longitude === 'number' &&
                    isPointInPolygon([other.longitude, other.latitude], ring)
            )
            : [];

        // Also include incidents from 20-meter circles merged into this polygon (>= 60% coverage)
        const mergedHotspots = activeHotspots.filter(
            (spot) => hotspotToParentPolygonMap[spot.cluster_key]?.manual_pin_id === inc.manual_pin_id
        );
        const mergedIncidents = mergedHotspots.flatMap((s) => s.incidents || []);

        const seenIncIds = new Set<number>();
        const absorbed: IncidentRecord[] = [];
        [...insideIncidents, ...mergedIncidents].forEach((item) => {
            if (!seenIncIds.has(item.id)) {
                seenIncIds.add(item.id);
                absorbed.push(item);
            }
        });

        // Collect older manual pins/polygons that are absorbed / superseded by this newer manual polygon
        const supersededManualAreas = ring.length >= 3
            ? activeIncidents.filter(
                (other) =>
                    other.is_manual_pin &&
                    other.manual_pin_id !== inc.manual_pin_id &&
                    absorbedManualPinIds.has(other.manual_pin_id || 0) &&
                    typeof other.latitude === 'number' &&
                    typeof other.longitude === 'number' &&
                    isPointInPolygon([other.longitude, other.latitude], ring)
            )
            : [];

        const spot: HotspotRecord = {
            cluster_key: `poly_${inc.id}`,
            latitude: inc.latitude || OPOL_CENTER.latitude,
            longitude: inc.longitude || OPOL_CENTER.longitude,
            location_name: inc.area_name || inc.address || inc.incident_type,
            barangay: inc.barangay || 'Opol',
            incident_type: inc.incident_type,
            most_common_type: inc.incident_type,
            incident_count: absorbed.length > 0 ? absorbed.length : 1,
            intensity: (inc.risk_level as any) || 'Moderate',
            intensity_class: (inc.risk_level?.toLowerCase() as any) || 'moderate',
            color: getRiskColorHex(inc.risk_level),
            incident_ids: [inc.id, ...absorbed.map((a) => a.id)],
            incidents: [inc, ...absorbed],
            superseded_manual_areas: supersededManualAreas,
            recent_incidents: [
                {
                    id: inc.id,
                    type: inc.incident_type,
                    date: inc.formatted_date || '',
                    status: inc.status,
                },
                ...absorbed.map((a) => ({
                    id: a.id,
                    type: a.incident_type,
                    date: a.formatted_date || '',
                    status: a.status,
                })),
            ],
            meets_threshold: true,
            badge_text: absorbed.length > 0 ? `${absorbed.length} Absorbed` : 'Prone Area',
        };
        focusHotspotOnMap(spot);

        // Also pin floating card with the full incident list
        const incidentsToShow = [inc, ...absorbed];
        const proneData = {
            barangayName: inc.barangay || 'Barangay Area',
            locationName: inc.area_name || inc.address || 'Prone Area Zone',
            normName: spot.cluster_key,
            riskLevel: inc.risk_level || 'Moderate',
            riskColor: spot.color,
            riskLabel: inc.risk_level || 'Moderate',
            riskBadgeBg: 'bg-slate-700/60',
            riskTextColor: 'text-white',
            incidentCount: absorbed.length,
            rawResolvedCount: absorbed.length,
            dynamicRiskScore: 0,
            dominantType: inc.incident_type || 'General Emergency',
            typeBreakdown: [
                {
                    type: inc.incident_type,
                    count: incidentsToShow.length,
                    color: spot.color,
                },
            ],
            radiusMeters: undefined,
            incidents: incidentsToShow,
            isPinned: true,
            isManual: true,
        };
        hoveredBarangayRef.current = proneData;
        setHoveredBarangay(proneData);
    };

    const onMapClick = (evt: any) => {
        // 1. Check if user clicked on a saved incident-prone polygon area
        const proneFeature = evt.features && evt.features.find((f: any) => f.layer?.id === 'saved-prone-polygons-fill');
        if (proneFeature && proneFeature.properties) {
            setLegendMode('risk_zones');
            const id = Number(proneFeature.properties.id);
            const matched = activeIncidents.find((i) => i.id === id);
            if (matched) {
                inspectProneArea(matched);
                return;
            }
        }

        if (!showRiskZones) return;
        const feature = evt.features && evt.features.find((f: any) => f.layer?.id === 'clipped-risk-fill');
        if (feature && feature.properties) {
            setLegendMode('risk_zones');
            const p = feature.properties;
            const key = p.cluster_key;

            if (p.is_zero_incident || Number(p.incident_count) === 0) {
                const zeroData = {
                    barangayName: p.barangay_name || 'Barangay Area',
                    locationName: p.location_name || 'Monitored Coverage Area',
                    normName: key,
                    riskLevel: 'No Incidents',
                    riskColor: '#22C55E',
                    riskLabel: 'No Incidents',
                    riskBadgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                    riskTextColor: 'text-emerald-300',
                    incidentCount: 0,
                    rawResolvedCount: 0,
                    dynamicRiskScore: 0,
                    effectiveRank: 0,
                    dominantType: 'Zero Incidents Recorded',
                    typeBreakdown: [{ type: 'No Incidents', count: 0, color: '#22C55E' }],
                    radiusMeters: Number(p.radius_meters) || 20,
                    incidents: [],
                    isPinned: true,
                };
                hoveredBarangayRef.current = zeroData;
                setHoveredBarangay(zeroData);
                return;
            }

            const matchedSpot = activeHotspots.find((s) => s.cluster_key === key);

            let clusterIncidents: IncidentRecord[] = [];
            if (matchedSpot) {
                if (matchedSpot.incidents && matchedSpot.incidents.length > 0) {
                    clusterIncidents = [...matchedSpot.incidents];
                } else if (matchedSpot.incident_ids && matchedSpot.incident_ids.length > 0) {
                    const idSet = new Set(matchedSpot.incident_ids);
                    clusterIncidents = activeIncidents.filter((i) => idSet.has(i.id));
                }
                focusHotspotOnMap(matchedSpot);
            }

            clusterIncidents.sort((a, b) => {
                const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
                const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
                if (timeB !== timeA) return timeB - timeA;
                return b.id - a.id;
            });

            let breakdown: Array<{ type: string; count: number; color: string }> = [];
            try {
                if (p.type_breakdown_json) {
                    breakdown = JSON.parse(p.type_breakdown_json);
                }
            } catch {
                breakdown = [];
            }

            const resolvedCount = Number(p.raw_resolved_count ?? p.incident_count ?? 0);
            const weightedScore = Number(
                p.weighted_incident_score ?? p.dynamic_risk_score ?? matchedSpot?.weighted_incident_score ?? 0
            );
            const riskPercent = Number(p.risk_score_percent ?? matchedSpot?.risk_score_percent ?? 0);
            const riskLevelLabel = p.risk_level || matchedSpot?.risk_level || 'Low';

            const data = {
                hotspotCode: p.hotspot_code || matchedSpot?.hotspot_code,
                barangayName: p.barangay_name || 'Barangay Area',
                locationName: p.location_name || '',
                normName: key,
                riskLevel: riskLevelLabel,
                riskColor: p.risk_color || '#3B82F6',
                riskLabel: riskLevelLabel,
                riskBadgeBg: 'bg-slate-700/60',
                riskTextColor: 'text-white',
                incidentCount: resolvedCount,
                rawResolvedCount: resolvedCount,
                weightedIncidentScore: weightedScore,
                dynamicRiskScore: weightedScore,
                riskScorePercent: riskPercent,
                baseRiskScorePercent: Number(p.base_risk_score_percent ?? matchedSpot?.base_risk_score_percent ?? riskPercent),
                priorityFloorPercent: Number(p.priority_floor_percent ?? matchedSpot?.priority_floor_percent ?? 0),
                priorityEscalated: Boolean(p.priority_escalated ?? matchedSpot?.priority_escalated),
                highestPriority: p.highest_priority || matchedSpot?.highest_priority || 'None',
                assessmentPeriod: p.assessment_period || matchedSpot?.assessment_period || assessmentPeriodLabel,
                effectiveRank: Number(p.effective_rank ?? matchedSpot?.effective_rank ?? 0),
                dominantType: p.dominant_type || matchedSpot?.dominant_emergency_type || 'None',
                typeBreakdown: breakdown,
                radiusMeters: Number(p.radius_meters) || 20,
                incidents: clusterIncidents,
                isPinned: true,
                isManual: Boolean(
                    p.is_manual ||
                    matchedSpot?.incidents?.some((i) => i.is_manual_pin) ||
                    clusterIncidents.some((i) => i.is_manual_pin) ||
                    key?.startsWith('poly_')
                ),
            };

            hoveredBarangayRef.current = data;
            setHoveredBarangay(data);
            return;
        }

        // If clicked on empty space (neither prone polygon nor risk fill), unpin and close popup
        if (hoveredBarangayRef.current) {
            hoveredBarangayRef.current = null;
            setHoveredBarangay(null);
        }
    };

    // Top identified hotspot name
    const topHotspot = hotspots.length > 0 ? hotspots[0] : null;
    const Layout = userRole === 'admin' ? AdminLayout : DispatcherLayout;

    return (
        <Layout title="Incident Heatmap">
            <div
                className={
                    isFullScreen
                        ? 'fixed inset-0 z-[60] bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-slate-100 flex flex-col overflow-y-auto p-4 sm:p-5 space-y-3'
                        : 'w-full space-y-4 text-slate-900 dark:text-slate-100'
                }
            >
                <Head title="Incident Heatmap | MDRRMO Opol" />

                {/* Custom Mapbox Popup & Control CSS */}
                <style>{`
                    .mapboxgl-ctrl-logo, .mapboxgl-ctrl-attrib { display: none !important; }
                    .mapboxgl-popup-content {
                        background: transparent !important;
                        padding: 0 !important;
                        border: none !important;
                        box-shadow: 0 20px 40px -10px rgba(0, 0, 0, 0.7) !important;
                    }
                    .mapboxgl-popup-close-button {
                        display: none !important;
                    }
                    .mapboxgl-popup-tip {
                        border-top-color: #0b1329 !important;
                    }
                `}</style>

                {/* NATIVE APP PAGE HEADER (Matches Master Command-Center Banner) */}
                <PageHeader
                    category="Geospatial Risk Analytics"
                    title="Incident Heatmap"
                    subtitle="Visualize incident distribution and identify emergency-prone areas across Opol barangays."
                />

                {/* UNIFIED FILTER TOOLBAR CARD */}
                <div className="bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 rounded-2xl p-3.5 shadow-sm space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            {/* Time Period Filter: Rolling 12M (Default) | All Time (Historical) | Weekly | Monthly | Yearly */}
                            <div className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-white/10 p-0.5 text-xs font-medium">
                                {[
                                    { id: 'rolling_12m', label: 'Rolling 12M' },
                                    { id: 'all', label: 'All Time' },
                                    { id: 'weekly', label: 'Weekly' },
                                    { id: 'monthly', label: 'Monthly' },
                                    { id: 'yearly', label: 'Yearly' },
                                ].map((preset) => (
                                    <button
                                        key={preset.id}
                                        type="button"
                                        onClick={() => {
                                            setSelectedPeriod(preset.id);
                                            setSelectedYears([]);
                                            setSelectedMonths([]);
                                            applyFilters({ period: preset.id, years: [], months: [] });
                                        }}
                                        className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                                            selectedPeriod === preset.id && selectedYears.length === 0 && selectedMonths.length === 0
                                                ? 'bg-[#F61509] text-white font-semibold shadow-sm shadow-[#F61509]/25'
                                                : 'text-slate-700 dark:text-slate-300 font-semibold hover:text-slate-950 dark:hover:text-white'
                                        }`}
                                        title={
                                            preset.id === 'rolling_12m'
                                                ? 'Current operational risk baseline (most recent 12 months)'
                                                : preset.id === 'all'
                                                    ? 'Historical analysis mode across all recorded years'
                                                    : `Filter incidents by ${preset.label}`
                                        }
                                    >
                                        {preset.label}
                                    </button>
                                ))}
                            </div>

                            {/* Multi-Select Years */}
                            <MultiSelectFilterCombobox
                                values={selectedYears}
                                onChange={(nextYears) => {
                                    setSelectedYears(nextYears);
                                    const nextPeriod = nextYears.length > 0 ? 'all' : selectedPeriod;
                                    if (nextYears.length > 0) setSelectedPeriod('all');
                                    applyFilters({ years: nextYears, period: nextPeriod });
                                }}
                                options={yearFilterOptions}
                                allLabel="All Years"
                                searchable={false}
                            />

                            {/* Multi-Select Months */}
                            <MultiSelectFilterCombobox
                                values={selectedMonths}
                                onChange={(nextMonths) => {
                                    setSelectedMonths(nextMonths);
                                    const nextPeriod = nextMonths.length > 0 ? 'all' : selectedPeriod;
                                    if (nextMonths.length > 0) setSelectedPeriod('all');
                                    applyFilters({ months: nextMonths, period: nextPeriod });
                                }}
                                options={MONTH_OPTIONS}
                                allLabel="All Months"
                                searchPlaceholder="Search month..."
                            />

                            {/* Multi-Select Barangays (check 1, 2, 3+ barangays at once) */}
                            <MultiSelectFilterCombobox
                                values={selectedBarangays}
                                onChange={(nextBarangays) => {
                                    setSelectedBarangays(nextBarangays);
                                    applyFilters({ barangays: nextBarangays });
                                }}
                                options={barangayFilterOptions}
                                allLabel={`All Barangays (${opolBarangays.length || 14})`}
                                searchPlaceholder="Search barangay..."
                            />

                            {/* Multi-Select Emergency / Hazard Types (DB types + Custom Manual Pin types) */}
                            <MultiSelectFilterCombobox
                                values={selectedEmergencyTypes}
                                onChange={(nextTypes) => {
                                    setSelectedEmergencyTypes(nextTypes);
                                    if (nextTypes.length > 0) {
                                        setLegendMode('emergency_types');
                                    }
                                    applyFilters({ emergency_types: nextTypes });
                                }}
                                options={emergencyTypeFilterOptions}
                                allLabel="All Emergency Types"
                                searchPlaceholder="Search emergency or hazard..."
                            />

                            {/* Dynamic Percentage-Based Risk Level Filter (adapts to active period, type & dataset) */}
                            <select
                                value={String(minThreshold)}
                                onChange={(e) => {
                                    const rawVal = e.target.value;
                                    const val = !isNaN(Number(rawVal)) && rawVal !== '' ? Number(rawVal) : rawVal;
                                    setMinThreshold(val);
                                    applyFilters({ min_threshold: val });
                                }}
                                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-rose-500/40 focus:border-rose-500 cursor-pointer"
                                title="Filter hotspots by active dynamic percentage risk level"
                            >
                                <option value="1">
                                    Risk Level: All Areas ({dynTierCounts.total_hotspots})
                                </option>
                                <option value="low">
                                    Risk Level: Low (1%+) [{dynTierCounts.low}]
                                </option>
                                <option value="moderate_only">
                                    Risk Level: Moderate ({dynLowMax}%+) [{dynTierCounts.moderate}]
                                </option>
                                <option value="moderate_plus">
                                    Risk Level: Moderate &amp; Above ({dynLowMax}%+)
                                </option>
                                <option value="mod_high_only">
                                    Risk Level: Moderate-High ({dynModMax}%+) [{dynTierCounts.moderate_high}]
                                </option>
                                <option value="mod_high_plus">
                                    Risk Level: Mod-High &amp; Above ({dynModMax}%+)
                                </option>
                                <option value="high">
                                    Risk Level: High Only ({dynModHighMax}%+) [{dynTierCounts.high}]
                                </option>
                            </select>

                            {/* Reset Filter Button */}
                            <button
                                type="button"
                                onClick={handleResetFilters}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 border border-rose-200 dark:border-rose-500/20 transition-colors cursor-pointer"
                            >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Reset</span>
                            </button>
                        </div>

                        {/* Map Layers & Mitigation Log Controls */}
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setMitigationPrefill(null);
                                    setIsMitigationModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/25 transition-all cursor-pointer"
                                title="Record and monitor MDRRMO risk-reduction interventions (does not artificially alter risk scores)"
                            >
                                <ClipboardList className="w-3.5 h-3.5" />
                                <span>Mitigation Log</span>
                                <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-[10px] font-bold">
                                    {localMitigations.length}
                                </span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setShowRiskZones(!showRiskZones)}
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${showRiskZones
                                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-50 dark:bg-slate-800/90 border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                    }`}
                                title="Toggle color-coded geographical incident risk zones"
                            >
                                <Shield className="w-3.5 h-3.5" />
                                <span>Risk Zones</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setShowBarangayBoundaries(!showBarangayBoundaries)}
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${showBarangayBoundaries
                                    ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/35 text-indigo-700 dark:text-indigo-300'
                                    : 'bg-slate-50 dark:bg-slate-800/90 border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                    }`}
                            >
                                <Compass className="w-3.5 h-3.5" />
                                <span>Boundaries</span>
                            </button>
                        </div>
                    </div>

                    {/* Active Assessment Period & Operational Mode Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                            <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold border ${
                                    assessmentPeriod?.is_historical_mode
                                        ? 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-500/30'
                                        : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                }`}
                            >
                                <Calendar className="w-3 h-3" />
                                <span>
                                    {assessmentPeriod?.is_historical_mode ? 'Historical Analysis:' : 'Operational Baseline:'}{' '}
                                    {assessmentPeriodLabel}
                                </span>
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                                Adaptive Index ({riskLegend?.profile_label || 'Rolling 12M • All Types'}) • Half-life:{' '}
                                <strong className="text-slate-700 dark:text-slate-200">
                                    {riskLegend?.half_life_days ?? riskConfig?.half_life_days ?? 180}d
                                </strong>{' '}
                                • Scale:{' '}
                                <strong className="text-slate-700 dark:text-slate-200">
                                    {Number(riskLegend?.scale_factor ?? riskConfig?.scale_factor ?? 5).toFixed(1)}
                                </strong>
                                {riskLegend?.is_data_adapted ? (
                                    <span className="ml-1.5 inline-flex items-center px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 text-[10px] font-bold">
                                        Live Data Calibrated
                                    </span>
                                ) : null}
                            </span>
                        </div>
                    </div>
                </div>

                {/* MAIN TWO-COLUMN DASHBOARD BODY (MAP + RANKED HOTSPOTS) */}
                <div className="flex flex-col gap-4 w-full">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                        {/* =========================================================================
                            MAIN PANEL: INTERACTIVE INCIDENT HEATMAP (RIGHT SIDE ON DESKTOP)
                        ========================================================================= */}
                        <div
                            className={`${isInspectingPin
                                ? 'lg:col-span-6 xl:col-span-7'
                                : 'lg:col-span-8 xl:col-span-9'
                                } lg:order-last flex flex-col bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm relative min-h-[580px] ${isFullScreen ? 'xl:h-[calc(100vh-180px)]' : 'xl:h-[calc(100vh-230px)]'
                                } xl:min-h-[640px] transition-all duration-200`}
                        >
                            {/* Map Container */}
                            <div ref={mapContainerRef} className="w-full h-full flex-1 relative bg-slate-100 dark:bg-slate-950">
                                {import.meta.env.VITE_MAPBOX_TOKEN ? (
                                    <Map
                                        ref={mapRef}
                                        key={getMapStyleUrl()}
                                        style={{ width: '100%', height: '100%' }}
                                        mapboxAccessToken={import.meta.env.VITE_MAPBOX_TOKEN}
                                        {...viewState}
                                        onMove={(evt) => setViewState(evt.viewState)}
                                        onLoad={() => mapRef.current?.resize()}
                                        mapStyle={getMapStyleUrl()}
                                        attributionControl={false}
                                        interactiveLayerIds={
                                            showRiskZones
                                                ? ['clipped-risk-fill', 'saved-prone-polygons-fill']
                                                : ['saved-prone-polygons-fill']
                                        }
                                        onMouseMove={onMapMouseMove}
                                        onMouseLeave={onMapMouseLeave}
                                        onClick={onMapClick}
                                        cursor={hoveredBarangay ? 'pointer' : 'default'}
                                    >
                                        {/* 1. Opol 14 Barangays Boundary Outline (Reference Lines Only - NO COLOR FILL) */}
                                        {showBarangayBoundaries && barangayGeojson && (
                                            <Source id="opol-barangays-boundary" type="geojson" data={barangayGeojson}>
                                                <Layer
                                                    id="opol-boundary-lines"
                                                    type="line"
                                                    paint={{
                                                        'line-color': isDark ? '#64748b' : '#475569',
                                                        'line-width': 1.5,
                                                        'line-opacity': isDark ? 0.65 : 0.75,
                                                        'line-dasharray': [3, 2],
                                                    }}
                                                />
                                            </Source>
                                        )}

                                        {/* 1.2 ZERO INCIDENT BARANGAYS (FULL GREEN POLYGON #22C55E, 35-45% OPACITY) */}
                                        {showRiskZones && zeroIncidentBarangaysGeojson && (
                                            <Source id="zero-incident-barangays-source" type="geojson" data={zeroIncidentBarangaysGeojson}>
                                                <Layer
                                                    id="zero-incident-barangay-fill"
                                                    type="fill"
                                                    paint={{
                                                        'fill-color': '#22C55E',
                                                        'fill-opacity': mapStyleType === 'satellite' ? 0.42 : isDark ? 0.38 : 0.30,
                                                        'fill-antialias': true,
                                                    }}
                                                />
                                                <Layer
                                                    id="zero-incident-barangay-stroke"
                                                    type="line"
                                                    paint={{
                                                        'line-color': '#22C55E',
                                                        'line-width': 2.0,
                                                        'line-opacity': 0.90,
                                                    }}
                                                />
                                            </Source>
                                        )}

                                        {/* 1.5 Highlighted Filtered Barangay Boundary (Clean crisp border) */}
                                        {highlightedBarangayGeojson && (
                                            <Source id="opol-highlighted-barangay-boundary" type="geojson" data={highlightedBarangayGeojson}>
                                                <Layer
                                                    id="opol-highlighted-barangay-line"
                                                    type="line"
                                                    paint={{
                                                        'line-color': '#06b6d4',
                                                        'line-width': 2.5,
                                                        'line-opacity': 0.95,
                                                    }}
                                                />
                                            </Source>
                                        )}

                                        {/* 2. LOCALIZED INCIDENT RISK ZONES (STRICTLY CLIPPED TO BARANGAY BOUNDARY - NEVER CROSSES BORDER) */}
                                        {showRiskZones && clippedRiskZonesGeojson && (
                                            <Source id="clipped-risk-zones-source" type="geojson" data={clippedRiskZonesGeojson}>
                                                <Layer
                                                    id="clipped-risk-fill"
                                                    type="fill"
                                                    paint={{
                                                        'fill-color': ['get', 'color'],
                                                        'fill-opacity': mapStyleType === 'satellite' ? 0.45 : isDark ? 0.38 : 0.34,
                                                        'fill-antialias': true,
                                                    }}
                                                />
                                                <Layer
                                                    id="clipped-risk-stroke"
                                                    type="line"
                                                    paint={{
                                                        'line-color': ['get', 'color'],
                                                        'line-width': 2.2,
                                                        'line-opacity': 0.9,
                                                    }}
                                                />
                                            </Source>
                                        )}

                                        {/* 2.5 SAVED INCIDENT-PRONE AREA POLYGONS (MODE B: USER-DRAWN ENCLOSED AREAS) */}
                                        {savedPronePolygonsGeojson.features.length > 0 && (
                                            <Source id="saved-prone-polygons-source" type="geojson" data={savedPronePolygonsGeojson}>
                                                <Layer
                                                    id="saved-prone-polygons-fill"
                                                    type="fill"
                                                    paint={{
                                                        'fill-color': ['get', 'color'],
                                                        'fill-opacity': mapStyleType === 'satellite' ? 0.45 : isDark ? 0.38 : 0.34,
                                                        'fill-antialias': true,
                                                    }}
                                                />
                                                <Layer
                                                    id="saved-prone-polygons-stroke"
                                                    type="line"
                                                    paint={{
                                                        'line-color': ['get', 'color'],
                                                        'line-width': 2.2,
                                                        'line-opacity': 0.9,
                                                    }}
                                                />
                                            </Source>
                                        )}

                                        {/* 3. DYNAMIC ZOOM-BASED INDIVIDUAL INCIDENT MARKERS */}
                                        {/* When Zoomed In (zoom >= 13.5): Display individual incident markers using the 5 official colors */}
                                        {isZoomedIn &&
                                            validMarkerIncidents.map((inc) => {
                                                const markerColor = getEmergencyTypeColor(inc);
                                                const official = getOfficialEmergencyType(inc);
                                                const isSelected = selectedHotspot?.cluster_key === `inc_${inc.id}`;

                                                return (
                                                    <Marker
                                                        key={`incident-marker-${inc.id}`}
                                                        longitude={inc.longitude!}
                                                        latitude={inc.latitude!}
                                                        anchor="bottom"
                                                        onClick={(e) => {
                                                            e.originalEvent.stopPropagation();
                                                            handleIncidentMarkerClick(inc);
                                                        }}
                                                    >
                                                        <div
                                                            className={`relative flex flex-col items-center cursor-pointer transition-transform duration-150 select-none ${
                                                                isSelected ? 'scale-125 z-40' : 'hover:scale-125 hover:z-30'
                                                            }`}
                                                        >
                                                            {/* Selected Pulse Ring */}
                                                            {isSelected && (
                                                                <div
                                                                    className="absolute -top-0.5 w-3.5 h-3.5 rounded-full opacity-40 animate-ping pointer-events-none"
                                                                    style={{ backgroundColor: markerColor }}
                                                                />
                                                            )}

                                                            {/* Pin Head Silhouette (Ultra Compact & Sleek Minimal Pin) */}
                                                            <div
                                                                className="relative w-2.5 h-2.5 rounded-full border border-white dark:border-slate-900 shadow-xs transition-all duration-150"
                                                                style={{
                                                                    backgroundColor: markerColor,
                                                                    boxShadow: `0 1px 3px rgba(0,0,0,0.5), 0 0 4px ${markerColor}90`,
                                                                }}
                                                            />

                                                            {/* Pin Tip Arrow */}
                                                            <div
                                                                className="w-0 h-0 -mt-[1px] border-l-[1.5px] border-l-transparent border-r-[1.5px] border-r-transparent border-t-[2px]"
                                                                style={{
                                                                    borderTopColor: markerColor,
                                                                    filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.3))',
                                                                }}
                                                            />
                                                        </div>
                                                    </Marker>
                                                );
                                            })}

                                    </Map>
                                ) : (
                                    <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-slate-950">
                                        <AlertTriangle className="w-12 h-12 text-amber-500 mb-3" />
                                        <h3 className="text-base font-bold text-white mb-1">Mapbox Token Not Configured</h3>
                                        <p className="text-xs text-slate-400 max-w-sm">
                                            Please ensure <code className="text-cyan-400 font-mono">VITE_MAPBOX_TOKEN</code> is set in your .env configuration.
                                        </p>
                                    </div>
                                )}

                                {/* TOP-LEFT FLOATING CONTROL: Add Prone Area Button */}
                                <div className="absolute top-3 left-3 z-20 pointer-events-auto">
                                    {/* Floating Add Prone Area Button */}
                                    <button
                                        type="button"
                                        onClick={handleOpenManualModal}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F61509] hover:bg-rose-600 text-white text-xs font-bold shadow-lg shadow-[#F61509]/30 border border-rose-500/50 backdrop-blur-md transition-all hover:scale-105 active:scale-95 cursor-pointer pointer-events-auto select-none"
                                        title="Add an incident-prone area: Pin Location or Draw Polygon Area"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>Add Prone Area</span>
                                    </button>
                                </div>

                                {/* INTERACTIVE HOVER / TAP STATISTICS HUD (Bottom Right, Clean & Unobtrusive) */}
                                {hoveredBarangay && (
                                    <div
                                        className="absolute bottom-3 right-3 z-20 w-72 max-w-[calc(100%-2rem)] bg-[#0b1329]/95 backdrop-blur-md border border-white/15 rounded-xl p-3 shadow-2xl transition-all duration-150 text-xs text-slate-200 pointer-events-auto"
                                        style={{
                                            borderLeftColor:
                                                hoveredBarangay.riskColor !== 'transparent'
                                                    ? hoveredBarangay.riskColor
                                                    : undefined,
                                            borderLeftWidth:
                                                hoveredBarangay.riskColor !== 'transparent' ? '4px' : undefined,
                                            boxShadow: `0 16px 30px -8px rgba(0,0,0,0.8), 0 0 20px -4px ${hoveredBarangay.riskColor !== 'transparent'
                                                ? hoveredBarangay.riskColor
                                                : 'rgba(255,255,255,0.1)'
                                                }30`,
                                        }}
                                    >
                                        {/* Header: Barangay Name + Close Button */}
                                        <div className="flex items-start justify-between gap-1.5 pb-2 border-b border-white/10">
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5">
                                                    <span
                                                        className="w-2 h-2 rounded-full shrink-0 shadow-sm"
                                                        style={{
                                                            backgroundColor:
                                                                hoveredBarangay.riskColor !== 'transparent'
                                                                    ? hoveredBarangay.riskColor
                                                                    : '#64748B',
                                                        }}
                                                    />
                                                    <h4 className="font-bold text-xs text-white leading-tight break-words">
                                                        {hoveredBarangay.hotspotCode ? `${hoveredBarangay.hotspotCode} • ` : ''}
                                                        {hoveredBarangay.barangayName}
                                                    </h4>
                                                </div>
                                                {hoveredBarangay.locationName && (
                                                    <p className="text-[10px] text-cyan-400 font-medium mt-0.5 leading-snug break-words" title={hoveredBarangay.locationName}>
                                                        {hoveredBarangay.locationName}
                                                    </p>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    hoveredBarangayRef.current = null;
                                                    setHoveredBarangay(null);
                                                }}
                                                className="p-1 -mr-1 -mt-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                                                title="Close"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        </div>

                                        {/* Stats: Risk Score %, Risk Level, Actual Incidents, Weighted Score, Priority, Period */}
                                        {Boolean(
                                            hoveredBarangay.isManual ||
                                            hoveredBarangay.incidents?.some((i) => i.is_manual_pin) ||
                                            hoveredBarangay.normName?.startsWith('poly_')
                                        ) ? (
                                            <div className="p-2 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-between my-2">
                                                <div className="flex flex-col">
                                                    <span className="text-[8.5px] uppercase tracking-wider text-slate-400 font-semibold">
                                                        Risk Level
                                                    </span>
                                                    <span
                                                        className="font-bold text-[11px] mt-0.5"
                                                        style={{
                                                            color:
                                                                hoveredBarangay.riskColor !== 'transparent'
                                                                    ? hoveredBarangay.riskColor
                                                                    : '#94A3B8',
                                                        }}
                                                    >
                                                        {hoveredBarangay.riskLevel}
                                                    </span>
                                                </div>
                                                <span className="text-[9px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider bg-violet-500/15 text-violet-300 border border-violet-500/30">
                                                    Prone Area
                                                </span>
                                            </div>
                                        ) : (
                                            <div className="space-y-1.5 my-2">
                                                <div className="p-2 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2">
                                                    <div className="flex flex-col">
                                                        <span className="text-[8.5px] uppercase tracking-wider text-slate-400 font-semibold">
                                                            Current Risk Score
                                                        </span>
                                                        <span
                                                            className="font-mono font-black text-base leading-tight"
                                                            style={{
                                                                color:
                                                                    hoveredBarangay.riskColor !== 'transparent'
                                                                        ? hoveredBarangay.riskColor
                                                                        : '#FFFFFF',
                                                            }}
                                                        >
                                                            {formatPercentDisplay(hoveredBarangay.riskScorePercent ?? 0)}
                                                        </span>
                                                    </div>
                                                    <div
                                                        className="text-right cursor-pointer"
                                                        onClick={() => setLegendMode('risk_zones')}
                                                        title="Switch legend to Risk Levels"
                                                    >
                                                        <span className="text-[8.5px] uppercase tracking-wider text-slate-400 font-semibold block">
                                                            Risk Level
                                                        </span>
                                                        <span
                                                            className="font-bold text-[11px]"
                                                            style={{
                                                                color:
                                                                    hoveredBarangay.riskColor !== 'transparent'
                                                                        ? hoveredBarangay.riskColor
                                                                        : '#94A3B8',
                                                            }}
                                                        >
                                                            {hoveredBarangay.riskLevel}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <div className="p-1.5 rounded-lg bg-white/[0.04] border border-white/10 flex flex-col justify-center">
                                                        <span className="text-[8.5px] uppercase tracking-wider text-slate-400 font-semibold">
                                                            Actual Incidents
                                                        </span>
                                                        <span className="font-extrabold text-xs text-white mt-0.5">
                                                            {hoveredBarangay.rawResolvedCount ?? hoveredBarangay.incidentCount}{' '}
                                                            <span className="text-[9.5px] font-normal text-slate-400">
                                                                {(hoveredBarangay.rawResolvedCount ?? hoveredBarangay.incidentCount) === 1 ? 'case' : 'cases'}
                                                            </span>
                                                        </span>
                                                    </div>
                                                    <div className="p-1.5 rounded-lg bg-white/[0.04] border border-white/10 flex flex-col justify-center">
                                                        <span className="text-[8.5px] uppercase tracking-wider text-slate-400 font-semibold">
                                                            Weighted Score
                                                        </span>
                                                        <span className="font-mono font-extrabold text-xs text-white mt-0.5">
                                                            {Number(hoveredBarangay.weightedIncidentScore ?? hoveredBarangay.dynamicRiskScore ?? 0).toFixed(2)}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
                                                    <div className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10">
                                                        <span className="text-[8px] uppercase tracking-wider text-slate-400 font-semibold block">
                                                            Dominant Type
                                                        </span>
                                                        <span className="text-slate-100 font-semibold truncate block" title={hoveredBarangay.dominantType}>
                                                            {hoveredBarangay.dominantType}
                                                        </span>
                                                    </div>
                                                    <div className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10">
                                                        <span className="text-[8px] uppercase tracking-wider text-slate-400 font-semibold block">
                                                            Highest Priority
                                                        </span>
                                                        <span className="text-slate-100 font-semibold truncate block">
                                                            {hoveredBarangay.highestPriority || 'None'}
                                                            {hoveredBarangay.priorityEscalated
                                                                ? ` (Floor ${formatPercentDisplay(hoveredBarangay.priorityFloorPercent)})`
                                                                : ''}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="px-2 py-1 rounded-md bg-white/[0.03] border border-white/10 flex items-center justify-between text-[9px] text-slate-300">
                                                    <span className="text-slate-400 uppercase font-semibold">Period</span>
                                                    <span className="font-semibold truncate max-w-[160px]" title={hoveredBarangay.assessmentPeriod || assessmentPeriodLabel}>
                                                        {hoveredBarangay.assessmentPeriod || assessmentPeriodLabel}
                                                    </span>
                                                </div>
                                            </div>
                                        )}

                                        {/* Zero Incident Badge (never claims area is safe, only notes zero recorded incidents) */}
                                        {hoveredBarangay.incidentCount === 0 &&
                                        !hoveredBarangay.isManual &&
                                        !hoveredBarangay.incidents?.some((i) => i.is_manual_pin) &&
                                        !hoveredBarangay.normName?.startsWith('poly_') ? (
                                            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2">
                                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                                <div className="min-w-0">
                                                    <span className="text-[10px] font-bold text-emerald-300 block leading-tight">
                                                        No Incidents
                                                    </span>
                                                    <span className="text-[8.5px] text-slate-400 block truncate">
                                                        No qualifying resolved incidents recorded
                                                    </span>
                                                </div>
                                            </div>
                                        ) : null}
                                    </div>
                                )}

                            {/* ON-MAP LEGEND (Bottom Left) - ALWAYS VISIBLE ZOOM IN OR OUT */}
                                <div className="absolute bottom-3 left-3 bg-white/95 dark:bg-[#0b1329]/95 border border-slate-200/90 dark:border-white/10 backdrop-blur-md rounded-xl px-3.5 py-3 shadow-2xl z-10 w-[276px] select-none pointer-events-auto transition-all">
                                    {/* Header with Switcher between Emergency Types and Risk Levels */}
                                    <div className="pb-2 mb-2 border-b border-slate-200 dark:border-white/10">
                                            <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-white/[0.07] p-0.5 rounded-lg w-full">
                                                <button
                                                    type="button"
                                                    onClick={() => setLegendMode('emergency_types')}
                                                    className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer text-center whitespace-nowrap ${
                                                        legendMode === 'emergency_types'
                                                            ? 'bg-blue-600 text-white shadow-xs'
                                                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                                    }`}
                                                >
                                                    Emergency Types
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setLegendMode('risk_zones')}
                                                    className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer text-center whitespace-nowrap ${
                                                        legendMode === 'risk_zones'
                                                            ? 'bg-blue-600 text-white shadow-xs'
                                                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                                    }`}
                                                >
                                                    Risk Levels
                                                </button>
                                            </div>
                                        </div>

                                        {/* TAB 1: OFFICIAL MDRRMO EMERGENCY TYPES (5 Official Classifications - Equal Height to Risk Levels) */}
                                        {legendMode === 'emergency_types' ? (
                                            <div>
                                                <div className="grid grid-cols-2 gap-x-3.5 gap-y-1.5 text-[10px]">
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <span className="w-2 h-2 rounded-full bg-[#EC4899] shadow-[0_0_6px_#EC4899] shrink-0" />
                                                        <span className="text-slate-700 dark:text-slate-200 font-medium truncate" title="Medical Emergency">
                                                            Medical
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <span className="w-2 h-2 rounded-full bg-[#EF4444] shadow-[0_0_6px_#EF4444] shrink-0" />
                                                        <span className="text-slate-700 dark:text-slate-200 font-medium truncate" title="Fire Emergency">
                                                            Fire
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <span className="w-2 h-2 rounded-full bg-[#F59E0B] shadow-[0_0_6px_#F59E0B] shrink-0" />
                                                        <span className="text-slate-700 dark:text-slate-200 font-medium truncate" title="Crime & Security">
                                                            Crime & Security
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <span className="w-2 h-2 rounded-full bg-[#A855F7] shadow-[0_0_6px_#A855F7] shrink-0" />
                                                        <span className="text-slate-700 dark:text-slate-200 font-medium truncate" title="Search & Rescue">
                                                            Search & Rescue
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-slate-200 dark:border-white/10 text-[9.5px]">
                                                    <span className="flex items-center gap-1.5 min-w-0">
                                                        <span className="w-2 h-2 rounded-full bg-[#06B6D4] shadow-[0_0_6px_#06B6D4] shrink-0" />
                                                        <span className="text-slate-700 dark:text-slate-200 font-medium truncate" title="Severe Weather / Flood">
                                                            Severe Weather / Flood
                                                        </span>
                                                    </span>
                                                </div>
                                            </div>
                                        ) : (
                                            /* TAB 2: DYNAMIC ADAPTIVE PERCENTAGE RISK CLASSIFICATION (0-100%) */
                                            <div className="space-y-1.5">
                                                {/* Active Dynamic Profile Banner */}
                                                <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-slate-100/90 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/10 text-[9.5px]">
                                                    <span
                                                        className="font-bold text-slate-700 dark:text-slate-200 truncate"
                                                        title={`Adaptive scale factor: ${Number(riskLegend?.scale_factor ?? riskConfig?.scale_factor ?? 5).toFixed(2)} • Filtered resolved incidents: ${riskLegend?.filtered_resolved_count ?? 0}`}
                                                    >
                                                        {riskLegend?.profile_label || 'Rolling 12M • All Types'}
                                                    </span>
                                                    <span
                                                        className={`px-1.5 py-0.2 rounded text-[8.5px] font-extrabold uppercase shrink-0 tabular-nums ${
                                                            riskLegend?.is_data_adapted
                                                                ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30'
                                                                : 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30'
                                                        }`}
                                                        title={
                                                            riskLegend?.is_data_adapted
                                                                ? `Scale & cutoffs dynamically calibrated from ${riskLegend.filtered_resolved_count ?? 0} resolved incidents across ${riskLegend.dataset_sample_size} active hotspots`
                                                                : 'Scale & cutoffs dynamically adapted to active period & emergency type filter'
                                                        }
                                                    >
                                                        {riskLegend?.filtered_resolved_count !== undefined
                                                            ? `${riskLegend.filtered_resolved_count} Resolved`
                                                            : riskLegend?.is_data_adapted
                                                                ? 'Live Adaptive'
                                                                : 'Adaptive'}
                                                    </span>
                                                </div>

                                                <div className="flex items-center justify-between text-[9px] uppercase tracking-wider font-semibold text-slate-400 dark:text-slate-400 pb-0.5">
                                                    <span>Risk Level (Live)</span>
                                                    <span>Avg Score (%)</span>
                                                </div>
                                                <div className="space-y-1.5 text-[11px]">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444] shadow-[0_0_6px_#EF4444] shrink-0" />
                                                            <span className="text-slate-800 dark:text-slate-100 font-semibold whitespace-nowrap">High</span>
                                                            <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded-full bg-red-500/10 text-red-700 dark:text-red-300 tabular-nums">
                                                                {dynTierCounts.high}
                                                            </span>
                                                        </div>
                                                        <span
                                                            className="px-2 py-0.5 rounded bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 font-mono font-bold text-[10px] tabular-nums whitespace-nowrap"
                                                            title={`Live average risk score of ${dynTierCounts.high} High hotspot(s) (cutoff: > ${dynModHighMax}%)`}
                                                        >
                                                            {formatPercentDisplay(dynTierAvgScores.high)}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="w-2.5 h-2.5 rounded-full bg-[#F97316] shadow-[0_0_6px_#F97316] shrink-0" />
                                                            <span className="text-slate-800 dark:text-slate-100 font-semibold whitespace-nowrap">Moderate-High</span>
                                                            <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded-full bg-orange-500/10 text-orange-700 dark:text-orange-300 tabular-nums">
                                                                {dynTierCounts.moderate_high}
                                                            </span>
                                                        </div>
                                                        <span
                                                            className="px-2 py-0.5 rounded bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 font-mono font-bold text-[10px] tabular-nums whitespace-nowrap"
                                                            title={`Live average risk score of ${dynTierCounts.moderate_high} Moderate-High hotspot(s) (cutoff: > ${dynModMax}% – ${dynModHighMax}%)`}
                                                        >
                                                            {formatPercentDisplay(dynTierAvgScores.moderate_high)}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="w-2.5 h-2.5 rounded-full bg-[#FACC15] shadow-[0_0_6px_#FACC15] shrink-0" />
                                                            <span className="text-slate-800 dark:text-slate-100 font-semibold whitespace-nowrap">Moderate</span>
                                                            <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded-full bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 tabular-nums">
                                                                {dynTierCounts.moderate}
                                                            </span>
                                                        </div>
                                                        <span
                                                            className="px-2 py-0.5 rounded bg-yellow-500/10 text-yellow-700 dark:text-yellow-300 border border-yellow-500/20 font-mono font-bold text-[10px] tabular-nums whitespace-nowrap"
                                                            title={`Live average risk score of ${dynTierCounts.moderate} Moderate hotspot(s) (cutoff: > ${dynLowMax}% – ${dynModMax}%)`}
                                                        >
                                                            {formatPercentDisplay(dynTierAvgScores.moderate)}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6] shadow-[0_0_6px_#3B82F6] shrink-0" />
                                                            <span className="text-slate-800 dark:text-slate-100 font-semibold whitespace-nowrap">Low</span>
                                                            <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 tabular-nums">
                                                                {dynTierCounts.low}
                                                            </span>
                                                        </div>
                                                        <span
                                                            className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 font-mono font-bold text-[10px] tabular-nums whitespace-nowrap"
                                                            title={`Live average risk score of ${dynTierCounts.low} Low hotspot(s) (cutoff: > 0% – ${dynLowMax}%)`}
                                                        >
                                                            {formatPercentDisplay(dynTierAvgScores.low)}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="flex items-center justify-between gap-2 pt-1.5 mt-1.5 border-t border-slate-200 dark:border-white/10 text-[11px]">
                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                        <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E] shadow-[0_0_6px_#22C55E] shrink-0" />
                                                        <span className="text-slate-800 dark:text-slate-100 font-semibold whitespace-nowrap">No Incidents</span>
                                                        <span
                                                            className="text-[9.5px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 tabular-nums"
                                                            title="Barangays with zero qualifying incidents in this view"
                                                        >
                                                            {dynTierCounts.zero_incident_barangays} brgy
                                                        </span>
                                                    </div>
                                                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-mono font-bold text-[10px] tabular-nums whitespace-nowrap">
                                                        0%
                                                    </span>
                                                </div>
                                                <p className="text-[9px] text-slate-500 dark:text-slate-400 leading-snug pt-1">
                                                    Live average risk score (%) per level for the active filter (hover any badge to view tier cutoff).
                                                </p>
                                            </div>
                                        )}
                                    </div>

                                {/* ON-MAP CONTROLS (Top Right) */}
                                <div className="absolute top-3 right-3 z-10 flex items-start gap-2 pointer-events-auto">
                                    {/* Map Style Switcher Segmented Control */}
                                    <div className="bg-white/95 dark:bg-[#090e1a]/95 backdrop-blur-xl p-1 rounded-full border border-slate-200/90 dark:border-white/10 shadow-xl flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => setMapStyleType('tactical')}
                                            className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                                                mapStyleType === 'tactical'
                                                    ? 'bg-red-600 text-white shadow-sm'
                                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10'
                                            }`}
                                            title="Tactical Mode (adapts to Light / Dark mode)"
                                        >
                                            Tactical
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setMapStyleType('satellite')}
                                            className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                                                mapStyleType === 'satellite'
                                                    ? 'bg-red-600 text-white shadow-sm'
                                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10'
                                            }`}
                                            title="Satellite Imagery"
                                        >
                                            Satellite
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setMapStyleType('streets')}
                                            className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                                                mapStyleType === 'streets'
                                                    ? 'bg-red-600 text-white shadow-sm'
                                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10'
                                            }`}
                                            title="Daytime Streets Map"
                                        >
                                            Streets
                                        </button>
                                    </div>

                                    {/* Zoom & Reset Controls */}
                                    <div className="flex flex-col gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => mapRef.current?.zoomIn()}
                                            className="w-8 h-8 rounded-lg bg-white/90 dark:bg-[#0b1329]/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white flex items-center justify-center font-bold text-sm shadow-md transition-colors cursor-pointer"
                                            title="Zoom In"
                                        >
                                            +
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => mapRef.current?.zoomOut()}
                                            className="w-8 h-8 rounded-lg bg-white/90 dark:bg-[#0b1329]/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white flex items-center justify-center font-bold text-sm shadow-md transition-colors cursor-pointer"
                                            title="Zoom Out"
                                        >
                                            −
                                        </button>
                                        <button
                                            type="button"
                                            onClick={resetMapView}
                                            className="w-8 h-8 rounded-lg bg-white/90 dark:bg-[#0b1329]/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-white/15 text-cyan-600 dark:text-cyan-300 hover:text-cyan-700 dark:hover:text-cyan-200 flex items-center justify-center shadow-md transition-colors cursor-pointer"
                                            title="Reset to Opol Extent"
                                        >
                                            <Compass className="w-4 h-4" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={toggleMapFullscreen}
                                            className="w-8 h-8 rounded-lg bg-white/90 dark:bg-[#0b1329]/90 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white flex items-center justify-center shadow-md transition-colors cursor-pointer"
                                            title={isMapFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen Map'}
                                        >
                                            {isMapFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* =========================================================================
                        LEFT PANEL: EXPANDED INLINE INCIDENT INSPECTOR (ON PIN CLICK) OR COMPACT RANKED HOTSPOTS
                    ========================================================================= */}
                        <aside
                            className={`${isInspectingPin
                                ? 'lg:col-span-6 xl:col-span-5'
                                : 'lg:col-span-4 xl:col-span-3'
                                } lg:order-first flex flex-col bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 rounded-2xl overflow-hidden shadow-sm min-h-[580px] ${isFullScreen ? 'xl:h-[calc(100vh-180px)]' : 'xl:h-[calc(100vh-230px)]'
                                } xl:min-h-[640px] transition-all duration-200`}
                        >
                            {activeSelectedHotspot && currentInspectedIncident ? (
                                <>
                                    {/* INSPECTOR HEADER + CLOSE (X) */}
                                    <div className="p-3.5 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] shrink-0">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                                    <span
                                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                                        style={{
                                                            backgroundColor: getTypeBadgeColor(
                                                                currentInspectedIncident.incident_type
                                                            ).hex,
                                                        }}
                                                    />
                                                    <span className="text-[11px] font-mono font-bold text-rose-600 dark:text-rose-400">
                                                        {currentInspectedIncident.incident_number ||
                                                            `#INC-${currentInspectedIncident.id}`}
                                                    </span>
                                                    <span
                                                        className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full border"
                                                        style={{
                                                            backgroundColor: `${activeSelectedHotspot.color}20`,
                                                            borderColor: `${activeSelectedHotspot.color}55`,
                                                            color: activeSelectedHotspot.color,
                                                        }}
                                                    >
                                                        {activeSelectedHotspot.badge_text ||
                                                            (inspectedIncidents.length > 1
                                                                ? `${inspectedIncidents.length} merged in 20m union`
                                                                : `${inspectedIncidents.length} in 20m`)}
                                                    </span>
                                                </div>
                                                <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words" title={currentInspectedIncident.area_name || currentInspectedIncident.incident_type}>
                                                    {currentInspectedIncident.area_name || currentInspectedIncident.incident_type}
                                                </h2>
                                                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug break-words mt-0.5">
                                                    {activeSelectedHotspot.hotspot_code ? `${activeSelectedHotspot.hotspot_code} • ` : ''}
                                                    Brgy. {currentInspectedIncident.barangay || activeSelectedHotspot.barangay}
                                                </p>
                                                {!activeSelectedHotspot.cluster_key?.startsWith('poly_') && (
                                                    <div className="mt-2 p-2.5 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 space-y-2 text-[10px]">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div>
                                                                <span className="text-[9px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold block">
                                                                    Current Risk Score
                                                                </span>
                                                                <span
                                                                    className="font-mono font-black text-base leading-none"
                                                                    style={{ color: activeSelectedHotspot.color }}
                                                                >
                                                                    {formatPercentDisplay(activeSelectedHotspot.risk_score_percent ?? 0)}
                                                                </span>
                                                            </div>
                                                            <div className="text-right">
                                                                <span className="text-[9px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold block">
                                                                    Risk Level
                                                                </span>
                                                                <span
                                                                    className="font-extrabold text-xs"
                                                                    style={{ color: activeSelectedHotspot.color }}
                                                                >
                                                                    {activeSelectedHotspot.risk_level || activeSelectedHotspot.badge_text || 'No Incidents'}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-slate-200/70 dark:border-white/10">
                                                            <div className="px-2 py-1 rounded-lg bg-slate-100/80 dark:bg-white/[0.04]">
                                                                <span className="text-[9px] text-slate-500 dark:text-slate-400 block">
                                                                    Actual Incidents
                                                                </span>
                                                                <span className="font-bold text-slate-900 dark:text-white">
                                                                    {activeSelectedHotspot.raw_resolved_count ?? activeSelectedHotspot.incident_count ?? 0} resolved
                                                                </span>
                                                            </div>
                                                            <div className="px-2 py-1 rounded-lg bg-slate-100/80 dark:bg-white/[0.04]">
                                                                <span className="text-[9px] text-slate-500 dark:text-slate-400 block">
                                                                    Weighted Score
                                                                </span>
                                                                <span className="font-mono font-bold text-slate-900 dark:text-white">
                                                                    {Number(activeSelectedHotspot.weighted_incident_score ?? activeSelectedHotspot.dynamic_risk_score ?? 0).toFixed(2)}
                                                                </span>
                                                            </div>
                                                            <div className="px-2 py-1 rounded-lg bg-slate-100/80 dark:bg-white/[0.04]">
                                                                <span className="text-[9px] text-slate-500 dark:text-slate-400 block">
                                                                    Dominant Type
                                                                </span>
                                                                <span className="font-bold text-slate-900 dark:text-white truncate block" title={activeSelectedHotspot.dominant_emergency_type || activeSelectedHotspot.most_common_type}>
                                                                    {activeSelectedHotspot.dominant_emergency_type || activeSelectedHotspot.most_common_type || 'General'}
                                                                </span>
                                                            </div>
                                                            <div className="px-2 py-1 rounded-lg bg-slate-100/80 dark:bg-white/[0.04]">
                                                                <span className="text-[9px] text-slate-500 dark:text-slate-400 block">
                                                                    Highest Priority
                                                                </span>
                                                                <span className="font-bold text-slate-900 dark:text-white">
                                                                    {activeSelectedHotspot.highest_priority || 'None'}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        {activeSelectedHotspot.priority_escalated && (
                                                            <div className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-[10px] text-amber-800 dark:text-amber-300 font-medium">
                                                                Priority Floor Applied ({formatPercentDisplay(activeSelectedHotspot.priority_floor_percent)} min due to recent {activeSelectedHotspot.priority_floor_source || activeSelectedHotspot.highest_priority} incident; base intensity {formatPercentDisplay(activeSelectedHotspot.base_risk_score_percent)})
                                                            </div>
                                                        )}

                                                        <div className="flex items-center justify-between gap-2 pt-1 text-[9.5px] text-slate-500 dark:text-slate-400">
                                                            <span className="truncate">
                                                                Period: <strong className="text-slate-700 dark:text-slate-200">{activeSelectedHotspot.assessment_period || assessmentPeriodLabel}</strong>
                                                            </span>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setMitigationPrefill({
                                                                        hotspot_key: activeSelectedHotspot.cluster_key,
                                                                        location_name: activeSelectedHotspot.location_name,
                                                                        barangay_name: activeSelectedHotspot.barangay,
                                                                        latitude: activeSelectedHotspot.latitude,
                                                                        longitude: activeSelectedHotspot.longitude,
                                                                    });
                                                                    setIsMitigationModalOpen(true);
                                                                }}
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 font-semibold shrink-0 cursor-pointer"
                                                            >
                                                                <ClipboardList className="w-3 h-3" />
                                                                <span>Log Mitigation</span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            <button
                                                type="button"
                                                onClick={closeInspectorPanel}
                                                className="p-1.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 hover:bg-rose-500/15 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer shrink-0"
                                                title="Close details & return to Ranked Hotspots (zooms out map)"
                                            >
                                                <X className="w-4 h-4" />
                                            </button>
                                        </div>

                                        {/* MULTI-INCIDENT STEPPER (< Prev / Next >) — Newest First */}
                                        {inspectedIncidents.length > 1 && (
                                            <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2">
                                                <button
                                                    type="button"
                                                    disabled={safeIncidentIdx === 0}
                                                    onClick={() => {
                                                        setActiveIncidentIdx((prev) => Math.max(0, prev - 1));
                                                        setCopiedCoord(false);
                                                    }}
                                                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                                    title="Previous (Newer Incident)"
                                                >
                                                    <ChevronLeft className="w-4 h-4" />
                                                </button>

                                                <div className="text-center leading-tight">
                                                    <div className="text-[11px] font-bold text-slate-900 dark:text-white">
                                                        {activeSelectedHotspot?.cluster_key.startsWith('poly_') ? (
                                                            safeIncidentIdx === 0
                                                                ? 'Prone Area Boundary'
                                                                : `Absorbed Incident ${safeIncidentIdx} of ${inspectedIncidents.length - 1}`
                                                        ) : (
                                                            `Incident ${safeIncidentIdx + 1} of ${inspectedIncidents.length}`
                                                        )}
                                                    </div>
                                                    <div className="text-[9px] font-semibold text-slate-500 dark:text-slate-400">
                                                        {activeSelectedHotspot?.cluster_key.startsWith('poly_') ? (
                                                            safeIncidentIdx === 0
                                                                ? `${inspectedIncidents.length - 1} system incident(s) absorbed`
                                                                : (inspectedIncidents[safeIncidentIdx]?.formatted_date || 'System Incident')
                                                        ) : safeIncidentIdx === 0 ? (
                                                            'Latest incident'
                                                        ) : safeIncidentIdx === inspectedIncidents.length - 1 ? (
                                                            'Earliest incident'
                                                        ) : (
                                                            'Newest → Oldest'
                                                        )}
                                                    </div>
                                                </div>

                                                <button
                                                    type="button"
                                                    disabled={safeIncidentIdx >= inspectedIncidents.length - 1}
                                                    onClick={() => {
                                                        setActiveIncidentIdx((prev) =>
                                                            Math.min(inspectedIncidents.length - 1, prev + 1)
                                                        );
                                                        setCopiedCoord(false);
                                                    }}
                                                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                                    title="Next (Older Incident)"
                                                >
                                                    <ChevronRight className="w-4 h-4" />
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* SCROLLABLE COMPLETE INCIDENT DETAILS BODY */}
                                    <div ref={inspectorScrollRef} className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                                        {/* Status, Priority, & Report Source Badges (Clean Manual Pin Badge when manual) */}
                                        {currentInspectedIncident.is_manual_pin ? (
                                            <div className="space-y-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase px-2 py-0.5 rounded border bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30">
                                                        {currentInspectedIncident.geometry_type === 'POLYGON' ? (
                                                            <>
                                                                <Shapes className="w-2.5 h-2.5 text-cyan-400" />
                                                                <span>Prone Area (Polygon)</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <MapPin className="w-2.5 h-2.5 text-rose-400" />
                                                                <span>Prone Area (Pin)</span>
                                                            </>
                                                        )}
                                                    </span>
                                                    {currentInspectedIncident.risk_level && (
                                                        <span
                                                            className="inline-flex items-center gap-1 text-[9px] font-black uppercase px-2 py-0.5 rounded border font-mono"
                                                            style={{
                                                                backgroundColor: `${getRiskColorHex(currentInspectedIncident.risk_level)}20`,
                                                                borderColor: `${getRiskColorHex(currentInspectedIncident.risk_level)}60`,
                                                                color: getRiskColorHex(currentInspectedIncident.risk_level),
                                                            }}
                                                        >
                                                            <span
                                                                className="w-1.5 h-1.5 rounded-full"
                                                                style={{ backgroundColor: getRiskColorHex(currentInspectedIncident.risk_level) }}
                                                            />
                                                            {currentInspectedIncident.risk_level} Risk
                                                        </span>
                                                    )}
                                                    {currentInspectedIncident.caller_name && (
                                                        <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-2 py-0.5 rounded border bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10">
                                                            Added by {currentInspectedIncident.caller_name}
                                                        </span>
                                                    )}
                                                </div>
                                                {currentInspectedIncident.geometry_type === 'POLYGON' && inspectedIncidents.length > 1 && (
                                                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
                                                        <span className="font-semibold flex items-center gap-1.5">
                                                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                                            <span>Absorbs <strong>{inspectedIncidents.length - 1}</strong> system incidents in this zone</span>
                                                        </span>
                                                        <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium font-mono">
                                                            Use &gt; to view
                                                        </span>
                                                    </div>
                                                )}
                                                {currentInspectedIncident.geometry_type === 'POLYGON' &&
                                                    activeSelectedHotspot.superseded_manual_areas &&
                                                    activeSelectedHotspot.superseded_manual_areas.length > 0 && (
                                                        <div className="p-2.5 rounded-xl bg-violet-500/10 border border-violet-500/30 text-[11px] text-violet-800 dark:text-violet-300 flex items-center justify-between gap-2">
                                                            <div className="flex items-center gap-1.5 min-w-0">
                                                                <Shapes className="w-4 h-4 text-violet-500 shrink-0" />
                                                                <span className="truncate">
                                                                    Absorbs &amp; supersedes previous manual area{activeSelectedHotspot.superseded_manual_areas.length > 1 ? 's' : ''}:{' '}
                                                                    <strong>
                                                                        {activeSelectedHotspot.superseded_manual_areas
                                                                            .map((s) => s.area_name || s.incident_number)
                                                                            .join(', ')}
                                                                    </strong>
                                                                </span>
                                                            </div>
                                                            {activeSelectedHotspot.superseded_manual_areas.map((oldArea) => (
                                                                <button
                                                                    key={`del-old-${oldArea.id}`}
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setConfirmDeletePin(oldArea);
                                                                    }}
                                                                    className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[10px] font-bold transition-colors cursor-pointer"
                                                                    title={`Delete old superseded area ${oldArea.area_name || oldArea.incident_number}`}
                                                                >
                                                                    <Trash2 className="w-3 h-3" />
                                                                    <span>Delete Old Area</span>
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}
                                            </div>
                                        ) : (
                                            <div className="space-y-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span
                                                        className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${currentInspectedIncident.status === 'resolved'
                                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                                            : currentInspectedIncident.status === 'verified'
                                                                ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30'
                                                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                                            }`}
                                                    >
                                                        {currentInspectedIncident.status}
                                                    </span>

                                                    <span
                                                        className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${(currentInspectedIncident.priority || '').toLowerCase() === 'critical'
                                                            ? 'bg-rose-500/15 border-rose-500/30 text-rose-700 dark:text-rose-300'
                                                            : (currentInspectedIncident.priority || '').toLowerCase() === 'high'
                                                                ? 'bg-orange-500/15 border-orange-500/30 text-orange-700 dark:text-orange-300'
                                                                : 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                                                            }`}
                                                    >
                                                        Priority: {currentInspectedIncident.priority || 'Moderate'}
                                                    </span>

                                                    {currentInspectedIncident.report_source === 'walk_in' ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                                            <UserCheck className="w-2.5 h-2.5" />
                                                            Walk-In
                                                        </span>
                                                    ) : currentInspectedIncident.report_source === 'phone_sim' ||
                                                        currentInspectedIncident.report_source === 'dispatcher' ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-bold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                                                            <PhoneCall className="w-2.5 h-2.5" />
                                                            Phone / SIM
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                                            <Smartphone className="w-2.5 h-2.5" />
                                                            Resident App
                                                        </span>
                                                    )}
                                                </div>
                                                {activeSelectedHotspot && absorbedHotspotClusterKeys.has(activeSelectedHotspot.cluster_key) && (
                                                    <div className="p-2.5 rounded-xl bg-violet-500/10 border border-violet-500/30 text-[11px] text-violet-800 dark:text-violet-300 flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <Shapes className="w-4 h-4 text-violet-500 shrink-0" />
                                                            <span className="truncate">
                                                                Absorbed in <strong>{parentManualPolygon?.area_name || 'Manual Prone Area'}</strong>
                                                            </span>
                                                        </div>
                                                        <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                                            <Shield className="w-3 h-3" />
                                                            Official Report Protected
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* 1. Incident Photo Evidence — Resident & Responder Photos (Click to Enlarge with < > Arrows) */}
                                        <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-2">
                                            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                                                    <Camera className="w-3.5 h-3.5" />
                                                    Incident Photos ({currentInspectedIncident.images?.length || 0})
                                                </span>
                                                {currentInspectedIncident.images && currentInspectedIncident.images.length > 0 && (
                                                    <div className="flex items-center gap-1">
                                                        {currentInspectedIncident.images.some((i) => i.source_role !== 'responder') && (
                                                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                                                                Resident:{' '}
                                                                {
                                                                    currentInspectedIncident.images.filter(
                                                                        (i) => i.source_role !== 'responder'
                                                                    ).length
                                                                }
                                                            </span>
                                                        )}
                                                        {currentInspectedIncident.images.some((i) => i.source_role === 'responder') && (
                                                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                                                                Responder:{' '}
                                                                {
                                                                    currentInspectedIncident.images.filter(
                                                                        (i) => i.source_role === 'responder'
                                                                    ).length
                                                                }
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            {currentInspectedIncident.images && currentInspectedIncident.images.length > 0 ? (
                                                <div
                                                    className={`grid gap-2 ${currentInspectedIncident.images.length === 1
                                                        ? 'grid-cols-1'
                                                        : 'grid-cols-2'
                                                        }`}
                                                >
                                                    {currentInspectedIncident.images.map((img, imgIdx) => {
                                                        const isResponderPhoto = img.source_role === 'responder';
                                                        const isBw = isPhotoGrayscale(img);
                                                        return (
                                                            <div
                                                                role="button"
                                                                tabIndex={0}
                                                                key={`panel-img-${img.id || imgIdx}`}
                                                                onClick={() =>
                                                                    setLightboxState({
                                                                        images: currentInspectedIncident.images || [],
                                                                        index: imgIdx,
                                                                    })
                                                                }
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                                        e.preventDefault();
                                                                        setLightboxState({
                                                                            images: currentInspectedIncident.images || [],
                                                                            index: imgIdx,
                                                                        });
                                                                    }
                                                                }}
                                                                className="group relative rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 aspect-video bg-slate-950 cursor-pointer block w-full text-left"
                                                            >
                                                                <img
                                                                    src={img.url}
                                                                    alt={`${img.source_label || 'Incident Photo'} ${imgIdx + 1}`}
                                                                    className={`w-full h-full object-cover group-hover:scale-105 transition-all duration-200 ${isBw ? 'grayscale' : ''
                                                                        }`}
                                                                />
                                                                {/* Resident / Responder Photo Badge */}
                                                                <span
                                                                    className={`absolute top-1.5 left-1.5 z-10 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wide shadow-md backdrop-blur-sm ${isResponderPhoto
                                                                        ? 'bg-sky-600/90 text-white'
                                                                        : 'bg-emerald-600/90 text-white'
                                                                        }`}
                                                                >
                                                                    {isResponderPhoto ? 'Responder' : 'Resident'}
                                                                </span>

                                                                {/* Per-Photo Black & White / Color Toggle Button */}
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        togglePhotoGrayscale(img);
                                                                    }}
                                                                    className={`absolute top-1.5 right-1.5 z-20 px-2 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wide shadow-md backdrop-blur-sm border transition-colors cursor-pointer ${isBw
                                                                        ? 'bg-white text-slate-900 border-white hover:bg-slate-200'
                                                                        : 'bg-slate-950/80 text-slate-100 border-white/25 hover:bg-slate-900'
                                                                        }`}
                                                                    title={
                                                                        isBw
                                                                            ? 'Switch this photo back to Color'
                                                                            : 'Switch this photo to Black & White (for sensitive/graphic content)'
                                                                    }
                                                                >
                                                                    {isBw ? 'Color' : 'B&W'}
                                                                </button>

                                                                <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                                                                    <span className="text-[10px] font-bold text-white bg-black/70 px-2 py-1 rounded-md flex items-center gap-1">
                                                                        <Maximize2 className="w-3 h-3" />
                                                                        Enlarge
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            ) : (
                                                <p className="text-[11px] italic text-slate-500 dark:text-slate-400 py-1">
                                                    No photo evidence uploaded for this incident.
                                                </p>
                                            )}
                                        </div>

                                        {/* 2. Location & GPS */}
                                        <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-1.5">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                                                <MapPin className="w-3.5 h-3.5" />
                                                Location &amp; GPS
                                            </div>
                                            <p className="text-[11px] font-semibold text-slate-900 dark:text-white leading-snug">
                                                {currentInspectedIncident.address || 'Opol, Misamis Oriental'}
                                            </p>
                                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-white/5">
                                                <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                                    {currentInspectedIncident.latitude && currentInspectedIncident.longitude
                                                        ? `${currentInspectedIncident.latitude.toFixed(6)}, ${currentInspectedIncident.longitude.toFixed(6)}`
                                                        : 'No GPS'}
                                                </span>
                                                {currentInspectedIncident.latitude && currentInspectedIncident.longitude && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            navigator.clipboard.writeText(
                                                                `${currentInspectedIncident.latitude}, ${currentInspectedIncident.longitude}`
                                                            );
                                                            setCopiedCoord(true);
                                                            setTimeout(() => setCopiedCoord(false), 2000);
                                                        }}
                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-white/10 text-[10px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                                                    >
                                                        {copiedCoord ? (
                                                            <>
                                                                <Check className="w-3 h-3 text-emerald-500" />
                                                                <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Copy className="w-3 h-3" />
                                                                <span>Copy</span>
                                                            </>
                                                        )}
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {/* 3. Description / Chief Complaint */}
                                        {(currentInspectedIncident.description || currentInspectedIncident.chief_complaint) && (
                                            <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-1">
                                                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                                                    <FileText className="w-3.5 h-3.5" />
                                                    Chief Complaint / Description
                                                </div>
                                                <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                                                    {currentInspectedIncident.description || currentInspectedIncident.chief_complaint}
                                                </p>
                                            </div>
                                        )}

                                        {/* 4. Responders & Emergency Units Dispatched */}
                                        <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-2">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                                                <Truck className="w-3.5 h-3.5" />
                                                Responders &amp; Units ({currentInspectedIncident.dispatches?.length || 0})
                                            </div>

                                            {currentInspectedIncident.dispatches &&
                                                currentInspectedIncident.dispatches.length > 0 ? (
                                                <div className="space-y-2">
                                                    {currentInspectedIncident.dispatches.map((disp, dIdx) => (
                                                        <div
                                                            key={`panel-disp-${disp.id}-${dIdx}`}
                                                            className="p-2 rounded-lg bg-white dark:bg-slate-950/60 border border-slate-200/70 dark:border-white/5 space-y-1 text-[11px]"
                                                        >
                                                            <div className="flex items-center justify-between gap-1.5">
                                                                <span className="font-bold text-slate-900 dark:text-white truncate">
                                                                    {disp.ambulance_unit}
                                                                </span>
                                                                <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25 shrink-0">
                                                                    {disp.status}
                                                                </span>
                                                            </div>
                                                            <div className="text-slate-600 dark:text-slate-300">
                                                                <span className="text-slate-400">Driver:</span>{' '}
                                                                <strong className="text-slate-900 dark:text-slate-100">
                                                                    {disp.driver_name}
                                                                </strong>
                                                            </div>
                                                            {disp.crew_members && disp.crew_members.length > 0 && (
                                                                <div className="text-slate-600 dark:text-slate-300">
                                                                    <span className="text-slate-400">Responders / Crew:</span>{' '}
                                                                    <strong className="text-slate-900 dark:text-slate-100">
                                                                        {disp.crew_members.join(', ')}
                                                                    </strong>
                                                                </div>
                                                            )}
                                                            {(disp.dispatched_at || disp.arrived_at || disp.completed_at) && (
                                                                <div className="pt-1 border-t border-slate-200/60 dark:border-white/5 text-[10px] text-slate-500 dark:text-slate-400 space-y-0.5">
                                                                    {disp.dispatched_at && (
                                                                        <div>Dispatched: {disp.dispatched_at}</div>
                                                                    )}
                                                                    {disp.arrived_at && <div>Arrived: {disp.arrived_at}</div>}
                                                                    {disp.completed_at && (
                                                                        <div>Completed: {disp.completed_at}</div>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-[11px] italic text-slate-500 dark:text-slate-400">
                                                    No responder unit dispatched for this incident.
                                                </p>
                                            )}
                                        </div>

                                        {/* 5. Caller / Reporter */}
                                        <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-1">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                                                <User className="w-3.5 h-3.5" />
                                                Caller / Reporter
                                            </div>
                                            <div className="flex items-center justify-between gap-2 text-[11px]">
                                                <span className="font-semibold text-slate-900 dark:text-white truncate">
                                                    {currentInspectedIncident.caller_name || 'Anonymous / Walk-In'}
                                                </span>
                                                <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300 shrink-0">
                                                    {currentInspectedIncident.caller_phone || 'None'}
                                                </span>
                                            </div>
                                        </div>

                                        {/* 6. Patients Catered / PCR */}
                                        <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-2">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                                                <HeartPulse className="w-3.5 h-3.5" />
                                                Patients Catered ({currentInspectedIncident.patients?.length || 0})
                                            </div>

                                            {currentInspectedIncident.patients &&
                                                currentInspectedIncident.patients.length > 0 ? (
                                                <div className="space-y-2">
                                                    {currentInspectedIncident.patients.map((pat, pIdx) => (
                                                        <div
                                                            key={`panel-pat-${pat.id || pIdx}`}
                                                            className="p-2 rounded-lg bg-white dark:bg-slate-950/60 border border-slate-200/70 dark:border-white/5 space-y-1 text-[11px]"
                                                        >
                                                            <div className="flex items-center justify-between gap-1.5">
                                                                <span className="font-bold text-slate-900 dark:text-white truncate">
                                                                    {pIdx + 1}. {pat.name}
                                                                </span>
                                                                {pat.disposition && (
                                                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 shrink-0">
                                                                        {pat.disposition}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                                                {pat.gender || 'Unspecified'}
                                                                {pat.age ? ` • ${pat.age} yrs old` : ''}
                                                                {pat.destination_hospital
                                                                    ? ` • ${pat.destination_hospital}`
                                                                    : ''}
                                                            </div>
                                                            {pat.chief_complaint && (
                                                                <p className="text-[10px] text-slate-700 dark:text-slate-300">
                                                                    {pat.chief_complaint}
                                                                </p>
                                                            )}
                                                            <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                                                                {pat.pcr_record ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => printPatientCareRecord(pat.pcr_record)}
                                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F61509] hover:bg-rose-600 text-white text-[10px] font-semibold transition-colors cursor-pointer shadow-xs"
                                                                        title="Open full Patient Care Record Print Preview (stays on Heatmap)"
                                                                    >
                                                                        <Eye className="w-3 h-3" />
                                                                        View PCR
                                                                    </button>
                                                                ) : null}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-[11px] italic text-slate-500 dark:text-slate-400">
                                                    No patients recorded for this incident.
                                                </p>
                                            )}
                                        </div>

                                        {/* 7. Incident Timeline */}
                                        <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/5 space-y-1.5">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                                                <Clock className="w-3.5 h-3.5" />
                                                Timeline
                                            </div>
                                            <div className="space-y-1 text-[10px]">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-slate-500 dark:text-slate-400">Reported:</span>
                                                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                                                        {currentInspectedIncident.reported_at ||
                                                            currentInspectedIncident.formatted_date ||
                                                            'N/A'}
                                                    </span>
                                                </div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-slate-500 dark:text-slate-400">Verified:</span>
                                                    <span className="font-semibold text-blue-600 dark:text-blue-300">
                                                        {currentInspectedIncident.verified_at || 'Pending'}
                                                    </span>
                                                </div>
                                                {currentInspectedIncident.verified_by && (
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-slate-500 dark:text-slate-400">Verified By:</span>
                                                        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                                                            {currentInspectedIncident.verified_by}
                                                        </span>
                                                    </div>
                                                )}
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-slate-500 dark:text-slate-400">Resolved:</span>
                                                    <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                                                        {currentInspectedIncident.resolved_at ||
                                                            (currentInspectedIncident.status === 'resolved'
                                                                ? 'Resolved'
                                                                : 'Ongoing')}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* INSPECTOR FOOTER */}
                                    <div className="p-2.5 border-t border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.02] flex items-center justify-between gap-2 shrink-0 flex-wrap">
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                                {currentInspectedIncident.time_ago}
                                            </span>
                                            {currentInspectedIncident.is_manual_pin && currentInspectedIncident.manual_pin_id ? (
                                                <button
                                                    type="button"
                                                    disabled={deletingPinId === currentInspectedIncident.manual_pin_id}
                                                    onClick={() => setConfirmDeletePin(currentInspectedIncident)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                                                    title="Delete this manual prone area / pin"
                                                >
                                                    <Trash2 className="w-3 h-3" />
                                                    <span>
                                                        {currentInspectedIncident.geometry_type === 'POLYGON'
                                                            ? 'Delete Area'
                                                            : 'Delete Pin'}
                                                    </span>
                                                </button>
                                            ) : null}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={closeInspectorPanel}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
                                        >
                                            <X className="w-3 h-3" />
                                            Back to Hotspots
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    {/* RANKED HOTSPOTS HEADER */}
                                    <div className="p-3.5 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02]">
                                        <div className="flex items-center justify-between mb-1">
                                            <div className="flex items-center gap-2">
                                                <Flame className="w-4 h-4 text-rose-500" />
                                                <h2 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                                                    Ranked Hotspots
                                                </h2>
                                            </div>
                                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/25">
                                                {activeHotspots.length} Areas
                                            </span>
                                        </div>
                                        <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 leading-snug">
                                            Ranked by Risk Score (%) &amp; Incident Count ({
                                                String(minThreshold) === '1' || String(minThreshold) === 'all'
                                                    ? 'All levels: 0–100%'
                                                    : String(minThreshold) === 'low'
                                                        ? 'Low Risk (1%+)'
                                                        : String(minThreshold) === 'moderate_only'
                                                            ? `Moderate Risk (${dynLowMax}%+)`
                                                            : String(minThreshold) === 'moderate_plus'
                                                                ? `Moderate & Above (${dynLowMax}%+)`
                                                                : String(minThreshold) === 'mod_high_only'
                                                                    ? `Moderate-High (${dynModMax}%+)`
                                                                    : String(minThreshold) === 'mod_high_plus'
                                                                        ? `Mod-High & Above (${dynModMax}%+)`
                                                                        : String(minThreshold) === '4' || String(minThreshold) === '9' || String(minThreshold) === 'high'
                                                                            ? `High Risk (${dynModHighMax}%+)`
                                                                            : 'Filtered risk tier'
                                            })
                                        </p>
                                    </div>

                                    {/* Hotspots List */}
                                    <div className="flex-1 overflow-y-auto p-2 space-y-2">
                                        {activeHotspots.length === 0 ? (
                                            <div className="py-14 px-4 text-center">
                                                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                                                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                                                    No incident hotspots recorded for this period.
                                                </p>
                                            </div>
                                        ) : (
                                            activeHotspots.map((spot, idx) => {
                                                const isSelected = selectedHotspot?.cluster_key === spot.cluster_key;
                                                const riskLabel = (spot.risk_level || spot.badge_text || 'No Incidents').toLowerCase();
                                                const riskBadgeClass =
                                                    riskLabel.includes('moderate-high') || riskLabel.includes('mod-high')
                                                        ? 'bg-orange-50 dark:bg-orange-500/20 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-500/40'
                                                        : riskLabel.includes('high')
                                                            ? 'bg-red-50 dark:bg-red-500/20 text-red-700 dark:text-red-300 border-red-300 dark:border-red-500/40'
                                                            : riskLabel.includes('moderate')
                                                                ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                                                                : riskLabel.includes('low')
                                                                    ? 'bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-500/40'
                                                                    : 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40';
                                                return (
                                                    <div
                                                        key={spot.cluster_key}
                                                        onClick={() => focusHotspotOnMap(spot)}
                                                        className={`p-3 rounded-xl border transition-all cursor-pointer relative ${isSelected
                                                            ? 'bg-rose-50/70 dark:bg-slate-800/90 border-rose-500 ring-1 ring-rose-500/40 shadow-sm'
                                                            : 'bg-slate-50/80 dark:bg-slate-800/40 hover:bg-slate-100/90 dark:hover:bg-slate-800/70 border-slate-200/60 dark:border-white/5 hover:border-rose-500/35'
                                                            }`}
                                                    >
                                                        <div className="flex items-start justify-between gap-2 mb-2">
                                                            <div className="flex items-start gap-2 min-w-0 flex-1">
                                                                <span
                                                                    className="w-6 h-6 rounded-lg font-black text-xs flex items-center justify-center text-white shadow-sm shrink-0 mt-0.5 [text-shadow:0_1px_2px_rgba(0,0,0,0.35)]"
                                                                    style={{ backgroundColor: spot.color }}
                                                                >
                                                                    #{spot.rank ?? idx + 1}
                                                                </span>
                                                                <div className="min-w-0 flex-1">
                                                                    <h3 className="text-xs font-bold text-slate-900 dark:text-white leading-snug break-words" title={spot.location_name}>
                                                                        {spot.location_name}
                                                                    </h3>
                                                                    <p className="text-[11px] text-rose-700 dark:text-rose-400 font-semibold mt-0.5">
                                                                        Brgy. {spot.barangay}
                                                                    </p>
                                                                </div>
                                                            </div>

                                                            <span
                                                                className={`text-[10px] uppercase font-extrabold px-2 py-0.5 rounded-full border shadow-2xs shrink-0 ${riskBadgeClass}`}
                                                            >
                                                                {spot.risk_level || spot.badge_text || 'No Incidents'}
                                                            </span>
                                                        </div>

                                                        {(() => {
                                                            const isManualSpot = Boolean(
                                                                spot.incidents?.some((i) => i.is_manual_pin) ||
                                                                spot.cluster_key?.startsWith('poly_') ||
                                                                (spot as any).is_manual
                                                            );
                                                            const resolvedCount = spot.raw_resolved_count ?? spot.incident_count ?? 0;
                                                            const riskPercent = spot.risk_score_percent ?? 0;
                                                            const dominantType = spot.dominant_emergency_type || spot.most_common_type || spot.incident_type || 'General';
                                                            return (
                                                                <div className="space-y-1.5 mb-2">
                                                                    <div className="grid grid-cols-2 gap-2 p-2 rounded-lg bg-white dark:bg-slate-950/60 text-[10px] border border-slate-200/70 dark:border-white/5">
                                                                        <div>
                                                                            <span className="text-slate-600 dark:text-slate-400 font-semibold block text-[9.5px]">
                                                                                {isManualSpot ? 'Area Type' : 'Risk Score (%)'}
                                                                            </span>
                                                                            {isManualSpot ? (
                                                                                <span className="font-extrabold text-xs text-violet-700 dark:text-violet-300">
                                                                                    Prone Area
                                                                                </span>
                                                                            ) : (
                                                                                <span
                                                                                    className="font-mono font-black text-sm leading-tight block"
                                                                                    style={{ color: spot.color }}
                                                                                >
                                                                                    {formatPercentDisplay(riskPercent)}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        <div>
                                                                            <span className="text-slate-600 dark:text-slate-400 font-semibold block text-[9.5px]">
                                                                                {isManualSpot ? 'Hazard Type' : 'Actual Incidents'}
                                                                            </span>
                                                                            <span className="font-extrabold text-xs text-slate-900 dark:text-white leading-tight block">
                                                                                {isManualSpot
                                                                                    ? dominantType
                                                                                    : `${resolvedCount} ${resolvedCount === 1 ? 'Case' : 'Cases'}`}
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                    {!isManualSpot && (
                                                                        <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-slate-100/80 dark:bg-white/[0.03] text-[10px]">
                                                                            <span className="text-slate-500 dark:text-slate-400 font-semibold shrink-0">
                                                                                Dominant:
                                                                            </span>
                                                                            <span className="font-bold text-slate-800 dark:text-slate-200 truncate" title={dominantType}>
                                                                                {dominantType}
                                                                            </span>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}

                                                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                                            <span>Click to zoom &amp; inspect</span>
                                                            <ChevronRight className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                                                        </div>
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                </>
                            )}
                        </aside>
                    </div>
                </div>

                {/* FULLSCREEN PHOTO ENLARGER LIGHTBOX WITH < > ARROWS */}
                {lightboxState && lightboxState.images.length > 0 && (
                    <div
                        className="fixed inset-0 z-[100] flex flex-col items-center justify-center p-4 bg-black/90 backdrop-blur-md"
                        onClick={() => setLightboxState(null)}
                    >
                        {/* Top Bar: Counter + Resident/Responder Source Badge + Close */}
                        <div
                            className="absolute top-4 inset-x-4 z-20 flex items-center justify-between gap-2 flex-wrap"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="px-3 py-1.5 rounded-xl bg-slate-900/90 text-white border border-white/15 text-xs font-bold">
                                    Photo {lightboxState.index + 1} of {lightboxState.images.length}
                                </span>
                                {(() => {
                                    const activeImg = lightboxState.images[lightboxState.index];
                                    const isResp = activeImg?.source_role === 'responder';
                                    return (
                                        <span
                                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${isResp
                                                ? 'bg-sky-600/90 text-white border-sky-400/40'
                                                : 'bg-emerald-600/90 text-white border-emerald-400/40'
                                                }`}
                                        >
                                            {activeImg?.source_label || (isResp ? 'Responder Photo' : 'Resident Photo')}
                                            {activeImg?.uploaded_by ? ` • ${activeImg.uploaded_by}` : ''}
                                            {activeImg?.captured_at ? ` • ${activeImg.captured_at}` : ''}
                                        </span>
                                    );
                                })()}
                            </div>
                            <div className="flex items-center gap-2">
                                {(() => {
                                    const activeImg = lightboxState.images[lightboxState.index];
                                    const isBw = isPhotoGrayscale(activeImg);
                                    return (
                                        <button
                                            type="button"
                                            onClick={() => togglePhotoGrayscale(activeImg)}
                                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${isBw
                                                ? 'bg-white text-slate-900 border-white hover:bg-slate-200'
                                                : 'bg-slate-900/90 hover:bg-slate-800 text-white border-white/20'
                                                }`}
                                            title={
                                                isBw
                                                    ? 'Switch this photo back to Color'
                                                    : 'Switch this photo to Black & White'
                                            }
                                        >
                                            <span
                                                className={`w-2.5 h-2.5 rounded-full border ${isBw
                                                    ? 'bg-gradient-to-r from-rose-500 via-amber-400 to-sky-500 border-slate-400'
                                                    : 'bg-gradient-to-r from-black to-white border-white/50'
                                                    }`}
                                            />
                                            <span>{isBw ? 'Switch to Color' : 'Black & White'}</span>
                                        </button>
                                    );
                                })()}
                                <button
                                    type="button"
                                    onClick={() => setLightboxState(null)}
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-white border border-white/20 text-xs font-bold transition-all cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                    <span>Close</span>
                                </button>
                            </div>
                        </div>

                        {/* Center Image + Left/Right < > Arrows */}
                        <div
                            className="relative max-w-5xl max-h-[78vh] w-full flex items-center justify-center px-12 sm:px-16"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {lightboxState.images.length > 1 && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setLightboxState((prev) =>
                                            prev
                                                ? {
                                                    ...prev,
                                                    index: (prev.index - 1 + prev.images.length) % prev.images.length,
                                                }
                                                : null
                                        )
                                    }
                                    className="absolute left-1 sm:left-2 z-20 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-slate-900/90 hover:bg-[#F61509] text-white border border-white/20 flex items-center justify-center shadow-xl transition-colors cursor-pointer"
                                    title="Previous Photo"
                                >
                                    <ChevronLeft className="w-6 h-6" />
                                </button>
                            )}

                            <img
                                src={lightboxState.images[lightboxState.index]?.url}
                                alt={`Incident Photo ${lightboxState.index + 1}`}
                                className={`max-w-full max-h-[78vh] object-contain rounded-xl border border-white/10 shadow-2xl select-none transition-all duration-200 ${isPhotoGrayscale(lightboxState.images[lightboxState.index]) ? 'grayscale' : ''
                                    }`}
                            />

                            {lightboxState.images.length > 1 && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setLightboxState((prev) =>
                                            prev
                                                ? {
                                                    ...prev,
                                                    index: (prev.index + 1) % prev.images.length,
                                                }
                                                : null
                                        )
                                    }
                                    className="absolute right-1 sm:right-2 z-20 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-slate-900/90 hover:bg-[#F61509] text-white border border-white/20 flex items-center justify-center shadow-xl transition-colors cursor-pointer"
                                    title="Next Photo"
                                >
                                    <ChevronRight className="w-6 h-6" />
                                </button>
                            )}
                        </div>

                        {/* Thumbnail Strip when multiple photos */}
                        {lightboxState.images.length > 1 && (
                            <div
                                className="mt-4 flex items-center gap-2 overflow-x-auto max-w-3xl px-2 py-1"
                                onClick={(e) => e.stopPropagation()}
                            >
                                {lightboxState.images.map((img, i) => (
                                    <button
                                        key={`lb-thumb-${img.id || i}`}
                                        type="button"
                                        onClick={() => setLightboxState((prev) => (prev ? { ...prev, index: i } : null))}
                                        className={`w-14 h-10 rounded-lg overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${i === lightboxState.index
                                            ? 'border-[#F61509] scale-105 opacity-100'
                                            : 'border-white/20 opacity-60 hover:opacity-100'
                                            }`}
                                    >
                                        <img
                                            src={img.url}
                                            alt={`Thumb ${i + 1}`}
                                            className={`w-full h-full object-cover ${isPhotoGrayscale(img) ? 'grayscale' : ''
                                                }`}
                                        />
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                {/* MANUAL HEATMAP PIN POPUP MODAL (SYNCED WITH ACTIVE FILTERS & EXISTING PINS) */}
                <ManualPinModal
                    open={isManualModalOpen}
                    onClose={() => setIsManualModalOpen(false)}
                    onSaved={(newPin?: any) => {
                        toast.success('Incident-prone area saved successfully.');
                        if (newPin && newPin.id) {
                            const formatted = formatManualPinRecord(newPin);
                            setLocalIncidents((prev) => [
                                formatted,
                                ...prev.filter((p) => p.manual_pin_id !== newPin.id),
                            ]);
                        }
                        router.reload({
                            only: ['incidents', 'hotspots', 'analytics', 'barangayIncidentCounts', 'referenceDate'],
                        });
                    }}
                    userRole={userRole}
                    incidentTypes={incidentTypes}
                    opolBarangays={opolBarangays}
                    existingHotspots={activeHotspots}
                    existingPronePolygons={savedPronePolygonsGeojson}
                    initialCenter={manualModalCenter || viewState}
                    initialMapStyleUrl={getMapStyleUrl()}
                    barangayGeojson={barangayGeojson}
                    activeFilterSummary={activeFilterSummary}
                    getTypeColorHex={(typeName) => getTypeBadgeColor(typeName).hex}
                />

                {/* MITIGATION / RISK-REDUCTION INTERVENTION LOG MODAL */}
                <MitigationLogModal
                    isOpen={isMitigationModalOpen}
                    onClose={() => {
                        setIsMitigationModalOpen(false);
                        setMitigationPrefill(null);
                    }}
                    userRole={userRole}
                    opolBarangays={opolBarangays}
                    interventionTypes={interventionTypes}
                    mitigations={localMitigations}
                    onMitigationsChange={setLocalMitigations}
                    prefill={mitigationPrefill}
                />

                {/* PROFESSIONAL DELETE CONFIRMATION MODAL FOR MANUAL PINS */}
                {confirmDeletePin && (
                    <div
                        className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
                        onClick={() => deletingPinId === null && setConfirmDeletePin(null)}
                    >
                        <div
                            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 animate-in zoom-in-95 duration-150"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* Header with Rose Danger Icon */}
                            <div className="p-5 pb-3 flex items-start gap-3.5">
                                <div className="w-11 h-11 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500 shrink-0">
                                    <Trash2 className="w-5 h-5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                                        {confirmDeletePin.geometry_type === 'POLYGON'
                                            ? 'Delete Manual Prone Area?'
                                            : 'Delete Manual Pin?'}
                                    </h3>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                                        Are you sure you want to remove this {confirmDeletePin.geometry_type === 'POLYGON' ? 'manual polygon boundary' : 'manual pin'} from the map?
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    disabled={deletingPinId !== null}
                                    onClick={() => setConfirmDeletePin(null)}
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            {/* EXPLICIT SAFETY REASSURANCE NOTICE */}
                            <div className="mx-5 mb-3.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                <div className="leading-relaxed">
                                    <p className="font-bold">
                                        Only this manual {confirmDeletePin.geometry_type === 'POLYGON' ? 'polygon area' : 'pin'} will be deleted.
                                    </p>
                                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                                        Real system incidents, emergency dispatches, and victim records will <strong>NOT</strong> be deleted and will remain completely safe.
                                    </p>
                                </div>
                            </div>

                            {/* Pin / Area Summary Card */}
                            <div className="mx-5 mb-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-white/10 space-y-1.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-slate-900 dark:text-white truncate">
                                        {confirmDeletePin.area_name || confirmDeletePin.incident_type}
                                    </span>
                                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/25 shrink-0">
                                        {confirmDeletePin.geometry_type === 'POLYGON' ? 'POLYGON AREA' : 'PIN'}
                                    </span>
                                </div>
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                                    <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                                    <span className="line-clamp-2">
                                        Brgy. {confirmDeletePin.barangay || 'Opol'}
                                        {confirmDeletePin.address ? ` • ${confirmDeletePin.address}` : ''}
                                    </span>
                                </p>
                            </div>

                            {/* Actions Footer */}
                            <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-white/[0.02] border-t border-slate-200/80 dark:border-white/10 flex items-center justify-end gap-2.5">
                                <button
                                    type="button"
                                    disabled={deletingPinId !== null}
                                    onClick={() => setConfirmDeletePin(null)}
                                    className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={deletingPinId !== null}
                                    onClick={() => handleDeleteManualPin(confirmDeletePin)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F61509] hover:bg-rose-600 text-white text-xs font-bold shadow-md shadow-[#F61509]/25 transition-colors cursor-pointer disabled:opacity-60"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>
                                        {deletingPinId !== null
                                            ? 'Deleting...'
                                            : confirmDeletePin.geometry_type === 'POLYGON'
                                                ? 'Yes, Delete Manual Area'
                                                : 'Yes, Delete Manual Pin'}
                                    </span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </Layout>
    );
}
