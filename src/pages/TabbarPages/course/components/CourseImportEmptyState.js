import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ClipboardText } from 'phosphor-react-native/src/icons/ClipboardText';
import { useTranslation } from 'react-i18next';
import Animated, {
    Easing,
    useAnimatedProps,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withSequence,
    withTiming,
} from 'react-native-reanimated';
import { scale, verticalScale } from 'react-native-size-matters';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import SheetActionButton from '../../../../components/SheetActionButton';
import { themes, uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { trigger } from '../../../../utils/trigger';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const ease = Easing.bezier(0.2, 0.8, 0.24, 1);
const paper = 'M41 63h130v61q0 23-23 23H64q-23 0-23-23Z';

function ImportIllustration({ studyPlan }) {
    const prefix = studyPlan ? 'studyPlan' : 'timetable';
    const { theme } = useTheme();
    const { sheetAction, trueWhite, warning, success } = theme;
    const sky = theme.isLight ? theme.serviceCoast.day.sky : theme.themeColor;
    const reducedMotion = useAppReducedMotion();
    const angle = useSharedValue(reducedMotion ? 0 : -108);
    const pop = useSharedValue(reducedMotion ? 1 : 0.35);
    const opacity = useSharedValue(reducedMotion ? 1 : 0);
    const dash = useSharedValue(reducedMotion ? 0 : 40);

    useEffect(() => {
        if (reducedMotion) {
            angle.value = 0;
            pop.value = 1;
            opacity.value = 1;
            dash.value = 0;
            return;
        }
        // 跟預覽一樣，翻頁和彈出都在各自的 70% 處回彈。
        angle.value = withSequence(
            withTiming(14, { duration: 378, easing: ease }),
            withTiming(0, { duration: 162, easing: ease }),
        );
        pop.value = withDelay(220, withSequence(
            withTiming(1.1, { duration: 294, easing: ease }),
            withTiming(1, { duration: 126, easing: ease }),
        ));
        opacity.value = withDelay(220, withTiming(1, { duration: 420, easing: ease }));
        dash.value = withDelay(430, withTiming(0, { duration: 280, easing: Easing.bezier(0, 0, 0.58, 1) }));
    }, [angle, dash, opacity, pop, reducedMotion]);

    const pageStyle = useAnimatedStyle(() => {
        // 保留翻頁的透視和縮短效果，但投影到同一平面，避免負角度時整頁被底紙遮住。
        const radians = angle.value * Math.PI / 180;
        return {
            transform: [{ matrix: [
                1, 0, 0, 0,
                0, Math.cos(radians), 0, -Math.sin(radians) / 350,
                0, 0, 1, 0,
                0, 0, 0, 1,
            ] }],
        };
    });
    const popStyle = useAnimatedStyle(() => ({
        opacity: opacity.value,
        transform: [{ scale: pop.value }],
    }));
    const checkProps = useAnimatedProps(() => ({ strokeDashoffset: dash.value }));

    return (
        <View style={styles.illustration}>
            <Svg width="100%" height="100%" viewBox="0 0 216 182">
                <Ellipse cx="110" cy="162" rx="62" ry="7" fill={theme.tonal.primary30} />
                <Circle cx="38" cy="137" r="4" fill={sky} />
                <Circle cx="192" cy="85" r="3.7" fill={warning} />
            </Svg>
            <View style={styles.calendar}>
                <Svg width="100%" height="100%" viewBox="0 0 216 182">
                    <Defs>
                        <LinearGradient id={prefix + 'cover'} x1="0%" y1="0%" x2="30%" y2="100%">
                            <Stop offset="0" stopColor={sky} />
                            <Stop offset="1" stopColor={sheetAction} />
                        </LinearGradient>
                    </Defs>
                    <Rect x="41" y="32" width="130" height="124" rx="25" fill={theme.themeColorLight} />
                    <Rect x="41" y="29" width="130" height="123" rx="24" fill={theme.themeColorUltraLight} />
                    <Rect x="41" y="24" width="130" height="122" rx="23" fill={`url(#${prefix}cover)`} />
                    {/* 固定底紙留在封面上，翻到側面時也不會露出整片藍色。 */}
                    <Path d={paper} fill={trueWhite} />
                    {studyPlan ? (
                        <Path d="M83 40h46M99 39V23q0-7 7-7t7 7v16" stroke={trueWhite} strokeWidth={10} strokeLinecap="round" fill="none" />
                    ) : (
                        <>
                            <Path d="M74 22v18m64-18v18" stroke={sheetAction} strokeWidth={15} strokeLinecap="round" />
                            <Path d="M74 16v21m64-21v21" stroke={trueWhite} strokeWidth={10} strokeLinecap="round" />
                        </>
                    )}
                </Svg>
                <Animated.View style={[styles.page, pageStyle]}>
                    <Svg width="100%" height="100%" viewBox="41 63 130 84" preserveAspectRatio="none">
                        <Defs>
                            <LinearGradient id={prefix + 'leaf'} x1="0%" y1="0%" x2="25%" y2="100%">
                                <Stop offset="0" stopColor={trueWhite} />
                                <Stop offset="1" stopColor={themes.light.serviceCoast.day.shallow} />
                            </LinearGradient>
                        </Defs>
                        <Path d={paper} fill={trueWhite} />
                        <Path d={paper} fill={`url(#${prefix}leaf)`} opacity={0.45} />
                        {studyPlan ? (
                            <>
                                <Path d="M88 82h54M88 103h35M88 124h20" stroke={themes.light.themeColorUltraLight} strokeWidth={9} strokeLinecap="round" />
                                <Path d="m60 81 5 5 9-10m-14 26 5 5 9-10" fill="none" stroke={sheetAction} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
                                <Rect x="60" y="117" width="14" height="14" rx="5" fill={warning} />
                            </>
                        ) : Array.from({ length: 12 }, (_, i) => (
                            <Rect
                                key={i}
                                x={60 + (i % 4) * 26}
                                y={76 + Math.floor(i / 4) * 21}
                                width={15}
                                height={13}
                                rx={4.8}
                                fill={i === 5 ? sheetAction : i === 2 ? warning : themes.light.themeColorUltraLight}
                            />
                        ))}
                    </Svg>
                </Animated.View>
            </View>
            <Animated.View style={[styles.leftStar, popStyle]}>
                <Svg width="100%" height="100%" viewBox="10 69 24 28">
                    <Path d="M22 69q2 13 12 14-10 2-12 14-2-12-12-14 10-1 12-14" fill={warning} />
                </Svg>
            </Animated.View>
            <Animated.View style={[styles.rightStar, popStyle]}>
                <Svg width="100%" height="100%" viewBox="179 27 20 24">
                    <Path d="M189 27q2 10 10 12-9 2-10 12-2-10-10-12 9-2 10-12" fill={sky} />
                </Svg>
            </Animated.View>
            <Animated.View style={[styles.tick, popStyle]}>
                <Svg width="100%" height="100%" viewBox="0 0 64 64">
                    <Defs>
                        <LinearGradient id={prefix + 'badge'} x1="0%" y1="0%" x2="30%" y2="100%">
                            <Stop offset="0" stopColor={themes.dark.successForeground} />
                            <Stop offset="1" stopColor={success} />
                        </LinearGradient>
                    </Defs>
                    <Circle cx="32" cy="32" r="30" fill={`url(#${prefix}badge)`} stroke={trueWhite} strokeWidth={4} />
                    <AnimatedPath
                        d="m20 32 8 8 16-17"
                        stroke={trueWhite}
                        strokeWidth={6}
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={[40, 40]}
                        animatedProps={checkProps}
                    />
                </Svg>
            </Animated.View>
        </View>
    );
}

export default function CourseImportEmptyState({ studyPlan, title, description, replayLabel, onReplay, onImport, children }) {
    const { t } = useTranslation('timetable');
    const { theme } = useTheme();
    const [replay, setReplay] = useState(0);
    return (
        <View style={styles.container}>
            <ScalePressable
                accessibilityRole="button"
                accessibilityLabel={replayLabel}
                onPress={() => {
                    trigger();
                    onReplay?.();
                    setReplay(value => value + 1);
                }}>
                <ImportIllustration key={replay} studyPlan={studyPlan} />
            </ScalePressable>
            <Text style={[styles.title, { color: theme.black.main }]}>{title}</Text>
            <Text style={[styles.description, { color: theme.black.third }]}>
                {description}
            </Text>
            <SheetActionButton
                style={styles.importButton}
                label={t('從 ISW 匯入')}
                leadingIcon={<ClipboardText weight="duotone" size={scale(21)} color={theme.trueWhite} />}
                onPress={onImport}
            />
            {/* 兩頁都預留「手動加課」一行，切換時主按鈕保持同一高度。 */}
            <View style={styles.secondaryAction}>{children}</View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        alignSelf: 'center', width: '100%', maxWidth: 430, paddingHorizontal: scale(25),
        alignItems: 'center', justifyContent: 'center', flexGrow: 1,
        // 底部留出課表右下角兩個懸浮按鈕的位置。
        paddingTop: verticalScale(12), paddingBottom: verticalScale(12) + scale(96),
    },
    illustration: { width: scale(180), aspectRatio: 216 / 182 },
    calendar: { ...StyleSheet.absoluteFill, transform: [{ rotate: '-9deg' }] },
    // 跟 216 × 182 畫布的紙頁範圍對齊，以紙張上緣為轉軸。
    page: {
        position: 'absolute', left: '18.98%', top: '34.615%', width: '60.185%', height: '46.154%',
        transformOrigin: '50% 0%',
    },
    leftStar: { position: 'absolute', left: '4.63%', top: '37.91%', width: '11.11%', aspectRatio: 24 / 28 },
    rightStar: { position: 'absolute', left: '82.87%', top: '14.84%', width: '9.26%', aspectRatio: 20 / 24 },
    tick: { position: 'absolute', left: '57.87%', top: '53.3%', width: '29.63%', aspectRatio: 1 },
    title: { ...uiStyle.defaultText, fontWeight: '700', fontSize: scale(23), textAlign: 'center', marginTop: verticalScale(16) },
    description: {
        ...uiStyle.defaultText, textAlign: 'center', fontSize: scale(14), lineHeight: scale(21),
        maxWidth: scale(218), marginTop: verticalScale(8), marginBottom: verticalScale(24),
    },
    importButton: { alignSelf: 'stretch' },
    secondaryAction: { minHeight: 48, marginTop: verticalScale(4) },
});
