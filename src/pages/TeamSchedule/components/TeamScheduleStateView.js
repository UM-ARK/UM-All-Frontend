/**
 * 組隊約時間共用狀態：skeleton／空狀態／區塊內錯誤重試
 */
import React from 'react';
import {StyleSheet, View} from 'react-native';

import {Calendar} from 'phosphor-react-native/src/icons/Calendar';
import {CloudSlash} from 'phosphor-react-native/src/icons/CloudSlash';
import {LinkBreak} from 'phosphor-react-native/src/icons/LinkBreak';
import {LockKey} from 'phosphor-react-native/src/icons/LockKey';
import {WarningCircle} from 'phosphor-react-native/src/icons/WarningCircle';
import {scale, verticalScale} from 'react-native-size-matters';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import Skeleton, {SkeletonBone} from '../../../components/Skeleton';
import {trigger} from '../../../utils/trigger';
import {teamScheduleRowStyles as rowStyles} from './TeamScheduleEventRow';

/** 預覽沿用「我的」兩側圖標欄，完整列表則保留建立時間。 */
export const TeamScheduleEventSkeleton = ({iconColumn}) => {
    const {theme} = useTheme();
    const compact = Boolean(iconColumn);
    return (
        <View style={[
            rowStyles.container,
            compact ? rowStyles.compactContainer : styles.skeletonRow,
            !compact && {backgroundColor: theme.white},
        ]}>
            {compact ? (
                <View style={iconColumn}>
                    <SkeletonBone width={scale(20)} height={scale(20)} />
                </View>
            ) : null}
            <View style={[rowStyles.content, compact && rowStyles.compactContent]}>
                {!compact ? <SkeletonBone muted width="28%" height={scale(10)} style={styles.skeletonMeta} /> : null}
                <SkeletonBone width={compact ? '70%' : '78%'} height={scale(13)} />
                <SkeletonBone muted width="52%" height={scale(10)} style={styles.skeletonSub} />
            </View>
            <View style={iconColumn}>
                <SkeletonBone muted width={scale(14)} height={scale(14)} />
            </View>
        </View>
    );
};

/**
 * 2～3 列 skeleton（預設 3）
 * @param {{rows?: number, style?: object}} props
 */
export const TeamScheduleSkeletonList = ({rows = 3, style}) => {
    const count = Math.min(3, Math.max(2, rows));
    return (
        <Skeleton style={style}>
            {Array.from({length: count}, (_, index) => (
                <TeamScheduleEventSkeleton key={`team-schedule-skel-${index}`} />
            ))}
        </Skeleton>
    );
};

const stateIcons = {
    'calendar-blank-outline': Calendar,
    'cloud-off-outline': CloudSlash,
    'link-off': LinkBreak,
    'account-lock-outline': LockKey,
    'alert-circle-outline': WarningCircle,
};

/**
 * 全頁／區塊空狀態或錯誤大狀態
 */
export const TeamScheduleFullState = ({
    icon = 'calendar-blank-outline',
    title,
    description,
    actionLabel,
    onAction,
    actionDisabled = false,
}) => {
    const {theme} = useTheme();

    const StateIcon = stateIcons[icon] || Calendar;

    return (
        <View style={styles.fullState}>
            <View
                style={[
                    styles.stateIcon,
                    {backgroundColor: theme.tonal.primary15},
                ]}>
                <StateIcon
                    weight="duotone"
                    size={scale(30)}
                    color={theme.themeColor}
                />
            </View>
            <Text style={[styles.stateTitle, {color: theme.black.main}]}>
                {title}
            </Text>
            {description ? (
                <Text
                    style={[
                        styles.stateDescription,
                        {color: theme.black.third},
                    ]}>
                    {description}
                </Text>
            ) : null}
            {actionLabel && onAction ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityState={{disabled: actionDisabled}}
                    disabled={actionDisabled}
                    onPress={() => {
                        trigger();
                        onAction();
                    }}
                    style={[
                        styles.stateButton,
                        {
                            backgroundColor: actionDisabled
                                ? theme.tonal.primary30
                                : theme.themeColor,
                        },
                    ]}>
                    <Text
                        style={[
                            styles.stateButtonText,
                            {
                                color: actionDisabled
                                    ? theme.black.third
                                    : theme.trueWhite,
                            },
                        ]}>
                        {actionLabel}
                    </Text>
                </ScalePressable>
            ) : null}
        </View>
    );
};

/**
 * 區塊內錯誤＋重試（不遮住 Harbor 個人資料）
 */
export const TeamScheduleInlineError = ({
    message,
    actionLabel,
    onRetry,
    disabled = false,
}) => {
    const {theme} = useTheme();

    return (
        <View
            style={[
                styles.inlineRetry,
                {
                    backgroundColor: theme.tonal.unread15,
                    borderColor: theme.tonal.unread30,
                },
            ]}>
            <WarningCircle
                weight="regular"
                size={scale(18)}
                color={theme.unread}
            />
            <Text
                numberOfLines={2}
                style={[styles.inlineRetryText, {color: theme.black.second}]}>
                {message}
            </Text>
            <ScalePressable
                accessibilityRole="button"
                accessibilityState={{disabled}}
                disabled={disabled}
                hitSlop={scale(8)}
                onPress={() => {
                    trigger();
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

/**
 * 依 variant 渲染狀態（skeleton／empty／error）
 */
const TeamScheduleStateView = ({
    variant = 'empty',
    rows = 3,
    icon,
    title,
    description,
    actionLabel,
    onAction,
    message,
    onRetry,
    disabled = false,
    style,
}) => {
    if (variant === 'skeleton') {
        return <TeamScheduleSkeletonList rows={rows} style={style} />;
    }
    if (variant === 'error') {
        return (
            <View style={style}>
                <TeamScheduleInlineError
                    message={message || title}
                    actionLabel={actionLabel}
                    onRetry={onRetry || onAction}
                    disabled={disabled}
                />
            </View>
        );
    }
    return (
        <View style={style}>
            <TeamScheduleFullState
                icon={icon}
                title={title}
                description={description}
                actionLabel={actionLabel}
                onAction={onAction}
                actionDisabled={disabled}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    skeletonRow: {
        borderRadius: scale(16),
        marginBottom: verticalScale(10),
    },
    skeletonMeta: {
        marginBottom: verticalScale(6),
    },
    skeletonSub: {
        marginTop: verticalScale(6),
    },
    fullState: {
        minHeight: verticalScale(180),
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: scale(24),
        paddingVertical: verticalScale(24),
    },
    stateIcon: {
        width: scale(58),
        height: scale(58),
        borderRadius: scale(20),
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: verticalScale(12),
    },
    stateTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(15),
        fontWeight: '700',
        textAlign: 'center',
    },
    stateDescription: {
        ...uiStyle.defaultText,
        maxWidth: scale(280),
        fontSize: scale(12),
        lineHeight: scale(18),
        textAlign: 'center',
        marginTop: verticalScale(6),
    },
    stateButton: {
        minWidth: scale(120),
        alignItems: 'center',
        borderRadius: scale(11),
        marginTop: verticalScale(14),
        paddingHorizontal: scale(16),
        paddingVertical: verticalScale(9),
    },
    stateButtonText: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '700',
    },
    inlineRetry: {
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: scale(12),
        flexDirection: 'row',
        alignItems: 'center',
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

export default TeamScheduleStateView;
