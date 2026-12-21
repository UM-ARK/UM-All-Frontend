import { navigateAfterDismissingModals } from '../../../../navigation/modalNavigation';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { filterBulletins, loadBulletins } from './umBulletins';

export function bulletinTitle(item, language) {
    return (language?.startsWith('en') ? item.titleEn : item.titleZh) || item.titleZh || item.titleEn;
}

export const isBulletinUrl = url => /^https:\/\/e-bulletin\.um\.edu\.mo\/notice\/\d+\/?$/.test(url);

export function openBulletin(navigation, item, source, openDetail) {
    if (!isBulletinUrl(item.url)) {
        return;
    }
    logToFirebase('funcUse', { funcName: 'um_bulletin', source });
    if (openDetail) {
        openDetail('BulletinDetail', { bulletin: item });
        return;
    }
    navigateAfterDismissingModals(navigation, 'BulletinDetail', { bulletin: item });
}

export async function searchBulletins({ query, page, signal }) {
    const items = await loadBulletins({ audience: 'all' });
    if (signal.aborted) {return { items: [], hasMore: false };}
    const matches = filterBulletins(items, query);
    const end = page * 20;
    return { items: matches.slice(end - 20, end), hasMore: matches.length > end };
}
