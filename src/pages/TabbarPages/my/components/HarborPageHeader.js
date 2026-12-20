import React from 'react';
import {StyleSheet, View} from 'react-native';
// import {Animated, StyleSheet, Text, View} from 'react-native';

// import {Image} from 'expo-image';
import {useTranslation} from 'react-i18next';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {scale, verticalScale} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import TouchableScale from '../../../../components/TouchableScale';
import {trigger} from '../../../../utils/trigger';

// const AVATAR_SOURCE = require('../../../../static/img/logo_round.png');

const HarborPageHeader = ({
    compact = false,
    // user,
    // scrollY,
    hideSettingsButton = false,
    onSettingsPress,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation(['common', 'my']);
    // 暫時關閉下滑顯示頂部頭像動畫
    // const avatarOpacity = scrollY
    //     ? scrollY.interpolate({
    //         inputRange: [verticalScale(28), verticalScale(72)],
    //         outputRange: [0, 1],
    //         extrapolate: 'clamp',
    //     })
    //     : 0;

    // 已登入時 header 僅承載頂部頭像動畫，暫時無內容可渲染
    if (compact) {
        return null;
    }

    return (
        <View style={styles.container}>
            <View>
                <Text style={[styles.eyebrow, {color: theme.themeColor}]}>
                    ARK ALL · HARBOR
                </Text>
                <Text style={[styles.title, {color: theme.black.main}]}>
                    {t('個人中心', {ns: 'my'})}
                </Text>
            </View>
            {/* 暫時關閉下滑頂部頭像
            {compact && user ? (
                <Animated.View
                    pointerEvents="none"
                    style={[
                        styles.compactAvatarWrap,
                        {opacity: avatarOpacity},
                    ]}>
                    <Image
                        source={
                            user.avatarUrl
                                ? {uri: user.avatarUrl}
                                : AVATAR_SOURCE
                        }
                        style={styles.compactAvatar}
                        contentFit="cover"
                    />
                </Animated.View>
            ) : null}
            */}
            {hideSettingsButton ? null : (
                <View style={styles.actions}>
                    <TouchableScale
                        accessibilityRole="button"
                        accessibilityLabel={t('設置')}
                        hitSlop={scale(8)}
                        style={styles.button}
                        onPress={() => {
                            trigger();
                            onSettingsPress();
                        }}>
                        <PhosphorFeatureIcon
                            weight="regular"
                            name="gear"
                            size={verticalScale(18)}
                            color={theme.black.third}
                        />
                    </TouchableScale>
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        minHeight: verticalScale(54),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: verticalScale(12),
    },
    compactContainer: {
        position: 'absolute',
        top: verticalScale(4),
        left: 0,
        right: 0,
        zIndex: 1,
        justifyContent: 'center',
        minHeight: scale(30),
        height: scale(30),
        marginBottom: 0,
        pointerEvents: 'none',
    },
    compactAvatarWrap: {
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: scale(30),
        height: scale(30),
        borderRadius: scale(15),
        marginLeft: scale(-15),
        marginTop: scale(-15),
        overflow: 'hidden',
    },
    compactAvatar: {
        width: '100%',
        height: '100%',
        borderRadius: scale(15),
    },
    eyebrow: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        fontWeight: '750',
        letterSpacing: scale(1.25),
        marginBottom: verticalScale(2),
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: scale(27),
        fontWeight: '760',
        letterSpacing: scale(-0.5),
    },
    actions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
    },
    button: {
        width: scale(34),
        height: scale(34),
        borderRadius: scale(10),
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default HarborPageHeader;
