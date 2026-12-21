import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import ActionSheet, { ScrollView as SheetScrollView } from '../../../../../components/ControlledActionSheet';
import ScalePressable from '../../../../../components/ScalePressable';
import Text from '../../../../../components/AppText';
import TextInput from '../../../../../components/AppTextInput';
import SheetActionButton from '../../../../../components/SheetActionButton';
import AnimatedActionIcon from '../../../../../components/AnimatedActionIcon';
import { useTheme } from '../../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../../contexts/ReducedMotionContext';
import { logToFirebase } from '../../../../../utils/firebaseAnalytics';
import { useWindowSizeClass } from '../../../../../utils/windowSizeClass';

import CourseImportEmptyState from '../../components/CourseImportEmptyState';
import { Header, Step, styles as guide } from '../../components/CourseImportGuide';
import openStudyPlan from './openStudyPlan';

export default function StudyPlanImport({ initialImport, visible, onOpen, onImport, busy, error, onClose }) {
    const { t } = useTranslation('studyPlan');
    const { theme } = useTheme();
    const { black } = theme;
    const tint = theme.isLight ? theme.sheetAction : theme.themeColor;
    const { height } = useWindowSizeClass();
    const reducedMotion = useAppReducedMotion();
    const focused = useIsFocused();
    const sheet = useRef(null);
    const openingISW = useRef(false);
    const session = useRef(0);
    const [text, setText] = useState('');
    const [reading, setReading] = useState(false);
    const [pasteError, setPasteError] = useState('');
    const inputLogged = useRef(false);
    const mode = initialImport ? 'first' : 'reimport';
    const body = [guide.body, { color: black.second }];

    useEffect(() => () => { session.current += 1; }, [focused, visible]);

    const handleClose = async () => {
        Keyboard.dismiss();
        if (openingISW.current && focused && visible) {
            openingISW.current = false;
            const current = session.current;
            // 等原生面板收起後才開瀏覽器，返回同一頁時沿用草稿。
            await new Promise(resolve => setTimeout(resolve, 100));
            if (current !== session.current) return;
            await openStudyPlan(mode);
            if (current === session.current) sheet.current?.show();
            return;
        }
        openingISW.current = false;
        session.current += 1;
        setReading(false);
        setPasteError('');
        setText('');
        inputLogged.current = false;
        onClose();
    };

    const changeText = value => {
        setPasteError('');
        setText(value);
        if (!inputLogged.current && value.trim()) {
            inputLogged.current = true;
            logToFirebase('study_plan_input', { mode });
        }
    };

    const paste = async () => {
        const current = session.current;
        setReading(true);
        try {
            const value = await Clipboard.getStringAsync();
            if (current !== session.current) return;
            if (value.trim()) changeText(value);
            else setPasteError('剪貼簿沒有內容，請先複製 Study Plan。');
        } catch {
            if (current === session.current) setPasteError('未能讀取剪貼簿，請手動貼上 Study Plan。');
        } finally {
            if (current === session.current) setReading(false);
        }
    };

    const importStudyPlan = async () => {
        Keyboard.dismiss();
        await onImport(text);
    };

    return (
        <>
            {initialImport && (
                <ScrollView contentContainerStyle={styles.empty} bounces={false}>
                    <CourseImportEmptyState
                        studyPlan
                        title={t('建立模擬 Study Plan')}
                        description={t('查看已修和待修科目，\n規劃餘下的學分。')}
                        replayLabel={t('重播修讀清單動畫')}
                        onImport={onOpen}
                    />
                </ScrollView>
            )}
            <ActionSheet
                ref={sheet}
                visible={visible && focused}
                animated={!reducedMotion}
                gestureEnabled={!busy}
                closable={!busy}
                containerStyle={{ ...styles.sheet, backgroundColor: theme.bg_color }}
                indicatorStyle={{ ...styles.indicator, backgroundColor: black.third }}
                onClose={handleClose}>
                <View style={[guide.content, { maxHeight: height * 0.8 }]}>
                    <Header
                        title={initialImport ? t('從 ISW 匯入', { ns: 'timetable' }) : t('重新匯入')}
                        disabled={busy}
                        onClose={() => sheet.current?.hide()}
                    />
                    <KeyboardAwareScrollView
                        ScrollViewComponent={SheetScrollView}
                        keyboardShouldPersistTaps="handled"
                        keyboardDismissMode="on-drag"
                        bounces={false}
                        contentContainerStyle={guide.summary}>
                        {!initialImport && (
                            <Text style={body}>{t('匯入後會取代原有 Study Plan，同一專業仍可保留待修科目的勾選。')}</Text>
                        )}
                        <View style={[guide.instructions, { backgroundColor: theme.white }]}>
                            <Step number={1}>
                                <ScalePressable
                                    accessibilityRole="link"
                                    style={guide.login}
                                    disabled={busy || reading}
                                    hitSlop={scale(6)}
                                    onPress={() => {
                                        openingISW.current = true;
                                        sheet.current?.hide();
                                    }}>
                                    <Text style={[guide.heading, { color: tint }]}>{t('開啟 ISW Study Plan')}</Text>
                                    <AnimatedActionIcon name="external" size={scale(17)} color={tint} />
                                </ScalePressable>
                            </Step>
                            <Step number={2}>
                                <Text style={body}>{t('登入後，點右上角的 Print，再於列印頁面全選並複製。')}</Text>
                            </Step>
                            <Step number={3}>
                                <Text style={body}>{t('貼上 Study Plan')}</Text>
                            </Step>
                        </View>
                        <TextInput
                            accessibilityLabel={t('貼上 Study Plan')}
                            multiline
                            selectTextOnFocus
                            editable={!busy && !reading}
                            autoCorrect={false}
                            autoCapitalize="none"
                            placeholder={t('在這裏貼上列印頁面的內容')}
                            placeholderTextColor={black.third}
                            onChangeText={changeText}
                            value={text}
                            style={[guide.input, { backgroundColor: theme.white, color: black.main }]}
                        />
                        {!!(pasteError || error) && (
                            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[guide.body, { color: theme.unreadForeground }]}>
                                {t(pasteError || error)}
                            </Text>
                        )}
                        {text.trim() ? (
                            <SheetActionButton
                                label={initialImport ? t('確認匯入 Study Plan') : t('確認替換 Study Plan')}
                                disabled={busy}
                                busy={busy}
                                onPress={importStudyPlan}
                            />
                        ) : (
                            <SheetActionButton
                                label={t('從剪貼簿貼上')}
                                disabled={reading || busy}
                                busy={reading}
                                onPress={paste}
                            />
                        )}
                        {initialImport && (
                            <Text style={[guide.credits, { color: black.third }]}>
                                {t('勾選課程僅供個人規劃，不會同步至校方系統。')}
                            </Text>
                        )}
                    </KeyboardAwareScrollView>
                </View>
            </ActionSheet>
        </>
    );
}

const styles = StyleSheet.create({
    empty: { flexGrow: 1 },
    sheet: { borderTopLeftRadius: scale(24), borderTopRightRadius: scale(24) },
    indicator: { width: scale(34), height: verticalScale(3.5), marginTop: verticalScale(8) },
});
