import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { scale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import HarborWikiDirectory from './HarborWikiDirectory';
import { FINE_STEP, fineRailIndex, railIndex, sectionPath } from './wikiSections';

export function WikiTitle({ title, open }) {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={title ? t('文章目錄') + ' · ' + title : t('文章目錄')}
            onPress={() => {
                trigger();
                logToFirebase('harbor_wiki_action', { action: 'open_directory' });
                open();
            }}
            hitSlop={6}
            style={[styles.title, theme.viewShadow, { backgroundColor: theme.white }]}>
            <Text numberOfLines={1} style={[styles.label, { color: theme.black.main }]}>
                {title || t('文章目錄')}
            </Text>
            <View style={[styles.chevron, { borderColor: theme.black.third }]} />
        </ScalePressable>
    );
}

// 按住 180ms 即出預覽（手指不需移動），之後沿刻度拖動即時更新，放手才跳轉。
const LONG_PRESS_MS = 180;
// 按住前的些微抖動仍視為「原位按住」，超過才算滑動。
const MOVE_TOLERANCE = 8;
// 預覽卡上下各顯示多少個相鄰標題。
const PREVIEW_NEIGHBOURS = 2;
const PREVIEW_GAP = scale(44);
const PREVIEW_WIDTH = scale(236);
const PREVIEW_ROW = scale(22);
const PREVIEW_CURRENT = scale(52);
const PREVIEW_PADDING = scale(8);

