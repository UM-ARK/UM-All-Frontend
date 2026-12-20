import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Platform, StyleSheet, View } from 'react-native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import { Info } from 'phosphor-react-native/src/icons/Info';

import { useProgrammeLevel } from '../../../../../contexts/ProgrammeLevelContext';
import { PROGRAMME_LEVELS } from '../../../../../utils/courseProgramme';
import Text from '../../../../../components/AppText';
import ScalePressable from '../../../../../components/ScalePressable';
import SheetActionButton from '../../../../../components/SheetActionButton';
import SegmentedTabControl from '../../../../../components/SegmentedTabControl';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { getLocalStorage, removeLocalStorageItems, setLocalStorage, setLocalStorageSilently } from '../../../../../utils/storageKits';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { getCourseCodeCandidates, getCourseOfferingHistory } from '../../../../../utils/courseOfferings';
import { overlayTabBarOffset } from '../../../../../utils/tabBarLayout';
import { trigger } from '../../../../../utils/trigger';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../../../utils/windowSizeClass';
import { useCourseChrome } from '../../context/CourseChromeContext';
import { useCoursePlan } from '../../context/CoursePlanContext';
import { parseTimeToMinutes } from '../../hooks/useConflict';
import StudyPlanCredits from './StudyPlanCredits';
import StudyPlanImport from './StudyPlanImport';
import StudyPlanTree from './StudyPlanTree';
import useStudyPlanOfferings from './useStudyPlanOfferings';
import { alignStudyPlanCredits } from './studyPlanCourseCodes';
import { parseStudyPlan } from './parseStudyPlan';
import { missingFaculty } from '../../utils/majorCode';
import { getStudyPlanProgress } from './studyPlanProgress';

