import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { MenuView } from '@react-native-menu/menu';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';
import { CaretDown } from 'phosphor-react-native/src/icons/CaretDown';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { Check } from 'phosphor-react-native/src/icons/Check';

import Text from '../../../../../components/AppText';
import ScalePressable from '../../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../contexts/ReducedMotionContext';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { trigger } from '../../../../../utils/trigger';

import { getCourseCodeCandidates, getCourseOfferingHistory, getOfferingHistoryRows } from '../../../../../utils/courseOfferings';
import { useCoursePlan } from '../../context/CoursePlanContext';
import { useLocalCourseInspector } from '../../context/LocalCourseInspectorContext';
import { getCourseInfoMenuActions, handleCourseInfoMenuAction, openLocalCourse } from '../../utils/courseInfoMenu';
import StudyPlanOfferingHistory from './StudyPlanOfferingHistory';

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

function groupName(title) {
    return title.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\bcourses\b/g, 'course').replace(/ & /g, ' and ');
}

// 只合併沒有獨立要求的單一子組，保留較完整的標題及外層進度。
function mergedGroupTitle(node) {
    const child = node.children?.length === 1 ? node.children[0] : null;
    if (!child?.children || child.status || child.required || child.requiredItems) return null;
    const parentName = groupName(node.title);
    const childName = groupName(child.title);
    if (parentName === childName) return node.title;
    const year = child.title.match(/\s*[-–—]\s*(Year\s*\d+(?:\s+to\s+Year\s*\d+)?)\s*$/i);
    if (year && groupName(child.title.slice(0, year.index)) === parentName) {
        return `${node.title} - ${year[1]}`;
    }
    if (parentName.startsWith('languages and skills') &&
        parentName.replace(/^languages and skills\s*[-–—]\s*/, '').replace(/\s*\([^()]*\)$/, '') === childName) {
        return node.title;
    }
    if (childName.startsWith(`${parentName} (with requirement below,`)) return child.title;
    return null;
}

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

function getOfferingHint(history, period, t) {
    if (!history?.complete) return null;
    const year = Number(period.year);
    if (!history.periods.length) {
        return year === 2018 && String(period.sem) === '1' ? null : { label: t('無紀錄') };
    }
    // 只以所選學年之前的三個完整學年推斷規律。
    if (year - 2018 < 3) return null;
    if (history.periods[0].year < year - 3) return { label: t('多年未開') };

    const recent = history.periods.filter(item => item.year >= year - 3 && item.year < year);
    if (recent.length >= 2 && recent.every(item => item.sem === recent[0].sem)) {
        return { label: t('通常Sem{{sem}}', { sem: recent[0].sem }) };
    }
    return { label: t('不定期') };
}

