import { Element, Text as DomText } from '@native-html/render';

import { parseChatLink } from '../../../../utils/appLinks';
import { ARK_HARBOR_ABSOLUTE_URL } from '../../../../utils/pathMap';

const container = /^(?:body|article|section|div|p|li)$/;
const boundary = /^(?:br|hr|p|div|ul|ol|h[1-6]|aside|blockquote|pre|harbor-onebox|harbor-image-grid)$/;
const skip = /^(?:aside|blockquote|code|pre|kbd|script|style|svg|table|harbor-onebox)$/;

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
export function addHarborLinkCards(parent) {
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
            addHarborLinkCards(node);
        }
    });
}

export const harborLinkVisitors = { onDocument: addHarborLinkCards };
