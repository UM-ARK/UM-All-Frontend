import React, {
    memo,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    ActivityIndicator,
    Platform,
    Pressable,
    StyleSheet,
    View,
} from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
    Extrapolation,
    FadeInUp,
    interpolate,
    runOnJS,
    useAnimatedReaction,
    useAnimatedStyle,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    moderateScale,
    scale,
    verticalScale,
} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import { getDeepLinkShareHeaderOptions } from '../../../../components/DeepLinkShareButton';
import HyperlinkText from '../../../../components/HyperlinkText';
import ImmersiveHeaderBackButton from '../../../../components/ImmersiveHeaderBackButton';
import ScalePressable from '../../../../components/ScalePressable';
import { SharedImage } from '../../../../components/SharedImageTransition';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { isLiquidGlassSupported } from '../../../../utils/glassEffect';
import { BASE_HOST } from '../../../../utils/pathMap';
import { trigger } from '../../../../utils/trigger';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
import useFeedImageRatio from './useFeedImageRatio';
import PhosphorFeatureIcon from '../home/search/components/PhosphorFeatureIcon';

export const DETAIL_HERO_HEIGHT = verticalScale(340);
export const CLUB_HERO_HEIGHT = verticalScale(300);
const HERO_CHROME_RATIO = 0.55;

/**
 * 將後端回傳的圖片欄位統一解析為可用的 URI 或靜態資源引用
 */
export const resolveDetailMediaUrl = url => {
    if (typeof url === 'number') {
        return url;
    }
    if (typeof url !== 'string' || url.trim().length === 0) {
        return '';
    }
    const trimmed = url.trim();
    if (trimmed.startsWith('//')) {
        return `https:${trimmed}`;
    }
    if (/^(data|blob|file):/i.test(trimmed)) {
        return trimmed;
    }
    if (/^https?:\/\//i.test(trimmed)) {
        return trimmed.replace(/^http:/i, 'https:');
    }
    if (trimmed.startsWith('/')) {
        return BASE_HOST + trimmed;
    }
    return `${BASE_HOST}/${trimmed}`;
};

/**
 * 沉浸式封面頁頂部導覽列與狀態列外觀控制（對齊 UMEventDetail）：
 * - iOS 26：原生返回鈕用 Regular 液態玻璃 + label 色，不隨海報改白箭頭
 * - Android：固定深色半透明圓形返回鈕（淺／深色海報都可辨識）
 * - 非液態玻璃：停留在封面上方時用淺色狀態列／白圖示；捲過封面後依主題切回
 */
export const useImmersiveHeroChrome = ({
    canShare = false,
    clearPosterTop = false,
    heroHeight = DETAIL_HERO_HEIGHT,
    navigation,
    onShare,
    scrollY,
    shareAccessibilityLabel,
}) => {
    const { theme } = useTheme();
    const insets = useSafeAreaInsets();
    const headerHeight = useHeaderHeight();
    const overHeroRef = useRef(false);
    const threshold = heroHeight * HERO_CHROME_RATIO;

    const topFadeHeight = Platform.OS === 'web' || isLiquidGlassSupported
        ? 0
        : Math.max(headerHeight, insets.top + verticalScale(56));

    useLayoutEffect(() => {
        if (Platform.OS !== 'android') {
            return;
        }
        navigation.setOptions({
            headerLeft: () => (
                <ImmersiveHeaderBackButton navigation={navigation} />
            ),
        });
    }, [navigation]);

    const applyChromeAppearance = useCallback(overHero => {
        overHeroRef.current = overHero;

        if (Platform.OS === 'web') {
            if (canShare && onShare) {
                navigation.setOptions(
                    getDeepLinkShareHeaderOptions({
                        accessibilityLabel: shareAccessibilityLabel,
                        onPress: onShare,
                        themeColor: theme.black.main,
                    }),
                );
            }
            return;
        }

        const immersive = !overHero;
        const themeStatusBarStyle = theme.isLight ? 'dark' : 'light';
        const tintColor = isLiquidGlassSupported || !immersive
            ? theme.black.main
            : theme.trueWhite;

        navigation.setOptions({
            statusBarStyle: isLiquidGlassSupported || !immersive
                ? themeStatusBarStyle
                : 'light',
            headerTintColor: tintColor,
            // 直版海報頂部有校徽及標題，捲過封面後才恢復導覽列柔化。
            ...(isLiquidGlassSupported
                ? { scrollEdgeEffects: { top: clearPosterTop && immersive ? 'hidden' : 'soft' } }
                : {}),
            ...(canShare && onShare
                ? getDeepLinkShareHeaderOptions({
                    accessibilityLabel: shareAccessibilityLabel,
                    onPress: onShare,
                    themeColor: tintColor,
                })
                : {}),
        });
    }, [
        canShare,
        clearPosterTop,
        navigation,
        onShare,
        shareAccessibilityLabel,
        theme.black.main,
        theme.isLight,
        theme.trueWhite,
    ]);

    useLayoutEffect(() => {
        applyChromeAppearance(overHeroRef.current);
    }, [applyChromeAppearance]);

    useAnimatedReaction(
        () => scrollY.value > threshold,
        (overHero, previous) => {
            if (overHero !== previous) {
                runOnJS(applyChromeAppearance)(overHero);
            }
        },
        [applyChromeAppearance, threshold],
    );

    return {
        topFadeHeight,
        androidRefreshOffset: Platform.OS === 'android'
            ? insets.top + verticalScale(44)
            : undefined,
    };
};

