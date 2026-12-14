import {Platform} from 'react-native';

import lodash from 'lodash';

import {openLink} from '../../../../utils/browser';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import {OFFICIAL_COURSE_SEARCH, WHAT_2_REG} from '../../../../utils/pathMap';

/** 建立課程卡片共用的查詢選項。 */
export function getCourseInfoMenuActions({
    t,
    themeColor,
    secondaryColor,
    includeSection = true,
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
                    id: 'section',
                    title: t('Section / 老師', {ns: 'catalog'}),
                    image: Platform.select({
                        ios: 'list.bullet',
                        android: 'ic_menu_sort_by_size',
                    }),
                    imageColor: secondaryColor,
                    titleColor: secondaryColor,
                },
            ]
            : []),
    ];
}

/** 處理課程卡片共用的查詢選項。 */
export function handleCourseInfoMenuAction({actionId, course, navigation}) {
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
            const URI =
                WHAT_2_REG +
                '/reviews/' +
                encodeURIComponent(courseCode) +
                '/' +
                encodeURIComponent(lodash.deburr(profName || ''));
            logToFirebase('checkCourse', {
                courseCode,
                action: 'what2reg',
                ...(profName ? {teacher_lookup: 1} : {}),
            });
            openLink(URI);
            return true;
        }
        case 'official':
            openLink(OFFICIAL_COURSE_SEARCH + courseCode);
            return true;
        case 'section':
            navigation.navigate('LocalCourse', courseCode);
            return true;
        default:
            return false;
    }
}
