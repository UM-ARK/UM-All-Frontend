import { missingFaculty, normaliseMajor } from '../../../utils/majorCode';

const yearPattern = /^(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH) YEAR$/;

const markMajor = (line, major, year, tentative, excluded) => {
    const rule = line.match(/^(\s*-\s*([A-Z]+)\s*-\s*)(.+)$/i);
    if (!rule || (!tentative && !major.startsWith(rule[2].toUpperCase() + '-'))) return [line];

    const programme = tentative ? major : major.slice(rule[2].length + 1);
    const entries = rule[3].split(/(\s*\/\s*)/);
    // 年級可獨立列於代碼之後，亦可逐個方向指定（如 IIR20-CHM20-THIRD YEAR）。
    const years = entries.map(normaliseMajor).filter(entry => yearPattern.test(entry));
    if (year && years.length && !years.includes(year)) return [line];
    return [rule[1], ...entries.map(entry => {
        const parts = normaliseMajor(entry).split('-');
        const last = parts[parts.length - 1];
        if (yearPattern.test(last)) {
            if (year && last !== year) return entry;
            parts.pop();
        }
        const code = parts.join('-');
        if (!code || (programme !== code && !programme.startsWith(code + '-'))) return entry;
        const suffix = entry.match(/\s*-\s*[A-Z]+ YEAR\s*$/i)?.[0] || '';
        // 缺少年級時只高亮專業，保留年級限制原文。
        const highlightOnly = !year && (years.length > 0 || !!suffix);
        return { code: entry.slice(0, entry.length - suffix.length), suffix, excluded, highlightOnly };
    })];
};

export const getSectionClassFor = (slots, plan) => {
    const details = slots.map(slot =>
        String(slot['"Class For / Class Not For" Information'] || '').replace(/<br\s*\/?>(\r?\n)?/gi, '\n').trim(),
    ).filter(Boolean);
    const text = [...new Set(details)].join('\n');
    const major = normaliseMajor(plan?.major);
    const year = String(plan?.year || '').toUpperCase().trim();
    const tentative = missingFaculty(major);
    let excluded;
    const fragments = text.split(/(\n)/).flatMap(line => {
        const heading = line.match(/^\s*class\s+(not\s+)?for\s*:/i);
        if (heading) excluded = Boolean(heading[1]);
        if (!major || heading || excluded === undefined) return [line];
        return markMajor(line, major, year, tentative, excluded);
    });
    const blocked = fragments.some(part => part.excluded && !part.highlightOnly);
    const matches = fragments.some(part => part.code && !part.excluded && !part.highlightOnly);
    return { text, fragments, matches, blocked, tentative };
};
