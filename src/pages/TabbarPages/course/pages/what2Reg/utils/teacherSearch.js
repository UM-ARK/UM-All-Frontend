import { openLink } from '../../../../../../utils/browser';
import { getUmWebSearchUrl } from '../../../../../../utils/featureSearch';
import { logToFirebase } from '../../../../../../utils/firebaseAnalytics';

// 不同課程目錄分別用斜線或分號列出合授教師。
export const getTeacherNames = slots => [...new Set(
    slots.flatMap(row => (row['Teacher Information'] || '').replace(/\bN\/A\b/gi, '').split(/[/;／；]/))
        .map(name => name.trim())
        .filter(Boolean),
)];

export const canSearchTeacher = name =>
    Boolean(name) && !/^(?:TBA|TBC|TBD)(?:$|[\s_(-])/i.test(name);

export const openTeacherSearch = name => {
    const query = name.replace(/\s*\([A-Z0-9]+\)$/, '').trim();
    logToFirebase('funcUse', {
        funcName: 'searchBar_web',
        source: 'local_course',
    });
    openLink({ URL: getUmWebSearchUrl(query), mode: 'fullScreen' });
};
