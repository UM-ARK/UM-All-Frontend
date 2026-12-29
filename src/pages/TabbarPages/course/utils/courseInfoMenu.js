import {Platform} from 'react-native';

import lodash from 'lodash';

import {openLink} from '../../../../utils/browser';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import {getOfficialCourseSearchUrl, WHAT_2_REG} from '../../../../utils/pathMap';
import {PROGRAMME_LEVELS} from '../../../../utils/courseProgramme';
import {normalizeLocalCourseParams} from '../context/LocalCourseInspectorContext';

/** 手機與外部課程連結共用課程面板，網頁優先使用懸浮窗。 */
export function openLocalCourse({navigation, params, inspector}) {
    const nextParams = normalizeLocalCourseParams(params);
    if (Platform.OS === 'web' && typeof inspector?.open === 'function') {
        inspector.open(nextParams);
        return true;
    }
    if (Platform.OS === 'web' && nextParams.referenceOnly && navigation.push) {
        navigation.push('LocalCourse', nextParams);
        return true;
    }
    navigation.navigate(Platform.OS === 'web' ? 'LocalCourse' : 'LocalCourseSheet', nextParams);
    return true;
}

export function openAliasReviews(code) {
    logToFirebase('funcUse', {funcName: 'course_alias_reviews'});
    openLink(`${WHAT_2_REG}/course/${encodeURIComponent(code)}`);
}

export function getOfferingHistoryAction(t, secondaryColor) {
    return {
        id: 'offering-history',
        title: t('歷年開課紀錄', {ns: 'studyPlan'}),
        image: Platform.select({
            ios: 'clock.arrow.circlepath',
            android: 'ic_menu_recent_history',
        }),
        imageColor: secondaryColor,
        titleColor: secondaryColor,
    };
}

/** 建立課程卡片共用的查詢選項。 */
export function getCourseInfoMenuActions({
    t,
    themeColor,
    secondaryColor,
    includeSection = true,
    includeOfferingHistory = false,
    previousSemester = false,
}) {
    return [
        {
            id: 'harbor-discuss',
            title: t('討論', {ns: 'catalog'}),
            image: Platform.select({
                ios: 'bubble.left.and.bubble.right',
                android: 'ic_btn_speak_now',
            }),
            imageColor: secondaryColor,
            titleColor: secondaryColor,
        },
        {
            id: 'what2reg',
            title: t('選咩課', {ns: 'catalog'}),
            image: Platform.select({
                ios: 'star',
                android: 'btn_star_big_on',
            }),
            imageColor: secondaryColor,
            titleColor: secondaryColor,
        },
        {
            id: 'official',
            title: t('官方', {ns: 'catalog'}),
            image: Platform.select({
                ios: 'graduationcap',
                android: 'ic_menu_info_details',
            }),
            imageColor: secondaryColor,
            titleColor: secondaryColor,
        },
        ...(includeSection
            ? [
                {
                    id: previousSemester ? 'previous-section' : 'section',
                    title: t(previousSemester ? 'Section / 老師（Sem {{sem}}）' : 'Section / 老師', {ns: 'catalog', sem: previousSemester}),
                    image: Platform.select({
                        ios: 'list.bullet',
                        android: 'ic_menu_sort_by_size',
                    }),
                    imageColor: secondaryColor,
                    titleColor: secondaryColor,
                },
            ]
            : []),
        ...(includeOfferingHistory ? [getOfferingHistoryAction(t, secondaryColor)] : []),
    ];
}

/** 處理課程卡片共用的查詢選項。 */
export function handleCourseInfoMenuAction({
    actionId,
    entrySource,
    programmeLevel,
    activeCoursePeriod,
    previousCoursePeriod,
    sectionsByCourseCode,
    course,
    navigation,
    inspector,
}) {
    const courseCode = course['Course Code'];
    const profName = course['Teacher Information'];

    switch (actionId) {
        case 'harbor-discuss':
            logToFirebase('checkCourse', {
                courseCode,
                action: 'harbor-discuss',
            });
            navigation.navigate('HarborSearch', {query: courseCode});
            return true;
        case 'what2reg': {
            const URI = profName
                ? `${WHAT_2_REG}/reviews/${encodeURIComponent(courseCode)}/${encodeURIComponent(lodash.deburr(profName))}`
                : `${WHAT_2_REG}/course/${encodeURIComponent(courseCode)}`;
            logToFirebase('checkCourse', {
                courseCode,
                action: 'what2reg',
                ...(profName ? {teacher_lookup: 1} : {}),
            });
            openLink(URI);
            return true;
        }
        case 'official':
            logToFirebase('funcUse', {funcName: 'official_course_search'});
            openLink(getOfficialCourseSearchUrl(courseCode, programmeLevel === PROGRAMME_LEVELS.postgraduate));
            return true;
        case 'previous-section':
            if (!previousCoursePeriod?.isHistorical) return false;
            return openLocalCourse({
                navigation,
                inspector,
                params: {
                    courseCode,
                    programmeLevel,
                    historicalPeriod: previousCoursePeriod,
                    referenceOnly: true,
                },
            });
        case 'offering-history':
        case 'section': {
            // 面板會列出所選學期的全部班別，包括平替篩選後隱藏的班別。
            const slots = sectionsByCourseCode?.[courseCode];
            return openLocalCourse({
                navigation,
                inspector,
                params: {
                    courseCode,
                    ...(actionId === 'offering-history' ? {initialView: 'history'} : {}),
                    ...(slots?.length ? {sectionCount: new Set(slots.map(slot => slot.Section)).size} : {}),
                    ...(entrySource && {entrySource}),
                    ...(programmeLevel ? {programmeLevel} : {}),
                    ...(activeCoursePeriod?.isHistorical
                        ? {historicalPeriod: activeCoursePeriod}
                        : {}),
                },
            });
        }
        default:
            return false;
    }
}
