import React, { memo } from 'react';
import { ScrollView, View } from 'react-native';

import { scale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme } from '../../../../components/ThemeContext';
import { PROGRAMME_LEVELS } from '../../../../utils/courseProgramme';
import { trigger } from '../../../../utils/trigger';
import { splitCourseCode } from '../../course/pages/what2Reg/utils/courseCode';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import styles from './styles';

const buildCourseSubtitle = (course, language) => {
    const isEnglish = language === 'en';
    const primaryTitle = isEnglish
        ? course.titleEn || course.titleChi
        : course.titleChi || course.titleEn;
    const offeringLabel = [course.offeringUnit, course.offeringDepartment]
        .filter(Boolean)
        .join(' - ');
    const teacherLabel =
        Array.isArray(course.sectionTeachers) &&
        course.sectionTeachers.length > 0
            ? course.sectionTeachers.join('／')
            : '';

    const parts = [];
    if (primaryTitle) {
        parts.push(primaryTitle);
    }
    if (teacherLabel) {
        parts.push(teacherLabel);
    } else if (offeringLabel) {
        parts.push(offeringLabel);
    }
    return parts.join(' · ');
};

const HarborCourseMentionCard = memo(
    ({ course, cardStyle, onPressCourse }) => {
        const { theme } = useTheme();
        const { t, i18n } = useTranslation('harbor');
        const {
            accentForeground,
            black,
            isLight,
            secondThemeColor,
            successForeground,
            themeColor,
            tonal,
            viewShadow,
            white,
        } = theme;

        const { prefix, suffix } = splitCourseCode(course.courseCode);
        const subtitle = buildCourseSubtitle(course, i18n.language);
        const isPG = course.programmeLevel === PROGRAMME_LEVELS.postgraduate;
        const isPreEnroll = course.source === 'preenroll';

        return (
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={
                    subtitle
                        ? `${course.courseCode} ${subtitle}`
                        : course.courseCode
                }
                onPress={() => {
                    trigger();
                    onPressCourse?.(course);
                }}
                style={[
                    styles.courseMentionCard,
                    {
                        backgroundColor: isLight ? white : tonal.primary15,
                    },
                    viewShadow,
                    cardStyle,
                ]}>
                <View
                    style={[
                        styles.courseMentionIconBox,
                        { backgroundColor: tonal.primary15 },
                    ]}>
                    <PhosphorFeatureIcon
                        name="book-open"
                        size={scale(18)}
                        color={themeColor}
                        weight="duotone"
                    />
                </View>

                <View style={styles.courseMentionBody}>
                    <View style={styles.courseMentionTopRow}>
                        <Text
                            numberOfLines={1}
                            style={[
                                styles.courseMentionCodePrefix,
                                { color: black.main },
                            ]}>
                            {prefix ? (
                                <>
                                    {prefix}{' '}
                                    <Text
                                        style={[
                                            styles.courseMentionCodeSuffix,
                                            { color: themeColor },
                                        ]}>
                                        {suffix}
                                    </Text>
                                </>
                            ) : (
                                course.courseCode
                            )}
                        </Text>

                        {course.mentionedSection ? (
                            <View
                                style={[
                                    styles.courseMentionBadge,
                                    { backgroundColor: tonal.primary15 },
                                ]}>
                                <Text
                                    numberOfLines={1}
                                    style={[
                                        styles.courseMentionBadgeText,
                                        { color: themeColor },
                                    ]}>
                                    {course.mentionedSection}
                                </Text>
                            </View>
                        ) : null}

                        {isPG ? (
                            <View
                                style={[
                                    styles.courseMentionBadge,
                                    { backgroundColor: tonal.primary15 },
                                ]}>
                                <Text
                                    numberOfLines={1}
                                    style={[
                                        styles.courseMentionBadgeText,
                                        { color: accentForeground },
                                    ]}>
                                    PG
                                </Text>
                            </View>
                        ) : null}

                        {isPreEnroll ? (
                            <View
                                style={[
                                    styles.courseMentionBadge,
                                    { backgroundColor: tonal.secondary15 },
                                ]}>
                                <Text
                                    numberOfLines={1}
                                    style={[
                                        styles.courseMentionBadgeText,
                                        { color: secondThemeColor },
                                    ]}>
                                    PreEnroll
                                </Text>
                            </View>
                        ) : null}

                        {course.isInTimetable ? (
                            <View
                                style={[
                                    styles.courseMentionBadge,
                                    { backgroundColor: tonal.success15 },
                                ]}>
                                <Text
                                    numberOfLines={1}
                                    style={[
                                        styles.courseMentionBadgeText,
                                        { color: successForeground },
                                    ]}>
                                    {t('已在課表')}
                                </Text>
                            </View>
                        ) : null}
                    </View>

                    {subtitle ? (
                        <Text
                            numberOfLines={1}
                            style={[
                                styles.courseMentionSubtitle,
                                { color: black.third },
                            ]}>
                            {subtitle}
                        </Text>
                    ) : null}
                </View>

                <PhosphorFeatureIcon
                    name="caret-right"
                    size={scale(16)}
                    color={black.third}
                    weight="regular"
                />
            </ScalePressable>
        );
    },
);

const HarborPostCourseCards = memo(({ courses, contentWidth, onPressCourse }) => {
    if (!Array.isArray(courses) || courses.length === 0) {
        return null;
    }

    if (courses.length === 1) {
        return (
            <View style={styles.courseMentionSingleWrap}>
                <HarborCourseMentionCard
                    course={courses[0]}
                    onPressCourse={onPressCourse}
                />
            </View>
        );
    }

    // 多門課程採水平橫滑並露出下一張卡一角，節省 1 樓垂直高度
    const carouselCardWidth = Math.min(
        Math.max(Math.round((contentWidth || scale(320)) * 0.82), scale(236)),
        scale(300),
    );

    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.courseMentionCarousel}
            contentContainerStyle={styles.courseMentionCarouselContent}>
            {courses.map((course, index) => (
                <HarborCourseMentionCard
                    key={`${course.courseCode}-${course.programmeLevel}-${course.source}`}
                    course={course}
                    onPressCourse={onPressCourse}
                    cardStyle={[
                        { width: carouselCardWidth },
                        index < courses.length - 1
                            ? styles.courseMentionCarouselCardGap
                            : null,
                    ]}
                />
            ))}
        </ScrollView>
    );
});

export default HarborPostCourseCards;
