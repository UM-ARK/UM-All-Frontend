// 只接受校方資料標明的原文，不以海報、報名網址或正文首個連結代替。
export function getUmOriginalUrl(item, language) {
    const locale = { cn: 'zh_TW', en: 'en_US', pt: 'pt_PT' }[language];
    const detail = item.details?.find(row => row.locale === locale);
    for (const source of [detail, item.common, item]) {
        for (const value of [source?.originalUrl, source?.permalink, source?.sourceUrl]) {
            if (typeof value !== 'string' || !value.trim()) {continue;}
            try {
                const url = new URL(value);
                if (/^https?:$/.test(url.protocol) && /(^|\.)um\.edu\.mo$/i.test(url.hostname)
                    && !url.username && !url.password && url.pathname !== '/') {
                    return url.href;
                }
            } catch {
                continue;
            }
        }
    }
    return undefined;
}
