import React from 'react';
import { StyleSheet } from 'react-native';
import { Plus } from 'phosphor-react-native/src/icons/Plus';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { trigger } from '../../../../utils/trigger';
import CourseImportEmptyState from './CourseImportEmptyState';

export default function TimetableEmptyState({ onImport, onAdd }) {
    const { t } = useTranslation('timetable');
    const { theme } = useTheme();
    const tint = theme.isLight ? theme.sheetAction : theme.themeColor;
    return (
        <CourseImportEmptyState
            title={t('建立模擬課表')}
            description={t('從 ISW 匯入整週課表，\n或手動加課，試排上課時間。')}
            replayLabel={t('重播日曆動畫')}
            onReplay={() => logToFirebase('course_timetable_action', { entry_source: 'empty', action: 'replay' })}
            onImport={() => {
                logToFirebase('course_timetable_action', { entry_source: 'empty', action: 'import' });
                onImport();
            }}>
            <ScalePressable
                accessibilityRole="button"
                style={styles.manual}
                onPress={() => {
                    trigger();
                    logToFirebase('course_timetable_action', { entry_source: 'empty', action: 'add' });
                    onAdd();
                }}>
                <Plus size={scale(17)} color={tint} />
                <Text style={[styles.manualText, { color: tint }]}>{t('手動加課')}</Text>
            </ScalePressable>
        </CourseImportEmptyState>
    );
}

const styles = StyleSheet.create({
    manual: { flexDirection: 'row', columnGap: scale(6), flexGrow: 1, alignItems: 'center' },
    manualText: { ...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600' },
});
