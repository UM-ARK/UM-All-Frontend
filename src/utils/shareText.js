const entities = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    hellip: '…', ndash: '–', mdash: '—', ldquo: '“', rdquo: '”',
};

// 摘要只帶可見文字，不將引用、隱藏內容、附件網址或另一條邀請連結帶入分享。
export function shareExcerpt(value, title = '') {
    if (typeof value !== 'string') {return '';}
    const text = value
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(script|style|aside|blockquote|details)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<(\w+)\b[^>]*class=["'][^"']*\bspoiler\b[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<\/?[a-z][^>]*>/gi, ' ')
        .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (raw, key) => {
            if (!key.startsWith('#')) {return entities[key.toLowerCase()] ?? raw;}
            const code = Number(key.slice(1).replace(/^x/i, '0x'));
            return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
        })
        .replace(/(?:https?|one\.umall|upload):\/\/[^\s]+/gi, ' ')
        .replace(/\s+/g, ' ').trim();
    const body = title && text.startsWith(title) ? text.slice(title.length).trim() : text;
    const chars = Array.from(body.slice(0, 256));
    return chars.length > 120 ? chars.slice(0, 119).join('').trimEnd() + '…' : body;
}

export const shareTitle = value => String(value || '').replace(/\s+/g, ' ').trim();

export function harborShareExcerpt(topic, post, section = '') {
    if (!topic || topic.archetype === 'private_message' || topic.visible === false ||
        topic.category?.readRestricted || topic.category?.read_restricted ||
        post?.hidden || post?.deleted_at || post?.post_type === 4) {
        return '';
    }
    const html = post?.cooked || post?.excerpt || '';
    if (section) {
        const headings = [];
        const pattern = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
        for (const match of html.matchAll(pattern)) {
            const level = Number(match[1]);
            while (headings.length && headings[headings.length - 1].level >= level) {headings.pop();}
            const title = shareExcerpt(match[2]);
            const parent = headings[headings.length - 1]?.title;
            if (section === title || section === [parent, title].filter(Boolean).join(' › ')) {
                return shareExcerpt(html.slice(match.index + match[0].length).split(/<h[1-6]\b/i, 1)[0]);
            }
            headings.push({level, title});
        }
        return '';
    }
    return shareExcerpt(html, topic.title);
}
