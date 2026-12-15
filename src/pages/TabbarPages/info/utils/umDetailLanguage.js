/**
 * 澳大新聞／活動詳情頁的內容語言索引：0 繁中、1 英文、2 葡文。
 * 預設跟隨介面語言（tc → 繁中、en → 英文），葡文介面預留支援。
 * 對應語言沒有內容時，依序退回其他可用語言。
 */
const getPreferredDetailLanguageIndex = language => {
    const normalized = String(language || '').toLowerCase();
    if (normalized.startsWith('en')) {
        return 1;
    }
    if (normalized.startsWith('pt')) {
        return 2;
    }
    return 0;
};

export const pickDefaultDetailLanguageIndex = (language, availableLanguages = []) => {
    const preferred = getPreferredDetailLanguageIndex(language);
    const availability = Array.isArray(availableLanguages) ? availableLanguages : [];
    if (availability[preferred]) {
        return preferred;
    }
    const fallback = availability.findIndex(Boolean);
    return fallback >= 0 ? fallback : preferred;
};
