import React, {useCallback, useRef} from 'react';
import {Platform, StyleSheet, View} from 'react-native';

import Ionicons from '@react-native-vector-icons/ionicons';
import ActionSheet from './ControlledActionSheet';
import {useTranslation} from 'react-i18next';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {useAppReducedMotion} from '../contexts/ReducedMotionContext';
import PhosphorFeatureIcon from '../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import {openLink} from '../utils/browser';
import {logToFirebase} from '../utils/firebaseAnalytics';
import {AFD_UMACARK, GITHUB_DONATE} from '../utils/pathMap';
import {trigger} from '../utils/trigger';
import Text from './AppText';
import ScalePressable from './ScalePressable';
import {uiStyle, useTheme} from './ThemeContext';

const SupportUsSheet = ({visible, source, onClose}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('common');
    const insets = useSafeAreaInsets();
    const reducedMotion = useAppReducedMotion();
    const sheetRef = useRef(null);
    const pendingActionRef = useRef(null);

    // 先收起 Sheet 再執行後續動作，避免在 Sheet 尚未關閉時開 WebBrowser
    const hideSheet = useCallback(afterClose => {
        pendingActionRef.current =
            typeof afterClose === 'function' ? afterClose : null;
        sheetRef.current?.hide();
    }, []);

    const handleOpenChannel = useCallback((funcName, url) => {
        trigger();
        const openChannel = () => {
            logToFirebase(
                'funcUse',
                source ? {funcName, source} : {funcName},
            );
            openLink({URL: url, mode: 'fullScreen'});
        };
        if (Platform.OS === 'web') {
            // Web 端須於點擊同步開新分頁，避免關閉動畫後被瀏覽器攔截彈窗
            openChannel();
            hideSheet();
            return;
        }
        hideSheet(openChannel);
    }, [hideSheet, source]);

    const channels = [
        {
            key: 'afdian',
            icon: 'heart',
            iconBackground: theme.featureIconTones.pink.background,
            iconColor: theme.featureIconTones.pink.foreground,
            title: t('愛發電'),
            description: t('前往愛發電主頁贊助支持'),
            funcName: 'donate_afdian',
            url: AFD_UMACARK,
        },
        {
            key: 'github',
            icon: 'github-logo',
            iconBackground: theme.bg_color,
            iconColor: theme.black.main,
            title: t('GitHub 捐贈頁'),
            description: t('查看收款碼、捐贈說明與其他方式'),
            funcName: 'donate_github',
            url: GITHUB_DONATE,
        },
    ];

    return (
        <ActionSheet
            ref={sheetRef}
            visible={visible}
            animated={!reducedMotion}
            gestureEnabled={true}
            useBottomSafeAreaPadding={false}
            indicatorStyle={{backgroundColor: theme.black.third}}
            onClose={() => {
                onClose?.();
                const pendingAction = pendingActionRef.current;
                pendingActionRef.current = null;
                if (pendingAction) {
                    requestAnimationFrame(pendingAction);
                }
            }}
            containerStyle={{
                backgroundColor: theme.bg_color,
                borderTopLeftRadius: scale(18),
                borderTopRightRadius: scale(18),
            }}>
            <View
                style={[
                    styles.sheet,
                    {paddingBottom: insets.bottom + verticalScale(14)},
                ]}>
                <View style={styles.header}>
                    <View
                        style={[
                            styles.badge,
                            {backgroundColor: theme.featureIconTones.pink.background},
                        ]}>
                        <PhosphorFeatureIcon
                            color={theme.featureIconTones.pink.foreground}
                            name="hand-heart"
                            size={scale(24)}
                        />
                    </View>
                    <View style={styles.headerText}>
                        <Text
                            accessibilityRole="header"
                            style={[styles.title, {color: theme.black.main}]}>
                            {t('支持我們')}
                        </Text>
                        <Text style={[styles.subtitle, {color: theme.black.third}]}>
                            {t('選擇你方便的支持方式')}
                        </Text>
                    </View>
                    <ScalePressable
                        accessibilityLabel={t('關閉')}
                        accessibilityRole="button"
                        hitSlop={6}
                        onPress={() => {
                            trigger();
                            hideSheet();
                        }}
                        style={[
                            styles.closeButton,
                            {backgroundColor: theme.tonal.primary08},
                        ]}>
                        <Ionicons
                            accessible={false}
                            color={theme.black.second}
                            name="close"
                            size={scale(20)}
                        />
                    </ScalePressable>
                </View>

                <Text style={[styles.description, {color: theme.black.second}]}>
                    {t('ARK ALL 由澳大同學為愛發電維護，你的支持將用於伺服器與服務維運。')}
                </Text>

                <View style={styles.channelList}>
                    {channels.map(channel => (
                        <ScalePressable
                            key={channel.key}
                            accessibilityLabel={channel.title}
                            accessibilityRole="button"
                            onPress={() => handleOpenChannel(channel.funcName, channel.url)}
                            style={[
                                styles.channelCard,
                                theme.viewShadow,
                                {backgroundColor: theme.white},
                            ]}>
                            <View
                                style={[
                                    styles.channelIcon,
                                    {backgroundColor: channel.iconBackground},
                                ]}>
                                <PhosphorFeatureIcon
                                    color={channel.iconColor}
                                    name={channel.icon}
                                    size={scale(22)}
                                />
                            </View>
                            <View style={styles.channelText}>
                                <Text
                                    style={[styles.channelTitle, {color: theme.black.main}]}>
                                    {channel.title}
                                </Text>
                                <Text
                                    style={[
                                        styles.channelDescription,
                                        {color: theme.black.third},
                                    ]}>
                                    {channel.description}
                                </Text>
                            </View>
                            <PhosphorFeatureIcon
                                color={theme.black.third}
                                name="arrow-square-out"
                                size={scale(18)}
                                weight="regular"
                            />
                        </ScalePressable>
                    ))}
                </View>

                <ScalePressable
                    accessibilityRole="button"
                    onPress={() => {
                        trigger();
                        hideSheet();
                    }}
                    style={styles.cancelButton}>
                    <Text style={[styles.cancelText, {color: theme.black.third}]}>
                        {t('取消')}
                    </Text>
                </ScalePressable>
            </View>
        </ActionSheet>
    );
};

