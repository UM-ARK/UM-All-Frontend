import React from 'react';
import { StyleSheet, View } from 'react-native';

import { scale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { GlassView, isLiquidGlassSupported } from '../../../../utils/glassEffect';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';

export const HEADER_ACTION_SIZE = Math.min(scale(38), 44);
export const HEADER_ICON_SIZE = Math.min(scale(20), 24);
const HARBOR_TOPIC_ACTION_ID = 'harbor-topic-action';

export const harborTopicMoreItems = (label, items) => ({ tintColor }) => [
    {
        ...(items?.length
            ? { type: 'menu', menu: { items } }
            : { type: 'button', disabled: true, onPress: () => {} }),
        identifier: HARBOR_TOPIC_ACTION_ID,
        label,
        accessibilityLabel: label,
        icon: { type: 'sfSymbol', name: 'ellipsis' },
        tintColor,
    },
];

const HarborHeaderAction = ({ label, icon, onPress, disabled, badge, primary = false, tintColor, iconWeight }) => {
    const { theme } = useTheme();
    const Surface = isLiquidGlassSupported ? GlassView : View;
    const surfaceProps = isLiquidGlassSupported
        ? { isInteractive: true, tintColor: primary ? (tintColor ?? theme.sheetAction) : undefined }
        : {};
    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityValue={badge ? { text: String(badge) } : undefined}
            hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
            disabled={disabled}
            onPress={() => {
                onPress();
            }}>
            <Surface
                {...surfaceProps}
                style={[
                    styles.headerAction,
                    !isLiquidGlassSupported && theme.viewShadow,
                    !isLiquidGlassSupported && { backgroundColor: primary ? (tintColor ?? theme.sheetAction) : theme.white },
                ]}>
                {icon ? (
                    <PhosphorFeatureIcon
                        name={icon}
                        size={HEADER_ICON_SIZE}
                        color={primary ? theme.trueWhite : tintColor ?? theme.black.second}
                        weight={iconWeight ?? (primary ? 'bold' : 'duotone')}
                    />
                ) : (
                    <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[styles.sessionText, { color: theme.black.second }]}>
                        {label}
                    </Text>
                )}
            </Surface>
            {badge != null ? (
                <View
                    pointerEvents="none"
                    style={[
                        badge ? styles.chatUnreadBadge : styles.loginPromptBadge,
                        { backgroundColor: tintColor ?? theme.unread },
                    ]}>
                    {badge ? (
                        <Text style={[styles.chatUnreadText, { color: theme.trueWhite }]}>
                            {badge}
                        </Text>
                    ) : null}
                </View>
            ) : null}
        </ScalePressable>
    );
};

const styles = StyleSheet.create({
    headerAction: {
        width: HEADER_ACTION_SIZE,
        height: HEADER_ACTION_SIZE,
        borderRadius: HEADER_ACTION_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    chatUnreadBadge: {
        position: 'absolute',
        top: scale(1),
        right: scale(0),
        minWidth: scale(13),
        height: scale(13),
        borderRadius: scale(7),
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(3),
    },
    chatUnreadText: {
        ...uiStyle.defaultText,
        fontSize: scale(8),
        fontWeight: '700',
    },
    sessionText: {
        ...uiStyle.defaultText,
        maxWidth: '90%',
        fontSize: scale(10),
        fontWeight: '700',
    },
    loginPromptBadge: {
        position: 'absolute',
        top: scale(2),
        right: scale(1),
        width: scale(6),
        height: scale(6),
        borderRadius: scale(3),
    },
});

export default HarborHeaderAction;
