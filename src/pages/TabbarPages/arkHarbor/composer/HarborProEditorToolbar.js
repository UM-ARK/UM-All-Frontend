import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MarkdownLogo } from 'phosphor-react-native/src/icons/MarkdownLogo';
import { TextAa } from 'phosphor-react-native/src/icons/TextAa';
import { TextB } from 'phosphor-react-native/src/icons/TextB';
import { TextItalic } from 'phosphor-react-native/src/icons/TextItalic';
import { TextH } from 'phosphor-react-native/src/icons/TextH';
import { Link } from 'phosphor-react-native/src/icons/Link';
import { Quotes } from 'phosphor-react-native/src/icons/Quotes';
import { Code } from 'phosphor-react-native/src/icons/Code';
import { MapPin } from 'phosphor-react-native/src/icons/MapPin';
import { Image } from 'phosphor-react-native/src/icons/Image';
import { ListBullets } from 'phosphor-react-native/src/icons/ListBullets';
import { ListNumbers } from 'phosphor-react-native/src/icons/ListNumbers';
import { Table } from 'phosphor-react-native/src/icons/Table';
import { CaretDown } from 'phosphor-react-native/src/icons/CaretDown';
import { KeyboardController, KeyboardStickyView, useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import ScalePressable from '../../../../components/ScalePressable';
import Text from '../../../../components/AppText';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import {
    clampTooltipLeft,
    computeHalfPeekToolbarLayout,
} from './harborToolbarLayout';

const TOOLTIP_DURATION = 3000;
const LONG_PRESS_DELAY = 300;

/** 由主題底色推導同色透明端點，避免 iOS LinearGradient 經由 transparent(黑) 產生灰條 */
const toTransparentColor = color => {
    const value = typeof color === 'string' ? color.trim() : '';
    if (/^#[0-9a-f]{6}$/i.test(value)) {
        return `${value}00`;
    }
    if (/^#[0-9a-f]{3}$/i.test(value)) {
        const [, r, g, b] = value;
        return `#${r}${r}${g}${g}${b}${b}00`;
    }
    return 'transparent';
};

const MODE_META = {
    markdown: {
        key: 'markdown',
        titleKey: 'Markdown 源碼',
        descriptionKey: '切換至純 Markdown 語法編輯',
        Icon: MarkdownLogo,
    },
    wysiwyg: {
        key: 'wysiwyg',
        titleKey: '預覽編輯模式',
        descriptionKey: '所見即所得，樣式與詳情頁一致',
        Icon: TextAa,
    },
};

const FORMAT_ACTIONS = [
    { key: 'bold', titleKey: '粗體', descriptionKey: '將選中文字設為粗體', Icon: TextB, formatKey: 'bold' },
    { key: 'italic', titleKey: '斜體', descriptionKey: '將選中文字設為斜體', Icon: TextItalic, formatKey: 'italic' },
    { key: 'h2', titleKey: '標題', descriptionKey: '設為或取消二級標題', Icon: TextH, formatKey: 'heading' },
    { key: 'link', titleKey: '連結', descriptionKey: '插入或轉換為超連結', Icon: Link, formatKey: null },
    { key: 'quote', titleKey: '引用', descriptionKey: '設為或取消引用區塊', Icon: Quotes, formatKey: 'quote' },
    { key: 'code', titleKey: '程式碼', descriptionKey: '插入行內程式碼樣式', Icon: Code, formatKey: 'code' },
    { key: 'map', titleKey: '插入地圖', descriptionKey: '搜尋樓號或點選地圖加入圖釘', Icon: MapPin, formatKey: null },
];

const IMAGE_ACTION = {
    key: 'image',
    titleKey: '插入圖片',
    descriptionKey: '在游標位置插入圖片，發佈時才上傳',
    Icon: Image,
    formatKey: null,
};

const TRAILING_ACTIONS = [
    { key: 'bullet', titleKey: '項目清單', descriptionKey: '設為或取消無序項目符號清單', Icon: ListBullets, formatKey: 'bullet' },
    { key: 'ordered', titleKey: '編號清單', descriptionKey: '設為或取消數字編號清單', Icon: ListNumbers, formatKey: 'ordered' },
    { key: 'table', titleKey: '插入表格', descriptionKey: '插入可編輯的 2×2 表格', Icon: Table, formatKey: null },
];

const HarborProEditorToolbar = ({
    mode,
    onChangeEditorMode,
    onBlurEditor,
    onPressAction,
    activeFormats,
    allowImageInsert,
    imageActionDisabled,
}) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const insets = useSafeAreaInsets();
    const keyboardVisible = useKeyboardState(state => state.isVisible);
    const isMarkdown = mode === 'markdown';
    const isWysiwyg = mode === 'wysiwyg';

    const [rowWidth, setRowWidth] = useState(0);
    const [actionsViewportWidth, setActionsViewportWidth] = useState(0);
    const [actionsWrapX, setActionsWrapX] = useState(0);
    const [modeSwitchLayout, setModeSwitchLayout] = useState({ x: 0, width: 0 });
    const [scrollX, setScrollX] = useState(0);
    const [contentWidth, setContentWidth] = useState(0);
    const [tooltip, setTooltip] = useState(null);
    const [tooltipWidth, setTooltipWidth] = useState(scale(220));
    const tooltipTimer = useRef(null);
    const touchStartRef = useRef(null);
    const longPressedRef = useRef(false);
    const rightFadeColors = useMemo(
        () => [toTransparentColor(theme.white), theme.white],
        [theme.white],
    );

    useEffect(() => () => {
        if (tooltipTimer.current) {
            clearTimeout(tooltipTimer.current);
            tooltipTimer.current = null;
        }
    }, []);

    const visibleActions = useMemo(() => {
        const list = [...FORMAT_ACTIONS];
        if (allowImageInsert) {
            list.push(IMAGE_ACTION);
        }
        list.push(...TRAILING_ACTIONS);
        return list;
    }, [allowImageInsert]);

    const layout = useMemo(
        () => computeHalfPeekToolbarLayout({
            viewportWidth: actionsViewportWidth,
            itemCount: visibleActions.length,
            baseItemWidth: scale(36),
            minGap: scale(2),
            maxGap: scale(14),
        }),
        [actionsViewportWidth, visibleActions.length],
    );

    const isAtRightEnd = contentWidth > 0
        && scrollX + actionsViewportWidth >= contentWidth - scale(4);
    const showRightFade = layout.hasOverflow && !isAtRightEnd;

    const dismissTooltip = () => {
        if (tooltipTimer.current) {
            clearTimeout(tooltipTimer.current);
            tooltipTimer.current = null;
        }
        setTooltip(null);
    };

    const showTooltip = (meta, anchorCenterX) => {
        if (tooltipTimer.current) {
            clearTimeout(tooltipTimer.current);
        }
        trigger('context');
        setTooltip({ ...meta, anchorCenterX });
        tooltipTimer.current = setTimeout(() => {
            tooltipTimer.current = null;
            setTooltip(null);
        }, TOOLTIP_DURATION);
    };

    const getActionAnchorCenterX = index => (
        actionsWrapX + index * (layout.itemWidth + layout.gap) + layout.itemWidth / 2 - scrollX
    );

    const getModeAnchorCenterX = modeIndex => {
        if (modeSwitchLayout.width > 0) {
            return modeSwitchLayout.x + (modeIndex + 0.5) * (modeSwitchLayout.width / 2);
        }
        return scale(30) + modeIndex * scale(48);
    };

    const buttonEvents = (meta, anchorCenterX, onTap) => ({
        delayLongPress: LONG_PRESS_DELAY,
        onTouchStart: event => {
            touchStartRef.current = event.nativeEvent.timestamp;
            longPressedRef.current = false;
        },
        onTouchCancel: () => {
            touchStartRef.current = null;
        },
        onLongPress: () => {
            longPressedRef.current = true;
            showTooltip(meta, anchorCenterX);
        },
        onPress: event => {
            // iOS 螢幕邊緣可能延遲派發按壓事件，按原生觸控時間判斷。
            const start = touchStartRef.current;
            touchStartRef.current = null;
            if (longPressedRef.current) {
                longPressedRef.current = false;
                return;
            }
            if (start != null && event.nativeEvent.timestamp - start >= LONG_PRESS_DELAY) {
                showTooltip(meta, anchorCenterX);
                return;
            }
            dismissTooltip();
            onTap();
        },
    });

    const handlePressMode = nextMode => {
        trigger('selection');
        onChangeEditorMode(nextMode);
    };

    const tooltipLeft = tooltip
        ? clampTooltipLeft({
            anchorCenterX: tooltip.anchorCenterX,
            tooltipWidth,
            containerWidth: rowWidth > 0
                ? rowWidth
                : tooltip.anchorCenterX + tooltipWidth / 2 + scale(8),
            margin: scale(8),
        })
        : 0;

    const renderModeButton = (meta, isActive, modeIndex, onPressMode) => {
        const Icon = meta.Icon;
        return (
            <ScalePressable
                key={meta.key}
                accessible
                accessibilityRole="button"
                accessibilityLabel={t(meta.titleKey)}
                accessibilityHint={t(meta.descriptionKey)}
                accessibilityState={{ selected: isActive }}
                {...buttonEvents(meta, getModeAnchorCenterX(modeIndex), onPressMode)}
                style={[
                    styles.modeButton,
                    isActive && {
                        backgroundColor: theme.white,
                    },
                ]}>
                <Icon
                    size={scale(18)}
                    weight={
                        isActive
                            ? meta.key === 'markdown'
                                ? 'fill'
                                : 'bold'
                            : 'regular'
                    }
                    color={isActive ? theme.themeColor : theme.black.second}
                />
            </ScalePressable>
        );
    };

    const renderActionButton = (action, index) => {
        const isActive = isWysiwyg && Boolean(action.formatKey && activeFormats?.[action.formatKey]);
        const isDisabled = action.key === 'image' && Boolean(imageActionDisabled);
        return (
            <ScalePressable
                key={action.key}
                accessible
                accessibilityRole="button"
                accessibilityLabel={t(action.titleKey)}
                accessibilityHint={t(action.descriptionKey)}
                accessibilityState={{
                    selected: isActive,
                    disabled: isDisabled,
                }}
                disabled={isDisabled}
                {...buttonEvents(action, getActionAnchorCenterX(index), () => onPressAction(action.key))}
                style={[
                    styles.actionButton,
                    { width: layout.itemWidth },
                    isActive && {
                        backgroundColor: theme.tonal.primary15,
                    },
                    isDisabled && styles.dimmed,
                ]}>
                <action.Icon
                    size={scale(20)}
                    weight={isActive ? 'bold' : 'regular'}
                    color={isActive ? theme.themeColor : theme.black.second}
                />
            </ScalePressable>
        );
    };

    return (
        <KeyboardStickyView
            offset={{ closed: 0, opened: insets.bottom }}
            style={styles.dock}>
            <View
                style={[
                    styles.bar,
                    {
                        backgroundColor: theme.white,
                        borderTopColor: theme.themeColorUltraLight,
                        paddingBottom: Math.max(
                            insets.bottom,
                            verticalScale(6),
                        ),
                    },
                ]}>
                <View
                    style={styles.row}
                    onLayout={event => setRowWidth(event.nativeEvent.layout.width)}>
                    {tooltip ? (
                        <View
                            pointerEvents="none"
                            onLayout={event => setTooltipWidth(event.nativeEvent.layout.width)}
                            style={[
                                styles.tooltip,
                                {
                                    left: tooltipLeft,
                                    backgroundColor: theme.white,
                                    borderColor: theme.themeColorUltraLight,
                                },
                                theme.viewShadow,
                            ]}>
                            <tooltip.Icon
                                size={scale(16)}
                                weight="bold"
                                color={theme.themeColor}
                            />
                            <View style={styles.tooltipText}>
                                <Text
                                    style={[
                                        styles.tooltipTitle,
                                        { color: theme.black.main },
                                    ]}>
                                    {t(tooltip.titleKey)}
                                </Text>
                                <Text
                                    numberOfLines={1}
                                    style={[
                                        styles.tooltipDesc,
                                        { color: theme.black.second },
                                    ]}>
                                    {t(tooltip.descriptionKey)}
                                </Text>
                            </View>
                        </View>
                    ) : null}
                    <View
                        onLayout={event => setModeSwitchLayout({
                            x: event.nativeEvent.layout.x,
                            width: event.nativeEvent.layout.width,
                        })}
                        style={[
                            styles.modeSwitch,
                            {
                                backgroundColor: theme.tonal.primary08,
                            },
                        ]}>
                        {renderModeButton(MODE_META.markdown, isMarkdown, 0, () => handlePressMode('markdown'))}
                        {renderModeButton(MODE_META.wysiwyg, isWysiwyg, 1, () => handlePressMode('wysiwyg'))}
                    </View>
                    <View
                        style={[
                            styles.divider,
                            {
                                backgroundColor:
                                    theme.themeColorUltraLight,
                            },
                        ]}
                    />
                    <View
                        onLayout={event => {
                            setActionsViewportWidth(event.nativeEvent.layout.width);
                            setActionsWrapX(event.nativeEvent.layout.x);
                        }}
                        style={styles.actionsWrap}>
                        <ScrollView
                            horizontal
                            contentContainerStyle={[
                                styles.actionsContent,
                                {
                                    gap: layout.gap,
                                    paddingRight: scale(12),
                                },
                            ]}
                            keyboardShouldPersistTaps="always"
                            showsHorizontalScrollIndicator={false}
                            scrollEventThrottle={16}
                            onScroll={event => {
                                setScrollX(event.nativeEvent.contentOffset.x);
                            }}
                            onScrollBeginDrag={() => {
                                dismissTooltip();
                            }}
                            onContentSizeChange={width => setContentWidth(width)}
                            style={styles.actions}>
                            {visibleActions.map(renderActionButton)}
                        </ScrollView>
                        {showRightFade ? (
                            <LinearGradient
                                colors={rightFadeColors}
                                start={{ x: 0, y: 0.5 }}
                                end={{ x: 1, y: 0.5 }}
                                pointerEvents="none"
                                style={styles.rightFade}
                            />
                        ) : null}
                    </View>
                    {keyboardVisible ? (
                        <>
                            <View style={[styles.divider, { backgroundColor: theme.themeColorUltraLight }]} />
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityLabel={t('收起鍵盤')}
                                hitSlop={4}
                                style={styles.actionButton}
                                onPress={() => {
                                    dismissTooltip();
                                    trigger('tap');
                                    onBlurEditor();
                                    KeyboardController.dismiss();
                                }}>
                                <CaretDown size={scale(20)} weight="regular" color={theme.themeColor} />
                            </ScalePressable>
                        </>
                    ) : null}
                </View>
            </View>
        </KeyboardStickyView>
    );
};

