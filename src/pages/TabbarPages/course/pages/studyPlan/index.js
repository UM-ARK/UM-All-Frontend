import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../../components/AppText';
import ScalePressable from '../../../../../components/ScalePressable';
import SegmentedTabControl from '../../../../../components/SegmentedTabControl';
import { useTheme, uiStyle } from '../../../../../components/ThemeContext';
import { getLocalStorage, removeLocalStorageItems, setLocalStorage } from '../../../../../utils/storageKits';
import { trigger } from '../../../../../utils/trigger';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../../../utils/windowSizeClass';
import { useCourseChrome } from '../../context/CourseChromeContext';
import { useCoursePlan } from '../../context/CoursePlanContext';
import { parseTimeToMinutes } from '../../hooks/useConflict';
import StudyPlanCredits from './StudyPlanCredits';
import StudyPlanImport from './StudyPlanImport';
import StudyPlanTree from './StudyPlanTree';
import { parseStudyPlan } from './parseStudyPlan';
import { missingFaculty } from '../../utils/majorCode';
import { getStudyPlanProgress } from './studyPlanProgress';

const STORAGE_KEY = 'ARK_StudyPlan_v1';
const FILTERS = ['全部', '待修', '在修', '已修'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const normalizeCode = code => code.replace(/\s+/g, '').toUpperCase();

function useStudyTimetable(plan) {
    const { planSlots, isHistoricalPeriod } = useCoursePlan();
    const focused = useIsFocused();
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        if (!focused || !plan || isHistoricalPeriod || !planSlots.length) return;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(timer);
    }, [focused, isHistoricalPeriod, plan, planSlots]);

    return useMemo(() => {
        const currentCodes = new Set();
        // 課表按澳門時間排課，歷史學期不標示為正在上課。
        const date = new Date(now + 8 * 3600000);
        const minutes = date.getUTCHours() * 60 + date.getUTCMinutes();
        if (!isHistoricalPeriod) {
            for (const slot of planSlots) {
                if (slot.Day === DAYS[date.getUTCDay()] &&
                    minutes >= parseTimeToMinutes(slot['Time From']) &&
                    minutes < parseTimeToMinutes(slot['Time To'])) {
                    currentCodes.add(normalizeCode(slot['Course Code']));
                }
            }
        }
        return { currentCodes };
    }, [isHistoricalPeriod, now, planSlots]);
}

