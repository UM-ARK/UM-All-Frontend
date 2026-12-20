import React, { useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import PhosphorFeatureIcon from '../TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import { FlashList } from '@shopify/flash-list';
import { useTranslation } from 'react-i18next';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../components/AppText';
import TextInput from '../../components/AppTextInput';
import ScalePressable from '../../components/ScalePressable';
import SearchFieldContainer from '../../components/SearchFieldContainer';
import searchFieldStyles, {
    SEARCH_FIELD_CLEAR_ICON_SIZE,
    SEARCH_FIELD_ICON_SIZE,
} from '../../components/searchFieldStyles';
import { uiStyle, useTheme } from '../../components/ThemeContext';
import { isLiquidGlassSupported } from '../../utils/glassEffect';
import { trigger } from '../../utils/trigger';
import { useWindowSizeClass, WIDE_CONTENT_MAX_WIDTH } from '../../utils/windowSizeClass';
import { SettingGroupRow, SettingItem, SettingSection } from './components/SettingPrimitives';
import notices from '../../static/thirdPartyNotices.json';

const headings = {
    asset: '圖示與字體',
    direct: '直接依賴',
    indirect: '間接依賴',
};
const entryKey = entry => entry.name + '@' + entry.version;
const subtitle = entry => [entry.version, entry.license].filter(Boolean).join(' · ');
const nativeLayout = Platform.OS !== 'web';

function NoticeList({ navigation, bottom }) {
    const { theme } = useTheme();
    const { t } = useTranslation('setting');
    const list = useRef(null);
    const [query, setQuery] = useState('');
    const rows = useMemo(() => {
        const search = query.trim().toLowerCase();
        const result = [];
        let group;
        for (const item of notices.entries) {
            if (search && !(item.name + ' ' + subtitle(item)).toLowerCase().includes(search)) {
                continue;
            }
            if (item.group !== group) {
                group = item.group;
                result.push({ heading: group });
            }
            result.push(item);
        }
        return result;
    }, [query]);

    const searchLabel = t('搜尋名稱或授權條款');
    const changeQuery = value => {
        list.current?.scrollToOffset({ offset: 0, animated: false });
        setQuery(value);
    };
    const hintStyle = [styles.hint, { color: theme.black.second }];
    const renderNotice = ({ item, index }) => {
        if (item.heading) {
            return nativeLayout ? (
                <SettingSection title={t(headings[item.heading])} />
            ) : (
                <Text accessibilityRole="header" style={[styles.heading, { color: theme.black.main }]}>
                    {t(headings[item.heading])}
                </Text>
            );
        }
        const row = (
            <SettingItem
                grouped={nativeLayout}
                title={item.name}
                subtitle={subtitle(item)}
                onPress={() => navigation.push('ThirdPartyNotices', { notice: entryKey(item) })}
            />
        );
        return nativeLayout ? (
            <SettingGroupRow
                hasIcon={false}
                first={!!rows[index - 1]?.heading}
                last={index === rows.length - 1 || !!rows[index + 1]?.heading}>
                {row}
            </SettingGroupRow>
        ) : row;
    };

    return (
        <>
            <View style={styles.search}>
                <SearchFieldContainer fieldStyle={{ backgroundColor: theme.white }}>
                    <PhosphorFeatureIcon weight="regular" name="search" size={SEARCH_FIELD_ICON_SIZE} color={theme.black.third} />
                    <TextInput
                        value={query}
                        onChangeText={changeQuery}
                        placeholder={searchLabel}
                        accessibilityLabel={searchLabel}
                        placeholderTextColor={theme.black.third}
                        selectionColor={theme.themeColor}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="search"
                        style={[searchFieldStyles.text, searchFieldStyles.input, { color: theme.black.main }]}
                    />
                    {query.length > 0 && (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('common:清除搜尋')}
                            style={searchFieldStyles.clearButton}
                            onPress={() => {
                                trigger();
                                changeQuery('');
                            }}>
                            <PhosphorFeatureIcon weight="fill" name="x-circle" size={SEARCH_FIELD_CLEAR_ICON_SIZE} color={theme.black.third} />
                        </ScalePressable>
                    )}
                </SearchFieldContainer>
            </View>
            <FlashList
                ref={list}
                data={rows}
                keyExtractor={item => item.heading || entryKey(item)}
                getItemType={item => item.heading ? 'heading' : 'entry'}
                renderScrollComponent={KeyboardAwareScrollView}
                contentInsetAdjustmentBehavior="never"
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                maintainVisibleContentPosition={{ disabled: true }}
                contentContainerStyle={{ paddingBottom: bottom }}
                ListHeaderComponent={!query.trim() ? (
                    <Text style={hintStyle}>{t('以下包括開發工具及其他平台的套件。各項目沿用原作者的授權。')}</Text>
                ) : null}
                ListEmptyComponent={<Text style={hintStyle}>{t('沒有符合的項目')}</Text>}
                renderItem={renderNotice}
            />
        </>
    );
}

export default function ThirdPartyNoticesPage({ navigation, route }) {
    const { theme } = useTheme();
    const { t } = useTranslation('setting');
    const { isExpanded } = useWindowSizeClass();
    const headerHeight = useHeaderHeight();
    const insets = useSafeAreaInsets();
    const bottom = insets.bottom + verticalScale(16);
    const selected = route.params?.notice;
    const entry = selected && notices.entries.find(item => entryKey(item) === selected);

    return (
        <View style={[
            styles.page,
            isExpanded && styles.wide,
            { backgroundColor: theme.bg_color, paddingTop: isLiquidGlassSupported ? headerHeight : 0 },
        ]}>
            {entry ? (
                <ScrollView
                    contentInsetAdjustmentBehavior="never"
                    contentContainerStyle={{ paddingBottom: bottom }}>
                    <Text accessibilityRole="header" selectable style={[styles.heading, { color: theme.black.main }]}>
                        {entry.name}
                    </Text>
                    <Text selectable style={[styles.hint, { color: theme.black.second }]}>{subtitle(entry)}</Text>
                    <Text selectable style={[styles.body, { color: theme.black.main, backgroundColor: theme.white }]}>
                        {entry.ids.length
                            ? entry.ids.map(id => notices.texts[id]).join('\n\n')
                            : t('此套件未附授權全文。請參閱原專案的授權說明。')}
                    </Text>
                </ScrollView>
            ) : (
                <NoticeList navigation={navigation} bottom={bottom} />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    page: { flex: 1, width: '100%' },
    wide: { alignSelf: 'center', maxWidth: WIDE_CONTENT_MAX_WIDTH },
    search: { paddingHorizontal: scale(nativeLayout ? 13 : 15), paddingVertical: verticalScale(10) },
    heading: {
        ...uiStyle.defaultText,
        fontSize: scale(16),
        fontWeight: '600',
        marginHorizontal: scale(16),
        marginTop: verticalScale(12),
        marginBottom: verticalScale(8),
    },
    hint: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        lineHeight: scale(19),
        marginHorizontal: scale(16),
    },
    body: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        lineHeight: scale(21),
        margin: scale(nativeLayout ? 13 : 15),
        padding: scale(16),
        borderRadius: scale(nativeLayout ? 23 : 16),
    },
});