const styles = StyleSheet.create({
    actionButton: {
        alignItems: 'center',
        borderRadius: scale(8),
        height: scale(34),
        justifyContent: 'center',
        width: scale(36),
    },
    actions: {
        flex: 1,
    },
    actionsContent: {
        alignItems: 'center',
        gap: scale(2),
        paddingRight: scale(4),
    },
    actionsWrap: {
        flex: 1,
        position: 'relative',
    },
    bar: {
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingTop: verticalScale(6),
    },
    dimmed: {
        opacity: 0.5,
    },
    divider: {
        height: scale(20),
        width: StyleSheet.hairlineWidth,
    },
    dock: {
        marginTop: verticalScale(8),
        zIndex: 20,
    },
    modeButton: {
        alignItems: 'center',
        borderRadius: scale(8),
        justifyContent: 'center',
        paddingHorizontal: scale(10),
        paddingVertical: verticalScale(5),
    },
    modeSwitch: {
        borderRadius: scale(10),
        flexDirection: 'row',
        padding: scale(2),
    },
    rightFade: {
        bottom: 0,
        position: 'absolute',
        right: 0,
        top: 0,
        width: scale(18),
    },
    row: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: scale(8),
        minHeight: scale(46),
        paddingHorizontal: scale(8),
    },
    tooltip: {
        alignItems: 'center',
        borderRadius: scale(12),
        borderWidth: StyleSheet.hairlineWidth,
        bottom: '100%',
        flexDirection: 'row',
        marginBottom: verticalScale(8),
        maxWidth: scale(260),
        paddingHorizontal: scale(10),
        paddingVertical: verticalScale(6),
        position: 'absolute',
        zIndex: 30,
    },
    tooltipDesc: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
    },
    tooltipText: {
        flexShrink: 1,
        marginLeft: scale(6),
    },
    tooltipTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '700',
    },
});

export default HarborProEditorToolbar;
