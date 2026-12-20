import React, {useEffect, useRef, useState} from 'react';
import {Platform, StyleSheet, View, useWindowDimensions} from 'react-native';

import PhosphorFeatureIcon from '../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import ActionSheet, {BlockedScrollView as ScrollView, SheetGestureBlocker} from './ControlledActionSheet';
import {useTranslation} from 'react-i18next';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import {useAppReducedMotion} from '../contexts/ReducedMotionContext';
import {
    checkGooglePlayServicesAvailable,
    getAppUpdateChannels,
    getAppUpdateHint,
    getPrimaryAppUpdateUrl,
    isHuaweiLikeDevice,
    parseAppUpdateSections,
} from '../utils/appUpdateKits';
import {trigger} from '../utils/trigger';
import Text from './AppText';
import ScalePressable from './ScalePressable';
import SheetActionButton from './SheetActionButton';
import AnimatedActionIcon from './AnimatedActionIcon';
import {uiStyle, useTheme} from './ThemeContext';

const AppUpdateSheet = ({visible, serverInfo, localVersion, isPreviewMode = false, onDismissLater, onPressUpdate}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('common');
    const insets = useSafeAreaInsets();
    const {height} = useWindowDimensions();
    const reducedMotion = useAppReducedMotion();
    const sheetRef = useRef(null);
    const visibleRef = useRef(false);
    const closeActionRef = useRef(null);

    const isAndroid = Platform.OS === 'android';
    const [googlePlayAvailable, setGooglePlayAvailable] = useState(() => isAndroid ? !isHuaweiLikeDevice() : false);
    const channelOptions = {platform: Platform.OS, googlePlayAvailable};
    const primaryUrl = getPrimaryAppUpdateUrl(channelOptions);
    const [secondaryChannel, ...fallbackChannels] = isAndroid
        ? getAppUpdateChannels(channelOptions).filter(channel => channel.url !== primaryUrl)
        : [];
    const hint = isAndroid ? getAppUpdateHint(channelOptions) : null;
    const primaryLabel = !isAndroid
        ? t('前往 App Store 更新')
        : googlePlayAvailable ? t('前往 Google Play 更新') : t('前往官網下載更新');
    const sections = parseAppUpdateSections(serverInfo?.version_info);
    const availableHeight = height - insets.top - insets.bottom;
    const compactHeight = availableHeight < verticalScale(400);
    const highlightsMaxHeight = Math.min(availableHeight * 0.38, verticalScale(320));

    useEffect(() => {
        if (!isAndroid || !visible) {
            return;
        }
        let cancelled = false;
        checkGooglePlayServicesAvailable().then(available => {
            if (!cancelled) {
                setGooglePlayAvailable(available);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [isAndroid, visible]);

    useEffect(() => {
        visibleRef.current = visible;
    }, [visible]);

    const hideSheet = afterClose => {
        trigger();
        closeActionRef.current = afterClose;
        sheetRef.current?.hide();
    };

    const handleBeforeClose = () => {
        if (!closeActionRef.current && visibleRef.current) {
            closeActionRef.current = onDismissLater;
        }
    };

    const handleClose = () => {
        const closeAction = closeActionRef.current;
        closeActionRef.current = null;
        if (closeAction) {
            closeAction();
        }
    };

    const handlePressUpdate = url => hideSheet(() => {
        requestAnimationFrame(() => onPressUpdate(url));
    });

    return (
        <ActionSheet
            ref={sheetRef}
            visible={visible}
            animated={!reducedMotion}
            gestureEnabled={true}
            enableGesturesInScrollView={false}
            useBottomSafeAreaPadding={false}
            onBeforeClose={handleBeforeClose}
            onClose={handleClose}
            indicatorStyle={{backgroundColor: theme.black.third}}
            containerStyle={{
                backgroundColor: theme.bg_color,
                borderTopLeftRadius: scale(18),
                borderTopRightRadius: scale(18),
            }}>
            <View style={[styles.sheet, compactHeight && styles.compactSheet]}>
                <View style={styles.header}>
                    <View style={[styles.badge, {backgroundColor: theme.tonal.primary15}]}>
                        <PhosphorFeatureIcon weight="fill" name="sparkles" size={scale(22)} color={theme.themeColor} accessible={false} />
                    </View>
                    <View style={styles.headerText}>
                        <Text accessibilityRole="header" style={[styles.title, {color: theme.black.main}]}>
                            {t('新版本現已推出')}
                        </Text>
                        {isPreviewMode ? (
                            <Text style={[styles.detail, styles.previewTag, {color: theme.warning, borderColor: theme.warning}]}>
                                {t('測試預覽')}
                            </Text>
                        ) : null}
                    </View>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t('關閉')}
                        hitSlop={6}
                        onPress={() => hideSheet(onDismissLater)}
                        style={[styles.closeButton, {backgroundColor: theme.tonal.primary08}]}>
                        <PhosphorFeatureIcon weight="regular" name="x" size={scale(22)} color={theme.black.second} accessible={false} />
                    </ScalePressable>
                </View>

                <View style={styles.versionRow}>
                    <View style={[styles.versionPill, {backgroundColor: theme.white}]}>
                        <Text style={[styles.detail, {color: theme.black.third}]}>{t('目前版本')}</Text>
                        <Text style={[styles.version, {color: theme.black.main}]}>{`v${localVersion || '—'}`}</Text>
                    </View>
                    <View style={[styles.versionPill, {backgroundColor: theme.tonal.primary15}]}>
                        <Text style={[styles.detail, {color: theme.themeColor}]}>{t('最新版本')}</Text>
                        <Text style={[styles.version, {color: theme.themeColor}]}>{`v${serverInfo?.app_version || '—'}`}</Text>
                    </View>
                </View>

                <View style={[styles.highlights, {backgroundColor: theme.white}]}>
                    <Text accessibilityRole="header" style={[styles.sectionTitle, {color: theme.black.main}]}>
                        {t('本次重點更新')}
                    </Text>
                    <SheetGestureBlocker style={styles.highlightsScroll}>
                        <ScrollView
                            style={[styles.highlightsScroll, {maxHeight: highlightsMaxHeight}]}
                            contentContainerStyle={styles.highlightsContent}
                            showsVerticalScrollIndicator={true}
                            nestedScrollEnabled={true}>
                            {sections.length ? sections.map((section, sectionIndex) => (
                                <View key={`${sectionIndex}-${section.title}`} style={styles.sectionGroup}>
                                    {section.title ? (
                                        <View style={[styles.sectionTag, {backgroundColor: theme.tonal.primary08}]}>
                                            <Text style={[styles.sectionTagText, {color: theme.themeColor}]}>
                                                {section.title}
                                            </Text>
                                        </View>
                                    ) : null}
                                    {section.items.map((item, itemIndex) => (
                                        <View key={`${sectionIndex}-${itemIndex}-${item.text}`} style={styles.highlightRow}>
                                            {item.isBullet ? (
                                                <PhosphorFeatureIcon weight="fill" name="check-circle" size={scale(15)} color={theme.themeColor} accessible={false} style={styles.highlightIcon} />
                                            ) : null}
                                            <Text style={[styles.body, styles.highlightText, {color: theme.black.second}]}>
                                                {item.heading ? (
                                                    <>
                                                        <Text style={[styles.body, styles.highlightHeading, {color: theme.black.main}]}>
                                                            {item.heading}
                                                        </Text>
                                                        {`：${item.body}`}
                                                    </>
                                                ) : item.body}
                                            </Text>
                                        </View>
                                    ))}
                                </View>
                            )) : (
                                <Text style={[styles.body, {color: theme.black.second}]}>{t('更新以取得最新功能與修正')}</Text>
                            )}
                        </ScrollView>
                    </SheetGestureBlocker>
                </View>

                <View style={[styles.footer, {paddingBottom: insets.bottom + verticalScale(12)}]}>
                    <View style={[styles.updateActions, compactHeight && styles.compactUpdateActions]}>
                        <SheetActionButton
                            label={primaryLabel}
                            haptic={false}
                            compact={compactHeight}
                            style={compactHeight && styles.compactUpdateButton}
                            leadingIcon={isAndroid ? <PhosphorFeatureIcon weight="regular" name={googlePlayAvailable ? 'google-play-logo' : 'globe'} size={scale(18)} color={theme.trueWhite} accessible={false} /> : null}
                            trailingIcon={!isAndroid ? <AnimatedActionIcon name="open" size={scale(17)} color={theme.trueWhite} /> : null}
                            onPress={() => handlePressUpdate(primaryUrl)}
                        />

                        {secondaryChannel ? (
                            <SheetActionButton
                                variant="tonal"
                                label={googlePlayAvailable ? t('前往官網下載更新') : t('前往 GitHub 下載 APK')}
                                haptic={false}
                                compact={compactHeight}
                                style={compactHeight && styles.compactUpdateButton}
                                leadingIcon={<PhosphorFeatureIcon weight="regular" name={secondaryChannel.icon} size={scale(18)} color={theme.accentForeground} accessible={false} />}
                                onPress={() => handlePressUpdate(secondaryChannel.url)}
                            />
                        ) : null}
                    </View>

                    {isAndroid ? (
                        <View style={styles.downloadOptions}>
                            {fallbackChannels.length ? (
                                <View style={styles.channelRow}>
                                    {fallbackChannels.map(channel => (
                                        <ScalePressable
                                            key={channel.url}
                                            accessibilityRole="link"
                                            onPress={() => handlePressUpdate(channel.url)}
                                            style={styles.channel}>
                                            <PhosphorFeatureIcon weight="regular" name={channel.icon} size={scale(15)} color={theme.themeColor} accessible={false} />
                                            <Text style={[styles.detail, styles.channelLabel, {color: theme.themeColor}]}>{t(channel.label)}</Text>
                                        </ScalePressable>
                                    ))}
                                </View>
                            ) : null}
                            {hint ? <Text style={[styles.detail, styles.center, {color: theme.black.third}]}>{t(hint)}</Text> : null}
                        </View>
                    ) : null}

                    <SheetActionButton
                        variant="text"
                        label={t('稍後再說')}
                        haptic={false}
                        onPress={() => hideSheet(onDismissLater)}
                    />
                    {isPreviewMode ? (
                        <Text style={[styles.detail, styles.center, {color: theme.black.third}]}>
                            {t('目前為測試預覽模式，可於設定頁隨時關閉。')}
                        </Text>
                    ) : null}
                </View>
            </View>
        </ActionSheet>
    );
};

const tapHeight = Platform.OS === 'android' ? 48 : 44;
const styles = StyleSheet.create({
    sheet: {paddingHorizontal: scale(18), paddingTop: verticalScale(10), gap: verticalScale(12), flexShrink: 1},
    compactSheet: {gap: verticalScale(6)},
    header: {alignItems: 'center', flexDirection: 'row', gap: scale(10)},
    badge: {alignItems: 'center', borderRadius: scale(14), height: scale(44), justifyContent: 'center', width: scale(44)},
    headerText: {alignItems: 'flex-start', flex: 1, gap: verticalScale(4)},
    title: {...uiStyle.defaultText, fontSize: scale(19), fontWeight: '700'},
    previewTag: {borderRadius: scale(8), borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: scale(6)},
    closeButton: {alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36},
    versionRow: {flexDirection: 'row', gap: scale(8)},
    versionPill: {borderRadius: scale(14), flex: 1, paddingHorizontal: scale(12), paddingVertical: verticalScale(8)},
    version: {...uiStyle.defaultText, fontSize: scale(16), fontWeight: '700', fontVariant: ['tabular-nums']},
    highlights: {borderRadius: scale(14), overflow: 'hidden', flexShrink: 1},
    highlightsScroll: {flexGrow: 0, flexShrink: 1},
    highlightsContent: {gap: verticalScale(10), paddingHorizontal: scale(12), paddingTop: verticalScale(4), paddingBottom: scale(12)},
    sectionTitle: {...uiStyle.defaultText, fontSize: scale(14), fontWeight: '700', paddingHorizontal: scale(12), paddingTop: scale(12), paddingBottom: verticalScale(8)},
    sectionGroup: {gap: verticalScale(7)},
    sectionTag: {alignSelf: 'flex-start', borderRadius: scale(6), paddingHorizontal: scale(8), paddingVertical: verticalScale(2)},
    sectionTagText: {...uiStyle.defaultText, fontSize: scale(11), fontWeight: '700'},
    highlightRow: {alignItems: 'flex-start', flexDirection: 'row', gap: scale(8)},
    highlightIcon: {marginTop: verticalScale(2)},
    highlightHeading: {fontWeight: '700'},
    highlightText: {flex: 1, lineHeight: scale(18)},
    body: {...uiStyle.defaultText, fontSize: scale(13)},
    detail: {...uiStyle.defaultText, fontSize: scale(11)},
    updateActions: {gap: verticalScale(8)},
    compactUpdateActions: {flexDirection: 'row'},
    compactUpdateButton: {flex: 1},
    footer: {gap: verticalScale(8)},
    downloadOptions: {gap: verticalScale(2)},
    channelRow: {flexDirection: 'row', flexWrap: 'wrap', gap: scale(8), justifyContent: 'center'},
    channel: {alignItems: 'center', flexDirection: 'row', gap: scale(4), minHeight: tapHeight, maxWidth: '100%', paddingHorizontal: scale(6)},
    channelLabel: {flexShrink: 1, fontWeight: '600'},
    center: {textAlign: 'center'},
});

export default AppUpdateSheet;