const createStyles = theme => {
    const {
        black,
        tonal,
        trueBlack,
        viewShadow,
        white,
    } = theme;

    return StyleSheet.create({
        heroContainer: {
            overflow: 'hidden',
            backgroundColor: tonal.primary15,
        },
        heroImageWrapper: {
            ...StyleSheet.absoluteFillObject,
        },
        heroPressable: {
            width: '100%',
            height: '100%',
        },
        heroImage: {
            width: '100%',
            height: '100%',
        },
        heroShade: {
            ...StyleSheet.absoluteFillObject,
            backgroundColor: `${trueBlack}18`,
        },
        heroTopFade: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
        },
        heroLoadingOverlay: {
            ...StyleSheet.absoluteFillObject,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: `${trueBlack}30`,
        },
        surfaceCard: {
            overflow: 'hidden',
            borderRadius: scale(18),
            backgroundColor: white,
            ...viewShadow,
        },
        sectionCard: {
            marginTop: verticalScale(12),
            paddingHorizontal: scale(16),
            paddingTop: verticalScale(16),
        },
        sectionHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: verticalScale(13),
        },
        sectionHeaderLeft: {
            flexDirection: 'row',
            alignItems: 'center',
            flex: 1,
            minWidth: 0,
        },
        sectionIcon: {
            marginRight: scale(8),
            alignItems: 'center',
            justifyContent: 'center',
        },
        sectionTitle: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: moderateScale(17),
            fontWeight: '700',
        },
        infoRow: {
            flexDirection: 'row',
            paddingVertical: verticalScale(12),
        },
        infoRowExpanded: {
            paddingBottom: verticalScale(15),
        },
        rowIcon: {
            width: scale(28),
            paddingTop: verticalScale(1),
            alignItems: 'flex-start',
        },
        rowContent: {
            flex: 1,
            minWidth: 0,
        },
        rowLabel: {
            ...uiStyle.defaultText,
            marginBottom: verticalScale(3),
            color: black.third,
            fontSize: moderateScale(11),
            fontWeight: '600',
        },
        rowValue: {
            ...uiStyle.defaultText,
            color: black.second,
            fontSize: moderateScale(14),
            fontWeight: '400',
            lineHeight: moderateScale(20),
        },
        rowValueExpanded: {
            lineHeight: moderateScale(22),
        },
        separator: {
            height: StyleSheet.hairlineWidth,
            marginLeft: scale(28),
            backgroundColor: theme.themeColorUltraLight,
        },
        reportButton: {
            alignSelf: 'center',
            marginTop: verticalScale(18),
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: verticalScale(6),
            paddingHorizontal: scale(12),
            gap: scale(6),
        },
        reportText: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: moderateScale(12.5),
            fontWeight: '500',
        },
    });
};

/**
 * 詳情頁圓角白卡容器（對齊 UMEventDetail SurfaceCard）
 */
export const DetailSurfaceCard = memo(({ children, style }) => {
    const { theme } = useTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    return <View style={[styles.surfaceCard, style]}>{children}</View>;
});