const STORAGE_KEY = 'ARK_StudyPlan_v1';
const VIEW_KEY = 'ARK_StudyPlan_view_v1';
const FILTERS = ['全部', '待修', '在修', '已修'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const normalizeCode = code => code.replace(/\s+/g, '').toUpperCase();

function getPlanLevel(plan) {
    if (plan?.postgraduate) return PROGRAMME_LEVELS.postgraduate;
    if (plan?.undergraduate || plan?.credits?.GE?.required > 0) return PROGRAMME_LEVELS.undergraduate;
    return null;
}

function useStudyTimetable(plan) {
    const { planSlots, isHistoricalPeriod } = useCoursePlan();
    const focused = useIsFocused();
    const [currentCodes, setCurrentCodes] = useState(() => new Set());
    useEffect(() => {
        if (!plan || isHistoricalPeriod || !planSlots.length) {
            setCurrentCodes(previous => previous.size ? new Set() : previous);
            return;
        }
        if (!focused) return;
        const update = () => {
            // 課表按澳門時間排課，只有上課狀態改變時才更新畫面。
            const date = new Date(Date.now() + 8 * 3600000);
            const minutes = date.getUTCHours() * 60 + date.getUTCMinutes();
            const next = new Set();
            for (const slot of planSlots) {
                if (slot.Day === DAYS[date.getUTCDay()] &&
                    minutes >= parseTimeToMinutes(slot['Time From']) &&
                    minutes < parseTimeToMinutes(slot['Time To'])) {
                    next.add(normalizeCode(slot['Course Code']));
                }
            }
            setCurrentCodes(previous => previous.size === next.size &&
                [...next].every(code => previous.has(code)) ? previous : next);
        };
        update();
        const timer = setInterval(update, 30000);
        return () => clearInterval(timer);
    }, [focused, isHistoricalPeriod, plan, planSlots]);
    return { currentCodes };
}

export default function StudyPlan() {
    const { theme } = useTheme();
    const { t } = useTranslation('studyPlan');
    const { programmeLevel, setProgrammeLevel } = useProgrammeLevel();
    const { topChromeHeight } = useCourseChrome();
    const insets = useSafeAreaInsets();
    const bottom = useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;
    const view = useRef({});
    const writeTimer = useRef(null);
    const [filter, setFilter] = useState('全部');
    const [filterSnapshot, setFilterSnapshot] = useState(null);
    const [record, setRecord] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const saving = useRef(false);
    const [editing, setEditing] = useState(false);
    const [error, setError] = useState('');
    const plan = record?.plan;
    // 部分本科計劃由主修要求開始，沒有學位名稱。舊紀錄也可按通識要求識別。
    const planLevel = getPlanLevel(plan);
    const focused = useIsFocused();
    const viewed = useRef(false);
    const coveragePlan = useRef(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const selectedCodes = useMemo(() => new Set(record?.selected), [record]);
    const coursePlan = useCoursePlan();
    const { planCredits, isHistoricalPeriod, catalogReady, sectionsByCourseCode } = coursePlan;
    const { offeringIndex, historyPeriod } = useStudyPlanOfferings(plan && coursePlan);
    const timetableReady = catalogReady && coursePlan.planReady && (!planLevel || planLevel === programmeLevel);
    const alignedCredits = useMemo(
        () => timetableReady
            ? alignStudyPlanCredits(plan, selectedCodes, planCredits, offeringIndex, programmeLevel)
            : { codes: new Set(), unitsByCode: new Map() },
        [timetableReady, plan, selectedCodes, planCredits, offeringIndex, programmeLevel],
    );
    const activeCredits = timetableReady && !isHistoricalPeriod ? alignedCredits : null;
    const geSections = programmeLevel === PROGRAMME_LEVELS.undergraduate ? sectionsByCourseCode : null;
    const progress = useMemo(
        () => getStudyPlanProgress(plan, selectedCodes, activeCredits, geSections),
        [plan, selectedCodes, activeCredits, geSections],
    );
    const timetable = useStudyTimetable(timetableReady && plan);

    // 瀏覽狀態獨立儲存，捲動時不用重寫整份修讀計劃。
    const flushView = () => {
        if (writeTimer.current === null) return;
        clearTimeout(writeTimer.current);
        writeTimer.current = null;
        setLocalStorageSilently(VIEW_KEY, view.current).then(result => {
            if (result !== 'ok') setError('未能儲存變更，請再試一次。');
        });
    };

    const rememberView = (changes, delay = 0) => {
        view.current = { ...view.current, ...changes };
        clearTimeout(writeTimer.current);
        writeTimer.current = setTimeout(flushView, delay);
    };

    useEffect(() => {
        if (!focused) return;
        const subscription = AppState.addEventListener('change', state => {
            if (state !== 'active') flushView();
        });
        return () => {
            subscription.remove();
            flushView();
        };
    }, [focused]);

    useEffect(() => {
        if (!focused) {
            viewed.current = false;
            return;
        }
        if (loading || viewed.current) return;
        viewed.current = true;
        logToFirebase('study_plan_view', {
            state: plan ? 'imported' : loadFailed ? 'load_failed' : 'empty',
            ...(plan && { programme_level: planLevel || 'unknown', partial: plan.partial ? 1 : 0 }),
        });
    }, [focused, loading, plan, planLevel, loadFailed]);

    // 只記錄可查到班別或歷年開課紀錄的比例區間，不傳送修讀計劃課號。
    useEffect(() => {
        if (!focused || !plan || !historyPeriod || !offeringIndex || coveragePlan.current === plan ||
            (planLevel && planLevel !== programmeLevel)) return;
        const codes = Object.keys(plan.courses);
        if (!codes.length) return;
        let matched = 0;
        for (const code of codes) {
            const available = [...getCourseCodeCandidates(offeringIndex, programmeLevel, code)]
                .some(candidate => sectionsByCourseCode[candidate]?.some(row => String(row.Section ?? '').trim()));
            if (available || getCourseOfferingHistory(offeringIndex, programmeLevel, code, historyPeriod).periods.length) matched++;
        }
        coveragePlan.current = plan;
        const ratio = matched / codes.length;
        logToFirebase('study_plan_coverage', {
            programme_level: programmeLevel,
            coverage_band: ratio === 1 ? 'full' : ratio >= 0.9 ? '90_99' : ratio >= 0.5 ? '50_89' : ratio ? 'under_50' : 'none',
        });
    }, [focused, plan, historyPeriod, offeringIndex, planLevel, programmeLevel, sectionsByCourseCode]);

    const reportError = message => {
        setError(message);
        if (Platform.OS !== 'web') Alert.alert('study plan', t(message));
        trigger('error');
    };

    useEffect(() => {
        let cancelled = false;
        Promise.all([getLocalStorage(STORAGE_KEY), getLocalStorage(VIEW_KEY)]).then(([data, savedView]) => {
            if (cancelled) return;
            if (data instanceof Error) {
                setLoadFailed(true);
                setError('未能載入 study plan，請稍後再試。');
            } else {
                setLoadFailed(false);
                if (data?.plan && FILTERS.includes(savedView?.filter)) {
                    view.current = savedView;
                    setFilter(savedView.filter);
                }
                setRecord(data);
            }
            setLoading(false);
        });
        return () => { cancelled = true; };
    }, [loadAttempt]);

    const save = async next => {
        if (saving.current) return false;
        saving.current = true;
        setBusy(true);
        const result = next ? await setLocalStorage(STORAGE_KEY, next) : await removeLocalStorageItems([STORAGE_KEY, VIEW_KEY]);
        saving.current = false;
        setBusy(false);
        if (result !== 'ok') {
            reportError('未能儲存變更，請再試一次。');
            return false;
        }
        setError('');
        if (next?.plan !== plan) {
            clearTimeout(writeTimer.current);
            writeTimer.current = null;
            view.current = {};
            if (next) removeLocalStorageItems([VIEW_KEY]);
            setFilter('全部');
            setFilterSnapshot(null);
        }
        setLoadFailed(false);
        setRecord(next);
        setEditing(false);
        return true;
    };

    const importPlan = async text => {
        if (saving.current) return false;
        const mode = plan ? 'reimport' : 'first';
        logToFirebase('study_plan_import', { mode });
        let next;
        try {
            next = parseStudyPlan(text);
        } catch {
            if (/^Print\s*$/im.test(text) && text.includes('Student Information')) {
                logToFirebase('study_plan_import_result', { mode, result: 'failed', reason: 'wrong_page' });
                reportError('你複製了普通頁面，部分課程可能未載入。請點右上角的 Print，再於列印頁面全選複製。');
            } else {
                const incomplete = /(?:Major Requirements|Student Information|Credits Requirements)/i.test(text);
                logToFirebase('study_plan_import_result', { mode, result: 'failed', reason: incomplete ? 'incomplete' : 'unrecognized' });
                reportError(incomplete
                    ? 'study plan 似乎不完整。請在 ISW 右上角點 Print，再於列印頁面全選、複製並重新貼上。'
                    : '未能識別 study plan，請貼上 ISW study plan 的列印頁面內容。');
            }
            return false;
        }
        const selected = plan?.major && plan.major === next.major
            ? [...selectedCodes].filter(code => next.courses[code] && next.courses[code].status !== 'Complete')
            : [];
        const saved = await save({ plan: next, selected });
        logToFirebase('study_plan_import_result', {
            mode,
            programme_level: getPlanLevel(next) || 'unknown',
            result: saved ? (next.partial ? 'partial' : 'success') : 'failed',
            ...(!saved && { reason: 'storage' }),
        });
        if (saved) trigger('success');
        return saved;
    };

    const toggle = async code => {
        if (filter !== '全部' && !filterSnapshot) {
            setFilterSnapshot({ plan, selectedCodes, years: progress.years });
        }
        const next = new Set(selectedCodes);
        if (next.has(code)) next.delete(code);
        else next.add(code);
        if (await save({ plan, selected: [...next] })) {
            logToFirebase('study_plan_toggle', { action: next.has(code) ? 'check' : 'uncheck' });
        }
    };

    const confirmDelete = () => {
        const title = t('是否刪除？');
        const message = t('此裝置上的 study plan 和勾選紀錄將一併刪除。');
        const onConfirm = async () => {
            trigger();
            if (await save(null)) {
                logToFirebase('study_plan_manage', { action: 'delete' });
                trigger('success');
            }
        };
        if (Platform.OS === 'web') {
            if (window.confirm(`${title}\n\n${message}`)) onConfirm();
            return;
        }
        Alert.alert(title, message, [
            { text: t('取消'), style: 'cancel' },
            { text: t('確定刪除'), style: 'destructive', onPress: onConfirm },
        ]);
    };

    const switchToPlanLevel = async () => {
        setBusy(true);
        try {
            await setProgrammeLevel(planLevel);
            logToFirebase('study_plan_manage', { action: 'switch_level' });
            trigger('success');
        } catch {
            reportError('未能切換課表，請再試一次。');
        } finally {
            setBusy(false);
        }
    };

    const action = (label, onPress, color = theme.accentForeground) => (
        <ScalePressable accessibilityRole="button" disabled={busy} onPress={() => {
            trigger();
            setError('');
            onPress();
        }} style={styles.action}>
            <Text style={[styles.text, { color }]}>{t(label)}</Text>
        </ScalePressable>
    );
    const empty = !loading && !loadFailed && !plan;
    return (
        <View style={[styles.page, {
            paddingTop: empty ? topChromeHeight : topChromeHeight + scale(10),
            paddingBottom: empty ? overlayTabBarOffset(bottom) + verticalScale(10) : bottom,
        }]}>
            {!!error && !editing && (
                <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
                    style={[styles.text, styles.error, { backgroundColor: theme.tonal.unread15, color: theme.black.main }]}>
                    {t(error)}
                </Text>
            )}
            {!loading && plan && (
                <View style={styles.fixedSummary}>
                    <StudyPlanCredits plan={progress} timetableReady={timetableReady} />
                    <View style={styles.filters}>
                        <SegmentedTabControl
                            options={FILTERS.map(key => ({ key, label: t(key) }))}
                            selectedIndex={FILTERS.indexOf(filter)}
                            onChange={index => {
                                const next = FILTERS[index];
                                if (next === filter) return;
                                trigger('selection');
                                logToFirebase('study_plan_filter', { filter_type: ['all', 'pending', 'ongoing', 'completed'][index] });
                                setFilterSnapshot(next === '全部' ? null : { plan, selectedCodes, years: progress.years });
                                setFilter(next);
                                rememberView({ filter: next });
                            }}
                            inset
                            medium
                            fullWidth
                        />
                    </View>
                </View>
            )}
            {loading ? <ActivityIndicator color={theme.themeColor} /> : loadFailed ? (
                action('重試', () => {
                    setLoading(true);
                    setLoadAttempt(value => value + 1);
                })
            ) : plan ? (
                <StudyPlanTree
                    key={filter}
                    initialView={view.current[filter]}
                    onViewChange={(changes, delay) => {
                        if (view.current.filter && view.current.filter !== filter) return;
                        rememberView({ filter, [filter]: { ...view.current[filter], ...changes } }, delay);
                    }}
                    planReady={coursePlan.planReady || !!coursePlan.planLoadError}
                    filter={filter}
                    filterSnapshot={filterSnapshot?.plan === plan ? filterSnapshot : null}
                    plan={progress}
                    alignedCredits={alignedCredits}
                    offeringIndex={offeringIndex}
                    historyPeriod={historyPeriod}
                    selectedCodes={selectedCodes}
                    onToggle={toggle}
                    busy={busy}
                    {...timetable}
                    listHeader={(plan.partial || (planLevel && programmeLevel !== planLevel)) ? (
                        <View style={styles.listHeader}>
                            {plan.partial && (
                                <View style={[styles.notice, { backgroundColor: theme.featureIconTones.orange.background }]}>
                                    <Info weight="duotone" size={scale(18)} color={theme.featureIconTones.orange.foreground} />
                                    <View style={styles.noticeCopy}>
                                        <Text style={[styles.noticeTitle, { color: theme.black.main }]}>
                                            {t('已匯入 {{amount}} 科', { amount: Object.keys(plan.courses).length })}
                                        </Text>
                                        <Text style={[styles.caption, { color: theme.black.second }]}>
                                            {t(!plan.major ? '缺少主修代碼，暫時無法配對班別。'
                                                : missingFaculty(plan.major) ? '缺少學院代碼，班別提示只按專業代碼配對。'
                                                    : '部分資料可能缺漏。如要補齊，請在 ISW 點選 Print，複製整個列印頁面後重新匯入。')}
                                        </Text>
                                    </View>
                                </View>
                            )}
                            {planLevel && programmeLevel !== planLevel && (
                                <ScalePressable
                                    accessibilityRole="button"
                                    disabled={busy}
                                    style={[styles.notice, { backgroundColor: theme.tonal.primary15 }]}
                                    onPress={() => { trigger(); setError(''); switchToPlanLevel(); }}>
                                    <Info weight="duotone" size={scale(18)} color={theme.accentForeground} />
                                    <View style={styles.noticeCopy}>
                                        <Text style={[styles.caption, { color: theme.black.second }]}>
                                            {t(planLevel === PROGRAMME_LEVELS.postgraduate
                                                ? '這是研究生修讀計劃，目前使用本科課表。'
                                                : '這是本科修讀計劃，目前使用研究生課表。')}
                                        </Text>
                                        <Text style={[styles.noticeTitle, { color: theme.accentForeground }]}>
                                            {t(planLevel === PROGRAMME_LEVELS.postgraduate ? '切換至研究生課表' : '切換至本科課表')}
                                        </Text>
                                    </View>
                                </ScalePressable>
                            )}
                        </View>
                    ) : null}
                    listFooter={(
                        <View style={styles.listFooter}>
                            <SheetActionButton
                                variant="tonal"
                                label={t('重新匯入')}
                                disabled={busy}
                                onPress={() => {
                                    setError('');
                                    logToFirebase('study_plan_manage', { action: 'reimport' });
                                    setEditing(true);
                                }}
                            />
                            <View style={styles.row}>
                                {action('刪除 study plan', confirmDelete, theme.unreadForeground)}
                            </View>
                        </View>
                    )}
                />
            ) : null}
            {!loading && !loadFailed && (
                <StudyPlanImport
                    initialImport={!plan}
                    visible={editing}
                    busy={busy}
                    error={error}
                    onOpen={() => setEditing(true)}
                    onImport={importPlan}
                    onClose={() => {
                        setEditing(false);
                        setError('');
                    }}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, width: '100%', maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center' },
    fixedSummary: { paddingHorizontal: scale(10), paddingBottom: scale(8) },
    filters: { marginTop: scale(8) },
    listHeader: { paddingBottom: scale(12), gap: scale(12) },
    listFooter: { paddingTop: scale(12), gap: scale(12) },
    notice: { flexDirection: 'row', marginTop: scale(8), padding: scale(12), borderRadius: scale(12), gap: scale(8) },
    noticeCopy: { flex: 1, gap: scale(4) },
    noticeTitle: { ...uiStyle.defaultText, fontSize: scale(13), fontWeight: '600' },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: scale(12), justifyContent: 'space-between' },
    text: { ...uiStyle.defaultText, fontSize: scale(13) },
    caption: { ...uiStyle.defaultText, fontSize: scale(12) },
    action: { padding: scale(12) },
    error: { padding: scale(12), marginHorizontal: scale(16), marginBottom: scale(10), borderRadius: scale(12) },
});
