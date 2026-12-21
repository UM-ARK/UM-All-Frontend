import React, {
    useCallback,
    useEffect,
    useMemo,
    useState,
} from 'react';
import {
    StyleSheet,
    View,
} from 'react-native';

import {FlashList} from '@shopify/flash-list';
import {CloseRequestType} from 'react-native-actions-sheet';
import Animated, {Easing, FadeInLeft, FadeInRight, LayoutAnimationConfig} from 'react-native-reanimated';
import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ControlledActionSheet, {ScrollView as SheetScrollView} from '../../../../components/ControlledActionSheet';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../../contexts/ReducedMotionContext';
import {useWindowSizeClass} from '../../../../utils/windowSizeClass';
import {
    buildHarborCategoryRows,
    getHarborCategoryKey,
} from '../../../../utils/harbor/harborCategories';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborCategoryIcon from '../components/HarborCategoryIcon';

const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
const showOptions = FadeInRight.duration(180).easing(easeOut);
const showFilters = FadeInLeft.duration(180).easing(easeOut);

const SearchOptionModal = ({
    sheetRef,
    visible,
    title,
    options = [],
    children,
    selectedKey,
    emptyLabel,
    hierarchical = false,
    onSelect,
    onBack,
    onReset,
    canReset,
    onClose,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const reducedMotion = useAppReducedMotion();
    const {height} = useWindowSizeClass();
    const choosing = !children;
    const panelHeight = Math.min(height * 0.76, Math.max(420, scale(405)));
    const [collapsedCategoryIds, setCollapsedCategoryIds] = useState(
        () => new Set(),
    );
    const visibleOptions = useMemo(
        () =>
            hierarchical
                ? buildHarborCategoryRows(options, collapsedCategoryIds)
                : options,
        [collapsedCategoryIds, hierarchical, options],
    );
    const data = useMemo(
        () => emptyLabel
            ? [{key: '', label: emptyLabel, value: null}, ...visibleOptions]
            : visibleOptions,
        [emptyLabel, visibleOptions],
    );

    useEffect(() => {
        if (visible && hierarchical) {
            setCollapsedCategoryIds(new Set());
        }
    }, [hierarchical, visible]);

    const handleToggleCategory = useCallback(item => {
        const categoryKey = getHarborCategoryKey(item);
        setCollapsedCategoryIds(current => {
            const next = new Set(current);
            if (next.has(categoryKey)) {
                next.delete(categoryKey);
            } else {
                next.add(categoryKey);
            }
            return next;
        });
    }, []);

    const renderItem = useCallback(
        ({item}) => {
            const selected = item.key === selectedKey;
            return (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityState={{selected}}
                    onPress={() => {
                        onSelect(item.value);
                    }}
                    style={[
                        styles.optionRow,
                        hierarchical && item.depth > 0
                            ? {
                                paddingLeft: scale(
                                    15 + item.depth * 18,
                                ),
                            }
                            : null,
                        {
                            borderBottomColor: theme.featuresScreen.divider,
                        },
                    ]}>
                    {hierarchical && item.key !== '' ? (
                        <HarborCategoryIcon
                            category={item}
                            color={
                                selected
                                    ? theme.accentForeground
                                    : theme.black.second
                            }
                            size={scale(16)}
                            style={styles.optionCategoryIcon}
                        />
                    ) : null}
                    <Text
                        numberOfLines={2}
                        style={[
                            styles.optionText,
                            {
                                color: selected
                                    ? theme.accentForeground
                                    : theme.black.main,
                            },
                        ]}>
                        {item.label}
                    </Text>
                    {hierarchical && item.hasChildren ? (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityState={{
                                expanded: item.isExpanded,
                            }}
                            accessibilityLabel={t(
                                item.isExpanded
                                    ? '收起 {{name}} 的子分類'
                                    : '展開 {{name}} 的子分類',
                                {name: item.name},
                            )}
                            hitSlop={scale(8)}
                            onPress={event => {
                                event.stopPropagation?.();
                                handleToggleCategory(item);
                            }}
                            style={styles.optionToggle}>
                            <PhosphorFeatureIcon
                                name={
                                    item.isExpanded
                                        ? 'caret-up'
                                        : 'caret-down'
                                }
                                size={scale(19)}
                                color={theme.black.third}
                                weight="regular"
                            />
                        </ScalePressable>
                    ) : null}
                    {selected ? (
                        <PhosphorFeatureIcon
                            name="check"
                            size={scale(19)}
                            color={theme.accentForeground}
                            weight="regular"
                        />
                    ) : null}
                </ScalePressable>
            );
        },
        [
            handleToggleCategory,
            hierarchical,
            onSelect,
            selectedKey,
            t,
            theme,
        ],
    );

    return (
        <ControlledActionSheet
            ref={sheetRef}
            visible={visible}
            animated={!reducedMotion}
            gestureEnabled
            keyboardHandlerEnabled
            useBottomSafeAreaPadding
            containerStyle={[styles.optionModal, {backgroundColor: theme.white}]}
            onRequestClose={type => {
                if (choosing && type === CloseRequestType.BACK_PRESS) {
                    onBack();
                    return false;
                }
                return true;
            }}
            onClose={onClose}>
            <View style={[styles.panel, {height: panelHeight}]}>
                <View style={styles.optionModalHeader}>
                    <View style={styles.headerSide}>
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t(choosing ? '返回' : '重設篩選')}
                            disabled={!choosing && !canReset}
                            style={styles.headerButton}
                            onPress={choosing ? onBack : onReset}>
                            {choosing ? (
                                <PhosphorFeatureIcon
                                    name="caret-left"
                                    size={scale(20)}
                                    color={theme.black.main}
                                    weight="regular"
                                />
                            ) : (
                                <Text style={[styles.reset, {color: canReset ? theme.accentForeground : theme.black.third}]}>
                                    {t('重設')}
                                </Text>
                            )}
                        </ScalePressable>
                    </View>
                    <Text
                        accessibilityRole="header"
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[styles.optionModalTitle, {color: theme.black.main}]}>
                        {title}
                    </Text>
                    <View style={[styles.headerSide, styles.headerRight]}>
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('關閉')}
                            onPress={() => sheetRef.current?.hide()}
                            style={styles.headerButton}>
                            <PhosphorFeatureIcon
                                name="x"
                                size={scale(19)}
                                color={theme.black.main}
                                weight="regular"
                            />
                        </ScalePressable>
                    </View>
                </View>
                <LayoutAnimationConfig skipEntering>
                    <Animated.View
                        key={choosing ? 'options' : 'filters'}
                        entering={reducedMotion ? undefined : choosing ? showOptions : showFilters}
                        style={styles.body}>
                        {children || (
                            <FlashList
                                renderScrollComponent={SheetScrollView}
                                data={data}
                                extraData={selectedKey}
                                keyExtractor={item => item.key}
                                renderItem={renderItem}
                                keyboardShouldPersistTaps="handled"
                            />
                        )}
                    </Animated.View>
                </LayoutAnimationConfig>
            </View>
        </ControlledActionSheet>
    );
};

const styles = StyleSheet.create({
    optionModal: {
        borderTopLeftRadius: scale(22),
        borderTopRightRadius: scale(22),
    },
    panel: {
        width: '100%',
        maxWidth: scale(440),
        alignSelf: 'center',
        flexShrink: 1,
        overflow: 'hidden',
    },
    body: {
        flex: 1,
    },
    optionModalHeader: {
        minHeight: scale(52),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(12),
    },
    headerSide: {
        width: Math.max(54, scale(58)),
        alignItems: 'flex-start',
    },
    headerRight: {
        alignItems: 'flex-end',
    },
    reset: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        fontWeight: '500',
    },
    optionModalTitle: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(17),
        textAlign: 'center',
        fontWeight: '700',
    },
    headerButton: {
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    optionRow: {
        minHeight: Math.max(44, scale(46)),
        borderBottomWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(15),
        paddingVertical: verticalScale(8),
    },
    optionText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(14),
        marginRight: scale(8),
    },
    optionCategoryIcon: {
        marginRight: scale(8),
    },
    optionToggle: {
        alignItems: 'center',
        borderRadius: scale(8),
        height: scale(30),
        justifyContent: 'center',
        marginRight: scale(2),
        width: scale(30),
    },
});

export default SearchOptionModal;
