import React, { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { BookmarkSimple } from 'phosphor-react-native/src/icons/BookmarkSimple';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';

import { getDeepLinkShareHeaderOptions } from '../../../../components/DeepLinkShareButton';
import ScalePressable from '../../../../components/ScalePressable';
import { isLiquidGlassSupported } from '../../../../utils/glassEffect';
import { useCampusFavoriteActions } from '../utils/campusFavoriteActions';
import { campusFavoriteKey, useCampusFavorite } from '../utils/campusFavorites';

export default function useCampusFavoriteHeader(kind, item, arkEventId) {
    const { t } = useTranslation('common');
    const saved = Boolean(useCampusFavorite(kind, item));
    const { toggleFavorite } = useCampusFavoriteActions();
    const label = saved ? t('取消收藏') : t('收藏');

    return useCallback(({ accessibilityLabel, onPress, themeColor }) => {
        const share = onPress
            ? getDeepLinkShareHeaderOptions({ accessibilityLabel, onPress, themeColor })
            : { headerRight: undefined, unstable_headerRightItems: undefined };
        if (!campusFavoriteKey(kind, item)) {return share;}
        if (!saved && kind === 'bulletin' && !item.titleZh && !item.titleEn) {return share;}
        const toggle = () => toggleFavorite({ kind, item, arkEventId });
        if (isLiquidGlassSupported) {
            return {
                ...share,
                unstable_headerRightItems: () => [
                    ...(share.unstable_headerRightItems?.() || []),
                    {
                        type: 'button',
                        label,
                        accessibilityLabel: label,
                        icon: { type: 'sfSymbol', name: saved ? 'bookmark.fill' : 'bookmark' },
                        tintColor: themeColor,
                        onPress: toggle,
                    },
                ],
            };
        }
        return {
            ...share,
            headerRight: () => (
                <View style={styles.actions}>
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        accessibilityState={{ selected: saved }}
                        onPress={toggle}
                        style={styles.button}>
                        <BookmarkSimple weight={saved ? 'fill' : 'regular'} size={scale(20)} color={themeColor} />
                    </ScalePressable>
                    {share.headerRight?.()}
                </View>
            ),
        };
    }, [arkEventId, item, kind, label, saved, toggleFavorite]);
}

const styles = StyleSheet.create({
    actions: { flexDirection: 'row', alignItems: 'center' },
    button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
