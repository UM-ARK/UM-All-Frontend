import { missingFaculty, normaliseMajor } from '../../utils/majorCode';

const STATUS = /^(Complete|Incomplete|In Progress)(?:\t|$)/;
const ROWS = /^Rows ([\d,]+)\s*-\s*([\d,]+) of ([\d,]+)$/;
const COURSE = /^([A-Z]{4}\d{4})\s*(.+?)\(([\d.]+)\)$/;
const LISTED_COURSE = /^([A-Z]{4}\d{4})\s+(.+)$/;
const CREDIT_TYPES = ['CM', 'GE', 'RE', 'FE/MI', 'Additional FE', 'Total'];

function invalidCopy() {
    const error = new Error('請在 ISW 點 Print，再全選複製完整的 study plan。');
    error.code = 'INCOMPLETE';
    return error;
}

function readField(lines, label) {
    const prefix = `${label}\t`;
    const value = lines.find(line => line.startsWith(prefix))?.slice(prefix.length).trim();
    return value || null;
}

function readRows(lines, lastHeader, plan, allowMissingFooter = false) {
    const header = lines.indexOf(lastHeader);
    const footerIndex = lines.findIndex(line => ROWS.test(line.trim()));
    if (header < 0) throw invalidCopy();

    const rows = [];
    for (const raw of lines.slice(header + 1, footerIndex < 0 ? undefined : footerIndex)) {
        const line = raw.trim();
        if (!line) continue;
        if (STATUS.test(line) || /^\d+(?:\.\d+)? (?:credit|course)s?\b/.test(line) || /^-\s*\t/.test(line)) {
            const row = rows[rows.length - 1];
            if (!row) throw invalidCopy();
            row.details.push(raw.trimStart());
        } else {
            rows.push({title: line, details: []});
        }
    }

    if (footerIndex < 0 && allowMissingFooter) return rows;

    // SI Web 的行數包括組別、課程和選修空位。
    const [, first, last, total] = lines[footerIndex]?.trim().match(ROWS) ?? [];
    const number = value => Number(value.replace(/,/g, ''));
    if (!first || number(first) !== (rows.length ? 1 : 0) || number(last) !== rows.length || number(total) !== rows.length) {
        plan.partial = true;
    }
    return rows;
}

function units(text = '') {
    const values = {};
    for (const [, value, unit] of text.matchAll(/(\d+(?:\.\d+)?) (credit|course)s?\b/g)) {
        values[`${unit}s`] = Number(value);
    }
    return values;
}

function addGroup(parent, title, properties) {
    if (!parent) throw invalidCopy();
    const children = [];
    parent.push({title, children, ...properties});
    return children;
}

function courseStatus(rawTitle, details) {
    const status = details[0]?.match(STATUS)?.[1];
    if (status === 'Complete' || rawTitle.endsWith('Completed')) return 'Complete';
    return null;
}

function addCourse(courses, code, title, credits, status) {
    const previous = courses[code];
    courses[code] = {
        title: previous?.title ?? title.trim(),
        credits: previous?.credits ?? credits,
        status: previous?.status === 'Complete' ? 'Complete' : status ?? previous?.status ?? null,
    };
}

function readSections(rows, courses) {
    const sections = [];
    let section;
    let base;
    let current;
    let compulsory;

    for (const {title, details} of rows) {
        const name = title.replace(/(?:Completed|In Progress)$/, '').trimEnd();
        const course = name.match(COURSE);
        const [status, , type, count, required, earned, needs] = details.join(' ').split('\t').map(field => field.trim());

        if (name.endsWith(' YEAR') && details.length === 0) {
            section = base = current = compulsory = undefined;
        } else if (type && STATUS.test(status)) {
            section = addGroup(sections, name, {
                status: status === 'In Progress' ? null : status,
                type,
                items: count ? Number(count) : null,
                required: units(required),
                earned: units(earned),
                needs: units(needs),
            });
            base = current = compulsory = undefined;
        } else if (course) {
            if (!current) throw invalidCopy();
            const [, code, courseTitle, credits] = course;
            addCourse(courses, code, courseTitle, Number(credits), courseStatus(title, details));
            const requiredUnits = units(details.join(' '));
            current.push(Object.keys(requiredUnits).length ? {code, required: requiredUnits} : {code});
        } else if (!base) {
            base = current = addGroup(section, name);
        } else if (name.endsWith('(Electives)')) {
            base.push({title: name, required: units(details.join(' '))});
            current = base;
        } else if (name.endsWith('(Compulsory)')) {
            compulsory = current = addGroup(base, name);
        } else {
            const parent = name.includes('students admitted') ? compulsory ?? base : base;
            current = addGroup(parent, name, {required: units(details.join(' '))});
        }
    }

    if (!sections.length || !Object.keys(courses).length) throw invalidCopy();
    return sections;
}

function readOther(rows, courses) {
    const other = [];
    let root;
    let options;
    let option;
    let bucket;

    for (const {title, details} of rows) {
        const name = title.replace(/(?:Completed|In Progress)$/, '').trimEnd();
        const course = name.match(LISTED_COURSE);
        if (course) {
            if (!bucket) throw invalidCopy();
            const [, code, courseTitle] = course;
            addCourse(courses, code, courseTitle, null, courseStatus(title, details));
            bucket.push({code});
            continue;
        }

        const [status, requiredItems, earnedItems] = details[0]?.split('\t').map(field => field.trim()) ?? [];
        if (!STATUS.test(status) || !requiredItems || !earnedItems) throw invalidCopy();
        const properties = {status: status === 'In Progress' ? null : status, requiredItems, earnedItems};
        if (name.startsWith('Complete One')) {
            options = addGroup(root, name, properties);
            option = bucket = options;
        } else if (name.startsWith('(Group')) {
            option = bucket = addGroup(options ?? root, name, properties);
        } else if (/\bStream\b/.test(name) && option) {
            bucket = addGroup(option, name, properties);
        } else {
            root = bucket = addGroup(other, name, properties);
            options = option = undefined;
        }
    }
    return other;
}

