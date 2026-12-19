import React, {useEffect, useMemo} from 'react';
import {Platform, StyleSheet, View, useWindowDimensions} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {scale, verticalScale} from 'react-native-size-matters';
import {useNavigation} from '@react-navigation/native';
import {t} from 'i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import DeepLinkShareButton from '../../../../components/DeepLinkShareButton';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {useTheme, uiStyle} from '../../../../components/ThemeContext';
import {useAppShare} from '../../../../contexts/AppShareContext';
import {useAppReducedMotion} from '../../../../contexts/ReducedMotionContext';
import {ARK_COURSE_SHARE_URL} from '../../../../utils/pathMap';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import {trigger} from '../../../../utils/trigger';
import LocalCourse from '../pages/what2Reg/pages/LocalCourse';
import {
    useLocalCourseInspector,
    useLocalCourseInspectorWindows,
} from '../context/LocalCourseInspectorContext';

const INSPECTOR_WIDTH = 420;
const INSPECTOR_HEIGHT_RATIO = 0.82;
const INSPECTOR_MARGIN = scale(16);
const TITLE_BAR_HEIGHT = verticalScale(48);
const CASCADE_STEP = scale(36);

function clamp(value, min, max) {
    'worklet';
    return Math.min(max, Math.max(min, value));
}

