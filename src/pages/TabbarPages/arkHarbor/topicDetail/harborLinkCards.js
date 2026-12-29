import { Element, Text as DomText } from '@native-html/render';

import { parseChatLink } from '../../../../utils/appLinks';
import { ARK_HARBOR_ABSOLUTE_URL } from '../../../../utils/pathMap';
import { sanitizeArkMapLabel } from '../composer/harborMapBlockUtils';

const container = /^(?:body|article|section|div|p|li)$/;
const boundary = /^(?:br|hr|p|div|ul|ol|h[1-6]|aside|blockquote|pre|harbor-onebox|harbor-image-grid)$/;
const skip = /^(?:aside|blockquote|code|pre|kbd|script|style|svg|table|harbor-onebox)$/;

// 沿用澳大 eMap 快速搜尋的校園邊界，順時針排列 [緯度, 經度]。
const campus = [
    [22.135925, 113.539801], [22.136373, 113.547724],
    [22.120053, 113.546823], [22.123333, 113.540686],
];
const insideCampus = (lat, lng) => campus.every(([y, x], index) => {
    const [nextY, nextX] = campus[(index + 1) % campus.length];
    return (nextX - x) * (lat - y) <= (nextY - y) * (lng - x);
});

// 導航只信任從地圖區塊建立的 DOM 節點，忽略正文中同名的自訂標籤。
const campusLinks = new WeakMap();
export const getCampusLink = node => campusLinks.get(node);

function appendCampusLinks(block) {
    const raw = block.attribs?.['data-ark-map'];
    if (!raw || !/(?:^|\s)ark-map-block(?:\s|$)/.test(block.attribs.class)) {return;}
    let data;
    try {
        data = JSON.parse(raw);
    } catch {
        return;
    }
    if (!Number.isInteger(data?.zoom) || data.zoom < 1 || data.zoom > 21 ||
        !Array.isArray(data.points) || data.points.length > 40) {return;}
    for (const value of data.points) {
        if (!Number.isFinite(value?.lat) || !Number.isFinite(value.lng) ||
            (value.label != null && typeof value.label !== 'string') ||
            !insideCampus(value.lat, value.lng)) {continue;}
        const point = { lat: value.lat, lng: value.lng, label: sanitizeArkMapLabel(value.label) };
        const placeholder = new DomText('\u200b');
        const link = new Element('harbor-campus-link', {}, [placeholder]);
        placeholder.parent = link;
        link.parent = block;
        link.prev = block.children[block.children.length - 1] || null;
        if (link.prev) {link.prev.next = link;}
        block.children.push(link);
        campusLinks.set(link, point);
    }
}

function atLineEdge(node, direction) {
    let sibling = node[direction];
    while (sibling?.type === 'text' && !sibling.data.trim()) {
        sibling = sibling[direction];
    }
    return !sibling || boundary.test(sibling.name);
}

// 只提升獨立成行的純網址或文字連結。保留句子中的超連結、圖片、引文及程式碼。
function asCard(node) {
    const anchor = node.name === 'a';
    if (anchor && node.children.some(child => child.type !== 'text')) {return null;}
    const text = anchor ? node.children.map(child => child.data).join('').trim() : node.data.trim();
    const href = anchor ? node.attribs.href?.trim() : text;
    if (!href || /\s/.test(href) || !/^(?:https?:\/\/|one\.umall:\/\/|\/t\/|\/\/)/i.test(href)) {
        return null;
    }
    const url = ARK_HARBOR_ABSOLUTE_URL(href);
    if (!parseChatLink(url) || !atLineEdge(node, 'prev') || !atLineEdge(node, 'next')) {
        return null;
    }
    const title = text === href || text === url || /^(https?:\/\/|one\.umall:\/\/)/i.test(text) ? '' : text;
    const placeholder = new DomText('\u200b');
    const card = new Element('harbor-onebox', { url, title }, [placeholder]);
    placeholder.parent = card;
    return card;
}

// 沿用 RenderHTML 已解析的 DOM，不為每則回覆再解析一遍 HTML。
export function addHarborLinkCards(parent, showCampusLinks = false) {
    if (!parent.children?.length || skip.test(parent.name) ||
        parent.attribs?.hidden != null || /\b(?:spoiler|spoiled|hidden|meta)\b/.test(parent.attribs?.class)) {
        return;
    }
    const supportsCards = parent.type === 'root' || container.test(parent.name);
    parent.children.forEach((node, index) => {
        if (supportsCards && (node.name === 'a' || node.type === 'text')) {
            const card = asCard(node);
            if (!card) {return;}
            card.parent = parent;
            card.prev = node.prev;
            card.next = node.next;
            if (card.prev) {card.prev.next = card;}
            if (card.next) {card.next.prev = card;}
            parent.children[index] = card;
        } else {
            addHarborLinkCards(node, showCampusLinks);
        }
    });
    if (showCampusLinks === true && parent.name === 'div') {
        appendCampusLinks(parent);
    }
}

export const harborLinkVisitors = { onDocument: addHarborLinkCards };
export const harborCampusLinkVisitors = { onDocument: dom => addHarborLinkCards(dom, true) };