function readCredits(lines) {
    const totalHeader = lines.indexOf('Total');
    if (totalHeader < 0) throw invalidCopy();
    // 只取已修／所需學分。在修科目及學分由模擬課表即時提供。
    const summary = lines.slice(totalHeader + 1).join('\n').split('Total Credits in Progress')[0];
    const amounts = [...summary.matchAll(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g)];
    const types = lines.slice(0, totalHeader).includes('DE')
        ? ['CM', 'GE', 'RE', 'DE', 'FE/MI', 'Additional FE', 'Total']
        : CREDIT_TYPES;
    if (amounts.length !== types.length) throw invalidCopy();

    const credits = {};
    types.forEach((type, index) => {
        const [, earned, required] = amounts[index];
        credits[type] = {earned: Number(earned), required: Number(required)};
    });
    return credits;
}

export function parseStudyPlan(text) {
    if (typeof text !== 'string') throw invalidCopy();
    const lines = text.split(/\r\n?|\n/);
    // 可直接從主修表表頭開始複製，部分專業沒有獨立的其他要求表。
    const majorIndex = lines.indexOf('Needs');
    const otherIndex = lines.indexOf('Other Requirements');
    const creditsIndex = lines.indexOf('Credits Requirements');
    const creditStart = creditsIndex < 0 ? lines.length : creditsIndex;
    const majorEnd = otherIndex < 0 ? creditStart : otherIndex;

    const header = lines.slice(0, majorIndex < 0 ? majorEnd : majorIndex);
    const creditLines = lines.slice(creditStart + 1);
    const majorLabel = header.findIndex(line => line.trim() === 'Major');
    const degree = readField(header, 'Major') || (majorLabel >= 0 ? header[majorLabel + 1]?.trim() : '');
    const postgraduate = /^(?:DOCTORAL|MASTER(?:'S)?|PH\.?D\.?)\b/i.test(degree);
    const undergraduate = /^(?:BACHELOR|UNDERGRADUATE)\b/i.test(degree);
    const headerMajor = normaliseMajor(readField(header, 'Major Code'));
    const creditMajor = normaliseMajor(creditLines.find(line => /\tMajor(?:\t|$)/.test(line))?.split('\t')[0]);
    const creditProgramme = creditMajor.replace(/^[A-Z]+-/, '');
    const canRecoverFaculty = missingFaculty(headerMajor) && /^[A-Z]+-/.test(creditMajor) &&
        (creditProgramme === headerMajor || creditProgramme.startsWith(headerMajor + '-'));
    const major = canRecoverFaculty ? creditMajor : headerMajor || creditMajor || null;
    const term = readField(header, 'Current Year/Sem');
    const year = readField(header, 'Registration Status');
    const updated = readField(header, 'Study plan last updated on');
    const rc = header.filter(line => /^RC (Residency|Activities)\t/.test(line)).map(line => {
        const [name, rcYear, status, remarks = ''] = line.split('\t').map(field => field.trim());
        return {name, year: rcYear, status, remarks};
    });

    const courses = {};
    const plan = {major, postgraduate, undergraduate, term, year, updated, rc, years: [], other: [], credits: {}, courses, partial: !major || missingFaculty(major)};
    const majorLines = lines.slice(Math.max(majorIndex, 0), majorEnd);
    // 部分研究生列印頁沒有 Rows，改用必修組別和學分總數判斷是否齊全。
    const noFooter = postgraduate && !majorLines.some(line => ROWS.test(line.trim())) &&
        !lines.some(line => line.trim() === 'Print');
    try {
        plan.years = readSections(readRows(majorLines, 'Needs', plan, noFooter), courses);
    } catch {
        // 缺少表頭或組別時只收錄能識別的課程，不猜測所屬學年。
        plan.partial = true;
        for (const raw of lines.slice(0, majorEnd)) {
            const title = raw.trim();
            const match = title.replace(/(?:Completed|In Progress)$/, '').trimEnd().match(COURSE);
            if (match) addCourse(courses, match[1], match[2], Number(match[3]), courseStatus(title, []));
        }
        const children = Object.keys(courses).map(code => ({code}));
        if (children.length) plan.years.push({title: '已識別課程', children});
    }
    if (otherIndex >= 0) {
        try {
            plan.other = readOther(readRows(lines.slice(otherIndex + 1, creditStart), 'Earned', plan), courses);
        } catch {
            plan.partial = true;
        }
    }
    if (!plan.years.length) plan.partial = true;
    if (!plan.years.length && !plan.other.length) throw invalidCopy();
    try {
        plan.credits = readCredits(creditLines);
        if (noFooter) {
            const total = plan.credits.Total;
            const items = Object.values(courses);
            const sum = list => list.reduce((value, item) => value + item.credits, 0);
            if (!total.required || sum(items) !== total.required ||
                sum(items.filter(item => item.status === 'Complete')) !== total.earned ||
                plan.years.some(group => group.type !== 'CM') ||
                plan.years.reduce((value, group) => value + group.required.courses, 0) !== items.length) {
                plan.partial = true;
            }
        }
    } catch {
        plan.partial = true;
    }
    return plan;
}
