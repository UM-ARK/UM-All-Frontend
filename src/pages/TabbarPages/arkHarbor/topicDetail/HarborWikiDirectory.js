import React, {useCallback, useEffect, useRef} from 'react';
import {ScrollView, StyleSheet, View, useWindowDimensions} from 'react-native';

import ActionSheet, {ScrollView as SheetScrollView} from 'react-native-actions-sheet';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../../contexts/ReducedMotionContext';
import {trigger} from '../../../../utils/trigger';
import {sectionPath} from './wikiSections';

// Wiki 章節目錄：手機用底部彈層，寬屏由父層以 inline 常駐顯示。
export default function HarborWikiDirectory({
    sections = [],
    activeId,
    visible,
    onClose,
    onSelect,
    inline = false,
}) {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const insets = useSafeAreaInsets();
    const reducedMotion = useAppReducedMotion();
    const {height} = useWindowDimensions();
    const sheetRef = useRef(null);
    const pendingSection = useRef(null);
    const opened = useRef(false);
    const scrollRef = useRef(null);
    const DirectoryScrollView = inline ? ScrollView : SheetScrollView;
    const offsets = useRef({});
    const isOpen = inline || visible;

    useEffect(() => {
        if (visible && !inline) {
            opened.current = false;
            sheetRef.current?.show();
        }
    }, [inline, visible]);

    const positionActive = useCallback(() => {
        const y = offsets.current[activeId];
        if (y != null && (inline || opened.current)) {
            scrollRef.current?.scrollTo({
                y: Math.max(0, y - verticalScale(88)),
                animated: inline && !reducedMotion,
            });
        }
    }, [activeId, inline, reducedMotion]);

    useEffect(() => {
        if (isOpen) {
            positionActive();
        }
    }, [isOpen, positionActive]);

    if (!isOpen) {
        return null;
    }

    const mainLevel = Math.min(...sections.map(section => section.level));
    const currentIndex = Math.max(0, sections.findIndex(section => section.id === activeId));
    const handleClose = () => {
        trigger();
        sheetRef.current?.hide();
    };

    const handleSelect = id => {
        trigger();
        if (inline) {
            onSelect(id);
            return;
        }
        pendingSection.current = id;
        sheetRef.current?.hide();
    };

    const header = (
        <View
            style={[
                styles.header,
                {borderBottomColor: theme.themeColorUltraLight},
            ]}>
            <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={[styles.title, {color: theme.black.main}]}>
                {t('文章目錄')}
            </Text>
            <Text style={[styles.count, {color: theme.black.third}]}>
                {currentIndex + 1} / {sections.length}
            </Text>
            {inline ? null : (
                <ScalePressable
                    accessibilityLabel={t('關閉')}
                    accessibilityRole="button"
                    hitSlop={scale(8)}
                    onPress={handleClose}
                    style={styles.closeButton}>
                    <Text
                        style={[styles.closeText, {color: theme.themeColor}]}>
                        {t('關閉')}
                    </Text>
                </ScalePressable>
            )}
        </View>
    );

    const list = (
        <DirectoryScrollView
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={positionActive}
            ref={scrollRef}
            style={[styles.list, inline ? styles.listInline : {maxHeight: height * 0.64}]}
            contentContainerStyle={[
                styles.listContent,
                {
                    paddingBottom: inline
                        ? verticalScale(8)
                        : Math.max(insets.bottom, verticalScale(12)),
                },
            ]}>
            {sections.map((section, index) => {
                const selected = section.id === activeId;
                const level = Math.max(1, Number(section.level) || 1);
                return (
                    <ScalePressable
                        key={section.id}
                        accessibilityRole="button"
                        accessibilityLabel={sectionPath(sections, index)}
                        accessibilityState={{selected}}
                        onLayout={event => {
                            offsets.current[section.id] =
                                event.nativeEvent.layout.y;
                            if (selected) {
                                positionActive();
                            }
                        }}
                        onPress={() => handleSelect(section.id)}
                        style={[
                            styles.item,
                            {
                                borderBottomColor:
                                    theme.themeColorUltraLight,
                                paddingLeft: scale(16 + 12 * (level - mainLevel)),
                            },
                            selected && {
                                backgroundColor: theme.tonal.primary15,
                            },
                        ]}>
                        <Text
                            numberOfLines={2}
                            style={[
                                styles.itemText,
                                {
                                    color: selected
                                        ? theme.themeColor
                                        : theme.black.second,
                                },
                                (selected || level === mainLevel) && styles.itemTextActive,
                            ]}>
                            {section.title}
                        </Text>
                    </ScalePressable>
                );
            })}
        </DirectoryScrollView>
    );

    if (inline) {
        return (
            <View
                style={[
                    styles.inline,
                    {
                        backgroundColor: theme.white,
                        borderColor: theme.themeColorUltraLight,
                    },
                ]}>
                {header}
                {list}
            </View>
        );
    }

    return (
        <ActionSheet
            ref={sheetRef}
            gestureEnabled
            animated={!reducedMotion}
            containerStyle={{backgroundColor: theme.bg_color}}
            onChange={percent => {
                // 展開途中面板會鎖定清單位置，完全展開後才定位一次。
                if (percent === 100 && !opened.current) {
                    opened.current = true;
                    positionActive();
                }
            }}
            onClose={() => {
                const id = pendingSection.current;
                pendingSection.current = null;
                onClose();
                if (id != null) {
                    requestAnimationFrame(() => onSelect(id));
                }
            }}>
            {header}
            {list}
        </ActionSheet>
    );
}

const styles = StyleSheet.create({
    inline: {
        flex: 1,
        width: '100%',
        alignSelf: 'stretch',
        borderWidth: StyleSheet.hairlineWidth,
        borderRadius: scale(14),
        overflow: 'hidden',
    },
    header: {
        minHeight: verticalScale(50),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(16),
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    title: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(15),
        fontWeight: '700',
    },
    count: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontVariant: ['tabular-nums'],
    },
    closeButton: {
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: scale(32),
        marginLeft: scale(8),
        paddingHorizontal: scale(4),
    },
    closeText: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '600',
    },
    list: {
        flexGrow: 0,
        flexShrink: 1,
    },
    listInline: {
        flexGrow: 1,
    },
    listContent: {
        paddingTop: verticalScale(4),
    },
    item: {
        minHeight: verticalScale(44),
        flexDirection: 'row',
        alignItems: 'center',
        paddingRight: scale(16),
        paddingVertical: verticalScale(8),
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    itemText: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(13),
        lineHeight: scale(19),
    },
    itemTextActive: {
        fontWeight: '600',
    },
});
