import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import * as Clipboard from 'expo-clipboard';
import moment from 'moment';
import { X } from 'phosphor-react-native/src/icons/X';
import { useTranslation } from 'react-i18next';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { scale, verticalScale } from 'react-native-size-matters';

import AnimatedActionIcon from '../../../../components/AnimatedActionIcon';
import { ScrollView as SheetScrollView } from '../../../../components/ControlledActionSheet';
import SegmentedTabControl from '../../../../components/SegmentedTabControl';
import Text from '../../../../components/AppText';
import TextInput from '../../../../components/AppTextInput';
import ScalePressable from '../../../../components/ScalePressable';
import SheetActionButton from '../../../../components/SheetActionButton';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { openLink } from '../../../../utils/browser';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { UM_ISW, UM_ISW_NEW } from '../../../../utils/pathMap';
import { trigger } from '../../../../utils/trigger';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
import { useCoursePlan } from '../context/CoursePlanContext';
import { importTimetable, showPlanError } from '../pages/courseSim/utils/importTimetable';
import { normalizeImportText, parseTimetableImport } from '../utils/parseImportData';
import { resolveCoursePlan } from '../utils/resolveCoursePlan';

function Header({ title, onClose }) {
    const { theme } = useTheme();
    const { t } = useTranslation('timetable');
    return (
        <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: theme.black.main }]}>{title}</Text>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={t('關閉')}
                hitSlop={scale(10)}
                onPress={() => {
                    trigger();
                    onClose();
                }}>
                <X size={scale(20)} color={theme.black.second} weight="regular" />
            </ScalePressable>
        </View>
    );
}

function MeetingValues({ meetings, counterparts, byDay }) {
    const { theme } = useTheme();
    const highlight = [styles.highlight, { color: theme.unread }];
    const value = (current, other) => current && other && current !== other
        ? <Text style={highlight}>{current}</Text>
        : current;

    return (
        <Text style={[styles.body, styles.value, { color: theme.black.second }]}>
            {meetings.map((meeting, index) => {
                const other = counterparts[index];
                return (
                    <React.Fragment key={index}>
                        {index > 0 && '\n'}
                        {byDay && <>{value(meeting.day, other?.day)}{'  '}</>}
                        {value(meeting.from, other?.from)}–{value(meeting.to, other?.to)}
                        {meeting.room && <>{'  '}{value(meeting.room, other?.room)}</>}
                    </React.Fragment>
                );
            })}
        </Text>
    );
}

export function TimetableDifferences({ onClose, children }) {
    const { theme } = useTheme();
    const { t } = useTranslation('timetable');
    const { height } = useWindowSizeClass();
    const { timetableDifferences, catalogMetadata } = useCoursePlan();
    const first = timetableDifferences[0];
    const labels = { day: t('星期'), time: t('時間'), room: t('課室') };
    const body = [styles.body, { color: theme.black.second }];
    const caption = [styles.caption, { color: theme.black.third }];

    return (
        <View style={[styles.content, { height: height * 0.73 }]}>
            <Header title={t('課表資料有出入')} onClose={onClose} />
            <FlashList
                renderScrollComponent={SheetScrollView}
                data={timetableDifferences}
                keyExtractor={item => `${item.code}-${item.section}-${item.type}`}
                ListHeaderComponent={first ? (
                    <View style={styles.summary}>
                        <Text style={body}>
                            {t('校方資料可能尚未同步，或導入後安排有變。模擬課表沿用 ARK 資料，上課前請查看最新 Timetable 和校方電郵。')}
                        </Text>
                        {timetableDifferences.some(item => !item.byDay) && (
                            <Text style={body}>{t('部分課節未能辨認星期，只比對時間和課室。')}</Text>
                        )}
                        <Text style={caption}>
                            {t('{{source}} 導入於 {{date}}', {
                                source: first.source, date: moment(first.importedAt).format('YYYY-MM-DD HH:mm'),
                            })}
                            {`  ·  ARK ${catalogMetadata.active.updateTime}`}
                        </Text>
                    </View>
                ) : null}
                ListEmptyComponent={<Text style={body}>{t('目前沒有課表差異。')}</Text>}
                renderItem={({ item }) => (
                    <View style={[styles.card, { backgroundColor: theme.white }]}>
                        <Text style={[styles.heading, { color: theme.black.main }]}>
                            {`${item.code} (${item.section}) · ${item.type}`}
                        </Text>
                        <Text style={caption}>
                            {t('{{fields}}不同', { fields: item.fields.map(key => labels[key]).join(' / ') })}
                        </Text>
                        <View style={styles.row}>
                            <Text style={[styles.source, { color: theme.themeColor }]}>{item.source}</Text>
                            <MeetingValues meetings={item.imported} counterparts={item.catalog} byDay={item.byDay} />
                        </View>
                        <View style={styles.row}>
                            <Text style={[styles.source, { color: theme.black.second }]}>ARK</Text>
                            <MeetingValues meetings={item.catalog} counterparts={item.imported} byDay={item.byDay} />
                        </View>
                    </View>
                )}
                ListFooterComponent={<>{children}</>}
            />
        </View>
    );
}

