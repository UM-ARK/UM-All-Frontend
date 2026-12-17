import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MenuView } from '@react-native-menu/menu';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';
import { CaretDown } from 'phosphor-react-native/src/icons/CaretDown';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { Check } from 'phosphor-react-native/src/icons/Check';

import Text from '../../../../../components/AppText';
import ScalePressable from '../../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { trigger } from '../../../../../utils/trigger';

import { PROGRAMME_LEVELS } from '../../../../../utils/courseProgramme';
import { useCoursePlan } from '../../context/CoursePlanContext';
import { useLocalCourseInspector } from '../../context/LocalCourseInspectorContext';
import { getCourseInfoMenuActions, handleCourseInfoMenuAction } from '../../utils/courseInfoMenu';
import usePreviousSections, { hasSections } from './usePreviousSections';

const TITLE_KEYS = {
    '已識別課程': '已識別課程',
    'FIRST YEAR': '第一學年',
    'SECOND YEAR': '第二學年',
    'THIRD YEAR': '第三學年',
    'FOURTH YEAR': '第四學年',
    'FIFTH YEAR': '第五學年',
    'FIRST YEAR - FOURTH YEAR': '第一至第四學年',
    'RC Residency': '書院住宿',
    'RC Activities': '書院活動',
};

const STATUS_KEYS = {
    Complete: '已完成',
    Incomplete: '未完成',
    Fulfilled: '已達標',
    'Not Fulfilled': '未達標',
};

function getRequirementDetails(node, t) {
    const details = [];
    const credits = node.required?.credits;
    const courses = node.required?.courses;
    if (credits != null) {
        const earned = node.earned?.credits;
        details.push(earned == null
            ? t('{{countValue}} 學分', { countValue: credits })
            : t('{{earned}} / {{required}} 學分', { earned, required: credits }));
    }
    if (courses != null) {
        const earned = node.earned?.courses;
        details.push(earned == null
            ? t('{{countValue}} 門課', { countValue: courses })
            : t('{{earned}} / {{required}} 門課', { earned, required: courses }));
    }
    if (node.requiredItems && node.requiredItems !== '--') {
        const required = String(node.requiredItems).replace(/\s+items?$/i, '');
        const earned = String(node.earnedItems ?? '').replace(/\s+items?$/i, '');
        if (/^\d+$/.test(required)) {
            details.push(/^\d+$/.test(earned)
                ? t('{{earned}} / {{required}} 項', { earned, required })
                : t('{{countValue}} 項', { countValue: required }));
        } else if (required === 'All') {
            details.push(t('須完成所有項目'));
        } else {
            details.push(node.requiredItems);
        }
    }
    if (node.year && node.year !== '--') {
        details.push(TITLE_KEYS[node.year] ? t(TITLE_KEYS[node.year]) : node.year);
    }
    if (node.remarks && node.remarks !== '--') {
        details.push(node.remarks);
    }
    return details.join(' · ');
}

