// 對齊 discourse-ark-maps 的 [map] 區塊語法與校園座標規則。

export const UM_CAMPUS_CENTER = {
    lat: 22.1295,
    lng: 113.5438,
};

export const DEFAULT_MAP_ZOOM = 18;

const MAX_ARK_MAP_POINTS = 40;
const MAX_ARK_MAP_LABEL_LENGTH = 80;
const OPEN_PATTERN = /^\[map zoom=(\d+)\]$/;
const CLOSE_PATTERN = /^\[\/map\]$/;
const POINT_PATTERN =
    /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*\|\s*(.*))?$/;

export function sanitizeArkMapLabel(label) {
    return String(label || '')
        .replace(/[\r\n]+/g, ' ')
        .replace(/[[\]<>\\`*_~|#]/g, '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, MAX_ARK_MAP_LABEL_LENGTH);
}

export function isValidArkMapPoint(lat, lng) {
    return (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 85 &&
        Math.abs(lng) <= 180
    );
}

function zoomLevel(zoom) {
    return Number.isInteger(zoom) && zoom >= 1 && zoom <= 21
        ? zoom
        : undefined;
}

function normalizeArkMap(zoom, points) {
    const level = zoomLevel(zoom);
    if (
        level == null ||
        !Array.isArray(points) ||
        !points.length ||
        points.length > MAX_ARK_MAP_POINTS
    ) {
        return null;
    }
    const out = [];
    for (const point of points) {
        if (!point || typeof point !== 'object' || Array.isArray(point)) {
            return null;
        }
        if (point.label != null && typeof point.label !== 'string') {
            return null;
        }
        const lat = +point.lat;
        const lng = +point.lng;
        if (!isValidArkMapPoint(lat, lng)) {
            return null;
        }
        out.push({
            lat,
            lng,
            label: sanitizeArkMapLabel(point.label),
        });
    }
    return {zoom: level, points: out};
}

export function parseArkMapBlock(raw) {
    if (typeof raw !== 'string') {
        return null;
    }
    const lines = raw.replace(/\r\n?/g, '\n').trim().split('\n');
    const open = OPEN_PATTERN.exec(lines[0]?.trim());
    if (
        !open ||
        !CLOSE_PATTERN.test((lines[lines.length - 1] || '').trim())
    ) {
        return null;
    }
    const points = [];
    for (const line of lines.slice(1, -1)) {
        const trimmed = line.trim();
        if (!trimmed) {
            continue;
        }
        const match = POINT_PATTERN.exec(trimmed);
        if (!match || points.length >= MAX_ARK_MAP_POINTS) {
            return null;
        }
        points.push({
            lat: +match[1],
            lng: +match[2],
            label: match[3],
        });
    }
    return normalizeArkMap(+open[1], points);
}

function formatCoord(n) {
    return n.toFixed(7).replace(/\.?0+$/, '') || '0';
}

export function formatArkMapBlock(points, zoom) {
    let level = Math.round(+zoom);
    if (!Number.isFinite(level) || level < 1 || level > 21) {
        level = DEFAULT_MAP_ZOOM;
    }
    const lines = [];
    const list = Array.isArray(points) ? points : [];
    for (const point of list) {
        if (
            lines.length >= MAX_ARK_MAP_POINTS ||
            !point ||
            !isValidArkMapPoint(+point.lat, +point.lng)
        ) {
            continue;
        }
        const pair = formatCoord(+point.lat) + ',' + formatCoord(+point.lng);
        const label = sanitizeArkMapLabel(point.label);
        lines.push(label ? pair + ' | ' + label : pair);
    }
    return '[map zoom=' + level + ']\n' + lines.join('\n') + '\n[/map]';
}

export function searchCampusBuildings(buildingsObj, query, limit = 8) {
    if (
        !buildingsObj ||
        typeof buildingsObj !== 'object' ||
        Array.isArray(buildingsObj)
    ) {
        return [];
    }
    const needle = String(query || '').trim().toLowerCase();
    if (!needle) {
        return [];
    }
    const cap =
        Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 8;
    const hits = [];
    for (const [code, row] of Object.entries(buildingsObj)) {
        if (!Array.isArray(row) || row.length < 3) {
            continue;
        }
        const name = String(row[0] || '');
        const lng = Number(row[1]);
        const lat = Number(row[2]);
        if (!isValidArkMapPoint(lat, lng)) {
            continue;
        }
        const codeLower = String(code).toLowerCase();
        const nameLower = name.toLowerCase();
        let score = 0;
        if (codeLower === needle) {
            score = 100;
        } else if (codeLower.startsWith(needle)) {
            score = 90;
        } else if (nameLower.includes(needle)) {
            score = 50;
        }
        if (score > 0) {
            hits.push({
                code,
                name,
                lat,
                lng,
                label: `${code} ${name}`.trim(),
                score,
            });
        }
    }
    hits.sort(
        (a, b) =>
            b.score - a.score ||
            String(a.code).localeCompare(String(b.code), 'en', {
                numeric: true,
            }),
    );
    return hits.slice(0, cap).map(hit => ({
        code: hit.code,
        name: hit.name,
        lat: hit.lat,
        lng: hit.lng,
        label: hit.label,
    }));
}
