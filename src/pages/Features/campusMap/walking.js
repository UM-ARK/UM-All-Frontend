import bundledNetwork from '../../../static/campusMap/walking.json';

const RAD = Math.PI / 180;
const EARTH_RADIUS = 6371000;
const [south, west, north, east] = bundledNetwork.bounds;
const METRES_LAT = EARTH_RADIUS * RAD;
const METRES_LNG = METRES_LAT * Math.cos((south + north) * RAD / 2);
const MAX_SNAP_METRES = 45;
const MAX_ENTRANCE_METRES = 125;
const METRES_PER_MINUTE = 75;

function isCoordinate(point) {
    return Number.isFinite(point?.lat) && Math.abs(point.lat) <= 90 &&
        Number.isFinite(point?.lng) && Math.abs(point.lng) <= 180;
}

export function distanceMeters(a, b) {
    if (!isCoordinate(a) || !isCoordinate(b)) {
        return Infinity;
    }
    const h = Math.sin((a.lat - b.lat) * RAD / 2) ** 2 +
        Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((a.lng - b.lng) * RAD / 2) ** 2;
    return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

function inBounds(point) {
    return isCoordinate(point) && point.lat >= south && point.lat <= north &&
        point.lng >= west && point.lng <= east;
}

export const isOnCampus = inBounds;

export function distanceToCampus(point) {
    if (!isCoordinate(point)) { return Infinity; }
    if (isOnCampus(point)) { return 0; }
    return distanceMeters(point, {
        lat: Math.max(south, Math.min(north, point.lat)),
        lng: Math.max(west, Math.min(east, point.lng)),
    });
}

// 只按 OSM 節點連接，天橋與地面步道在畫面上重疊也不能直接轉彎。
const graphs = new WeakMap();
function getGraph(network) {
    if (graphs.has(network)) {
        return graphs.get(network);
    }
    const neighbours = network.points.map(() => []);
    const segments = [];
    function addPath(path, steps) {
        for (let i = 1; i < path.length; i++) {
            const a = path[i - 1];
            const b = path[i];
            const [lng, lat] = network.points[a];
            const dx = (network.points[b][0] - lng) * METRES_LNG;
            const dy = (network.points[b][1] - lat) * METRES_LAT;
            const length = Math.hypot(dx, dy);
            if (!length) {
                continue;
            }
            segments.push({a, b, lng, lat, dx, dy, length, steps});
            neighbours[a].push({to: b, length, steps});
            neighbours[b].push({to: a, length, steps});
        }
    }
    network.paths.forEach(path => addPath(path, false));
    network.stairs.forEach(path => addPath(path, true));
    const graph = {neighbours, segments};
    graphs.set(network, graph);
    return graph;
}

function snap(point, avoidSteps, network) {
    const {neighbours, segments} = getGraph(network);
    // 地點在樓內時，從所有可達入口中選步程最短的一個，不補畫穿牆的直線。
    const outdoor = ['bus', 'wifi', 'parking'].includes(point.category);
    const entrances = !outdoor && network.entrances[String(point.code || '').toUpperCase()];
    if (Array.isArray(entrances)) {
        const nodes = entrances.filter(id => {
            const [lng, lat] = network.points[id];
            return distanceMeters(point, {lng, lat}) <= MAX_ENTRANCE_METRES &&
                neighbours[id].some(edge => !avoidSteps || !edge.steps);
        });
        if (nodes.length) {
            return {anchors: nodes.map(id => ({id, distance: 0}))};
        }
    }

    // 在路段上投影，避免長直路上的定位點只可吸附到兩端的路口。
    let nearest = null;
    let shortest = MAX_SNAP_METRES ** 2;
    for (const segment of segments) {
        if (avoidSteps && segment.steps) {
            continue;
        }
        const {lng, lat, dx, dy, length} = segment;
        const x = (point.lng - lng) * METRES_LNG;
        const y = (point.lat - lat) * METRES_LAT;
        const t = Math.min(1, Math.max(0, (x * dx + y * dy) / (length * length)));
        const gap = (x - t * dx) ** 2 + (y - t * dy) ** 2;
        if (gap < shortest) {
            shortest = gap;
            nearest = {
                segment,
                coordinate: [lng + t * dx / METRES_LNG, lat + t * dy / METRES_LAT],
                anchors: [
                    {id: segment.a, distance: t * length},
                    {id: segment.b, distance: (1 - t) * length},
                ],
            };
        }
    }
    return nearest;
}

// 校園路網的待選路口很少，按距離降序插入，取末項即可得到最近路口。
function enqueue(queue, item) {
    let left = 0;
    let right = queue.length;
    while (left < right) {
        const mid = (left + right) >> 1;
        if (queue[mid].distance > item.distance) {
            left = mid + 1;
        } else {
            right = mid;
        }
    }
    queue.splice(left, 0, item);
}

function routeResult(coordinates, length) {
    if (length < 1 || !Number.isFinite(length)) {
        return null;
    }
    return {
        coordinates,
        distance: Math.round(length),
        minutes: Math.ceil(length / METRES_PER_MINUTE),
    };
}

export function getWalkingRoute(origin, destination, options = {}) {
    if (!inBounds(origin) || !inBounds(destination)) {
        return null;
    }
    const {avoidSteps = false, network = bundledNetwork} = options;
    const start = snap(origin, avoidSteps, network);
    const end = snap(destination, avoidSteps, network);
    if (!start || !end) {
        return null;
    }
    if (start.segment && start.segment === end.segment) {
        const length = Math.abs(start.anchors[0].distance - end.anchors[0].distance);
        return routeResult([start.coordinate, end.coordinate], length);
    }

    const {neighbours} = getGraph(network);
    const distances = new Float64Array(neighbours.length).fill(Infinity);
    const previous = new Int32Array(neighbours.length).fill(-1);
    const queue = [];
    for (const anchor of start.anchors) {
        distances[anchor.id] = anchor.distance;
        enqueue(queue, anchor);
    }
    const targets = new Map(end.anchors.map(({id, distance}) => [id, distance]));
    let shortest = Infinity;
    let finish = -1;
    while (queue.length) {
        const {id, distance} = queue.pop();
        if (distance >= shortest) {
            break;
        }
        if (distance > distances[id]) {
            continue;
        }
        const remaining = targets.get(id);
        if (remaining !== undefined && distance + remaining < shortest) {
            shortest = distance + remaining;
            finish = id;
        }
        for (const {to, length, steps} of neighbours[id]) {
            if ((avoidSteps && steps) || distance + length >= distances[to]) {
                continue;
            }
            distances[to] = distance + length;
            previous[to] = id;
            enqueue(queue, {id: to, distance: distances[to]});
        }
    }
    if (finish === -1) {
        return null;
    }
    const coordinates = [];
    let first = finish;
    for (let id = finish; id !== -1; id = previous[id]) {
        first = id;
        coordinates.push(network.points[id]);
    }
    coordinates.reverse();
    if (start.coordinate && distances[first] > 0) {
        coordinates.unshift(start.coordinate);
    }
    if (end.coordinate && targets.get(finish) > 0) {
        coordinates.push(end.coordinate);
    }
    return routeResult(coordinates, shortest);
}
