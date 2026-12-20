import { StyleSheet, View } from 'react-native';
import React, { useState } from 'react';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../components/AppText';
import TextInput from '../../../components/AppTextInput';
import ScalePressable from '../../../components/ScalePressable';
import SearchFieldContainer from '../../../components/SearchFieldContainer';
import searchFieldStyles, {
    SEARCH_FIELD_CLEAR_ICON_SIZE,
    SEARCH_FIELD_ICON_SIZE,
    SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER,
    SEARCH_FIELD_MIN_HEIGHT,
    TOP_SEGMENT_SEARCH_GAP,
} from '../../../components/searchFieldStyles';
import { useTheme, uiStyle } from '../../../components/ThemeContext';
import { logToFirebase } from '../../../utils/firebaseAnalytics';
import { trigger } from '../../../utils/trigger';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../utils/windowSizeClass';

export default function FeatureSearchBar({
    inputRef,
    query,
    onChangeQuery,
    onWebSearch,
    datesOpen,
    hasQuery,
    matchCount,
    liquidGlass = false,
    nightSky = false,
}) {
    const { theme } = useTheme();
    const { black, white, themeColor } = theme;
    const { t } = useTranslation(['features', 'common', 'home']);
    const [isFocused, setIsFocused] = useState(false);
    const searchLabel = datesOpen ? t('搜尋重要日期') : t('搜尋服務或校曆');
    const hintColor = liquidGlass && theme.isLight && !datesOpen ? black.second : black.third;

    return (
        <View style={styles.root}>
            <SearchFieldContainer
                liquidGlass={liquidGlass}
                containerStyle={liquidGlass
                    ? nightSky && theme.isLight && [styles.pillWrap, { backgroundColor: theme.coastCalendar.searchBg }]
                    : styles.pillWrap}
                fieldStyle={
                    liquidGlass
                        ? undefined
                        : [styles.pillField, { backgroundColor: white }]
                }>
                <PhosphorFeatureIcon weight="regular" name="search" size={SEARCH_FIELD_ICON_SIZE} color={isFocused ? themeColor : hintColor} />
                <TextInput
                    ref={inputRef}
                    value={query}
                    onChangeText={onChangeQuery}
                    onFocus={() => {
                        setIsFocused(true);
                        trigger();
                        logToFirebase('funcUse', { funcName: 'features_search_entry' });
                    }}
                    onBlur={() => setIsFocused(false)}
                    placeholder={searchLabel}
                    placeholderTextColor={hintColor}
                    selectionColor={themeColor}
                    returnKeyType="search"
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxFontSizeMultiplier={SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER}
                    accessibilityLabel={searchLabel}
                    style={[
                        searchFieldStyles.text,
                        searchFieldStyles.input,
                        searchFieldStyles.inputNoWebOutline,
                        { color: black.main },
                    ]}
                />
                {query.length > 0 ? (
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={t('清除搜尋', { ns: 'common' })}
                        onPress={() => {
                            trigger();
                            onChangeQuery('');
                        }}
                        style={[styles.button, styles.clearButton]}>
                        <PhosphorFeatureIcon weight="fill" name="x-circle" size={SEARCH_FIELD_CLEAR_ICON_SIZE} color={black.third} />
                    </ScalePressable>
                ) : null}
            </SearchFieldContainer>
            {hasQuery ? (
                <View style={styles.statusRow}>
                    <Text
                        accessibilityLiveRegion="polite"
                        style={[uiStyle.defaultText, styles.status, { color: black.second }]}>
                        {matchCount > 0
                            ? t('找到 {{total}} 項結果', { total: matchCount })
                            : t('沒有找到相關服務或校曆')}
                    </Text>
                    <ScalePressable
                        accessibilityRole="button"
                        onPress={onWebSearch}
                        style={[styles.button, styles.webSearch]}>
                        <PhosphorFeatureIcon weight="regular" name="globe" size={scale(15)} color={themeColor} />
                        <Text style={[uiStyle.defaultText, styles.webSearchLabel, { color: themeColor }]}>
                            {t('網絡搜索')}
                        </Text>
                    </ScalePressable>
                </View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        width: '100%',
        maxWidth: WIDE_CONTENT_MAX_WIDTH,
        alignSelf: 'center',
        marginTop: TOP_SEGMENT_SEARCH_GAP,
        paddingHorizontal: scale(12),
    },
    pillWrap: {
        borderRadius: SEARCH_FIELD_MIN_HEIGHT / 2,
    },
    pillField: {
        width: '100%',
        borderRadius: SEARCH_FIELD_MIN_HEIGHT / 2,
        paddingHorizontal: 14,
    },
    statusRow: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 44,
        paddingLeft: scale(8),
    },
    status: {
        flex: 1,
        fontSize: verticalScale(11),
    },
    button: {
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    clearButton: {
        marginRight: -12,
    },
    webSearch: {
        flexDirection: 'row',
        gap: scale(5),
        paddingHorizontal: scale(8),
    },
    webSearchLabel: {
        fontSize: verticalScale(11),
        fontWeight: '600',
    },
});
