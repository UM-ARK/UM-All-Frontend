import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Keyboard, StyleSheet, View } from 'react-native';

import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { SCROLL_EDGE_FADE_DISTANCE } from '../../../../components/TopScrollEdgeBackdrop';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { isLiquidGlassSupported } from '../../../../utils/glassEffect';
import { trigger } from '../../../../utils/trigger';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';

// 標題與進度線共用百分比，不因捲動而重繪整份帖子列表。
const createReadingMeter = () => {
    let percent = 0;
    const listeners = new Set();
    return {
        getPercent: () => percent,
        subscribe: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        update: value => {
            if (percent !== value) {
                percent = value;
                listeners.forEach(listener => listener());
            }
        },
    };
};

const initialMeter = createReadingMeter();

export const HarborBubbleTitle = ({ title, count, reading, meter = initialMeter, onTop, maxWidth }) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const { width } = useWindowSizeClass();
    const percent = useSyncExternalStore(meter.subscribe, meter.getPercent);
    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityHint={t('回到文首')}
            disabled={!onTop}
            onPress={() => {
                trigger();
                Keyboard.dismiss();
                onTop();
            }}
            style={[
                styles.header,
                { maxWidth: maxWidth ?? width * 0.65 },
                !isLiquidGlassSupported && theme.viewShadow,
            ]}>
            <View
                pointerEvents="none"
                style={[
                    StyleSheet.absoluteFill,
                    styles.pill,
                    { backgroundColor: theme.white },
                ]}
            />
            <Text numberOfLines={1} style={[styles.title, { color: theme.black.main }]}>
                {title}
            </Text>
            <Text numberOfLines={1} style={[styles.caption, { color: theme.black.third }]}>
                {reading ? t('{{percent}}% · 正文', { percent }) : count == null ? '' : t('{{count}} 則回覆', { count })}
            </Text>
        </ScalePressable>
    );
};

export const HarborReadingProgress = ({ meter }) => {
    const { theme } = useTheme();
    const percent = useSyncExternalStore(meter.subscribe, meter.getPercent);
    return (
        <View pointerEvents="none" style={[styles.track, { backgroundColor: theme.tonal.primary30 }]}>
            <View style={{ width: percent + '%', height: '100%', backgroundColor: theme.themeColor }} />
        </View>
    );
};

const styles = StyleSheet.create({
    header: {
        alignSelf: 'center',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: scale(24),
        paddingHorizontal: scale(13),
        paddingVertical: scale(3),
    },
    pill: {
        borderRadius: scale(24),
        opacity: isLiquidGlassSupported ? 0.76 : 1,
    },
    title: { ...uiStyle.defaultText, fontSize: scale(13), fontWeight: '600' },
    caption: { ...uiStyle.defaultText, fontSize: scale(10) },
    track: {
        height: scale(2),
        borderRadius: scale(1),
        marginHorizontal: scale(13),
        marginBottom: scale(4),
        overflow: 'hidden',
    },
});