function WikiRail({ wiki, height }) {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const [preview, setPreview] = useState(null);
    // 刻度條在外層（滿版）容器內的實際位移，用來把預覽卡對齊手指。
    const [railTop, setRailTop] = useState(0);
    const previewIndex = useRef(null);
    const press = useRef({ timer: null, moved: false, x: 0, y: 0 });
    const items = wiki.sections;
    const step = Math.min(18, height * 0.78 / Math.max(1, items.length));
    const [fine, setFine] = useState(false);
    const current = preview ?? Math.max(0, wiki.active);
    const railHeight = step * items.length;
    const tickCount = Math.min(items.length, Math.max(2, Math.floor(railHeight / 14)));
    const markerY = fine && preview != null && press.current.anchor
        ? press.current.anchor.y + (preview - press.current.anchor.index) * FINE_STEP
        : (current + 0.5) * step;
    const markerTop = Math.max(0, Math.min(railHeight, markerY));
    const mainLevel = useMemo(
        () => (items.length ? Math.min(...items.map(item => item.level)) : 1),
        [items],
    );
    // 長文僅合併刻度，手指仍可定位到每一個標題。
    const ticks = useMemo(() => Array.from({ length: tickCount }, (_, index) => {
        const start = Math.floor(index * items.length / tickCount);
        const end = Math.floor((index + 1) * items.length / tickCount);
        const level = Math.min(...items.slice(start, end).map(item => item.level));
        return (
            <View key={items[start].id} style={[styles.tick, {
                top: (index + 0.5) * railHeight / tickCount,
                width: [12, 8, 5][Math.min(2, level - mainLevel)],
                backgroundColor: theme.black.third,
            }]} />
        );
    }), [items, mainLevel, tickCount, railHeight, theme.black.third]);

    const clearTimer = () => {
        if (press.current.timer) {
            clearTimeout(press.current.timer);
            press.current.timer = null;
        }
    };
    const showAt = y => {
        const state = press.current;
        const now = Date.now();
        // 快速掃動可隨時離開微調，繼續跨章節瀏覽。
        if (state.anchor) {
            if (now - state.sampleTime > 120) {
                state.sampleTime = now;
                state.sampleY = y;
            } else if (Math.abs(y - state.sampleY) > FINE_STEP * 2) {
                state.anchor = null;
                state.pauseY = null;
                setFine(false);
            }
        }
        const index = state.anchor
            ? fineRailIndex(y, state.anchor, items.length)
            : railIndex(y, step, items.length);
        state.lastY = y;
        if (!state.anchor && step < 12 && (state.pauseY == null || Math.abs(y - state.pauseY) > 3)) {
            clearTimer();
            state.pauseY = y;
            state.timer = setTimeout(() => {
                state.anchor = { y: state.lastY, index: previewIndex.current };
                state.sampleTime = Date.now();
                state.sampleY = state.lastY;
                setFine(true);
            }, 240);
        }
        if (index === previewIndex.current) {
            return;
        }
        // 剛開始預覽用 context，之後每滑過一格用 tick。
        trigger(previewIndex.current == null ? 'context' : 'tick');
        previewIndex.current = index;
        setPreview(index);
    };
    const dismissPreview = () => {
        clearTimer();
        previewIndex.current = null;
        setPreview(null);
        setFine(false);
    };

    useEffect(() => clearTimer, []);

    // 手動接管 responder：原生手勢與內層按鈕不會互相搶奪，
    // 按下即計時，不再依賴先移動才能 activate 的 Pan。
    const handleGrant = event => {
        const { locationX, locationY } = event.nativeEvent;
        clearTimer();
        press.current = { timer: null, moved: false, x: locationX, y: locationY };
        press.current.timer = setTimeout(() => {
            press.current.timer = null;
            showAt(press.current.y);
        }, LONG_PRESS_MS);
    };
    const handleMove = event => {
        const { locationX, locationY } = event.nativeEvent;
        if (press.current.moved) {
            return;
        }
        // 向左滑離刻度區可取消，垂直拖動則毋須等長按計時結束。
        if (locationX < -100) {
            handleCancel();
            return;
        }
        if (previewIndex.current != null) {
            showAt(locationY);
            return;
        }
        const dx = locationX - press.current.x;
        const dy = locationY - press.current.y;
        if (Math.abs(dy) > MOVE_TOLERANCE) {
            clearTimer();
            showAt(locationY);
        } else if (Math.abs(dx) > MOVE_TOLERANCE * 2) {
            handleCancel();
        }
    };
    const handleRelease = () => {
        const index = previewIndex.current;
        dismissPreview();
        if (index != null) {
            const target = items[index];
            if (target) {
                trigger('tap');
                wiki.select(target.id);
            }
            return;
        }
        // 只有真正輕點（未出現過預覽、也未滑走）才開目錄。
        if (!press.current.moved) {
            trigger();
            logToFirebase('harbor_wiki_action', { action: 'open_directory' });
            wiki.open();
        }
    };
    const handleCancel = () => {
        press.current.moved = true;
        dismissPreview();
    };

    const anchored = preview != null && items[preview];
    const from = anchored ? Math.max(0, preview - PREVIEW_NEIGHBOURS) : 0;
    const to = anchored ? Math.min(items.length - 1, preview + PREVIEW_NEIGHBOURS) : -1;
    const previewTop = anchored
        ? Math.max(0, railTop + markerTop
            - ((preview - from) * PREVIEW_ROW + PREVIEW_CURRENT / 2 + PREVIEW_PADDING))
        : 0;

    return (
        <>
            <View
                accessible
                accessibilityActions={[{ name: 'activate' }]}
                accessibilityLabel={t('文章目錄')}
                accessibilityRole="button"
                collapsable={false}
                onAccessibilityAction={event => {
                    if (event.nativeEvent.actionName === 'activate') {
                        trigger();
                        logToFirebase('harbor_wiki_action', { action: 'open_directory' });
                        wiki.open();
                    }
                }}
                onLayout={event => {
                    const y = event.nativeEvent.layout.y;
                    setRailTop(previous => (previous === y ? previous : y));
                }}
                onResponderGrant={handleGrant}
                onResponderMove={handleMove}
                onResponderRelease={handleRelease}
                onResponderTerminate={handleCancel}
                onResponderTerminationRequest={() => previewIndex.current == null}
                onStartShouldSetResponder={() => true}
                style={[styles.rail, { height: step * items.length }]}>
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    {ticks}
                    <View style={[styles.marker, {
                        backgroundColor: theme.themeColor,
                        top: markerTop - 1.5,
                    }]} />
                </View>
            </View>
            {anchored ? (
                <View pointerEvents="none" style={[styles.preview, { top: previewTop }]}>
                    <View style={[styles.bubble, theme.viewShadow, { backgroundColor: theme.white }]}>
                        {items.slice(from, to + 1).map((item, offset) => {
                            const index = from + offset;
                            if (index === preview) {
                                return (
                                    <View
                                        key={item.id}
                                        style={[styles.previewCurrent, {
                                            backgroundColor: theme.tonal.primary15,
                                        }]}>
                                        <Text numberOfLines={1} style={[styles.previewCount, { color: theme.black.third }]}>
                                            {fine ? t('微調') + ' · ' : ''}{index + 1} / {items.length}
                                        </Text>
                                        <Text numberOfLines={2} style={[styles.previewPath, { color: theme.themeColor }]}>
                                            {sectionPath(items, index)}
                                        </Text>
                                    </View>
                                );
                            }
                            return (
                                <View
                                    key={item.id}
                                    style={styles.previewRow}>
                                    <Text
                                        numberOfLines={1}
                                        style={[styles.previewTitle, {
                                            color: theme.black.third,
                                            paddingLeft: scale(6) * Math.max(0, item.level - mainLevel),
                                        }]}>
                                        {item.title}
                                    </Text>
                                </View>
                            );
                        })}
                    </View>
                </View>
            ) : null}
        </>
    );
}

