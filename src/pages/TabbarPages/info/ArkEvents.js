import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';
import Text from '../../../components/AppText';
import { TideSectionList } from '../../../components/TideRefresh';
import ScalePressable from '../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../components/ThemeContext';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../utils/windowSizeClass';
import ArkEventRow from './components/ArkEventRow';
import { arkEventPrefetch } from './utils/arkEventDetail';
import { useArkEvents } from './useArkEvents';
import { useIsFocused } from '@react-navigation/native';
import { useForeground } from '../../../utils/useForeground';

const ArkEvents = ({ route }) => {
    const searchQuery = route.params?.searchQuery || '';
    const { t } = useTranslation();
    const { theme } = useTheme();
    const active = useForeground(useIsFocused());
    const { groups, loading, error, refresh } = useArkEvents(false, active, searchQuery);
    const sections = [
        { key: 'ongoing', title: t('進行中'), data: groups.ongoing },
        { key: 'upcoming', title: t('即將開始'), data: groups.upcoming },
        { key: 'ended', title: t('已結束'), data: groups.ended },
    ].filter(section => section.data.length);

    return (
        <View style={{ flex: 1, backgroundColor: theme.bg_color }}>
            <TideSectionList
                style={{ width: '100%', maxWidth: WIDE_CONTENT_MAX_WIDTH, alignSelf: 'center' }}
                contentContainerStyle={{ paddingHorizontal: scale(12), paddingBottom: scale(36) }}
                contentInsetAdjustmentBehavior="automatic"
                sections={sections}
                ListHeaderComponent={searchQuery ? (
                    <Text style={[uiStyle.defaultText, { color: theme.black.third, marginTop: scale(12) }]}>
                        {searchQuery}
                    </Text>
                ) : null}
                keyExtractor={item => item._id}
                refreshing={loading && sections.length > 0}
                onRefresh={refresh}
                onScrollBeginDrag={arkEventPrefetch.cancelUnconfirmed}
                stickySectionHeadersEnabled={false}
                renderSectionHeader={({ section }) => (
                    <Text style={[uiStyle.defaultText, {
                        color: theme.black.main, fontWeight: '700', fontSize: scale(17),
                        marginTop: scale(18), marginBottom: scale(8),
                    }]}>
                        {section.title}
                    </Text>
                )}
                renderItem={({ item }) => <ArkEventRow event={item} />}
                ListEmptyComponent={loading
                    ? <ActivityIndicator style={{ marginTop: scale(30) }} color={theme.themeColor} />
                    : <View style={{ alignItems: 'center', marginTop: scale(30) }}>
                        <Text style={[uiStyle.defaultText, { color: theme.black.main }]}>
                            {error ? t('活動資料載入失敗，請檢查網絡後再試') : searchQuery ? t('沒有相關結果', { ns: 'home' }) : t('暫無活動')}
                        </Text>
                        {error && (
                            <ScalePressable accessibilityRole="button" onPress={() => {
                                refresh();
                            }}>
                                <Text style={[uiStyle.defaultText, { color: theme.themeColor, padding: scale(12) }]}>
                                    {t('重試')}
                                </Text>
                            </ScalePressable>
                        )}
                    </View>}
            />
        </View>
    );
};

export default ArkEvents;