const useHarborBubbleReading = ({
    enabled, topicId, listRef, topInset, bottomInset, scrollToPost, posts, longArticle,
    requestedPostNumber, searchHighlight,
}) => {
    const reducedMotion = useAppReducedMotion();
    const viewportRef = useRef(null);
    const [meter] = useState(createReadingMeter);
    const [edgeScrollY] = useState(() => new Animated.Value(0));
    const offset = useRef(0);
    const saved = useRef(null);
    const returningTo = useRef(null);
    const seek = useRef(null);
    const [discussion, setDiscussion] = useState(false);
    const [highlight, setHighlight] = useState(null);
    const [hasReturn, setHasReturn] = useState(false);
    const [resumeProgress, setResumeProgress] = useState(0);
    const [showJump, setShowJump] = useState(false);
    const viewportHeight = useRef(0);
    const contentHeight = useRef(0);
    const updateJump = useCallback(() => {
        setShowJump(viewportHeight.current > 0 &&
            contentHeight.current - offset.current - viewportHeight.current > scale(45));
    }, []);
    const onContentSizeChange = useCallback((_, height) => {
        contentHeight.current = height;
        updateJump();
    }, [updateJump]);
    const onListLayout = useCallback(event => {
        viewportHeight.current = event.nativeEvent.layout.height;
        updateJump();
    }, [updateJump]);
    const jumpToEnd = useCallback(() => {
        seek.current = null;
        listRef.current?.scrollToEnd({ animated: !reducedMotion });
    }, [listRef, reducedMotion]);

    const reset = useCallback(() => {
        offset.current = 0;
        edgeScrollY.setValue(0);
        seek.current = null;
        saved.current = null;
        returningTo.current = null;
        meter.update(0);
        setResumeProgress(0);
        setDiscussion(false);
        setHasReturn(false);
        setHighlight(null);
    }, [edgeScrollY, meter]);
    useEffect(reset, [reset, topicId, enabled]);

    // 由既有閱讀流程載入及定位樓層，目標出現後才開始計時。
    const highlightedSearch = useRef(null);
    useEffect(() => {
        if (!enabled || !searchHighlight || !Number.isInteger(requestedPostNumber)) {
            highlightedSearch.current = null;
            return;
        }
        const key = `${topicId}:${requestedPostNumber}:${searchHighlight}`;
        if (highlightedSearch.current === key ||
            !posts.some(post => Number(post.post_number) === requestedPostNumber)) {
            return;
        }
        highlightedSearch.current = key;
        seek.current = requestedPostNumber === 1 ? 'article' : 'quote';
        setHighlight({ number: requestedPostNumber, text: searchHighlight });
    }, [enabled, posts, requestedPostNumber, searchHighlight, topicId]);

    useEffect(() => {
        if (!highlight) {
            return undefined;
        }
        const timer = setTimeout(() => {
            setHighlight(null);
        }, 3500);
        return () => clearTimeout(timer);
    }, [highlight]);

    const onScroll = useCallback(event => {
        if (!enabled) {
            return;
        }
        const y = Math.max(event.nativeEvent.contentOffset.y, 0);
        if (topInset > 0 && (y < SCROLL_EDGE_FADE_DISTANCE || offset.current < SCROLL_EDGE_FADE_DISTANCE)) {
            edgeScrollY.setValue(y);
        }
        offset.current = y;
        contentHeight.current = event.nativeEvent.contentSize.height;
        viewportHeight.current = event.nativeEvent.layoutMeasurement.height;
        updateJump();
        const list = listRef.current;
        const first = list?.getLayout(0);
        if (!first?.height) {
            return;
        }
        // 列表捲入透明導覽列，閱讀起點和可見高度都以懸浮區下緣為準。
        const start = Math.max(0, list.getFirstItemOffset() + first.y - topInset);
        const end = start + first.height;
        const viewport = event.nativeEvent.layoutMeasurement.height - topInset - bottomInset;
        const atEnd = y + viewportHeight.current >= contentHeight.current - scale(3);
        const inReplies = posts.length > 1 && (
            y >= end - scale(5) || (longArticle && atEnd && y > scale(10))
        );
        const percent = Math.round(Math.max(0, Math.min(1,
            (y - start) / Math.max(first.height - viewport, 1),
        )) * 100);
        if (longArticle) {
            meter.update(percent);
        }
        if (!seek.current && inReplies !== discussion) {
            setDiscussion(inReplies);
            if (inReplies && returningTo.current) {
                returningTo.current = null;
                setHasReturn(false);
            }
            if (!inReplies && !returningTo.current) {
                saved.current = null;
                setResumeProgress(0);
            }
        }
    }, [bottomInset, discussion, edgeScrollY, enabled, listRef, longArticle, meter, posts.length, topInset, updateJump]);

    const scrollOffset = useCallback(y => {
        listRef.current?.scrollToOffset({ offset: Math.max(0, y), animated: !reducedMotion });
    }, [listRef, reducedMotion]);

    const enterDiscussion = useCallback(() => {
        if (longArticle && !discussion && !returningTo.current) {
            saved.current = { y: offset.current };
            setResumeProgress(meter.getPercent() / 100);
        }
        seek.current = 'discussion';
        setDiscussion(true);
        setHighlight(null);
        const previous = returningTo.current;
        returningTo.current = null;
        setHasReturn(false);
        if (previous) {
            scrollOffset(previous.y);
        } else {
            const number = Number(posts[1]?.post_number || 2);
            scrollToPost(number, { animated: !reducedMotion });
        }
    }, [discussion, longArticle, meter, posts, reducedMotion, scrollOffset, scrollToPost]);

    const returnToArticle = useCallback(y => {
        seek.current = 'article';
        setDiscussion(false);
        setHighlight(null);
        returningTo.current = null;
        setHasReturn(false);
        setResumeProgress(0);
        scrollOffset(y);
        saved.current = null;
    }, [scrollOffset]);
    const resume = useCallback(() => returnToArticle(saved.current?.y ?? 0), [returnToArticle]);
    const goToTop = useCallback(() => returnToArticle(0), [returnToArticle]);

    const onQuotePress = useCallback((number, text) => {
        const first = Number(number) === 1;
        if (first) {
            returningTo.current = { y: offset.current };
            setHasReturn(true);
            setDiscussion(false);
        } else if (!first) {
            setDiscussion(true);
        }
        seek.current = first ? 'article' : 'quote';
        // 先掛載目標樓層再量度句子，避免 FlashList 回收後使用舊位置。
        scrollToPost(number, { animated: false });
        setHighlight({ number: Number(number), text });
    }, [scrollToPost]);

    const onHighlightLayout = useCallback(windowY => {
        if (!highlight || !seek.current || !Number.isFinite(windowY)) {
            return;
        }
        const origin = listRef.current?.getAbsoluteLastScrollOffset() ?? offset.current;
        viewportRef.current?.measureInWindow((x, viewportY) => {
            if (!seek.current || !Number.isFinite(viewportY)) {
                return;
            }
            scrollOffset(origin + windowY - viewportY - topInset - scale(38));
        });
    }, [highlight, listRef, scrollOffset, topInset]);

    const beginDrag = useCallback(() => {
        seek.current = null;
    }, []);

    return {
        viewportRef, meter, edgeScrollY, onScroll, enterDiscussion, resume, goToTop, reset, beginDrag,
        discussion, highlight, hasReturn, onQuotePress, onHighlightLayout,
        resumeProgress,
        showJump, onContentSizeChange, onListLayout, jumpToEnd,
    };
};

export default useHarborBubbleReading;