export default function StudyPlanTree({
    initialView, onViewChange, planReady = true, listHeader, listFooter,
    plan, selectedCodes, filterSnapshot, onToggle, currentCodes, alignedCredits, offeringIndex, historyPeriod, busy, filter = '全部',
}) {
    const { theme } = useTheme();
    const { t } = useTranslation('studyPlan');
    const listRef = useRef(null);
    const [expanded, setExpanded] = useState(() => initialView?.expanded ?? {});
    const [position] = useState(() => initialView?.position);
    const [waitingForPlan, setWaitingForPlan] = useState(() => !!position && filter !== '全部' && !planReady);
    useEffect(() => {
        if (planReady) setWaitingForPlan(false);
    }, [planReady]);
    const [historyCode, setHistoryCode] = useState(null);
    const focused = useIsFocused();
    const reducedMotion = useAppReducedMotion();
    const [pulse] = useState(() => new Animated.Value(0));
    const [dotOpacity] = useState(() => pulse.interpolate({
        inputRange: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1],
        outputRange: [1, 0.93, 0.78, 0.62, 0.55, 0.62, 0.78, 0.93, 1],
    }));

    const navigation = useNavigation();
    const inspector = useLocalCourseInspector();
    const {
        programmeLevel, sectionsByCourseCode, activeCoursePeriod, previousCoursePeriod,
    } = useCoursePlan();
    const canLookUpSections = !!historyPeriod;
    useEffect(() => {
        if (!focused || reducedMotion || !canLookUpSections || historyCode) return;
        const animation = Animated.loop(Animated.timing(pulse, {
            toValue: 1,
            duration: 3200,
            easing: Easing.linear,
            useNativeDriver: Platform.OS !== 'web',
            isInteraction: false,
        }));
        animation.start();
        return () => {
            animation.stop();
            pulse.setValue(0);
        };
    }, [focused, reducedMotion, canLookUpSections, historyCode, pulse]);
    const getCandidates = code => [...getCourseCodeCandidates(offeringIndex, programmeLevel, code)];
    const getSectionCode = candidates => canLookUpSections
        ? candidates.find(code => sectionsByCourseCode[code]?.some(row => String(row.Section ?? '').trim()))
        : undefined;
    const getHistory = code => historyPeriod && getCourseOfferingHistory(offeringIndex, programmeLevel, code, historyPeriod);
    const shownHistory = historyCode ? getHistory(historyCode) : null;
    const historySectionCode = historyCode ? getSectionCode(getCandidates(historyCode)) : undefined;
    const openHistoricalSections = ({ courseCode, ...historicalPeriod }) => openLocalCourse({
        navigation, inspector,
        params: { courseCode, programmeLevel, historicalPeriod, referenceOnly: true, entrySource: 'study_plan' },
    });
    const menuActions = (includeSection, previousSemester = false) => [
        ...getCourseInfoMenuActions({
            t, secondaryColor: theme.black.third, includeSection, previousSemester,
        }),
        ...(historyPeriod ? [{
            id: 'offering-history',
            title: t('歷年開課紀錄'),
            image: Platform.select({
                ios: 'clock.arrow.circlepath',
                android: 'ic_menu_recent_history',
            }),
            imageColor: theme.black.third,
            titleColor: theme.black.third,
        }] : []),
    ];
    const basicActions = menuActions(false);
    const sectionActions = menuActions(true);
    const previousActions = menuActions(true, previousCoursePeriod?.sem);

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

    const courseState = useCallback((node, selections = selectedCodes) => {
        const code = node.code.replace(/\s+/g, '').toUpperCase();
        const course = plan.courses?.[code] ?? plan.courses?.[node.code];
        const completed = course?.status === 'Complete';
        const checked = completed || selections.has(code);
        const planned = alignedCredits.codes.has(code);
        const inProgress = planned && !activeCoursePeriod?.isHistorical && !checked;
        return { code, course, completed, checked, planned, inProgress };
    }, [plan, selectedCodes, alignedCredits, activeCoursePeriod]);

    // 保留原本的節點和路徑，讓篩選前後的分組進度及展開狀態互不影響。
    const filtering = filter !== '全部';
    // 篩選沿用進入時的勾選及分組狀態，課程列和學分仍即時更新。
    const visible = useMemo(() => {
        if (!filtering) return null;
        const nodes = new Set();
        const collect = (node, original = node, fulfilled = false) => {
            if (node.code) {
                const { checked, inProgress } = courseState(node, filterSnapshot?.selectedCodes);
                if (
                    (filter === '待修' && (inProgress || (!fulfilled && !checked))) ||
                    (filter === '在修' && inProgress) ||
                    (filter === '已修' && checked)
                ) nodes.add(node);
                return;
            }
            // 已滿足的分組仍保留在修課程，方便在「待修」中對照。
            const groupFulfilled = fulfilled || original.manualComplete || node.status === 'Complete' || node.status === 'Fulfilled';
            node.children?.forEach((child, index) => collect(child, original.children?.[index], groupFulfilled));
            if (node.children?.some(child => nodes.has(child))) nodes.add(node);
        };
        plan.years.forEach((year, index) => collect(year, filterSnapshot?.years[index]));
        plan.other?.forEach(requirement => collect(requirement));
        return nodes;
    }, [filtering, filter, filterSnapshot, plan, courseState]);

    const renderCourse = node => {
        const { code, course, completed, checked, planned, inProgress } = courseState(node);
        const disabled = completed || !!course?.projectedElective || busy;
        const boxColor = completed ? theme.featureIconTones.green.foreground : theme.themeColor;
        const candidates = getCandidates(code);
        const sectionCode = getSectionCode(candidates);
        const available = !!sectionCode;
        const historical = activeCoursePeriod?.isHistorical;
        const history = getHistory(code);
        const latestOffering = history?.periods[0];
        const fromPrevious = !available && latestOffering?.id && latestOffering.id === previousCoursePeriod?.id;
        const menuContext = {
            availability: available ? 'selected' : fromPrevious ? 'previous' : latestOffering ? 'history' : history?.complete ? 'none' : 'unknown',
            history_enabled: historyPeriod ? 1 : 0,
            historical: historical ? 1 : 0,
        };
        const titleStyle = inProgress ? { color: theme.accentForeground } : foreground;
        const statuses = [
            course?.projectedElective && t('預計選修'),
            planned && historical && t('已排課'),
            candidates.some(candidate => currentCodes.has(candidate)) && t('上課時段'),
        ].filter(Boolean);
        const hint = !checked && !available && getOfferingHint(history, historyPeriod, t);
        const offering = checked ? null : available ? t(historical ? '該學期開課' : '開課') : hint?.label;
        return (
            <View style={[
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
                        { borderColor: checked || inProgress ? boxColor : theme.black.third },
                        inProgress && { borderWidth: scale(2), backgroundColor: theme.tonal.primary15 },
                        checked && { backgroundColor: boxColor },
                    ]}>
                        {checked && <Check size={scale(13)} color={theme.trueWhite} weight="bold" />}
                    </View>
                </ScalePressable>
                <MenuView
                    style={styles.menu}
                    actions={available ? sectionActions : fromPrevious ? previousActions : basicActions}
                    shouldOpenOnLongPress={false}
                    onOpenMenu={() => {
                        trigger('context');
                        logToFirebase('study_plan_menu_open', menuContext);
                    }}
                    onPressAction={({ nativeEvent }) => {
                        const actionId = nativeEvent.event;
                        const actions = available ? sectionActions : fromPrevious ? previousActions : basicActions;
                        if (!actions.some(action => action.id === actionId)) return;
                        logToFirebase('study_plan_menu_action', { ...menuContext, action: actionId.replace(/-/g, '_') });
                        if (actionId === 'offering-history' && history) {
                            trigger();
                            setHistoryCode(code);
                            return;
                        }
                        if (actionId === 'previous-section' && fromPrevious) {
                            trigger();
                            openHistoricalSections(latestOffering);
                            return;
                        }
                        if (actionId === 'section' && !available) return;
                        trigger();
                        handleCourseInfoMenuAction({
                            actionId,
                            course: { 'Course Code': actionId === 'section' ? sectionCode : code },
                            navigation, inspector, programmeLevel, activeCoursePeriod, entrySource: 'study_plan',
                        });
                    }}>
                    <View style={styles.courseContent} accessibilityRole="button"
                        accessibilityLabel={[code, course?.title, checked && t('已完成'), inProgress && t('在修'), ...statuses, offering].filter(Boolean).join(' · ')}>
                        <View style={styles.courseMeta}>
                            <Text style={[uiStyle.defaultText, styles.courseCode, titleStyle]}>{code}</Text>
                            {course?.credits != null && (
                                <Text style={[uiStyle.defaultText, styles.metaText, muted]}>
                                    {t('{{countValue}} 學分', { countValue: course.credits })}
                                </Text>
                            )}
                            {statuses.map(label => (
                                <Text key={label} style={[uiStyle.defaultText, styles.metaText, { color: theme.accentForeground }]}>{label}</Text>
                            ))}
                            {!!offering && (available ? (
                                <Animated.View
                                    accessible={false}
                                    style={[styles.offeringDot, { backgroundColor: theme.featureIconTones.green.foreground, opacity: dotOpacity }]}
                                />
                            ) : (
                                <Text style={[uiStyle.defaultText, styles.metaText, styles.offering, muted]}>
                                    {offering}
                                </Text>
                            ))}
                        </View>
                        {!!course?.title && (
                            <Text style={[uiStyle.defaultText, styles.courseTitle, titleStyle]}>{course.title}</Text>
                        )}
                    </View>
                </MenuView>
            </View>
        );
    };

    // 只攤開可見的分支。同一科可出現在不同選修組，沿用原有路徑識別每一列。
    const rows = useMemo(() => {
        const result = [];
        const appendNode = (node, path, depth, openByDefault, indent = 0, topLevel = true) => {
            if (filtering && !visible.has(node)) return;
            if (node.code) {
                result.push({ node, path, indent });
                return;
            }
            const mergedTitle = mergedGroupTitle(node);
            const children = mergedTitle ? node.children[0].children : node.children;
            const expandable = !!children?.length;
            const expansionKey = filter + '.' + path;
            const open = expanded[expansionKey] ?? (filtering || openByDefault);
            result.push({
                node, path, depth, indent, mergedTitle, expandable, expansionKey, open,
                spaced: topLevel && result.length > 0,
            });
            if (!expandable || !open) return;
            const childIndent = depth > 0 && depth < 3 ? indent + 1 : indent;
            children.forEach((child, index) => appendNode(
                child, `${path}.${index}`, depth + 1, depth < 2 && path.startsWith('year.'), childIndent, false,
            ));
        };
        plan.years.forEach((node, index) => {
            // 舊版匯入紀錄仍有學年外層，直接列出其中的課程分類。
            if (!node.type && node.title?.endsWith(' YEAR') && node.children) {
                node.children.forEach((section, childIndex) =>
                    appendNode(section, `year.${index}.${childIndex}`, 1, false));
                return;
            }
            appendNode(node, `year.${index}`, node.type ? 1 : 0, !node.type && !plan.year && index === 0);
        });
        plan.other?.forEach((requirement, index) => appendNode(requirement, `other.${index}`, 1, false));
        if (!filtering) plan.rc?.forEach((requirement, index) =>
            appendNode({ ...requirement, title: requirement.name }, `rc.${index}`, 1, false));
        return result;
    }, [filtering, visible, expanded, filter, plan]);

    const renderGroup = ({ node, path, depth, mergedTitle, expandable, expansionKey, open }) => {
        const Caret = open ? CaretDown : CaretRight;
        const name = mergedTitle ?? node.title;
        const title = TITLE_KEYS[name] ? t(TITLE_KEYS[name]) : name;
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
                    {(!!details || node.inProgressUnits > 0) && (
                        <Text style={[uiStyle.defaultText, styles.metaText, muted]}>
                            {details}
                            {node.inProgressUnits > 0 && (
                                <Text style={[styles.metaText, { color: theme.successForeground }]}>
                                    {details ? ' · ' : ''}{t('在修 {{credits}}', { credits: t('{{units}} 學分', { ns: 'catalog', units: node.inProgressUnits }) })}
                                </Text>
                            )}
                        </Text>
                    )}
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
            <>
                {expandable ? (
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: open }}
                        onPress={() => {
                            trigger();
                            logToFirebase('study_plan_group', {
                                action: open ? 'collapse' : 'expand',
                                category: ['CM', 'GE', 'RE', 'DE', 'FE/MI', 'Additional FE'].includes(node.type)
                                    ? node.type : path.startsWith('rc.') ? 'rc' : 'other',
                                depth: Math.min(depth, 4),
                            });
                            const next = { ...expanded, [expansionKey]: !open };
                            setExpanded(next);
                            onViewChange?.({ expanded: next });
                        }}
                        style={rowStyle}
                    >
                        {header}
                    </ScalePressable>
                ) : (
                    <View style={rowStyle}>{header}</View>
                )}
            </>
        );
    };

    // 按樹狀路徑還原，避免上方課程增減或換行後捲到另一組。
    const index = position && !waitingForPlan ? rows.findIndex(row => row.path === position.path) : -1;
    const rememberPosition = event => {
        const list = listRef.current;
        if (!list || waitingForPlan) return;
        const offset = event.nativeEvent.contentOffset.y;
        const first = list.getFirstVisibleIndex();
        const layout = rows[first] && list.getLayout(first);
        if (!layout) return;
        const withinRow = offset - list.getFirstItemOffset() - layout.y;
        onViewChange?.({
            position: offset > 0 ? { path: rows[first].path, offset: withinRow } : null,
        }, 250);
    };

    const renderItem = ({ item }) => (
        <View style={{ marginStart: item.indent * scale(12), paddingTop: item.spaced ? scale(4) : 0 }}>
            {item.node.code ? renderCourse(item.node) : renderGroup(item)}
        </View>
    );

    return (
        <View style={[styles.tree, { backgroundColor: theme.white }]}>
            <FlashList
                key={waitingForPlan ? 'loading' : 'ready'}
                ref={listRef}
                data={rows}
                initialScrollIndex={index >= 0 ? index : undefined}
                initialScrollIndexParams={index >= 0 ? { viewOffset: position.offset } : undefined}
                onScroll={rememberPosition}
                scrollEventThrottle={100}
                keyExtractor={item => item.path}
                getItemType={item => item.node.code ? 'course' : 'group'}
                renderItem={renderItem}
                maintainVisibleContentPosition={{ disabled: true }}
                contentContainerStyle={styles.content}
                ListHeaderComponent={listHeader}
                ListEmptyComponent={filtering ? (
                    <Text style={[uiStyle.defaultText, styles.empty, muted]}>
                        {filter !== '在修' ? t('暫無符合篩選條件的課程')
                            : activeCoursePeriod?.isHistorical ? t('請切換至本學期課表查看在修課程。')
                                : t('將修讀計劃內尚未完成的課程加入本學期模擬課表，就會在這裡顯示。')}
                    </Text>
                ) : null}
                ListFooterComponent={listFooter}
            />
            <StudyPlanOfferingHistory
                code={historyCode}
                history={shownHistory}
                selectedCode={historySectionCode}
                rows={shownHistory ? getOfferingHistoryRows(offeringIndex, historyPeriod, shownHistory) : []}
                onClose={periodId => {
                    setHistoryCode(null);
                    if (periodId === 'selected' && historySectionCode) {
                        logToFirebase('study_plan_history_select', { period_type: 'selected' });
                        handleCourseInfoMenuAction({
                            actionId: 'section',
                            course: { 'Course Code': historySectionCode },
                            navigation, inspector, programmeLevel, activeCoursePeriod, entrySource: 'study_plan',
                        });
                        return;
                    }
                    const selected = shownHistory?.periods.find(period => period.id === periodId);
                    if (selected) {
                        logToFirebase('study_plan_history_select', { period_type: 'past' });
                        openHistoricalSections(selected);
                    }
                }}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    tree: { flex: 1, marginHorizontal: scale(10), borderRadius: scale(14), overflow: 'hidden' },
    content: { paddingHorizontal: scale(4), paddingBottom: scale(16) },
    empty: { textAlign: 'center', paddingVertical: scale(24), paddingHorizontal: scale(16), fontSize: scale(13), lineHeight: scale(20) },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
        minHeight: scale(44),
        paddingHorizontal: scale(4),
        paddingVertical: scale(8),
    },
    innerRow: { borderTopWidth: StyleSheet.hairlineWidth },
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
    offering: { marginStart: 'auto', textAlign: 'right' },
    offeringDot: { marginStart: 'auto', width: scale(8), height: scale(8), borderRadius: scale(4) },
    courseCode: { fontSize: scale(12), fontWeight: '700' },
    courseTitle: { fontSize: scale(12) },
});
