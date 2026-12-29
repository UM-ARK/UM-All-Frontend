import React from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { useTheme, uiStyle } from '../../../../components/ThemeContext';
import { getOfferingStatus } from '../../../../utils/courseOfferings';

function getPrefix(t, { kind, alias, sem }) {
    switch (kind) {
        case 'first': return t('首次開課');
        case 'recent': return t('近期新開');
        case 'alias': return t('原 {{code}}', { code: alias });
        case 'returning': return t('久未重開');
        case 'every': return t('每學期開課');
        case 'usual': return t('通常 Sem {{sem}}', { sem });
        default: return '';
    }
}

export default function CourseOfferingPill({ history, code, period, onPress }) {
    const { theme } = useTheme();
    const { t } = useTranslation('studyPlan');
    const status = getOfferingStatus(history, code, period);
    const { kind } = status;
    const count = history.periods.length;
    const title = t('歷年開課紀錄');
    const times = count ? t(history.complete ? '曾開 {{times}} 次' : '至少開過 {{times}} 次', { times: count, count }) : title;
    const label = [getPrefix(t, status), times].filter(Boolean).join(' · ');
    const tone = kind === 'first' || kind === 'recent' ? theme.featureIconTones.orange
        : kind === 'alias' ? { foreground: theme.accentForeground, background: theme.tonal.primary15 }
            : kind === 'unknown' || kind === 'partial' || kind === 'returning'
                ? { foreground: theme.black.second, background: theme.pressOverlay }
                : { foreground: theme.successForeground, background: theme.tonal.success15 };
    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={title}
            hitSlop={scale(4)}
            style={[styles.pill, { backgroundColor: tone.background }]}
            onPress={onPress}>
            <Text style={[uiStyle.defaultText, styles.label, { color: tone.foreground }]}>{label}</Text>
            <CaretRight size={scale(12)} color={tone.foreground} weight="regular" />
        </ScalePressable>
    );
}

const styles = StyleSheet.create({
    pill: {
        alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: scale(3),
        marginTop: scale(8), paddingHorizontal: scale(10), paddingVertical: scale(5), borderRadius: scale(16),
    },
    label: { flexShrink: 1, fontSize: scale(11), fontWeight: '600' },
});
