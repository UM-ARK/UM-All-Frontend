import React, { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';

import AnimatedActionIcon from '../../../../components/AnimatedActionIcon';
import Text from '../../../../components/AppText';
import ControlledActionSheet from '../../../../components/ControlledActionSheet';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../../utils/windowSizeClass';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';
import { isCampusEventEnded } from '../utils/campusFavorites';

export default function CampusFavoriteMenu({ title, record, saved, onClose }) {
    const sheet = useRef(null);
    const { t } = useTranslation('common');
    const { theme } = useTheme();
    const reduced = useAppReducedMotion();
    const { bottom } = useSafeAreaInsets();
    const ended = record.kind === 'event' && isCampusEventEnded(record.item);
    const option = (action, label, icon, filled) => (
        <ScalePressable accessibilityRole="button" style={styles.option} onPress={() => sheet.current?.hide(action)}>
            {icon === 'share'
                ? <AnimatedActionIcon name="share" size={scale(21)} color={theme.accentForeground} />
                : <PhosphorFeatureIcon name={icon} weight={filled ? 'fill' : 'regular'} size={scale(21)} color={theme.accentForeground} />}
            <Text style={[styles.label, { color: theme.black.main }]}>{label}</Text>
        </ScalePressable>
    );
    return (
        <ControlledActionSheet ref={sheet} visible animated={!reduced} gestureEnabled onClose={onClose}
            useBottomSafeAreaPadding={false} indicatorStyle={{ backgroundColor: theme.black.third }}
            containerStyle={{ backgroundColor: theme.bg_color }}>
            <View style={[styles.body, { paddingBottom: bottom + verticalScale(12) }]}>
                <View style={styles.header}>
                    <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, { color: theme.black.second }]}>{title}</Text>
                    <ScalePressable accessibilityRole="button" accessibilityLabel={t('關閉')} style={styles.close}
                        onPress={() => sheet.current?.hide()}>
                        <PhosphorFeatureIcon name="x" weight="regular" size={scale(18)} color={theme.black.second} />
                    </ScalePressable>
                </View>
                {option(saved ? 'remove' : 'save', saved ? t('取消收藏') : t('收藏'), 'bookmark', saved)}
                {!ended && (saved?.pinnedAt
                    ? option('unpin', t('取消置頂'), 'push-pin', true)
                    : option('pin', t('置頂至校園頁'), 'push-pin'))}
                {option('share', t('分享'), 'share')}
            </View>
        </ControlledActionSheet>
    );
}

const styles = StyleSheet.create({
    body: { width: '100%', maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: scale(20) },
    header: { flexDirection: 'row', alignItems: 'center', paddingVertical: verticalScale(6) },
    title: { ...uiStyle.defaultText, flex: 1, fontSize: scale(14), fontWeight: '600' },
    close: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', marginRight: -scale(10) },
    option: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: scale(14) },
    label: { ...uiStyle.defaultText, fontSize: scale(16), fontWeight: '500' },
});
