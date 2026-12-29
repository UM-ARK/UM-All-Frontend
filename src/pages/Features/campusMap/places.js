import snapshot from '../../../static/campusMap/places.json';
import {normalizeSearchText} from '../../../utils/featureSearch';

const CATEGORIES = {
    building: '樓宇 建築 大樓 building',
    food: '食物 餐廳 食店 搵食 飲食 食堂 food restaurant dining',
    shop: '商舖 商鋪 商店 購物 shop store retail',
    bus: '巴士站 bus stop',
    parking: '車位 停車場 泊車 car park parking',
    print: '列印 打印 影印 printer printing',
    college: '住宿式書院 書院 residential college rc',
    sport: '運動 體育場地 sport',
    office: '行政 部門 辦公室 office',
    wifi: '無線網絡 熱點 wifi wireless um_public_wifi',
    dorm: '宿舍 住宿 dormitory hostel',
    other: '其他設施 facilities',
};

export const isPlaceCategory = category => typeof category === 'string' &&
    Object.prototype.hasOwnProperty.call(CATEGORIES, category);

const BUILDING_ALIASES = {
    E2: '圖書館 圖書舘 伍宜孫 lib library',
    E3: '中央教學樓 central teaching building ctb',
    E4: '中央教學樓 central teaching building ctb Anthony Lau',
    E5: 'ctb', E6: 'ctb', E7: 'ctb',
    E11: '科技學院 工學院 信息學院 理學院 FST FEG FIC FSC',
    E12: '健康科學學院 醫學院 榮譽學院 FHS FMD HC',
    E21A: '人文社科樓 FAH', E21B: '人文社科樓 FSS',
    E22: 'FBA', E31: '學活 SAC', E32: 'FLL', E33: 'FED',
    N8: '體育館 體育中心 gym',
    S8: '薈萃坊 商場 mall',
    S9: 'SPC', W11: 'MCMC', W12: 'CKYC', W13: 'SHEAC', W14: 'HFPJC',
    W21: 'CKPC', W22: 'LCWC', W23: 'CYTC', W33: 'MLC', W34: 'CKLC',
};

const POPULAR = ['E2', 'S8', 'E31', 'E11', 'E21A', 'E21B', 'E22', 'N8'];

function buildingOrder(place) {
    if (!place.isBuilding) { return POPULAR.length + 1; }
    const position = POPULAR.indexOf(place.code);
    return position < 0 ? POPULAR.length : position;
}

const normalizePlaces = rows => rows.map(place => ({
    code: '',
    description: '',
    descriptionEn: '',
    hours: '',
    website: '',
    isBuilding: false,
    stopCode: '',
    parkingCode: '',
    ...place,
    nameEn: place.nameEn || place.name,
})).sort((a, b) => buildingOrder(a) - buildingOrder(b));

export function createDirectory(data) {
    const places = normalizePlaces(data.places);
    const byId = new Map(places.map(place => [place.id, place]));
    const aliases = new Map(Object.entries(data.idAliases || {}));
    const resolveId = id => aliases.get(id) || id;
    const hubs = [
        byId.get('node/3396928056') || places.find(p => p.category === 'bus' && p.name.includes('澳門大學總站')),
        byId.get('node/2561573384') || places.find(p => p.stopCode === 'N2') ||
            places.find(p => p.isBuilding && p.code === 'N2'),
        places.find(p => p.stopCode === 'PGH') || byId.get('node/11530209502'),
        ...['E2', 'S8', 'E31'].map(code => places.find(p => p.isBuilding && p.code === code)),
    ];
    const directory = {
        places, byId, resolveId, hubs,
        buildings: new Set(places.filter(p => p.isBuilding && p.code).map(p => p.code)),
        search: (query, category) => searchPlaces(query, category, directory),
        origins: (ids, exclude, limit) => getSuggestedOrigins(ids, exclude, limit, directory),
    };
    return directory;
}

