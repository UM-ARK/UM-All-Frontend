import lodash from 'lodash';
import {normalizeCourseIdentities} from '../../../../utils/courseIdentity';
import { captureImportedTimetable } from './importedTimetable';

/**
 * 修復剪貼簿常見的 UTF-16 位元組序錯亂。
 *
 * ISW／部分瀏覽器複製時會得到 UTF-16LE，若被當成 UTF-16BE 解讀，
 * 「Time」會變成「吀椀洀攀」（每個字元的高位元組才是真正的 ASCII）。
 *
 * @param {string} text 可能含亂碼的原始文字
 * @returns {string} 嘗試修復後的文字；不像亂碼則原樣返回
 */
const fixUtf16EndianMojibake = text => {
    const sampleLen = Math.min(text.length, 60);
    if (sampleLen === 0) {
        return text;
    }

    let swappedAsciiCount = 0;
    for (let i = 0; i < sampleLen; i++) {
        const code = text.charCodeAt(i);
        const hi = code >> 8;
        const lo = code & 0xff;
        // 低位元組為 0、高位元組為可列印 ASCII → 典型位元組序錯亂
        if (lo === 0 && hi >= 0x20 && hi < 0x7f) {
            swappedAsciiCount++;
        }
    }

    // 抽樣超過 40% 才動手，避免誤傷正常中文課表說明
    if (swappedAsciiCount < sampleLen * 0.4) {
        return text;
    }

    let result = '';
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        const hi = code >> 8;
        const lo = code & 0xff;

        if (lo === 0 && hi !== 0) {
            result += String.fromCharCode(hi);
        } else if (hi === 0) {
            result += String.fromCharCode(lo);
        } else {
            // 其餘 BMP 字元一併對調位元組
            result += String.fromCharCode((lo << 8) | hi);
        }
    }
    return result;
};

/**
 * 去掉 UTF-16LE 被當成 Latin-1 時夾雜的空位元組（T\\0i\\0m\\0e）。
 *
 * @param {string} text 原始文字
 * @returns {string} 去掉空位元組後的文字
 */
const stripInterleavedNullBytes = text => {
    if (text.length < 4 || text.indexOf('\0') === -1) {
        return text;
    }

    const sampleLen = Math.min(text.length, 40);
    let nullOnOdd = 0;
    for (let i = 1; i < sampleLen; i += 2) {
        if (text.charCodeAt(i) === 0) {
            nullOnOdd++;
        }
    }

    // 奇數位大量為 \\0 → 視為 UTF-16LE 被逐位元組讀入
    if (nullOnOdd < sampleLen / 4) {
        return text.replace(/\0/g, '');
    }

    let result = '';
    for (let i = 0; i < text.length; i += 2) {
        result += text.charAt(i);
    }
    return result;
};

/**
 * 正規化貼上／剪貼簿課表文字，修復常見編碼亂碼後再交給解析。
 *
 * @param {string} inputText 用戶貼上或剪貼簿讀取的文字
 * @returns {string} 正規化後的文字
 */
export const normalizeImportText = inputText => {
    if (typeof inputText !== 'string' || inputText.length === 0) {
        return typeof inputText === 'string' ? inputText : '';
    }

    let text = fixUtf16EndianMojibake(inputText);
    text = stripInterleavedNullBytes(text);
    return text;
};

/** ISW 週課表標題；其後才是 TimeDay 格子，前面常夾退選說明。 */
const CLASS_TIMETABLE_START = /Class Timetable|課堂時間表/i;

/**
 * 課號 + Section。允許課號與括號之間有空白／換行（週課表儲存格常如此折行）。
 * 例：`CSCI2005(001)`、`GEGA1000 (001)`、`GESB1001/1002/1003(004)`
 */
const COURSE_SECTION_PATTERN =
    /[A-Z]{4}[0-9]{4}(?:\/[0-9]{4})*\s*\([0-9]{3}\)/g;

