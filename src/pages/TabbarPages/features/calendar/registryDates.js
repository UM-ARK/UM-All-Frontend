import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import axios from 'axios';
import moment from 'moment';

import bundled from '../../../../static/UMCalendar/important-dates.json';
import { IMPORTANT_DATES_API } from '../../../../utils/pathMap';
import { getLocalStorage, setLocalStorageSilently } from '../../../../utils/storageKits';
import { normalizeSearchText } from '../../../../utils/featureSearch';
import { addDaysKey } from './nauticalCalendar';

const cacheKey = 'registryImportantDatesV1';
const aliases = {
    '增選／退選科目': '加退選 加退課 增退選 增補選 選課 add drop',
    '退修科目': '退課 withdrawal withdraw',
    '預選科目': '預選課 選課 pre enroll',
    '成績表發出': '出分 放榜 成績 grade results',
    '轉修課程': '轉系 轉專業 轉課程',
    '期末考試': '期考 final exam',
    '學期開始': '開學',
};
const compact = text => normalizeSearchText(text).replace(/[\s／/–-]/g, '');
const bilingual = value => typeof value?.zh === 'string' && typeof value?.en === 'string';
const validDate = value => typeof value === 'string' && moment.parseZone(value, moment.ISO_8601, true).isValid();

function usable(data, current) {
    return data?.schemaVersion === 1 && typeof data.academicYear === 'string'
        && data.academicYear >= current.academicYear && data.updatedAt >= current.updatedAt
        && Array.isArray(data.terms) && data.terms.length > 0
        && data.terms.every(term => bilingual(term) && Array.isArray(term.events)
            && term.events.every(event => bilingual(event?.title) && bilingual(event.raw)
                && (event.kind === 'range' ? validDate(event.start) && validDate(event.end)
                    : ['date', 'deadline'].includes(event.kind) ? validDate(event.date)
                        : ['pending', 'note'].includes(event.kind))));
}

export function useImportantDates() {
    const [data, setData] = useState(bundled);
    const checkedAt = useRef(0);
    useFocusEffect(useCallback(() => {
        if (Date.now() - checkedAt.current < 24 * 60 * 60 * 1000) {
            return;
        }
        let active = true;
        const refresh = async () => {
            const saved = await getLocalStorage(cacheKey);
            const local = usable(saved?.data, bundled) ? saved : { data: bundled };
            if (!active) {
                return;
            }
            setData(local.data);
            if (Date.now() - local.checkedAt < 24 * 60 * 60 * 1000) {
                checkedAt.current = local.checkedAt;
                return;
            }
            const response = await axios.get(IMPORTANT_DATES_API, {
                timeout: 10000,
                headers: local.etag ? { 'If-None-Match': local.etag } : undefined,
                validateStatus: status => status === 200 || status === 304,
            });
            if (!active || (response.status === 200 && !usable(response.data, local.data))) {
                return;
            }
            const record = response.status === 304 ? local : { data: response.data, etag: response.headers?.etag };
            setData(record.data);
            checkedAt.current = Date.now();
            await setLocalStorageSilently(cacheKey, { ...record, checkedAt: checkedAt.current });
        };
        // 背景更新失敗時繼續使用已載入的校曆。
        refresh().catch(() => {});
        return () => { active = false; };
    }, []));
    return data;
}

export const termLabel = (term, isTc) => {
    const label = isTc ? term.zh : term.en;
    return term.yearConflict ? label.replace(/^\d{4}年?\s*/, '') : label;
};

export function titleMatches(title, query) {
    const key = compact(query);
    return !!key && [title.zh, title.en, aliases[title.zh]].some(word => word && compact(word).includes(key));
}

export function groupDates(data, query) {
    const groups = new Map();
    const key = compact(query);
    data.terms.forEach(term => {
        const termText = term.zh + ' ' + term.en + (term.zh.includes('夏季') ? ' 暑期' : '');
        term.events.forEach(event => {
            const { en } = event.title;
            const words = [termText, event.raw.zh, event.raw.en, '重要日期', 'important dates'];
            if (key && !titleMatches(event.title, query) && !words.some(word => word && compact(word).includes(key))) {
                return;
            }
            if (!groups.has(en)) {
                groups.set(en, { title: event.title, cells: new Map() });
            }
            groups.get(en).cells.set(term, event);
        });
    });
    return Array.from(groups.values());
}

// 月曆只標示起訖日，長期申請不佔用假期及考試色帶。
export function withImportantDates(calendar, data) {
    const markers = [];
    data.terms.forEach(term => term.events.forEach(event => {
        const start = event.start || event.date;
        if (!start) {
            return;
        }
        const startDay = start.slice(0, 10);
        const existing = calendar.some(item => item.startKey === startDay && (
            (event.title.zh === '期末考試' && item.kind === 'exam')
            || (event.title.zh === '學期開始' && /first day/i.test(item.summary))
            || (event.title.zh === '成績表發出' && /release of academic/i.test(item.summary))
        ));
        if (existing) {
            return;
        }
        const points = event.end ? [[start, '開始', 'opens'], [event.end, '截止', 'closes']]
            : [[start, event.kind === 'deadline' ? '截止' : '', event.kind === 'deadline' ? 'deadline' : '']];
        points.forEach(([value, zh, en]) => {
            const day = value.slice(0, 10);
            const name = event.title.zh === '增選／退選科目' ? '增退選' : event.title.zh;
            const clock = value.includes('T') ? value.slice(11, 16) : '';
            const heading = {
                zh: termLabel(term, true) + name,
                en: termLabel(term, false) + ' ' + event.title.en,
            };
            const summary_cn = heading.zh + zh;
            const summary = [heading.en, en].filter(Boolean).join(' ');
            markers.push({
                id: [term.en, event.title.en, value, en].join('|'),
                startKey: day, endKey: addDaysKey(day, 1), durationDays: 1,
                role: 'event', kind: 'beacon', mark: 'beacon',
                summary_cn, summary, shortCn: summary_cn, shortEn: summary,
                registry: true,
                clock,
                heading,
                boundary: event.end ? (value === start ? 'start' : 'end') : null,
                period: event.end ? [start, event.end] : null,
            });
        });
    }));
    return [...markers, ...calendar].sort((a, b) => a.startKey.localeCompare(b.startKey));
}