const LocalCourseInspectorPane = ({
    params,
    cascadeIndex,
    zIndex,
    onClose,
    onFocus,
}) => {
    const navigation = useNavigation();
    const {theme} = useTheme();
    const {black, bg_color, white, viewShadow} = theme;
    const {openShare} = useAppShare();
    const reducedMotion = useAppReducedMotion();
    const insets = useSafeAreaInsets();
    const {width: windowWidth, height: windowHeight} = useWindowDimensions();
    const courseCode = params.courseCode;

    const panelWidth = Math.min(
        INSPECTOR_WIDTH,
        Math.max(scale(280), windowWidth - INSPECTOR_MARGIN * 2),
    );
    const topOffset = Math.max(insets.top, INSPECTOR_MARGIN);
    const panelHeight = Math.min(
        windowHeight * INSPECTOR_HEIGHT_RATIO,
        windowHeight - topOffset - INSPECTOR_MARGIN,
    );
    const cascadeX = -cascadeIndex * CASCADE_STEP;
    const cascadeY = cascadeIndex * CASCADE_STEP;

    const translateX = useSharedValue(cascadeX);
    const translateY = useSharedValue(cascadeY);
    const startX = useSharedValue(cascadeX);
    const startY = useSharedValue(cascadeY);
    const minX = useSharedValue(0);
    const maxX = useSharedValue(0);
    const minY = useSharedValue(0);
    const maxY = useSharedValue(0);

    useEffect(() => {
        const nextMinX = -(windowWidth - panelWidth - INSPECTOR_MARGIN * 2);
        const nextMaxY = Math.max(
            0,
            windowHeight - panelHeight - topOffset - INSPECTOR_MARGIN,
        );
        minX.value = nextMinX;
        maxX.value = 0;
        minY.value = 0;
        maxY.value = nextMaxY;
        translateX.value = clamp(translateX.value, nextMinX, 0);
        translateY.value = clamp(translateY.value, 0, nextMaxY);
    }, [
        maxX,
        maxY,
        minX,
        minY,
        panelHeight,
        panelWidth,
        topOffset,
        translateX,
        translateY,
        windowHeight,
        windowWidth,
    ]);

    const panGesture = useMemo(
        () =>
            Gesture.Pan()
                .minDistance(4)
                .onStart(() => {
                    runOnJS(onFocus)();
                    startX.value = translateX.value;
                    startY.value = translateY.value;
                })
                .onUpdate(event => {
                    translateX.value = clamp(
                        startX.value + event.translationX,
                        minX.value,
                        maxX.value,
                    );
                    translateY.value = clamp(
                        startY.value + event.translationY,
                        minY.value,
                        maxY.value,
                    );
                }),
        [maxX, maxY, minX, minY, onFocus, startX, startY, translateX, translateY],
    );

    const animatedStyle = useAnimatedStyle(() => ({
        transform: [
            {translateX: translateX.value},
            {translateY: translateY.value},
        ],
    }));

    const shareCourse = () => {
        logToFirebase('local_course_inspector', {action: 'share'});
        openShare({
            title: courseCode,
            url: ARK_COURSE_SHARE_URL(courseCode),
        });
    };

    return (
        <Animated.View
            pointerEvents="auto"
            onTouchStart={onFocus}
            style={[
                {
                    position: 'absolute',
                    top: topOffset,
                    right: INSPECTOR_MARGIN,
                    width: panelWidth,
                    height: panelHeight,
                    zIndex,
                    backgroundColor: bg_color,
                    borderRadius: scale(16),
                    overflow: 'hidden',
                    ...viewShadow,
                },
                animatedStyle,
            ]}>
            <View
                style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    height: TITLE_BAR_HEIGHT,
                    paddingLeft: scale(12),
                    paddingRight: scale(6),
                    backgroundColor: white,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: black.third + '33',
                }}>
                <GestureDetector gesture={panGesture}>
                    <View
                        style={{
                            flex: 1,
                            flexDirection: 'row',
                            alignItems: 'center',
                            height: '100%',
                            ...(Platform.OS === 'web'
                                ? {cursor: reducedMotion ? 'default' : 'grab'}
                                : {}),
                        }}>
                        <View
                            style={{
                                width: scale(4),
                                height: verticalScale(16),
                                borderRadius: scale(2),
                                backgroundColor: black.third + '66',
                                marginRight: scale(10),
                            }}
                        />
                        <Text
                            style={{
                                ...uiStyle.defaultText,
                                flex: 1,
                                fontSize: scale(15),
                                fontWeight: '700',
                                color: black.main,
                            }}
                            numberOfLines={1}>
                            {courseCode}
                        </Text>
                    </View>
                </GestureDetector>
                <DeepLinkShareButton
                    accessibilityLabel={t('分享')}
                    onPress={shareCourse}
                    themeColor={black.main}
                />
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={t('關閉')}
                    hitSlop={scale(8)}
                    onPress={() => {
                        trigger();
                        onClose();
                    }}
                    style={{
                        width: scale(36),
                        height: scale(36),
                        borderRadius: scale(18),
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}>
                    <PhosphorFeatureIcon
                        name="x"
                        color={black.main}
                        size={scale(18)}
                        weight="regular"
                    />
                </ScalePressable>
            </View>
            <View style={{flex: 1}}>
                <LocalCourse
                    key={`${params.programmeLevel}-${params.historicalPeriod?.id || 'current'}-${params.catalogSource || 'auto'}-${Boolean(params.referenceOnly)}`}
                    embedded
                    navigation={navigation}
                    route={{params}}
                    onClose={onClose}
                />
            </View>
        </Animated.View>
    );
};

const LocalCourseInspector = () => {
    const windows = useLocalCourseInspectorWindows();
    const {close, focus, closeTop} = useLocalCourseInspector();

    useEffect(() => {
        if (Platform.OS !== 'web' || windows.length === 0) {
            return undefined;
        }
        const onKeyDown = event => {
            if (event.key === 'Escape') {
                closeTop();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [closeTop, windows.length]);

    if (windows.length === 0) {
        return null;
    }

    return (
        <View
            pointerEvents="box-none"
            style={[StyleSheet.absoluteFill, {zIndex: 20}]}>
            {windows.map(pane => (
                <LocalCourseInspectorPane
                    key={pane.courseCode}
                    params={pane.params}
                    cascadeIndex={pane.cascadeIndex}
                    zIndex={pane.z}
                    onClose={() => close(pane.courseCode)}
                    onFocus={() => focus(pane.courseCode)}
                />
            ))}
        </View>
    );
};

export default LocalCourseInspector;