export const bundledDirectory = createDirectory(snapshot);
export const PLACES = bundledDirectory.places;

export function getSuggestedOrigins(favoriteIds = [], excludeId = null, limit = 5, directory = bundledDirectory) {
    const origins = new Map();
    const add = place => {
        if (place && place.id !== excludeId) { origins.set(place.id, place); }
    };
    for (const id of favoriteIds) {
        if (origins.size >= 2 || origins.size >= limit) { break; }
        add(directory.byId.get(directory.resolveId(id)));
    }
    for (const place of directory.hubs) {
        if (origins.size >= limit) { break; }
        add(place);
    }
    return [...origins.values()];
}

export function getPlaceName(place, isEnglish = false) {
    if (!place) { return ''; }
    const name = (isEnglish && place.nameEn) || place.name || place.code;
    if (place.stopCode) {
        return (isEnglish ? 'Shuttle · ' : '校巴 · ') + name;
    }
    if (place.isBuilding && place.code && !name.includes(place.code)) {
        return `${place.code} ${name}`;
    }
    return name;
}

function normalize(text) {
    return normalizeSearchText(String(text || '').normalize('NFKD'))
        .replace(/[\u0300-\u036f]/g, '');
}

function compact(value) {
    return value.replace(/[\s_./·’'()，,:：–—-]+/g, '');
}

function searchRow(place) {
    const names = [place.name, place.nameEn].map(value => compact(normalize(value)));
    const keywords = [
        CATEGORIES[place.category],
        place.isBuilding && BUILDING_ALIASES[place.code],
        place.stopCode && '校巴 環校 穿梭 shuttle campus loop',
        place.name.includes('研究生宿舍') && 'PGH',
        place.name.includes('7-Eleven') && '七仔 711',
        place.name.includes('麥當勞') && '麥記 mcd',
        place.name.includes('自動櫃員機') && '提款機 ATM',
        place.name.includes('咖啡') && 'cafe coffee',
        place.code, place.stopCode, place.parkingCode, place.name, place.nameEn,
        place.description, place.descriptionEn,
    ].filter(Boolean).join(' ');
    return {
        place,
        names,
        code: place.code.toLowerCase(),
        text: normalize(keywords).split(/\s+/).map(compact).join(' '),
    };
}

// 課表的課室編號只定位到所屬樓宇，不推算課室或樓層座標。
export function searchPlaces(query, category = null, directory = bundledDirectory) {
    const normalized = normalize(query);
    const key = compact(normalized);
    const matchesCategory = place => !category || category === 'all' ||
        place.category === category || (category === 'building' && place.isBuilding);
    if (!key) { return directory.places.filter(matchesCategory); }
    if (!directory.searchIndex) { directory.searchIndex = directory.places.map(searchRow); }

    const room = normalized.match(/^([ensw]\d{1,2}[ab]?)[\s/_.–—-]*(?:[a-z]?\d{3,4}[a-z]?)(?:室)?$/);
    const terms = normalized.split(/\s+/).map(compact).filter(Boolean);
    const results = [];
    for (const {place, names, code, text} of directory.searchIndex) {
        if (!matchesCategory(place)) { continue; }
        let score;
        if (room) {
            if (!place.isBuilding || !(code === room[1] || (room[1] === 'e21' && code.startsWith('e21')))) {
                continue;
            }
            score = 0;
        } else if ((place.isBuilding && code === key) || place.parkingCode.toLowerCase() === key) {
            score = 0;
        } else if (names.includes(key)) {
            score = 1;
        } else if (place.isBuilding && code.startsWith(key)) {
            score = 2;
        } else if (names.some(name => name.includes(key))) {
            score = 3;
        } else if (code === key) {
            score = 4;
        } else if (terms.every(term => text.includes(term))) {
            score = 5;
        } else {
            continue;
        }
        results.push({place, score});
    }
    return results.sort((a, b) => a.score - b.score).map(result => result.place);
}
