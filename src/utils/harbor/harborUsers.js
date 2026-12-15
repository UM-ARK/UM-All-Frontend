export function isHarborSystemUsername(username) {
    return String(username || '').trim().toLowerCase() === 'system';
}