export default function StudyPlan() {
    const { theme } = useTheme();
    const { t } = useTranslation('studyPlan');
    const { topChromeHeight } = useCourseChrome();
    const insets = useSafeAreaInsets();
    const bottom = useContext(BottomTabBarHeightContext) ?? insets.bottom + 49;
    const listRef = useRef(null);
    const [filter, setFilter] = useState('全部');
    const [filterSnapshot, setFilterSnapshot] = useState(null);
    const [record, setRecord] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const saving = useRef(false);
    const [editing, setEditing] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState(null);
    const visibleRecord = preview ?? record;
    const plan = visibleRecord?.plan;
    const selectedCodes = useMemo(() => new Set(visibleRecord?.selected), [visibleRecord]);
    const { planCredits, isHistoricalPeriod, catalogReady } = useCoursePlan();
    const activeCredits = catalogReady && !isHistoricalPeriod ? planCredits : null;
    const progress = useMemo(() => getStudyPlanProgress(plan, selectedCodes, activeCredits), [plan, selectedCodes, activeCredits]);
    const timetable = useStudyTimetable(plan);

    const reportError = message => {
        setError(message);
        if (Platform.OS !== 'web') Alert.alert('study plan', t(message));
        trigger('error');
    };

    useEffect(() => {
        let cancelled = false;
        getLocalStorage(STORAGE_KEY).then(data => {
            if (cancelled) return;
            if (data instanceof Error) {
                setError('未能載入 study plan，請稍後再試。');
            } else {
                setRecord(data);
            }
            setLoading(false);
        });
        return () => { cancelled = true; };
    }, []);

    const save = async next => {
        if (saving.current) return false;
        saving.current = true;
        setBusy(true);
        const result = next ? await setLocalStorage(STORAGE_KEY, next) : await removeLocalStorageItems([STORAGE_KEY]);
        saving.current = false;
        setBusy(false);
        if (result !== 'ok') {
            reportError('未能儲存變更，請再試一次。');
            return false;
        }
        setError('');
        if (next?.plan !== plan) setFilter('全部');
        setRecord(next);
        setPreview(null);
        setEditing(false);
        return true;
    };

    const importPlan = async text => {
        let next;
        try {
            next = parseStudyPlan(text);
        } catch {
            if (/^Print\s*$/im.test(text) && text.includes('Student Information')) {
                reportError('你複製了普通頁面，部分課程可能未載入。請點右上角的 Print，再於列印頁面全選複製。');
            } else {
                reportError(/(?:Major Requirements|Student Information|Credits Requirements)/i.test(text)
                    ? 'study plan 似乎不完整。請在 ISW 右上角點 Print，再於列印頁面全選、複製並重新貼上。'
                    : '未能識別 study plan，請貼上 ISW study plan 的列印頁面內容。');
            }
            return false;
        }
        const selected = plan?.major && plan.major === next.major
            ? [...selectedCodes].filter(code => next.courses[code] && next.courses[code].status !== 'Complete')
            : [];
        if (next.partial && record) {
            setFilter('全部');
            setPreview({ plan: next, selected });
            setError('');
            setEditing(false);
            return true;
        }
        const saved = await save({ plan: next, selected });
        if (saved) trigger('success');
        return saved;
    };

    const toggle = code => {
        const next = new Set(selectedCodes);
        if (next.has(code)) next.delete(code);
        else next.add(code);
        if (preview) setPreview({ plan, selected: [...next] });
        else save({ plan, selected: [...next] });
    };

    const confirmDelete = () => {
        const title = t('是否刪除？');
        const message = t('此裝置上的 study plan 和勾選紀錄將一併刪除。');
        const onConfirm = async () => {
            trigger();
            if (await save(null)) trigger('success');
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

    const action = (label, onPress, color = theme.accentForeground) => (
        <ScalePressable accessibilityRole="button" disabled={busy} onPress={() => {
            trigger();
            setError('');
            onPress();
        }} style={styles.action}>
            <Text style={[styles.text, { color }]}>{t(label)}</Text>
        </ScalePressable>
    );
    return (
        <View style={[styles.page, { paddingTop: topChromeHeight + scale(10), paddingBottom: bottom }]}>
            {!!error && (
                <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
                    style={[styles.text, styles.error, { backgroundColor: theme.tonal.unread15, color: theme.black.main }]}>
                    {t(error)}
                </Text>
            )}
            {!loading && plan && !editing && (
                <View style={[styles.fixedSummary, { borderBottomColor: theme.featuresScreen.divider }]}>
                    <StudyPlanCredits plan={progress} />
                    <View style={styles.filters}>
                        <SegmentedTabControl
                            options={FILTERS.map(key => ({ key, label: t(key) }))}
                            selectedIndex={FILTERS.indexOf(filter)}
                            onChange={index => {
                                const next = FILTERS[index];
                                if (next === filter) return;
                                trigger('selection');
                                setFilterSnapshot(next === '全部' ? null : { plan, selectedCodes, years: progress.years });
                                setFilter(next);
                                listRef.current?.scrollTo({ y: 0, animated: false });
                            }}
                            inset
                            medium
                            fullWidth
                        />
                    </View>
                </View>
            )}
            {loading ? <ActivityIndicator color={theme.themeColor} /> : !plan || editing ? (
                <StudyPlanImport busy={busy} onImport={importPlan} onCancel={plan ? () => {
                    setEditing(false);
                    setError('');
                } : undefined} />
            ) : (
                <ScrollView ref={listRef} style={styles.list} contentContainerStyle={styles.content}>
                    {(!plan.major || missingFaculty(plan.major)) && (
                        <Text style={[styles.caption, { color: theme.unreadForeground }]}>
                            {plan.major
                                ? t('缺少學院代碼，班別提示只按專業代碼配對。請重新匯入完整的 study plan。')
                                : t('未找到主修代碼，無法配對班別。請重新匯入完整的 study plan。')}
                        </Text>
                    )}
                    {plan.partial && (
                        <View style={[styles.notice, { borderColor: theme.secondThemeColor }]}>
                            <Text style={[styles.text, { color: theme.black.main }]}>
                                {t('已識別 {{amount}} 科，部分資料可能缺漏。請在 ISW 右上角點 Print，再全選複製列印頁面。', { amount: Object.keys(plan.courses).length })}
                            </Text>
                            {preview && <Text style={[styles.caption, { color: theme.black.second }]}>{t('目前為預覽，原有 study plan 尚未被取代。')}</Text>}
                            <View style={styles.row}>
                                {action('重新匯入', () => { setPreview(null); setEditing(true); })}
                                {preview && action('保留原有 study plan', () => setPreview(null))}
                            </View>
                        </View>
                    )}
                    <StudyPlanTree filter={filter} filterSnapshot={filterSnapshot?.plan === plan ? filterSnapshot : null} plan={progress} selectedCodes={selectedCodes} onToggle={toggle} busy={busy} {...timetable} />
                    <ScalePressable
                        accessibilityRole="button"
                        disabled={busy}
                        style={[styles.reimport, { backgroundColor: theme.tonal.primary15 }]}
                        onPress={() => {
                            trigger();
                            setError('');
                            setPreview(null);
                            setEditing(true);
                        }}>
                        <Text style={[styles.reimportLabel, { color: theme.accentForeground }]}>{t('重新匯入')}</Text>
                    </ScalePressable>
                    <View style={styles.row}>
                        {preview ? <>
                            {action('保留原有 study plan', () => setPreview(null))}
                            {action('以部分資料取代原有 study plan', () => save(preview))}
                        </> : action('刪除 study plan', confirmDelete, theme.unreadForeground)}
                    </View>
                </ScrollView>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, width: '100%', maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center' },
    fixedSummary: { paddingHorizontal: scale(14), paddingBottom: scale(6), borderBottomWidth: StyleSheet.hairlineWidth },
    filters: { marginTop: scale(8) },
    list: { flex: 1 },
    content: { paddingHorizontal: scale(14), paddingBottom: scale(16), gap: scale(12) },
    notice: { paddingStart: scale(12), borderStartWidth: scale(3), gap: scale(6) },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: scale(12), justifyContent: 'space-between' },
    text: { ...uiStyle.defaultText, fontSize: scale(13) },
    caption: { ...uiStyle.defaultText, fontSize: scale(12) },
    action: { padding: scale(12) },
    reimport: { minHeight: scale(44), alignItems: 'center', justifyContent: 'center', borderRadius: scale(12) },
    reimportLabel: { ...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600' },
    error: { padding: scale(12), marginHorizontal: scale(16), marginBottom: scale(10), borderRadius: scale(12) },
});