// 橫幅完整放在導覽列與標題卡之間，直版海報則利用兩個按鈕之間的空間。
export const useEventHeroLayout = imageUrl => {
    const { width, height } = useWindowSizeClass();
    const insets = useSafeAreaInsets();
    const headerHeight = useHeaderHeight();
    const [containerWidth, setContainerWidth] = useState(0);
    const { originalRatio: ratio, onLoad } = useFeedImageRatio(imageUrl);
    const availableWidth = containerWidth || width;
    const overlap = verticalScale(30);
    const top = insets.top + scale(8);
    const bottom = overlap + scale(12);
    const fraction = Math.max(0.32, Math.min(0.52, 0.44 / Math.pow(ratio || 1, 0.4)));
    const banner = ratio > 1.15;
    const bannerTop = Math.max(top, headerHeight + scale(4));
    const bannerHeight = banner ? Math.min(availableWidth / ratio, height * 0.4) : 0;
    const heroHeight = banner
        ? bannerTop + bannerHeight + overlap
        : Math.max(top + bottom + height * 0.22, height * fraction);
    const framed = ratio && (ratio < 0.88 || banner
        || Math.abs(availableWidth / heroHeight / ratio - 1) > 0.2);
    let frame = null;
    if (banner) {
        frame = {
            width: Math.min(availableWidth, bannerHeight * ratio),
            height: bannerHeight,
            marginTop: bannerTop,
            alignSelf: 'center',
        };
    } else if (framed) {
        const sideSpace = Math.max(insets.left, insets.right) + scale(64);
        const fitsBetweenButtons = (heroHeight - top - bottom) * ratio <= availableWidth - sideSpace * 2;
        const posterTop = fitsBetweenButtons ? top : Math.max(top, headerHeight + scale(6));
        const posterHeight = Math.min(heroHeight - posterTop - bottom, availableWidth / ratio);
        frame = {
            width: posterHeight * ratio,
            height: posterHeight,
            marginTop: heroHeight - bottom - posterHeight,
            alignSelf: 'center',
            borderRadius: scale(10),
        };
    }

    return {
        heroHeight,
        clearPosterTop: Boolean(frame && ratio < 1),
        ratio,
        frame,
        banner,
        onLoad,
        onLayout: event => setContainerWidth(event.nativeEvent.layout.width),
    };
};

/**
 * 詳情頁頂部視差封面圖
 */
export const DetailHeroSection = memo(
    ({
        accessibilityLabel,
        contentFit = 'cover',
        coverTransitionTag,
        eventLayout,
        heroHeight = DETAIL_HERO_HEIGHT,
        imageUrl,
        onImagePress,
        reducedMotion = false,
        scrollY,
        topFadeHeight = 0,
    }) => {
        const { theme } = useTheme();
        const styles = useMemo(() => createStyles(theme), [theme]);
        const hasRemoteUrl = typeof imageUrl === 'string' && imageUrl.length > 0;
        const [imageLoading, setImageLoading] = useState(hasRemoteUrl);

        useEffect(() => {
            setImageLoading(typeof imageUrl === 'string' && imageUrl.length > 0);
        }, [imageUrl]);

        const parallaxStyle = useAnimatedStyle(() => {
            if (reducedMotion) {
                return { transform: [{ translateY: 0 }] };
            }
            const translateY = interpolate(
                scrollY.value,
                [0, heroHeight],
                [0, heroHeight * 0.32],
                Extrapolation.CLAMP,
            );

            return {
                transform: [{ translateY }],
            };
        }, [heroHeight, reducedMotion]);

        const sharedTag = !reducedMotion && hasRemoteUrl ? coverTransitionTag : undefined;
        const showOverlay = imageLoading && hasRemoteUrl && !sharedTag;
        const frame = eventLayout?.frame;
        const banner = eventLayout?.banner;
        const imageFrameRef = useRef(null);
        const handleImagePress = () => {
            const ratio = eventLayout?.ratio;
            if (reducedMotion || !ratio || !imageFrameRef.current?.measureInWindow) {
                onImagePress?.();
                return;
            }
            imageFrameRef.current.measureInWindow((x, y, width, height) => {
                const origin = width > 0 && height > 0 ? { x, y, width, height, ratio } : null;
                onImagePress?.({ origin });
            });
        };

        return (
            <View
                onLayout={eventLayout?.onLayout}
                style={[styles.heroContainer, { height: heroHeight }]}>
                <Animated.View
                    style={[styles.heroImageWrapper, parallaxStyle]}>
                    <Pressable
                        accessibilityLabel={accessibilityLabel}
                        accessibilityRole="button"
                        disabled={!imageUrl || !onImagePress}
                        onPress={handleImagePress}
                        style={styles.heroPressable}>
                        {frame ? (
                            <Image
                                accessible={false}
                                source={imageUrl}
                                style={StyleSheet.absoluteFill}
                                contentFit="cover"
                                blurRadius={banner ? 32 : 55}
                            />
                        ) : null}
                        <View
                            ref={imageFrameRef}
                            collapsable={false}
                            style={frame ? [frame, frame.borderRadius ? theme.viewShadow : null] : styles.heroImage}>
                            <SharedImage
                                sharedTransitionTag={sharedTag}
                                source={imageUrl}
                                style={[styles.heroImage, frame?.borderRadius ? { borderRadius: frame.borderRadius } : null]}
                                contentFit={frame ? 'contain' : contentFit}
                                placeholder={theme.imagePlaceholder}
                                placeholderContentFit="cover"
                                onLoadStart={() => {
                                    if (hasRemoteUrl) {
                                        setImageLoading(true);
                                    }
                                }}
                                onLoad={event => {
                                    eventLayout?.onLoad?.(event);
                                    setImageLoading(false);
                                }}
                                onError={() => setImageLoading(false)}
                                transition={reducedMotion || sharedTag ? 0 : 350}
                            />
                        </View>
                        {!frame ? (
                            <View
                                pointerEvents="none"
                                style={styles.heroShade}
                            />
                        ) : null}
                        {showOverlay ? (
                            <View style={styles.heroLoadingOverlay}>
                                <ActivityIndicator
                                    color={theme.trueWhite}
                                    size="large"
                                />
                            </View>
                        ) : null}
                    </Pressable>
                </Animated.View>
                {topFadeHeight > 0 ? (
                    <LinearGradient
                        pointerEvents="none"
                        colors={[
                            `${theme.trueBlack}A8`,
                            `${theme.trueBlack}00`,
                        ]}
                        locations={[0, 1]}
                        style={[
                            styles.heroTopFade,
                            { height: topFadeHeight },
                        ]}
                    />
                ) : null}
            </View>
        );
    },
);