const sectionLabel = item => `${item['Course Code']} (${item.Section})`;

function Step({ number, children }) {
    const { theme } = useTheme();
    return (
        <View style={styles.step}>
            <View style={[styles.number, { backgroundColor: theme.tonal.primary15 }]}>
                <Text style={[styles.heading, { color: theme.themeColor }]}>{number}</Text>
            </View>
            <View style={styles.stepCopy}>{children}</View>
        </View>
    );
}

export function TimetableReimport({ onClose, onOpenISW, initialImport = false, initialText = '', useSIWeb = true, setUseSIWeb }) {
    const { t } = useTranslation('timetable');
    const { theme } = useTheme();
    const { height } = useWindowSizeClass();
    const { planScope, activeCoursePeriod, storedPlanItems, sectionsByCourseCode, importFromISW } = useCoursePlan();
    const [text, setText] = useState(initialText);
    const [saveState, setSaveState] = useState('idle');
    const [readingClipboard, setReadingClipboard] = useState(false);
    const [replacing, setReplacing] = useState(false);
    const saving = saveState !== 'idle';
    const saved = saveState === 'saved';
    const willReplace = saving ? replacing : !initialImport || storedPlanItems.length > 0;
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    const tint = theme.isLight ? theme.sheetAction : theme.themeColor;
    const entry = initialImport ? 'import' : 'reimport';
    const logAction = action => logToFirebase('course_timetable_action', { entry_source: entry, action });
    const paste = async () => {
        if (readingClipboard) return;
        logAction('paste');
        setReadingClipboard(true);
        try {
            const value = normalizeImportText(await Clipboard.getStringAsync()).trim();
            if (!mounted.current) return;
            if (value) setText(current => current || value);
            else Alert.alert('', t('剪貼簿沒有內容，請先複製課表。'));
        } catch {
            if (mounted.current) Alert.alert('', t('未能讀取剪貼簿，請手動貼上課表。'));
        } finally {
            if (mounted.current) setReadingClipboard(false);
        }
    };
    const preview = useMemo(() => {
        const { items, status } = parseTimetableImport(text, activeCoursePeriod);
        if (!items) return { status };
        const { planList } = resolveCoursePlan({ scope: planScope, items }, planScope, sectionsByCourseCode);
        const incoming = new Set(items.map(sectionLabel));
        return {
            count: items.length,
            unmatched: items.filter(item => !planList.includes(item)).map(sectionLabel),
            removed: storedPlanItems.map(sectionLabel).filter(label => !incoming.has(label)),
            canSave: planList.length > 0,
        };
    }, [text, activeCoursePeriod, storedPlanItems, planScope, sectionsByCourseCode]);

    const submit = async () => {
        if (!preview.canSave || saving) return;
        logAction('confirm');
        Keyboard.dismiss();
        setReplacing(willReplace);
        setSaveState('saving');
        let imported;
        try {
            imported = await importTimetable(text, setText, importFromISW, async () => {
                if (!mounted.current) return;
                trigger('success');
                setSaveState('saved');
                // 保留原有預覽高度，讓成功提示在按鈕原位短暫停留。
                await new Promise(resolve => setTimeout(resolve, 600));
            });
        } catch {
            showPlanError('failed');
        }
        // 儲存期間可滑走面板，舊請求完成時不能關閉其後開啟的選單。
        if (!mounted.current) return;
        if (imported) onClose();
        else setSaveState('idle');
    };
    const openISW = () => onOpenISW(() => {
        logToFirebase('funcUse', { funcName: 'timetable_isw' });
        return openLink(useSIWeb ? UM_ISW : UM_ISW_NEW);
    }, text);
    const body = [styles.body, { color: theme.black.second }];

    return (
        <View style={[styles.content, { maxHeight: height * 0.8 }]}>
            <Header
                title={initialImport ? t('從 ISW 匯入') : t('重新導入課表')}
                onClose={() => {
                    logAction('close');
                    onClose();
                }}
            />
            <KeyboardAwareScrollView
                ScrollViewComponent={SheetScrollView}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                bounces={false}
                contentContainerStyle={styles.summary}>
                {willReplace && (
                    <Text style={body}>{t('貼上最新的整週課表。確認後會替換目前的模擬課表，包括手動加入的課程。')}</Text>
                )}
                <View style={[styles.instructions, { backgroundColor: theme.white }]}>
                    <SegmentedTabControl
                        options={[
                            { key: 'siapp', label: 'SIAPP' },
                            { key: 'siweb', label: 'SIWeb' },
                        ]}
                        selectedIndex={useSIWeb ? 1 : 0}
                        onChange={index => {
                            if ((index === 1) === useSIWeb) return;
                            trigger('selection');
                            logAction(index === 1 ? 'siweb' : 'siapp');
                            setUseSIWeb(index === 1);
                        }}
                        inset
                        medium
                        fullWidth
                    />
                    {useSIWeb && (
                        <Text style={[styles.caption, { color: theme.black.third }]}>
                            {t('SIWeb 只限澳大內網登入，校外請用 SIAPP。')}
                        </Text>
                    )}
                    <Step number={1}>
                        <ScalePressable accessibilityRole="link" style={styles.login} disabled={saving || readingClipboard} onPress={openISW} hitSlop={scale(6)}>
                            <Text style={[styles.heading, { color: tint }]}>{t(useSIWeb ? '登入 SIWeb' : '登入 SIAPP')}</Text>
                            <AnimatedActionIcon key={String(useSIWeb)} name="external" size={scale(17)} color={tint} />
                        </ScalePressable>
                    </Step>
                    <Step number={2}>
                        <Text style={body}>
                            {t(useSIWeb
                                ? '登入後，點擊左側選單的「Timetable」，全選並複製課表。'
                                : '開啟 Timetable Calendar，點擊周視圖，全選並複製課表。')}
                        </Text>
                    </Step>
                    <Step number={3}>
                        <Text style={body}>{t('貼上課表')}</Text>
                    </Step>
                </View>
                <TextInput
                    multiline
                    selectTextOnFocus
                    editable={!saving}
                    autoCorrect={false}
                    autoCapitalize="none"
                    placeholder={t('在這裏貼上複製的課表')}
                    placeholderTextColor={theme.black.third}
                    value={text}
                    onChangeText={value => setText(normalizeImportText(value))}
                    style={[styles.input, { backgroundColor: theme.white, color: theme.black.main }]}
                />
                {!!text && (
                    <Text style={body}>
                        {preview.status === 'wrongPeriod'
                            ? t('貼上的課表與目前學期不同，請先切換學期。')
                            : preview.status === 'invalid' ? t('導入格式錯誤')
                                : t('將導入 {{num}} 個班別', { num: preview.count })}
                    </Text>
                )}
                {preview.unmatched?.length > 0 && (
                    <Text style={body}>{t('未能顯示的班別：{{sections}}', { sections: preview.unmatched.join('、') })}</Text>
                )}
                {preview.canSave && preview.removed.length > 0 && (
                    <Text style={[styles.body, { color: theme.unread }]}>
                        {t('將移除：{{sections}}', { sections: preview.removed.join('、') })}
                    </Text>
                )}
                {initialImport && !text ? (
                    <SheetActionButton
                        label={t('從剪貼簿貼上並預覽')}
                        busy={readingClipboard}
                        disabled={readingClipboard}
                        onPress={paste}
                    />
                ) : (
                    <SheetActionButton
                        label={willReplace
                            ? saved ? t('已替換課表') : saving ? t('正在替換課表…') : t('確認替換課表')
                            : saved ? t('已導入到模擬課表') : saving ? t('正在匯入課表…') : t('確認匯入課表')}
                        busy={saveState === 'saving'}
                        checked={saved}
                        disabled={!preview.canSave || saving}
                        onPress={submit}
                    />
                )}
                {initialImport && (
                    <Text style={[styles.credits, { color: theme.black.third }]}>
                        {t('如有問題，請聯絡 umacark@gmail.com')}{'\n'}
                        {t('靈感源自 kchomacau、Raywong 的「課表模擬」開源專案。')}
                    </Text>
                )}
            </KeyboardAwareScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    content: { paddingHorizontal: scale(14), paddingBottom: verticalScale(10) },
    header: {
        flexDirection: 'row', alignItems: 'center', columnGap: scale(12),
        paddingVertical: verticalScale(10), paddingHorizontal: scale(4),
    },
    title: { ...uiStyle.defaultText, flex: 1, fontSize: scale(18), fontWeight: '700' },
    body: { ...uiStyle.defaultText, fontSize: scale(13), lineHeight: scale(19) },
    caption: { ...uiStyle.defaultText, fontSize: scale(12) },
    summary: { rowGap: verticalScale(8), paddingBottom: verticalScale(12) },
    card: {
        borderRadius: scale(14), padding: scale(14),
        marginBottom: verticalScale(10), rowGap: verticalScale(4),
    },
    heading: { ...uiStyle.defaultText, fontSize: scale(15), fontWeight: '600' },
    row: { flexDirection: 'row', columnGap: scale(8), marginTop: verticalScale(4) },
    source: { ...uiStyle.defaultText, width: scale(50), fontSize: scale(13), lineHeight: scale(19), fontWeight: '600' },
    value: { flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
    highlight: { fontWeight: '700' },
    instructions: { padding: scale(14), borderRadius: scale(16), rowGap: verticalScale(10) },
    step: { flexDirection: 'row', alignItems: 'flex-start', columnGap: scale(9) },
    stepCopy: { flex: 1, minHeight: scale(22), justifyContent: 'center' },
    number: { width: scale(22), height: scale(22), borderRadius: scale(11), alignItems: 'center', justifyContent: 'center' },
    login: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', columnGap: scale(5) },
    input: {
        ...uiStyle.defaultText, borderRadius: scale(14), padding: scale(12), textAlignVertical: 'top',
        fontSize: scale(13), height: verticalScale(102),
    },
    credits: { ...uiStyle.defaultText, fontSize: scale(11), textAlign: 'center', marginTop: verticalScale(6) },
});
