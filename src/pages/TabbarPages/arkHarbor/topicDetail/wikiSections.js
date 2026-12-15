export function headingText(node) {
    if (node.type === 'text') {
        return node.data;
    }
    if (node.tagName === 'br') {
        return ' ';
    }
    return node.children?.map(headingText).join('') || '';
}

export function sectionAt(sections, line) {
    let start = 0;
    let end = sections.length;
    while (start < end) {
        const middle = Math.floor((start + end) / 2);
        if (sections[middle].y <= line) {
            start = middle + 1;
        } else {
            end = middle;
        }
    }
    return start - 1;
}

export function sectionPath(sections, index) {
    const section = sections[index];
    if (!section) {
        return '';
    }
    for (let i = index - 1; i >= 0; i -= 1) {
        if (sections[i].level < section.level) {
            return sections[i].title + ' › ' + section.title;
        }
    }
    return section.title;
}

export function railIndex(y, step, count) {
    return Math.max(0, Math.min(count - 1, Math.floor(y / step)));
}

// 密集目錄稍停後，以停下的一項為中心逐項移動。
export const FINE_STEP = 18;

export function fineRailIndex(y, anchor, count) {
    const delta = Math.round((y - anchor.y) / FINE_STEP);
    return Math.max(0, Math.min(count - 1, anchor.index + delta));
}
