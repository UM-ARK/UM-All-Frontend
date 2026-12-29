import {Platform} from 'react-native';

let buildingCodes;

function hasBuilding(code) {
    if (!buildingCodes) {
        const {PLACES} = require('../pages/Features/campusMap/places');
        buildingCodes = new Set(PLACES.filter(place => place.isBuilding && place.code).map(place => place.code));
    }
    return buildingCodes.has(code);
}

function extractCodes(value) {
    if (Platform.OS === 'web' || !value) return [];
    const text = String(value).normalize('NFKC').toUpperCase()
        .replace(/(?:HTTPS?:\/\/|WWW\.)[^\s,，。、；)]+|\S+@\S+/g, '')
        .replace(/\bE21A\s*[/&]\s*B\b/g, 'E21A E21B');
    const matches = text.matchAll(/(?:^|[^A-Z0-9_])([ENSW]\d{1,2}[AB]?)(?![A-Z0-9_])/g);
    return [...new Set(Array.from(matches, match => match[1]))];
}

export function getClassroomBuildings(slots) {
    const codes = extractCodes(slots.map(slot => slot.Classroom).join(' '));
    // 課表常只列 E21，讓同學自行揀座別。
    const options = codes.flatMap(code => code === 'E21' ? ['E21A', 'E21B'] : [code]);
    return [...new Set(options.filter(hasBuilding))];
}

export function getVenueBuilding(value) {
    // 「E3–7」等範圍沒有唯一目的地；課室「E11-1026」則可直接開樓宇。
    if (/\b[ENSW]\d{1,2}\s*[-–—~至]\s*\d{1,2}\b/i.test(String(value))) return null;
    const codes = extractCodes(value);
    return codes.length === 1 && hasBuilding(codes[0]) ? codes[0] : null;
}