// SI 週曆的 Lecture 和 Lab 共用班別，例如 CSCI2005-001-LAB-L02 (Lecture)。
const SI_CALENDAR_PATTERN =
    /\b([A-Z]{4}[0-9]{4})-([0-9]{3})(?:-LAB-L[0-9]+)?\s*\((?:Lecture|Lab|Tutorial)\)/g;

/**
 * 有週課表標題時只解析標題之後，避免把上方「withdrawn from the course」的舊課號一併導入。
 * 沒有標題則維持整段掃描，兼容純文字 `COURSECODE(SECTION)` 清單。
 *
 * @param {string} text 已正規化的導入文字
 * @returns {string} 實際拿去匹配課號的文字
 */
const getImportScanText = text => {
    const timetableStart = text.search(CLASS_TIMETABLE_START);
    return timetableStart >= 0 ? text.slice(timetableStart) : text;
};

/**
 * 解析從 UM ISW 複製的課表文字，取出 Course Code 與 Section。
 *
 * 支援：
 * - 純文字清單：`CSCI2005(001)`（分享課表導出）
 * - 舊 ISW 選課清單夾雜說明
 * - Class Timetable 週課表（TimeDay × 星期格子，同一節會出現多次）
 * - SI Timetable Calendar 週曆（含實驗課組別）
 *
 * @param {string} inputText ISW 課表原始文字
 * @returns {Array<{'Course Code': string, Section: string}>|null} 解析結果；無法解析時回傳 null
 */
const parseImportData = inputText => {
    if (typeof inputText !== 'string') {
        return null;
    }

    return parseSections(getImportScanText(normalizeImportText(inputText)));
};

const parseSections = scanText => {
    const matchRes = scanText
        .replace(SI_CALENDAR_PATTERN, '$1($2)')
        .match(COURSE_SECTION_PATTERN);

    if (!matchRes || matchRes.length === 0) {
        return null;
    }

    const parsed = matchRes.map(text => {
        // Section 部份左右括號的 index
        const lbIdx = text.indexOf('(');
        const rbIdx = text.indexOf(')');
        // 對於特殊的 GESB1001/1002/1003，記錄 / 從左到右第一次出現的 index，不存在 / 時返回 -1
        const slashIdx = text.indexOf('/');

        // 定位至 Course Code 後一位的 index
        // 例：GESB1001/1002，courseCodeBound = 8
        // 例：GEGA1000(001)，courseCodeBound = 8
        const courseCodeBound = slashIdx === -1 ? lbIdx : slashIdx;

        return {
            // 正則允許課號與 Section 之間有空白（ISW 實際輸出就有這種形式），
            // 不去掉尾隨空白會得到 'GEGA1000 '，永遠對不上課表資料而被靜默丟棄
            'Course Code': text.substring(0, courseCodeBound).trim(),
            Section: text.substring(lbIdx + 1, rbIdx),
        };
    });

    // 去重放在正規化之後：'GEGA1000(001)' 與 'GEGA1000 (001)' 原文不同但實為同一節
    return lodash.uniqBy(
        parsed,
        item => `${item['Course Code']}-${item.Section}`,
    );
};

export const parseTimetableImport = (inputText, period) => {
    const text = getImportScanText(normalizeImportText(inputText));
    const items = parseSections(text);
    return items ? captureImportedTimetable(items, text, period) : { status: 'invalid' };
};

/**
 * 將選課清單轉成可再導入的純文字。
 *
 * 格式對齊 parseImportData 正則：每行一個 `COURSECODE(SECTION)`，
 * 僅輸出導入所需欄位，方便分享後貼上還原課表。
 *
 * @param {Array<{'Course Code': string, Section: string}>} planList 選課清單
 * @returns {string} 可貼上導入的純文字；無有效項目時回傳空字串
 */
export const buildImportText = planList => {
    if (!Array.isArray(planList) || planList.length === 0) {
        return '';
    }

    const lines = normalizeCourseIdentities(planList).map(
        item => `${item.courseCode}(${item.section})`,
    );

    return lines.join('\n');
};

export default parseImportData;
