import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StatusBar, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
    Easing, useAnimatedStyle, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';
import { useAppReducedMotion } from '../contexts/ReducedMotionContext';
import { useWindowSizeClass } from '../utils/windowSizeClass';
import { trigger } from '../utils/trigger';
import Text from './AppText';
import ScalePressable from './ScalePressable';
import { uiStyle, useTheme } from './ThemeContext';
import useImageViewerGestures from './useImageViewerGestures';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

function fitImage(ratio, width, height) {
    if (!ratio) { return { width: 0, height: 0 }; }
    const w = Math.min(width, height * ratio);
    return { width: w, height: w / ratio };
}

function ImagePage({
    source, index, page, stride, active, photoStyle, ImageComponent,
    size, onRatio, onError, previewUri, attempt, loaded,
}) {
    const position = useAnimatedStyle(() => ({
        transform: [{ translateX: (index - page.get()) * stride }],
    }));
    const handleLoad = useCallback((width, height) => {
        if (width > 0 && height > 0) { onRatio(source.uri, width / height); }
    }, [onRatio, source.uri]);

    return (
        <Animated.View style={[StyleSheet.absoluteFill, styles.page, position]}>
            <Animated.View style={[size.width ? size : StyleSheet.absoluteFill, active && photoStyle]}>
                <ImageComponent
                    key={attempt}
                    source={source}
                    previewUri={previewUri}
                    loaded={loaded}
                    style={StyleSheet.absoluteFill}
                    onLoad={handleLoad}
                    onError={() => onError(source.uri)}
                />
            </Animated.View>
        </Animated.View>
    );
}

function ImageCanvas({
    width, height, index, onPage, images, ImageComponent, renderOverlay,
    origin, previewUri, initialIndex, progress, onClose, reducedMotion, waiting, onReady,
}) {
    const { theme } = useTheme();
    const { t } = useTranslation('common');
    const [ratios, setRatios] = useState({});
    const [attempts, setAttempts] = useState({});
    const uri = images[index].uri;
    const ratio = ratios[uri];
    const frame = index === initialIndex && !reducedMotion ? origin : null;
    const size = fitImage(ratio || frame?.ratio, width, height);
    const stride = width + 16;
    const { gesture, zoom, x, y, page, pull } = useImageViewerGestures({
        width, height, imageWidth: size.width, imageHeight: size.height, stride,
        count: images.length, index, onPage, onClose, reducedMotion,
    });

    const onRatio = useCallback((url, value) => {
        setRatios(prev => prev[url] === value ? prev : { ...prev, [url]: value });
    }, []);
    const onError = useCallback(url => onRatio(url, null), [onRatio]);
    useEffect(() => {
        if (waiting && (ratio !== undefined || index !== initialIndex)) { onReady(); }
    }, [index, initialIndex, onReady, ratio, waiting]);
    const retry = () => {
        trigger();
        onRatio(uri, undefined);
        setAttempts(prev => ({ ...prev, [uri]: (prev[uri] || 0) + 1 }));
    };

    // 原位展開時以實際海報為起點，模糊背景及頁面按鈕留在詳情頁。
    const fromX = frame ? frame.x + frame.width / 2 - width / 2 : 0;
    const fromY = frame ? frame.y + frame.height / 2 - height / 2 : 0;
    const fromScale = frame && size.width
        ? Math.min(frame.width / size.width, frame.height / size.height)
        : reducedMotion ? 1 : 0.95;
    const photoStyle = useAnimatedStyle(() => {
        const p = progress.get();
        const drag = pull.get();
        const shrink = reducedMotion ? 1 : 1 - Math.min(0.28, drag / height * 0.6);
        return {
            opacity: frame && ratio ? 1 : p,
            transform: [
                { translateX: fromX * (1 - p) + x.get() * p },
                { translateY: fromY * (1 - p) + (y.get() + drag) * p },
                { scale: fromScale * (1 - p) + zoom.get() * shrink * p },
            ],
        };
    });
    const backdrop = useAnimatedStyle(() => ({
        opacity: progress.get() * (1 - Math.min(0.85, pull.get() / height * 1.8)),
    }));
    const controls = useAnimatedStyle(() => ({
        opacity: progress.get() * Math.max(0, 1 - pull.get() / 100),
    }));

    return (
        <>
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.trueBlack }, backdrop]} />
            <GestureDetector gesture={gesture}>
                <View style={styles.root} collapsable={false}>
                    {/* 只掛載當前及相鄰兩張，翻頁時保留已解碼的圖片。 */}
                    {[index - 1, index, index + 1].map(i => {
                        const source = images[i];
                        if (!source) { return null; }
                        return (
                            <ImagePage
                                key={i + ':' + source.uri}
                                index={i}
                                source={source}
                                loaded={Boolean(ratios[source.uri])}
                                ImageComponent={ImageComponent}
                                page={page}
                                stride={stride}
                                active={i === index}
                                photoStyle={photoStyle}
                                size={i === index ? size : fitImage(ratios[source.uri], width, height)}
                                onRatio={onRatio}
                                onError={onError}
                                attempt={attempts[source.uri] || 0}
                                previewUri={i === initialIndex ? previewUri : undefined}
                            />
                        );
                    })}
                </View>
            </GestureDetector>
            <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, controls]}>
                {ratio === undefined && !waiting && !(index === initialIndex && previewUri) && (
                    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
                        <ActivityIndicator color={theme.trueWhite} />
                    </View>
                )}
                {ratio === null && (
                    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.center]}>
                        <ScalePressable accessibilityRole="button" onPress={retry}
                            style={[styles.retry, { backgroundColor: theme.trueBlack }]}>
                            <Text style={[styles.message, { color: theme.trueWhite }]}>
                                {t('載入失敗，點按重試')}
                            </Text>
                        </ScalePressable>
                    </View>
                )}
                {renderOverlay({ onClose, currentImageIndex: index, imagesLength: images.length })}
            </Animated.View>
        </>
    );
}

