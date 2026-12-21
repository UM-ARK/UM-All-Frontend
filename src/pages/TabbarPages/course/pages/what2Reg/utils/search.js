import lodash from 'lodash';
import * as OpenCC from 'opencc-js';

let converter;
const traditional = text => {
    // 課號和英文搜尋毋須初始化簡繁轉換字典。
    if (!/\p{Script=Han}/u.test(text)) return text;
    converter ??= OpenCC.Converter({ from: 'cn', to: 'tw' });
    return converter(text);
};

const getKeywords = query => {
    const upper = (query || '').toUpperCase();
    return upper ? lodash.uniq([upper, traditional(upper)]) : [];
};

export const getSearchMatchRanges = (value, query, keywords = getKeywords(query)) => {
    const text = String(value || '').toUpperCase();
    const ranges = [];
    keywords.forEach(keyword => {
        let start = text.indexOf(keyword);
        while (start !== -1) {
            ranges.push({ start, end: start + keyword.length });
            start = text.indexOf(keyword, start + 1);
        }
    });

    if (ranges.length < 2) return ranges;
    return lodash.sortBy(ranges, 'start').reduce((merged, range) => {
        const previous = merged[merged.length - 1];
        if (previous && range.start <= previous.end) {
            previous.end = Math.max(previous.end, range.end);
        } else {
            merged.push({ ...range });
        }
        return merged;
    }, []);
};

// 每種欄位保留一則命中片段，省略前後文或其他匹配時顯示省略號。
const getMatchedSearchText = (values, keywords) => {
    let value;
    let match;
    let multiple = false;
    for (const candidate of new Set(values)) {
        if (!candidate) continue;
        const [range] = getSearchMatchRanges(candidate, null, keywords);
        if (!range) continue;
        if (match) {
            multiple = true;
            break;
        }
        value = candidate;
        match = range;
    }
    if (!match) return null;
    const start = Math.max(0, match.start - 16);
    const end = Math.min(value.length, match.end + 24);
    return `${start > 0 ? '…' : ''}${value.slice(start, end)}${end < value.length || multiple ? '…' : ''}`;
};

// 預選與增退選可能共用課號。只有班別資料命中時，仍要回傳增退選摘要。
const titleFields = ['Course Code', 'Course Title', 'Course Title Chi'];
const slotFields = [...titleFields, 'Teacher Information', 'Day', 'Offering Department', 'Offering Unit'];
const searchFields = (rows, keys) => {
    const values = new Set();
    for (const row of rows) {
        for (const key of keys) {
            if (row[key]) values.add(row[key].toUpperCase());
        }
    }
    return [...values];
};

export function createCourseSearchIndex(offerCourseList, sectionsByCourseCode, activeCourseList) {
    const offers = offerCourseList.map(item => ({ item, fields: searchFields([item], titleFields) }));
    const sections = activeCourseList.map(item => ({
        item, fields: searchFields(sectionsByCourseCode[item['Course Code']] || [], slotFields),
    }));
    return { offers, sections, sectionsByCourseCode };
}

/**
 * 根據輸入字串篩選課程
 * - 支援課程代碼、英文課名、中文課名
 * - 支援簡體輸入自動轉繁體比對
 * - 額外合併課表資料再去重
 */
export function buildSearchResults(text, { offers, sections, sectionsByCourseCode }) {
    const keywords = getKeywords(text);
    const matchesSearch = value => keywords.some(keyword => value.includes(keyword));
    const result = new Map();
    for (const candidates of [offers, sections]) {
        for (const { item, fields } of candidates) {
            const code = item['Course Code'];
            if (!result.has(code) && fields.some(matchesSearch)) result.set(code, item);
        }
    }

    return lodash.sortBy([...result.values()], ['Course Code']).map(item => {
        const rows = [item, ...(sectionsByCourseCode[item['Course Code']] || [])];
        return {
            ...item,
            searchMatch: {
                query: text,
                keywords,
                title: getMatchedSearchText(rows.map(row => row['Course Title']), keywords),
                titleChi: getMatchedSearchText(rows.map(row => row['Course Title Chi']), keywords),
                teacher: getMatchedSearchText(rows.map(row => row['Teacher Information']), keywords),
            },
        };
    });
}

// 手動加課與平替只查課程摘要，保留各自原有的搜尋範圍。
export function createTimetableMatcher(inputText) {
    const text = inputText.trim();
    const upper = text.toUpperCase();
    const converted = traditional(text);
    return course => {
        const title = String(course['Course Title Chi'] || '');
        return String(course['Course Code'] || '').toUpperCase().includes(upper) ||
            String(course['Course Title'] || '').toUpperCase().includes(upper) ||
            title.includes(text) || title.includes(converted) ||
            String(course['Teacher Information'] || '').toUpperCase().includes(upper) ||
            String(course['Offering Department'] || '').toUpperCase().includes(upper);
    };
}
