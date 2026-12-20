import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { HeaderHeightContext } from '@react-navigation/elements';
import { scale, verticalScale } from 'react-native-size-matters';

import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import SheetActionButton from '../../../../components/SheetActionButton';
import HarborBubbleFrame from './HarborBubbleFrame';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { SkeletonBone } from '../../../../components/Skeleton';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import { harborTopicCardInsets, harborTopicRowAvatarSize, harborTopicRowInsets } from './HarborTopicCard';

export const HarborTopicSkeleton = ({ isRowLayout = false }) => {
    const { theme } = useTheme();

    if (isRowLayout) {
        return (
            <View style={harborTopicRowInsets}>
                <SkeletonBone style={styles.skeletonRowAvatar} />
                <View style={styles.skeletonRowBody}>
                    <View style={styles.skeletonHeader}>
                        <SkeletonBone width="68%" height={scale(13)} />
                        <SkeletonBone muted width="16%" height={scale(9)} />
                    </View>
                    <SkeletonBone muted width="92%" height={scale(10)} style={{ marginTop: scale(9) }} />
                    <SkeletonBone muted width="62%" height={scale(10)} style={{ marginTop: scale(7) }} />
                    <View style={[styles.skeletonHeader, { marginTop: scale(10) }]}>
                        <SkeletonBone muted width="36%" height={scale(9)} />
                        <SkeletonBone muted width="28%" height={scale(9)} />
                    </View>
                </View>
            </View>
        );
    }

    return (
        <View style={[harborTopicCardInsets, { backgroundColor: theme.white, borderColor: theme.pressOverlay }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: scale(6) }}>
                <SkeletonBone style={styles.skeletonAvatar} />
                <SkeletonBone muted width="48%" height={scale(10)} />
            </View>
            <SkeletonBone width="88%" height={scale(14)} style={{ marginTop: scale(12) }} />
            <SkeletonBone muted width="72%" height={scale(11)} style={{ marginTop: scale(8) }} />
            <SkeletonBone muted width="48%" height={scale(10)} style={{ marginVertical: verticalScale(12) }} />
        </View>
    );
};

export const HarborFullState = ({
    icon,
    illustration,
    title,
    description,
    actionLabel,
    onAction,
    actionDisabled = false,
    busy = false,
    chat = false,
    fillList = false,
    secondaryLabel,
    onSecondaryAction,
    loading = false,
    compact = false,
    style,
    children,
}) => {
    const { theme } = useTheme();
    const { height } = useWindowSizeClass();
    const headerHeight = React.useContext(HeaderHeightContext) || 0;
    const accent = chat ? theme.harborChat.accent : theme.accentForeground;
    // FlashList 的空項目只佔內容高度，獨立列表需預留頂欄及上下邊距。
    const listSpace = fillList && !compact && {
        minHeight: Math.max(0, height - headerHeight - verticalScale(48)),
    };

    return (
        <View style={[styles.fullState, listSpace, compact && styles.compactState, style]}>
            <HarborBubbleFrame
                backgroundColor={theme.white}
                showTail={false}
                style={[styles.stateBubble, theme.viewShadow]}>
                {loading ? (
                    <ActivityIndicator color={accent} />
                ) : illustration || (icon ? (
                    <PhosphorFeatureIcon
                        name={icon}
                        weight="duotone"
                        size={scale(compact ? 28 : 38)}
                        color={accent}
                    />
                ) : null)}
                {title ? (
                    <Text style={[styles.stateTitle, { color: theme.black.main }]}>
                        {title}
                    </Text>
                ) : null}
                {description ? (
                    <Text style={[styles.stateDescription, { color: theme.black.second }]}>
                        {description}
                    </Text>
                ) : null}
                {children}
                {actionLabel && onAction ? (
                    <SheetActionButton
                        label={actionLabel}
                        onPress={onAction}
                        disabled={actionDisabled}
                        busy={busy}
                        compact={compact}
                        style={[styles.stateButton, chat && { backgroundColor: theme.harborChat.action }]}
                    />
                ) : null}
                {secondaryLabel && onSecondaryAction ? (
                    <SheetActionButton
                        label={secondaryLabel}
                        onPress={onSecondaryAction}
                        variant="tonal"
                        compact={compact}
                        style={styles.secondaryButton}
                    />
                ) : null}
            </HarborBubbleFrame>
        </View>
    );
};

export const HarborInlineRetry = ({
    message,
    actionLabel,
    onRetry,
    disabled = false,
}) => {
    const { theme } = useTheme();

    return (
        <View
            style={[
                styles.inlineRetry,
                {
                    backgroundColor: theme.tonal.unread15,
                    borderColor: theme.tonal.unread30,
                },
            ]}>
            <PhosphorFeatureIcon
                name="warning-circle"
                size={scale(18)}
                color={theme.unread}
            />
            <Text
                numberOfLines={2}
                style={[styles.inlineRetryText, { color: theme.black.second }]}>
                {message}
            </Text>
            <ScalePressable
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                disabled={disabled}
                hitSlop={scale(8)}
                onPress={() => {
                    onRetry();
                }}
                style={[
                    styles.inlineRetryButton,
                    {
                        backgroundColor: disabled
                            ? theme.tonal.primary08
                            : theme.tonal.primary15,
                    },
                ]}>
                <Text
                    style={[
                        styles.inlineRetryButtonText,
                        {
                            color: disabled
                                ? theme.black.third
                                : theme.themeColor,
                        },
                    ]}>
                    {actionLabel}
                </Text>
            </ScalePressable>
        </View>
    );
};

const styles = StyleSheet.create({
    skeletonHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    skeletonAvatar: {
        width: scale(20),
        height: scale(20),
        borderRadius: scale(10),
    },
    skeletonRowAvatar: {
        width: harborTopicRowAvatarSize,
        height: harborTopicRowAvatarSize,
        borderRadius: harborTopicRowAvatarSize / 2,
    },
    skeletonRowBody: {
        flex: 1,
        paddingVertical: scale(4),
    },
    fullState: {
        flexGrow: 1,
        minHeight: verticalScale(310),
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(16),
        paddingVertical: verticalScale(28),
    },
    compactState: {
        minHeight: 0,
        paddingVertical: verticalScale(12),
        paddingHorizontal: 0,
    },
    stateBubble: {
        alignItems: 'center',
        width: scale(276),
        maxWidth: '100%',
        paddingHorizontal: scale(20),
        paddingVertical: scale(22),
        borderRadius: scale(24),
    },
    stateTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(17),
        fontWeight: '700',
        marginTop: scale(10),
        textAlign: 'center',
    },
    stateDescription: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        lineHeight: scale(19),
        textAlign: 'center',
        marginTop: scale(6),
    },
    stateButton: {
        alignSelf: 'stretch',
        marginTop: scale(16),
    },
    secondaryButton: {
        alignSelf: 'stretch',
        marginTop: scale(8),
    },
    inlineRetry: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: scale(12),
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: scale(14),
        marginBottom: verticalScale(10),
        paddingHorizontal: scale(11),
        paddingVertical: verticalScale(9),
    },
    inlineRetryText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(11),
        lineHeight: scale(16),
        marginHorizontal: scale(8),
    },
    inlineRetryButton: {
        borderRadius: scale(8),
        paddingHorizontal: scale(9),
        paddingVertical: verticalScale(6),
    },
    inlineRetryButtonText: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        fontWeight: '700',
    },
});
