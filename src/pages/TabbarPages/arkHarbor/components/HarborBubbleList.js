import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useRecyclingState } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import moment from 'moment-timezone';
import { scale, verticalScale } from 'react-native-size-matters';
import Svg, { Path } from 'react-native-svg';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { HarborFullState } from './HarborListStates';
import HarborSwipeAction from './HarborSwipeAction';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { withHexAlpha } from '../../../../components/TopScrollEdgeBackdrop';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborBubbleBackground from '../topicDetail/HarborBubbleBackground';
import { getBubbleAuthorColor } from '../topicDetail/HarborBubbleQuote';
import { HarborReactionIcon } from '../topicDetail/HarborReactionControl';
import { HarborBubbleLabel } from '../topicDetail/HarborReplyBubble';

export const HarborListBackground = ({ headerHeight }) => {
    const { theme } = useTheme();
    const tint = theme.harborWallpaper.topLeft;
    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <HarborBubbleBackground />
            <LinearGradient
                colors={[tint, withHexAlpha(tint, 0.86), withHexAlpha(tint, 0)]}
                locations={[0, 0.65, 1]}
                style={{ height: headerHeight + verticalScale(34) }}
            />
        </View>
    );
};

// 用相鄰兩項的澳門日期分隔，保留原有的排序、分頁和項目識別碼。
const dayOf = item => {
    const value = item?.createdAt || item?.created_at;
    const date = value ? moment.tz(value, 'Asia/Macau') : null;
    return date?.isValid() ? date.format('YYYY/MM/DD') : '';
};

export const HarborListBubble = ({
    item, previous, leading, savedIcon, onPress, accessibilityLabel, children, swipeAction,
}) => {
    const { theme } = useTheme();
    const day = dayOf(item);
    const bubble = (
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel}
                accessibilityActions={swipeAction ? [{ name: 'removeBookmark', label: swipeAction.label }] : undefined}
                onAccessibilityAction={swipeAction ? event => {
                    if (event.nativeEvent.actionName === 'removeBookmark') {
                        swipeAction.onPress();
                    }
                } : undefined}
                onPress={onPress}
                style={styles.row}>
                {leading}
                <View style={[
                    styles.bubble,
                    savedIcon ? styles.saved : styles.incoming,
                    { backgroundColor: theme.white },
                ]}>
                    {savedIcon ? (
                        <PhosphorFeatureIcon
                            name={savedIcon}
                            weight="fill"
                            size={scale(18)}
                            color={savedIcon === 'heart' ? theme.featureIconTones.pink.foreground : theme.themeColor}
                        />
                    ) : (
                        <Svg style={styles.tail} width={scale(11)} height={scale(13)} viewBox="0 0 11 13">
                            <Path fill={theme.white} d="M7 0Q7 9 0 13H11V0Z" />
                        </Svg>
                    )}
                    <View style={styles.body}>{children}</View>
                </View>
            </ScalePressable>
    );
    return (
        <>
            {day && day !== dayOf(previous) ? <HarborBubbleLabel>{day}</HarborBubbleLabel> : null}
            {swipeAction ? (
                <HarborSwipeAction {...swipeAction} itemKey={item.id} bubble>
                    {bubble}
                </HarborSwipeAction>
            ) : bubble}
        </>
    );
};

export const HarborListAvatar = ({ username, avatarUrl, icon, color, reaction }) => {
    const { theme } = useTheme();
    const [failed, setFailed] = useRecyclingState(false, [avatarUrl]);
    const accent = color || theme.themeColor;
    const initial = Array.from(String(username || ''))[0]?.toUpperCase();
    const showImage = avatarUrl && !failed;
    return (
        <View style={[styles.avatar, { backgroundColor: initial ? getBubbleAuthorColor(username, theme) : accent }]}>
            {showImage ? (
                <Image
                    source={{ uri: avatarUrl }}
                    recyclingKey={avatarUrl}
                    style={styles.avatar}
                    contentFit="cover"
                    placeholder={theme.imagePlaceholder}
                    onError={() => setFailed(true)}
                />
            ) : initial ? (
                <Text style={[styles.initial, { color: theme.trueWhite }]}>{initial}</Text>
            ) : (
                <PhosphorFeatureIcon name={icon} size={scale(21)} color={theme.trueWhite} />
            )}
            {reaction || initial || showImage ? (
                <View style={[styles.badge, { backgroundColor: theme.white }]}>
                    {reaction ? (
                        <HarborReactionIcon name={reaction} size={scale(16)} />
                    ) : (
                        <PhosphorFeatureIcon name={icon} size={scale(14)} color={accent} />
                    )}
                </View>
            ) : null}
        </View>
    );
};

export const HarborBubbleListState = ({ icon, ...props }) => {
    const { theme } = useTheme();
    const cleared = icon === 'shield';
    return (
        <HarborFullState
            fillList
            bubble
            {...props}
            icon={cleared ? undefined : icon}
            illustration={cleared ? (
                <View style={[styles.boat, { backgroundColor: theme.tonal.primary15 }]}>
                    <PhosphorFeatureIcon name="sailboat" size={scale(64)} color={theme.accentForeground} />
                    <View style={[styles.shield, { backgroundColor: theme.white }]}>
                        <PhosphorFeatureIcon name="shield" size={scale(29)} color={theme.featureIconTones.green.foreground} />
                    </View>
                </View>
            ) : null}
        />
    );
};

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: scale(9),
        paddingHorizontal: scale(10),
        paddingVertical: verticalScale(3),
    },
    bubble: {
        flex: 1,
        flexDirection: 'row',
        borderRadius: scale(16),
        paddingHorizontal: scale(12),
        paddingVertical: scale(9),
    },
    incoming: { borderBottomLeftRadius: scale(4) },
    saved: { borderBottomRightRadius: scale(4), gap: scale(8), paddingVertical: scale(11) },
    tail: { position: 'absolute', left: -scale(7), bottom: 0 },
    body: { flex: 1, minWidth: 0 },
    avatar: {
        width: scale(35), height: scale(35), borderRadius: scale(17.5),
        alignItems: 'center', justifyContent: 'center',
    },
    initial: { ...uiStyle.defaultText, fontSize: scale(17), fontWeight: '600' },
    badge: {
        position: 'absolute', bottom: -scale(1), right: -scale(2),
        width: scale(17), height: scale(17), borderRadius: scale(9),
        alignItems: 'center', justifyContent: 'center',
    },
    boat: {
        width: scale(88), height: scale(88), borderRadius: scale(44),
        alignItems: 'center', justifyContent: 'center',
    },
    shield: {
        position: 'absolute', bottom: 0, right: -scale(3),
        padding: scale(3), borderRadius: scale(18),
    },
});