export default function HarborWikiNavigation({ wiki, top, bottom, paneWidth, height }) {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    return (
        <>
            <View
                pointerEvents="box-none"
                style={[
                    styles.container,
                    { top, bottom },
                    paneWidth ? { width: paneWidth } : styles.railLayer,
                ]}>
                {!paneWidth ? <WikiRail wiki={wiki} height={height - top - bottom} /> : null}
                <HarborWikiDirectory
                    inline={Boolean(paneWidth)}
                    visible={wiki.visible || Boolean(paneWidth)}
                    activeId={wiki.sections[wiki.active]?.id}
                    sections={wiki.sections}
                    onClose={() => wiki.setVisible(false)}
                    onSelect={wiki.select}
                />
            </View>
            {wiki.previous != null ? (
                <ScalePressable
                    accessibilityRole="button"
                    style={[styles.back, theme.viewShadow, { bottom, backgroundColor: theme.white }]}
                    onPress={() => {
                        trigger();
                        wiki.goBack();
                    }}>
                    <Text style={[uiStyle.defaultText, { color: theme.themeColor, fontSize: scale(14) }]}>
                        ↶ {t('回到剛才的位置')}
                    </Text>
                </ScalePressable>
            ) : null}
        </>
    );
}

const styles = StyleSheet.create({
    title: {
        flexDirection: 'row',
        alignItems: 'center',
        maxWidth: scale(195),
        paddingHorizontal: scale(13),
        minHeight: 36,
        borderRadius: 18,
    },
    label: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(14),
        fontWeight: '600',
    },
    chevron: {
        width: 7,
        height: 7,
        borderRightWidth: 1.5,
        borderBottomWidth: 1.5,
        transform: [{ rotate: '45deg' }],
        marginLeft: 8,
        marginBottom: 3,
    },
    container: {
        position: 'absolute',
        right: 0,
        justifyContent: 'center',
    },
    // 觸感區仍是右側 32dp，但圖層要滿版，浮出的預覽卡才不會被窄容器裁切。
    railLayer: {
        left: 0,
        alignItems: 'flex-end',
    },
    rail: {
        width: 32,
    },
    tick: {
        height: 1.5,
        position: 'absolute',
        right: 4,
        borderRadius: 1,
        opacity: 0.52,
    },
    marker: {
        position: 'absolute',
        right: 3,
        width: 14,
        height: 3,
        borderRadius: 2,
    },
    preview: {
        position: 'absolute',
        right: PREVIEW_GAP,
        width: PREVIEW_WIDTH,
    },
    bubble: {
        paddingVertical: PREVIEW_PADDING,
        paddingHorizontal: PREVIEW_PADDING,
        borderRadius: scale(16),
    },
    previewRow: {
        justifyContent: 'center',
        minHeight: PREVIEW_ROW,
        paddingHorizontal: scale(8),
    },
    previewTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
    },
    previewCurrent: {
        justifyContent: 'center',
        minHeight: PREVIEW_CURRENT,
        borderRadius: scale(9),
        paddingHorizontal: scale(10),
    },
    previewCount: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontVariant: ['tabular-nums'],
        marginBottom: 2,
    },
    previewPath: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        lineHeight: scale(17),
        fontWeight: '600',
    },
    back: {
        position: 'absolute',
        alignSelf: 'center',
        paddingHorizontal: scale(16),
        paddingVertical: scale(10),
        borderRadius: scale(22),
    },
});