const styles = StyleSheet.create({
    sheet: {gap: verticalScale(12), paddingHorizontal: scale(18), paddingTop: verticalScale(10)},
    header: {alignItems: 'center', flexDirection: 'row', gap: scale(12)},
    badge: {alignItems: 'center', borderRadius: scale(14), height: scale(44), justifyContent: 'center', width: scale(44)},
    headerText: {flex: 1, gap: verticalScale(3)},
    title: {...uiStyle.defaultText, fontSize: scale(19), fontWeight: '700'},
    subtitle: {...uiStyle.defaultText, fontSize: scale(12)},
    closeButton: {alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36},
    description: {...uiStyle.defaultText, fontSize: scale(13), lineHeight: verticalScale(19)},
    channelList: {gap: verticalScale(10)},
    channelCard: {alignItems: 'center', borderCurve: 'continuous', borderRadius: scale(14), flexDirection: 'row', gap: scale(12), minHeight: verticalScale(64), paddingHorizontal: scale(14), paddingVertical: verticalScale(12)},
    channelIcon: {alignItems: 'center', borderRadius: scale(12), height: scale(42), justifyContent: 'center', width: scale(42)},
    channelText: {flex: 1},
    channelTitle: {...uiStyle.defaultText, fontSize: scale(15), fontWeight: '700'},
    channelDescription: {...uiStyle.defaultText, fontSize: scale(12), marginTop: verticalScale(2)},
    cancelButton: {alignItems: 'center', justifyContent: 'center', minHeight: 44},
    cancelText: {...uiStyle.defaultText, fontSize: scale(13)},
});

export default SupportUsSheet;
