import React, {
    useCallback,
    useEffect,
    useMemo,
    useState,
} from 'react';
import {
    Modal,
    Pressable,
    StyleSheet,
    View,
} from 'react-native';

import {FlashList} from '@shopify/flash-list';
import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {useAppReducedMotion} from '../../../../contexts/ReducedMotionContext';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {
    buildHarborCategoryRows,
    getHarborCategoryKey,
} from '../../../../utils/harbor/harborCategories';
import {trigger} from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborCategoryIcon from '../components/HarborCategoryIcon';

const SearchOptionModal = ({
    visible,
    title,
    options = [],
    children,
    selectedKey,
    emptyLabel,
    hierarchical = false,
    onSelect,
    onClose,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const reducedMotion = useAppReducedMotion();
    const insets = useSafeAreaInsets();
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
                        trigger();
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
                            backgroundColor: selected
                                ? theme.tonal.primary08
                                : theme.white,
                            borderBottomColor: theme.themeColorUltraLight,
                        },
                    ]}>
                    {hierarchical && item.key !== '' ? (
                        <HarborCategoryIcon
                            category={item}
                            color={
                                selected
                                    ? theme.themeColor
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
                                    ? theme.themeColor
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
                                trigger();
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
                                color={theme.themeColor}
                                weight="regular"
                            />
                        </ScalePressable>
                    ) : null}
                    {selected ? (
                        <PhosphorFeatureIcon
                            name="check"
                            size={scale(19)}
                            color={theme.themeColor}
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
        <Modal
            visible={visible}
            transparent
            animationType={reducedMotion ? 'none' : 'fade'}
            onRequestClose={() => {
                trigger();
                onClose();
            }}>
            <View style={styles.modalPage}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('關閉')}
                    onPress={() => {
                        trigger();
                        onClose();
                    }}
                    style={[
                        StyleSheet.absoluteFill,
                        styles.modalBackdrop,
                        {backgroundColor: theme.trueBlack},
                    ]}
                />
                <View
                    style={[
                        styles.optionModal,
                        !children && {height: '72%'},
                        {
                            backgroundColor: theme.white,
                            paddingBottom: Math.max(insets.bottom, scale(12)),
                        },
                        theme.viewShadow,
                    ]}>
                    <View style={styles.optionModalHeader}>
                        <Text
                            style={[
                                styles.optionModalTitle,
                                {color: theme.black.main},
                            ]}>
                            {title}
                        </Text>
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('關閉')}
                            hitSlop={scale(8)}
                            onPress={() => {
                                trigger();
                                onClose();
                            }}
                            style={styles.modalCloseButton}>
                            <PhosphorFeatureIcon
                                name="x"
                                size={scale(20)}
                                color={theme.black.main}
                                weight="regular"
                            />
                        </ScalePressable>
                    </View>
                    {children || (
                        <FlashList
                            key={title}
                            data={data}
                            keyExtractor={item => item.key}
                            renderItem={renderItem}
                            keyboardShouldPersistTaps="handled"
                        />
                    )}
                </View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    modalPage: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'flex-end',
    },
    modalBackdrop: {
        opacity: 0.32,
    },
    optionModal: {
        width: '100%',
        maxWidth: scale(440),
        maxHeight: '85%',
        borderTopLeftRadius: scale(20),
        borderTopRightRadius: scale(20),
        overflow: 'hidden',
    },
    optionModalHeader: {
        minHeight: verticalScale(50),
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(14),
    },
    optionModalTitle: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(16),
        fontWeight: '700',
    },
    modalCloseButton: {
        width: scale(32),
        height: scale(32),
        borderRadius: scale(10),
        alignItems: 'center',
        justifyContent: 'center',
    },
    optionRow: {
        minHeight: verticalScale(48),
        borderBottomWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: scale(15),
        paddingVertical: verticalScale(8),
    },
    optionText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(12),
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