/**
 * 詳情頁分組卡片（帶 Phosphor 圖標與漸進進入動效）
 */
export const DetailSectionCard = memo(
    ({
        children,
        delay = 0,
        icon,
        reducedMotion = false,
        rightElement,
        style,
        title,
    }) => {
        const { theme } = useTheme();
        const styles = useMemo(() => createStyles(theme), [theme]);

        return (
            <Animated.View
                entering={reducedMotion ? undefined : FadeInUp.delay(delay).duration(350)}>
                <DetailSurfaceCard style={[styles.sectionCard, style]}>
                    <View style={styles.sectionHeader}>
                        <View style={styles.sectionHeaderLeft}>
                            <View style={styles.sectionIcon}>
                                <PhosphorFeatureIcon
                                    color={theme.themeColor}
                                    name={icon}
                                    size={scale(20)}
                                />
                            </View>
                            <Text style={styles.sectionTitle}>{title}</Text>
                        </View>
                        {rightElement || null}
                    </View>
                    {children}
                </DetailSurfaceCard>
            </Animated.View>
        );
    },
);

/**
 * 詳情頁單行資訊列（圖標 + 標籤 + 可選取／可識別連結正文）
 */
export const DetailInfoRow = memo(
    ({
        expanded = false,
        hyperlink = false,
        icon,
        isLast = false,
        label,
        navigation,
        value,
    }) => {
        const { theme } = useTheme();
        const styles = useMemo(() => createStyles(theme), [theme]);

        const valueContent = (
            <Text
                selectable
                style={[
                    styles.rowValue,
                    expanded && styles.rowValueExpanded,
                ]}>
                {value}
            </Text>
        );

        return (
            <>
                <View
                    style={[
                        styles.infoRow,
                        expanded && styles.infoRowExpanded,
                    ]}>
                    <View style={styles.rowIcon}>
                        <PhosphorFeatureIcon
                            color={theme.themeColor}
                            name={icon}
                            size={scale(18)}
                        />
                    </View>
                    <View style={styles.rowContent}>
                        <Text style={styles.rowLabel}>{label}</Text>
                        {hyperlink ? (
                            <HyperlinkText
                                linkStyle={{ color: theme.themeColor }}
                                navigation={navigation}>
                                {valueContent}
                            </HyperlinkText>
                        ) : valueContent}
                    </View>
                </View>
                {!isLast ? <View style={styles.separator} /> : null}
            </>
        );
    },
);

/**
 * 詳情頁底部舉報入口
 */
export const DetailReportButton = memo(({ label, onPress }) => {
    const { theme } = useTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => {
                trigger();
                onPress();
            }}
            style={styles.reportButton}>
            <PhosphorFeatureIcon
                color={theme.black.third}
                name="warning-circle"
                size={scale(16)}
            />
            <Text style={styles.reportText}>{label}</Text>
        </ScalePressable>
    );
});