export default function StudyPlanTree({
    plan, selectedCodes, onToggle, currentCodes, busy,
}) {
    const { theme } = useTheme();
    const { t } = useTranslation('studyPlan');
    const [expanded, setExpanded] = useState({});

    const navigation = useNavigation();
    const inspector = useLocalCourseInspector();
    const {
        programmeLevel, courseMode, sectionsByCourseCode, activeCoursePeriod,
        previousCoursePeriod, catalogReady, historicalCatalogStatus, planCredits,
    } = useCoursePlan();
    const canLookUpSections = catalogReady && historicalCatalogStatus !== 'loading' &&
        (programmeLevel === PROGRAMME_LEVELS.postgraduate || courseMode === 'ad');
    const previous = usePreviousSections(
        plan.courses, sectionsByCourseCode, programmeLevel, canLookUpSections ? previousCoursePeriod : null,
    );
    const menuActions = (includeSection, previousSemester = false) => getCourseInfoMenuActions({
        t, secondaryColor: theme.black.third, includeSection, previousSemester,
    });
    const basicActions = menuActions(false);
    const sectionActions = menuActions(true);
    const previousActions = menuActions(true, true);
    const unavailableActions = previous.failed || previous.loading ? [
        ...basicActions,
        {
            id: 'previous-status',
            title: previous.failed ? t('上學期資料載入失敗，點按重試') : t('正在查詢上學期班別…'),
            attributes: { disabled: previous.loading },
        },
    ] : basicActions;

    const muted = { color: theme.black.third };
    const foreground = { color: theme.black.second };
    const divider = { borderColor: theme.featuresScreen.divider };

    const renderBadge = (label, tone = 'primary') => {
        const color = tone === 'neutral' ? theme.black.third : tone === 'success' ? theme.successForeground : theme.accentForeground;
        const dot = tone === 'neutral' ? theme.featureIconTones.orange.foreground
            : tone === 'success' ? theme.featureIconTones.green.foreground : theme.themeColor;
        return (
            <View key={label} style={styles.badge}>
                <View style={[styles.dot, { backgroundColor: dot }]} />
                <Text style={[uiStyle.defaultText, styles.metaText, { color }]}>{label}</Text>
            </View>
        );
    };

    const renderCourse = (node, path) => {
        const code = node.code.replace(/\s+/g, '').toUpperCase();
        const course = plan.courses?.[code] ?? plan.courses?.[node.code];
        const completed = course?.status === 'Complete';
        const checked = completed || selectedCodes.has(code);
        const disabled = completed || busy;
        const boxColor = completed ? theme.featureIconTones.green.foreground : theme.themeColor;
        const available = canLookUpSections && hasSections(sectionsByCourseCode[code]);
        const fromPrevious = !available && previous.codes?.has(code);
        const historical = activeCoursePeriod?.isHistorical;
        const statuses = [
            checked && [t('已完成'), completed ? 'success' : 'primary'],
            planCredits.codes.has(code) && [t(historical ? '已排課' : '在修'), 'primary'],
            currentCodes.has(code) && [t('上課時段'), 'primary'],
            available && [t(historical ? '該學期開課' : '開課'), 'success'],
            fromPrevious && [t('上學期'), 'neutral'],
        ].filter(Boolean);
        return (
            <View key={path} style={[
                styles.courseRow,
                divider,
            ]}>
                <ScalePressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked, disabled }}
                    accessibilityLabel={checked ? [code, t(completed ? '校方確認完成' : '手動標記完成')].join(' · ') : code}
                    disabled={disabled}
                    onPress={() => {
                        trigger(checked ? 'toggleOff' : 'toggleOn');
                        onToggle(code);
                    }}
                    style={styles.checkTarget}>
                    <View style={[
                        styles.checkbox,
                        { borderColor: checked ? boxColor : theme.black.third },
                        checked && { backgroundColor: boxColor },
                    ]}>
                        {checked && <Check size={scale(13)} color={theme.trueWhite} weight="bold" />}
                    </View>
                </ScalePressable>
                <MenuView
                    style={styles.menu}
                    actions={available ? sectionActions : fromPrevious ? previousActions : unavailableActions}
                    shouldOpenOnLongPress={false}
                    onOpenMenu={() => trigger('context')}
                    onPressAction={({ nativeEvent }) => {
                        if (nativeEvent.event === 'previous-status') {
                            if (previous.failed) {
                                trigger();
                                previous.retry();
                            }
                            return;
                        }
                        if (nativeEvent.event === 'section' && !available) return;
                        trigger();
                        handleCourseInfoMenuAction({
                            actionId: nativeEvent.event,
                            course: { 'Course Code': code },
                            navigation, inspector, programmeLevel, activeCoursePeriod,
                            previousCoursePeriod: fromPrevious ? previousCoursePeriod : null,
                        });
                    }}>
                    <View style={styles.courseContent} accessibilityRole="button"
                        accessibilityLabel={[code, course?.title, ...statuses.map(([label]) => label)].filter(Boolean).join(' · ')}>
                        <View style={styles.courseMeta}>
                            <Text style={[uiStyle.defaultText, styles.courseCode, foreground]}>{code}</Text>
                            {course?.credits != null && (
                                <Text style={[uiStyle.defaultText, styles.metaText, muted]}>
                                    {t('{{countValue}} 學分', { countValue: course.credits })}
                                </Text>
                            )}
                            {statuses.map(([label, tone]) => renderBadge(label, tone))}
                        </View>
                        {!!course?.title && (
                            <Text style={[uiStyle.defaultText, styles.courseTitle, foreground]}>{course.title}</Text>
                        )}
                    </View>
                </MenuView>
            </View>
        );
    };

    const renderNode = (node, path, depth, openByDefault) => {
        if (node.code) {
            return renderCourse(node, path);
        }
        // 只合併沒有獨立要求的同名小組，保留原有的學分及選修條件。
        const onlyChild = node.children?.length === 1 ? node.children[0] : null;
        const children = onlyChild?.children && !onlyChild.status && !onlyChild.required &&
            onlyChild.title === node.title ? onlyChild.children : node.children;
        const expandable = !!children?.length;
        const open = expanded[path] ?? openByDefault;
        const Caret = open ? CaretDown : CaretRight;
        const title = TITLE_KEYS[node.title] ? t(TITLE_KEYS[node.title]) : node.title;
        const details = getRequirementDetails(node, t);
        const status = node.status === 'In Progress' ? null : STATUS_KEYS[node.status] ? t(STATUS_KEYS[node.status]) : node.status;
        const complete = node.status === 'Complete' || node.status === 'Fulfilled';
        const header = (
            <>
                {expandable && <Caret size={scale(14)} color={depth === 0 ? theme.accentForeground : theme.black.third} weight="regular" />}
                <View style={styles.copy}>
                    <Text style={[uiStyle.defaultText, styles.nodeTitle, foreground, depth === 0 && [styles.rootTitle, { color: theme.accentForeground }]]}>
                        {title}
                    </Text>
                    {!!details && <Text style={[uiStyle.defaultText, styles.metaText, muted]}>{details}</Text>}
                </View>
                {node.manualComplete
                    ? renderBadge(t('已完成'))
                    : !!status && renderBadge(status, complete ? 'success' : 'neutral')}
            </>
        );
        const rowStyle = [
            styles.row,
            styles.innerRow,
            divider,
        ];
        return (
            <View key={path}>
                {expandable ? (
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: open }}
                        onPress={() => {
                            trigger();
                            setExpanded(previous => ({
                                ...previous,
                                [path]: !(previous[path] ?? openByDefault),
                            }));
                        }}
                        style={rowStyle}
                    >
                        {header}
                    </ScalePressable>
                ) : (
                    <View style={rowStyle}>{header}</View>
                )}
                {expandable && open && (
                    <View style={depth > 0 && depth < 3 && [styles.branch, divider]}>
                        {children.map((child, index) => renderNode(
                            child,
                            `${path}.${index}`,
                            depth + 1,
                            depth < 2 && path.startsWith('year.'),
                        ))}
                    </View>
                )}
            </View>
        );
    };

    return (
        <View style={styles.tree}>
            {plan.years.map((year, index) => renderNode(year, `year.${index}`, 0, plan.year ? year.title === plan.year : index === 0))}
            {!!plan.other?.length && renderNode({ title: t('其他要求'), children: plan.other }, 'other', 0, false)}
            {!!plan.rc?.length && renderNode({
                title: t('住宿式書院要求'),
                children: plan.rc.map(requirement => ({ ...requirement, title: requirement.name })),
            }, 'rc', 0, false)}
        </View>
    );
}

