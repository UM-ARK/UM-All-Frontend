// Metro 啟動腳本和 App 共用相同的局域網地址範圍。
function isLanAddress(value) {
    if (typeof value !== 'string' || !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) {
        return false;
    }
    const parts = value.split('.').map(Number);
    if (parts.join('.') !== value || parts.some(part => part > 255)) {
        return false;
    }
    const [a, b] = parts;
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

module.exports = {isLanAddress};