export default function ImageViewerModal({
    images, initialIndex, origin, previewUri, onRequestClose, onChange, ...props
}) {
    const { width, height } = useWindowSizeClass();
    const reducedMotion = useAppReducedMotion();
    const [initialSize] = useState({ width, height });
    const [index, setIndex] = useState(initialIndex);
    const [waiting, setWaiting] = useState(Boolean(origin && !reducedMotion));
    const onReady = useCallback(() => setWaiting(false), []);
    const progress = useSharedValue(reducedMotion ? 1 : 0);
    const closing = useRef(false);
    const onPage = useCallback(next => {
        setIndex(next);
        onChange();
    }, [onChange]);
    const onClose = useCallback(() => {
        if (closing.current) { return; }
        closing.current = true;
        if (reducedMotion) {
            onRequestClose();
            return;
        }
        progress.set(withTiming(0, { duration: 210, easing: EASE_OUT }, finished => {
            if (finished) { scheduleOnRN(onRequestClose); }
        }));
    }, [onRequestClose, progress, reducedMotion]);

    useEffect(() => {
        if (closing.current) { return; }
        // 快取命中後才展開海報。載入較慢時先顯示查看器，仍可隨時退出。
        if (waiting && !reducedMotion) {
            const timer = setTimeout(onReady, 180);
            return () => clearTimeout(timer);
        }
        progress.set(reducedMotion ? 1 : withTiming(1, { duration: 280, easing: EASE_OUT }));
    }, [onReady, progress, reducedMotion, waiting]);

    return (
        <Modal
            transparent
            visible
            animationType="none"
            presentationStyle="overFullScreen"
            statusBarTranslucent
            navigationBarTranslucent
            supportedOrientations={['portrait', 'landscape']}
            onRequestClose={onClose}>
            <StatusBar barStyle="light-content" />
            <GestureHandlerRootView style={styles.root} onAccessibilityEscape={onClose}>
                <ImageCanvas
                    {...props}
                    key={width + 'x' + height}
                    width={width}
                    height={height}
                    images={images}
                    index={Math.min(index, images.length - 1)}
                    initialIndex={initialIndex}
                    origin={initialSize.width === width && initialSize.height === height ? origin : null}
                    previewUri={previewUri}
                    waiting={waiting}
                    onReady={onReady}
                    progress={progress}
                    reducedMotion={reducedMotion}
                    onPage={onPage}
                    onClose={onClose}
                />
            </GestureHandlerRootView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, overflow: 'hidden' },
    page: { justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
    center: { justifyContent: 'center', alignItems: 'center' },
    retry: { padding: scale(14), borderRadius: scale(12) },
    message: { ...uiStyle.defaultText, fontSize: scale(15) },
});