const styles = StyleSheet.create({
    tree: { gap: scale(4) },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
        minHeight: scale(44),
        paddingHorizontal: scale(4),
        paddingVertical: scale(8),
    },
    innerRow: { borderTopWidth: StyleSheet.hairlineWidth },
    branch: {
        marginStart: scale(12),
    },
    copy: { flex: 1, gap: scale(3) },
    nodeTitle: { fontSize: scale(13), fontWeight: '600' },
    rootTitle: { fontSize: scale(16), fontWeight: '700' },
    metaText: { fontSize: scale(11) },
    badge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(4),
    },
    dot: { width: scale(6), height: scale(6), borderRadius: scale(3) },
    courseRow: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
    checkTarget: { width: scale(44), minHeight: scale(44), alignItems: 'center', justifyContent: 'center' },
    menu: { flex: 1 },
    courseContent: { minHeight: scale(44), justifyContent: 'center', gap: scale(3), paddingVertical: scale(8), paddingEnd: scale(12) },
    checkbox: {
        alignItems: 'center',
        justifyContent: 'center',
        width: scale(19),
        height: scale(19),
        borderWidth: 1,
        borderRadius: scale(5),
    },
    courseMeta: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: scale(5),
    },
    courseCode: { fontSize: scale(12), fontWeight: '700' },
    courseTitle: { fontSize: scale(12) },
});
