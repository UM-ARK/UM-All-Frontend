import React from 'react';
import {Platform, StyleSheet, View} from 'react-native';

import {useTranslation} from 'react-i18next';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import { Chats } from 'phosphor-react-native/src/icons/Chats';
import Animated, {Easing, useAnimatedStyle, useSharedValue, withTiming} from 'react-native-reanimated';
import {scale, verticalScale} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../../contexts/ReducedMotionContext';
import {useWindowSizeClass} from '../../../../utils/windowSizeClass';
import {trigger} from '../../../../utils/trigger';
import {formatJoinedAt} from '../utils/harborUi';
import {SharedHarborAvatar} from './HarborAvatarTransition';
import {ProfileLevel} from './HarborProfileHeader';

const AVATAR_SOURCE = require('../../../../static/img/logo_round.png');

const HarborProfileCard = ({
    user,
    onProfilePress,
    onEditProfilePress,
    onSettingsPress,
}) => {
    const {theme} = useTheme();
    const {t, i18n} = useTranslation(['my', 'common']);
    const joinedAt = formatJoinedAt(user.joinedAt, i18n.language);
    const onAvatarPress = onProfilePress || onEditProfilePress;
    const reduced = useAppReducedMotion();
    const avatarRef = React.useRef(null);
    const {width, height} = useWindowSizeClass();
    const turns = useSharedValue(0);
    const gearStyle = useAnimatedStyle(() => ({
        transform: [{rotate: `${turns.get()}deg`}],
    }));
    const openProfile = () => {
        trigger();
        if (Platform.OS === 'ios' && !reduced && onProfilePress && avatarRef.current) {
            avatarRef.current.measureInWindow((x, y, size) => {
                onProfilePress(size > 0 ? {x: x + size / 2, y: y + size / 2, size, width, height} : undefined);
            });
            return;
        }
        onAvatarPress?.();
    };

    return (
        <View style={styles.container}>
            <View ref={avatarRef} collapsable={false}>
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Harbor 個人資料')}
                    disabled={!onAvatarPress}
                    style={styles.avatarButton}
                    onPress={openProfile}>
                    <SharedHarborAvatar
                        userId={user.id}
                        source={user.profileAvatarUrl || user.avatarUrl
                            ? {uri: user.profileAvatarUrl || user.avatarUrl}
                            : AVATAR_SOURCE}
                        placeholder={user.avatarUrl ? {uri: user.avatarUrl} : undefined}
                        placeholderContentFit="cover"
                        style={styles.avatar}
                    />
                </ScalePressable>
            </View>

            <View style={styles.identity}>
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Harbor 個人資料')}
                    disabled={!onProfilePress}
                    onPress={openProfile}>
                    <View style={styles.nameRow}>
                        <Text
                            numberOfLines={1}
                            style={[styles.name, {color: theme.black.main}]}>
                            {user.displayName || user.username}
                        </Text>
                        {onProfilePress ? (
                            <PhosphorFeatureIcon
                                weight="regular"
                                name="caret-right"
                                size={scale(13)}
                                color={theme.themeColor}
                            />
                        ) : null}
                    </View>
                    <Text style={[styles.handle, {color: theme.black.second}]}>
                        @{user.username}
                    </Text>
                </ScalePressable>
                <View style={styles.metaRow}>
                    <Chats
                        weight="duotone"
                        size={scale(13)}
                        color={theme.themeColor}
                    />
                    <Text style={[styles.role, {color: theme.black.second}]}>
                        {t(user.role || 'Harbor 會員')}
                    </Text>
                    <View
                        style={[
                            styles.metaDivider,
                            {backgroundColor: theme.themeColorUltraLight},
                        ]}
                    />
                    <ProfileLevel level={user.trustLevel ?? 0} inline />
                </View>
                {joinedAt ? (
                    <Text style={[styles.joinedAt, {color: theme.black.third}]}>
                        {t('於 {{date}} 加入', {date: joinedAt})}
                    </Text>
                ) : null}
            </View>

            {onSettingsPress ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('設置', {ns: 'common'})}
                    style={styles.actionButton}
                    onPressIn={() => {
                        if (!reduced) {
                            turns.set(withTiming(turns.get() + 90, {
                                duration: 280,
                                easing: Easing.bezier(0.23, 1, 0.32, 1),
                            }));
                        }
                    }}
                    onPress={() => {
                        trigger();
                        onSettingsPress();
                    }}>
                    <Animated.View style={gearStyle}>
                        <PhosphorFeatureIcon
                            weight="regular"
                            name="gear"
                            size={scale(18)}
                            color={theme.black.second}
                        />
                    </Animated.View>
                </ScalePressable>
            ) : null}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: scale(10),
        paddingTop: verticalScale(4),
        paddingBottom: verticalScale(4),
    },
    actionButton: {
        width: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarButton: {
        minWidth: 44,
        minHeight: 44,
    },
    avatar: {
        width: scale(58),
        height: scale(58),
        borderRadius: scale(29),
    },
    avatarEditBadge: {
        position: 'absolute',
        right: scale(-1),
        bottom: scale(-1),
        width: scale(22),
        height: scale(22),
        borderRadius: scale(11),
        borderWidth: scale(2),
        alignItems: 'center',
        justifyContent: 'center',
    },
    identity: {
        flex: 1,
        minWidth: 0,
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
    },
    name: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(18),
        fontWeight: '760',
    },
    handle: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        marginTop: verticalScale(2),
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(5),
        marginTop: verticalScale(7),
    },
    role: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(10),
        fontWeight: '600',
    },
    metaDivider: {
        width: StyleSheet.hairlineWidth,
        height: verticalScale(10),
        marginHorizontal: scale(2),
    },
    joinedAt: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        marginTop: verticalScale(4),
    },
});

export default HarborProfileCard;
