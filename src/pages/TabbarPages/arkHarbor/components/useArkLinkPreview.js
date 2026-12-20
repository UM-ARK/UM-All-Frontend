import {useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import moment from 'moment';

import {useHarborSession} from '../../../../contexts/HarborSessionContext';
import {useProgrammeLevel} from '../../../../contexts/ProgrammeLevelContext';
import {PROGRAMME_LEVELS} from '../../../../utils/courseProgramme';
import {isClubEventId} from '../../../../utils/eventDiscussionId';
import {harborApi} from '../../../../utils/harbor/harborApi';
import {loadCourseMentionIndex} from '../../../../utils/harbor/harborCourseMentions';
import {fetchHarborQueryCache, readHarborQueryCache} from '../../../../utils/harbor/harborQueryCache';
import {harborShareExcerpt, shareExcerpt, shareTitle} from '../../../../utils/shareText';
import {fetchUmEventMeta} from '../../../../utils/umEventDiscussion';
import {loadSharedNews} from '../../../../utils/umPublicData';
import {getCachedInviteTitle} from '../../../TeamSchedule/utils/teamScheduleDataCache';
import {fetchArkEventDetail} from '../../info/utils/arkEventDetail';
import {loadClubDirectory} from '../../info/utils/clubDirectory';
import {loadBulletins} from '../../info/utils/umBulletins';
import {getArkAppLinkCardContent} from './HarborChatContent';

// 一則舊訊息可能包含很多連結。排隊期間若列表已回收該列，就不再開始請求。
const waiting = [];
let running = 0;
const startNext = () => {
    while (running < 2 && waiting.length) {
        const job = waiting.shift();
        running++;
        job().finally(() => {
            running--;
            startNext();
        });
    }
};

const getTopicPreview = async ({topicId, postNumber = 1, focusWikiSection}, signal) => {
    const findPost = topic => topic?.post_stream?.posts?.find(post => Number(post.post_number) === postNumber);
    let topic = readHarborQueryCache(['topic', topicId]);
    if (!findPost(topic)) {
        // 預覽不打開詳情、不標記已讀，亦不請求樓中樓或使用分享者的身份。
        const path = postNumber === 1 ? '/t/' + topicId : '/t/' + topicId + '/' + postNumber;
        const response = await harborApi.get(path + '.json', {signal});
        topic = response.data;
    }
    if (Number(topic?.id) !== topicId || topic.archetype === 'private_message' || topic.visible === false) {
        return null;
    }
    return {
        title: [topic.title, focusWikiSection].filter(Boolean).join(' · '),
        summary: harborShareExcerpt(topic, findPost(topic), focusWikiSection),
    };
};

const getPreview = async ({type, params}, english, level, signal) => {
    switch (type) {
        case 'harborTopic':
            return getTopicPreview(params, signal);
        case 'course': {
            const code = params.courseCode.toUpperCase();
            const entry = (await loadCourseMentionIndex())?.get(code);
            const row = level === PROGRAMME_LEVELS.postgraduate
                ? entry?.pgAdddrop : entry?.ugAdddrop || entry?.ugPreenroll;
            const name = english ? row?.titleEn || row?.titleChi : row?.titleChi || row?.titleEn;
            return name ? {
                title: code + ' · ' + name,
                summary: [row.offeringUnit, row.offeringDepartment, row.courseType].filter(Boolean).join(' · '),
            } : null;
        }
        case 'club': {
            const club = (await loadClubDirectory()).find(item => String(item.club_num) === params.clubNum);
            return {title: club?.name, summary: club?.intro};
        }
        case 'event': {
            if (!isClubEventId(params.eventId)) {return null;}
            const event = (await fetchArkEventDetail(params.eventId, true)).data?.content;
            const start = event?.startdatetime && moment(event.startdatetime);
            return {
                title: event?.title,
                summary: [start && start.isValid() && start.format('YYYY.MM.DD HH:mm'), event?.location, event?.introduction].filter(Boolean).join(' · '),
            };
        }
        case 'umBulletin': {
            const item = (await loadBulletins()).find(row => String(row.id) === params.bulletinId);
            return {
                title: english ? item?.titleEn || item?.titleZh : item?.titleZh || item?.titleEn,
                summary: [item?.department, item?.date, item?.category].filter(Boolean).join(' · '),
            };
        }
        case 'umEvent':
        case 'umNews': {
            const item = type === 'umNews' ? await loadSharedNews(params.newsId)
                : (await fetchUmEventMeta({arkEventId: params.arkEventId}))?.event;
            const locale = english ? 'en_US' : 'zh_TW';
            const detail = item?.details?.find(row => row.locale === locale && row.title)
                || item?.details?.find(row => row.title);
            return {title: detail?.title, summary: [detail?.venues, detail?.organizedBys, detail?.content].filter(Boolean).join(' · ')};
        }
        default:
            return null;
    }
};

// 滑過的列不預先發請求；聊天列表及對話共用同一個按帳號清除的快取。
export default function useArkLinkPreview(part) {
    const {t, i18n} = useTranslation('harbor');
    const {sessionGeneration, status, user} = useHarborSession();
    const {programmeLevel} = useProgrammeLevel();
    const [loaded, setLoaded] = useState(null);
    const link = part?.appLink;
    const card = link && getArkAppLinkCardContent(link, t);
    const english = (i18n.resolvedLanguage || i18n.language || '').startsWith('en');
    const supplied = part?.title;
    const placeholder = !supplied || /^(?:Harbor|ARK ALL|Wiki|(?:Harbor 帖子|Harbor topic|Wiki 條目|Wiki article|組織|社團|Club|Organisation) #\d+)$/i.test(supplied)
        || supplied === link?.params.courseCode;
    // 組隊邀請不預取，亦不將邀請憑證放入快取鍵。
    const key = link && (status === 'signedIn' || status === 'signedOut') && link.type !== 'team' && (placeholder || !part.summary)
        ? JSON.stringify([sessionGeneration, english, programmeLevel, link.type, link.params]) : null;
    useEffect(() => {
        if (!key) {return;}
        let active = true;
        const job = () => fetchHarborQueryCache(['sharePreview', key], async ({signal}) => {
            const result = await getPreview(link, english, programmeLevel, signal);
            const title = shareTitle(result?.title);
            return {title, summary: shareExcerpt(result?.summary, title)};
        }, {freshMs: 5 * 60 * 1000}).then(result => {
            if (active) {setLoaded({key, result});}
        }).catch(() => {
            // 舊卡片或已下架的內容仍可點擊，詳情頁會提供載入失敗提示。
        });
        const timer = setTimeout(() => {
            waiting.push(job);
            startNext();
        }, 180);
        return () => {
            active = false;
            clearTimeout(timer);
            const index = waiting.indexOf(job);
            if (index >= 0) {waiting.splice(index, 1);}
        };
    }, [english, key, link, programmeLevel]);
    if (!card) {return null;}
    const preview = loaded?.key === key ? loaded.result : null;
    const inviteTitle = link.type === 'team' && status === 'signedIn'
        ? getCachedInviteTitle(link.params.eventId, user?.id) : '';
    return {
        ...card,
        title: (!placeholder && supplied) || preview?.title || inviteTitle || card.title,
        summary: part.summary || preview?.summary,
    };
}
