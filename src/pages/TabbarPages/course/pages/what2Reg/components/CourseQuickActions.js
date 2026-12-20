import React from 'react';
import { Platform, View } from 'react-native';
import { scale } from 'react-native-size-matters';
import { t } from 'i18next';

import IconMotion from '../../../../../../components/IconMotion';
import ScalePressable from '../../../../../../components/ScalePressable';
import Text from '../../../../../../components/AppText';
import { useTheme, uiStyle } from '../../../../../../components/ThemeContext';
import { SkeletonBone } from '../../../../../../components/Skeleton';
import { trigger } from '../../../../../../utils/trigger';
import { logToFirebase } from '../../../../../../utils/firebaseAnalytics';
import { openLink } from '../../../../../../utils/browser';
import { getOfficialCourseSearchUrl } from '../../../../../../utils/pathMap';
import { PROGRAMME_LEVELS } from '../../../../../../utils/courseProgramme';
import { navigateToCourseTab } from '../../../../../../utils/courseNavigation';
import PhosphorFeatureIcon from '../../../../info/home/search/components/PhosphorFeatureIcon';
import { handleCourseInfoMenuAction } from '../../../utils/courseInfoMenu';
import { canSearchTeacher, getTeacherNames } from '../utils/teacherSearch';

const actions = [
    { id: 'what2reg', label: '選咩課', icon: 'star' },
    { id: 'official', label: '官方', icon: 'graduation-cap' },
    { id: 'harbor-discuss', label: '討論', icon: 'messages-square' },
    { id: 'coursesim', label: '模擬課表', icon: 'calendar' },
];

export default function CourseQuickActions({ courseCode, programmeLevel, preenroll, navigation, afterClose, entrySource, referenceOnly, timetableSlot, skeleton = false }) {
    const { theme } = useTheme();
    const run = actionId => {
        if (actionId === 'official' && entrySource === 'course_search') {
            // 搵課的官方入口沿用 checkCourse，其他頁面的共用入口記錄 funcUse。
            logToFirebase('checkCourse', { courseCode, action: 'official' });
            openLink(getOfficialCourseSearchUrl(courseCode, programmeLevel === PROGRAMME_LEVELS.postgraduate));
        } else if (actionId === 'coursesim') {
            logToFirebase('checkCourse', { courseCode, action: 'coursesim' });
            navigateToCourseTab(navigation, { segment: 'timetable', entrySource, courseCode });
        } else {
            const teachers = timetableSlot ? getTeacherNames([timetableSlot]).filter(canSearchTeacher) : [];
            const course = { 'Course Code': courseCode };
            if (teachers.length === 1) course['Teacher Information'] = teachers[0];
            handleCourseInfoMenuAction({ actionId, navigation, programmeLevel, course });
        }
    };

    return (
        <View style={{ flexDirection: 'row', gap: scale(6), marginTop: scale(12) }}>
            {actions.map(({ id, icon, label }, index) => {
                if (((preenroll || referenceOnly || timetableSlot) && id === 'coursesim') || (Platform.OS === 'web' && id === 'harbor-discuss')) {
                    return null;
                }
                if (skeleton) {
                    return (
                        <View key={id} style={{ flex: 1, alignItems: 'center', gap: scale(6), paddingVertical: scale(11), borderRadius: scale(14), backgroundColor: theme.white }}>
                            <SkeletonBone width={scale(20)} height={scale(20)} />
                            <SkeletonBone muted width="52%" height={scale(10)} />
                        </View>
                    );
                }
                return (
                    <ScalePressable
                        key={id}
                        accessibilityRole="button"
                        accessibilityLabel={t(id === 'coursesim' ? '模擬課表預覽' : label, { ns: 'catalog' })}
                        onPress={() => {
                            trigger();
                            if (afterClose) afterClose(() => run(id));
                            else run(id);
                        }}
                        style={{
                            flex: 1,
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: scale(4),
                            paddingVertical: scale(9),
                            borderRadius: scale(14),
                            backgroundColor: theme.white,
                        }}>
                        <IconMotion delay={index * 40}>
                            <PhosphorFeatureIcon name={icon} color={theme.themeColor} size={scale(23)} />
                        </IconMotion>
                        <Text
                            style={{ ...uiStyle.defaultText, fontSize: scale(11), color: theme.themeColor, fontWeight: '600', textAlign: 'center' }}
                            adjustsFontSizeToFit
                            numberOfLines={2}>
                            {t(label, { ns: 'catalog' })}
                        </Text>
                    </ScalePressable>
                );
            })}
        </View>
    );
}
