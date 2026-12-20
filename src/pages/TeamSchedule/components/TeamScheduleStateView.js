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

import InlineRetry from '../../../components/InlineRetry';
import PageState from '../../../components/PageState';
import {useTheme} from '../../../components/ThemeContext';
import Skeleton, {SkeletonBone} from '../../../components/Skeleton';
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

export function teamLoadErrorMessage(error, t) {
    if (['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error?.code) || !error?.message) {
        return t('請檢查網絡後再試。', {ns: 'harbor'});
    }
    return error.message;
}

/** 全頁／區塊空狀態或錯誤大狀態 */
export const TeamScheduleFullState = ({icon, ...props}) => (
    <PageState
        {...props}
        icon={stateIcons[icon] || Calendar}
        tone={icon === 'calendar-blank-outline' ? 'green' : 'orange'}
    />
);
/**
 * 區塊內錯誤＋重試（不遮住 Harbor 個人資料）
 */
export const TeamScheduleInlineError = InlineRetry;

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
});

export default TeamScheduleStateView;
