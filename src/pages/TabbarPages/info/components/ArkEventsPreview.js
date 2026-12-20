import React, { memo, useCallback, useContext } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import ArkEventRow from './ArkEventRow';

import { NavigationContext } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

const staticStyles = StyleSheet.create({
    container: {
        width: '100%',
        borderRadius: scale(14),
        paddingVertical: scale(4),
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: scale(16),
        paddingVertical: scale(10),
    },
    allButton: {
        flexDirection: 'row',
        alignItems: 'center',
        columnGap: scale(2),
        paddingVertical: scale(4),
        paddingLeft: scale(8),
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginLeft: scale(16),
    },
    stateWrap: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(16),
        paddingVertical: verticalScale(14),
    },
});

const getEventKey = item => (
    item?._id || item?.id || `${item?.title}-${item?.startdatetime}`
);

const ArkEventsPreview = ({ events = [], ongoingCount = 0, loading = false, error = false, searchQuery = '', total = 0 }) => {
    const navigation = useContext(NavigationContext);
    const { theme } = useTheme();
    const { t } = useTranslation('common');
    const { white, black, themeColor, viewShadow, tonal } = theme;

    const allLabel = searchQuery ? t('全部 {{count}} 項', { count: total }) : t('全部');
    const handlePressAll = useCallback(() => {
        trigger();
        navigation.push('ArkEvents', { searchQuery });
    }, [navigation, searchQuery]);

    const renderBody = () => {
        if (loading && !events.length) {
            return (
                <View style={staticStyles.stateWrap}>
                    <ActivityIndicator size="small" color={themeColor} />
                </View>
            );
        }
        if (error && !events.length) {
            return (
                <View style={staticStyles.stateWrap}>
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: black.third,
                            fontSize: scale(13),
                            textAlign: 'center',
                        }}>
                        {t('活動資料載入失敗，請檢查網絡後再試')}
                    </Text>
                </View>
            );
        }
        if (events.length === 0) {
            return (
                <View style={staticStyles.stateWrap}>
                    <Text
                        style={{
                            ...uiStyle.defaultText,
                            color: black.third,
                            fontSize: scale(13),
                            textAlign: 'center',
                        }}>
                        {t('暫無活動')}
                    </Text>
                </View>
            );
        }
        return (
            <View>
                {events.map((item, index) => (
                    <View key={String(getEventKey(item))}>
                        {index > 0 && (
                            <View style={[staticStyles.divider, { backgroundColor: tonal.primary15 }]} />
                        )}
                        <ArkEventRow event={item} />
                    </View>
                ))}
            </View>
        );
    };

    return (
        <View style={[staticStyles.container, { backgroundColor: white, ...viewShadow }]}>
            <View style={staticStyles.header}>
                <Text
                    style={{
                        ...uiStyle.defaultText,
                        color: black.main,
                        fontSize: scale(15),
                        fontWeight: '700',
                    }}>
                    {t('ARK 活動')}
                </Text>
                {ongoingCount > 0 && (
                    <Text
                        numberOfLines={1}
                        style={{
                            ...uiStyle.defaultText,
                            flex: 1,
                            marginLeft: scale(8),
                            color: black.third,
                            fontSize: scale(12),
                        }}>
                        {t('{{count}} 項進行中', { count: ongoingCount })}
                    </Text>
                )}
                {(!searchQuery || total > events.length) && (
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={allLabel}
                        style={staticStyles.allButton}
                        onPress={handlePressAll}>
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                color: themeColor,
                                fontSize: scale(13),
                                fontWeight: '600',
                            }}>
                            {allLabel}
                        </Text>
                        <PhosphorFeatureIcon weight="regular" name="caret-right" size={scale(14)} color={themeColor} />
                    </ScalePressable>
                )}
            </View>
            {renderBody()}
        </View>
    );
};

export default memo(ArkEventsPreview);
