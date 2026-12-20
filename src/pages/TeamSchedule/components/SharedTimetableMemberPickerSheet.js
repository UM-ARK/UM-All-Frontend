import React, {memo, useEffect, useMemo, useRef, useState} from 'react';
import {
    Pressable,
    StyleSheet,
    useWindowDimensions,
    View,
} from 'react-native';

import {FlashList} from '@shopify/flash-list';
import {Image} from 'expo-image';
import {useTranslation} from 'react-i18next';
import PhosphorFeatureIcon from '../../TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import {scale, verticalScale} from 'react-native-size-matters';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import Text from '../../../components/AppText';
import ActionSheet, {ScrollView as SheetScrollView} from '../../../components/ControlledActionSheet';
import ScalePressable from '../../../components/ScalePressable';
import TextInput from '../../../components/AppTextInput';
import searchFieldStyles, {
    SEARCH_FIELD_CLEAR_ICON_SIZE,
    SEARCH_FIELD_ICON_SIZE,
    SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER,
} from '../../../components/searchFieldStyles';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {ARK_HARBOR_AVATAR_TEMPLATE} from '../../../utils/pathMap';
import {trigger} from '../../../utils/trigger';
import {getSharedTimetableMemberOptions} from '../utils/sharedTimetableMembers';

const SharedTimetableMemberPickerSheet = ({
    visible,
    members,
    myHarborUserId,
    selectedId,
    onClose,
    onSelect,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('my');
    const insets = useSafeAreaInsets();
    const {height: windowHeight} = useWindowDimensions();
    const sheetRef = useRef(null);
    const [query, setQuery] = useState('');

    useEffect(() => {
        if (!visible) {
            setQuery('');
        }
    }, [visible]);

    const options = useMemo(
        () => getSharedTimetableMemberOptions(members, {
            myHarborUserId,
            query,
        }),
        [members, myHarborUserId, query],
    );

    return (
        <ActionSheet
            ref={sheetRef}
            visible={visible}
            gestureEnabled
            keyboardHandlerEnabled
            containerStyle={{
                backgroundColor: theme.bg_color,
                borderTopLeftRadius: scale(16),
                borderTopRightRadius: scale(16),
            }}
            onClose={() => onClose?.()}>
            <View
                style={[
                    styles.sheet,
                    {
                        height: windowHeight * 0.78,
                        paddingBottom: Math.max(
                            insets.bottom,
                            verticalScale(12),
                        ),
                    },
                ]}>
                <View style={styles.header}>
                    <View>
                        <Text style={[styles.title, {color: theme.black.main}]}>
                            {t('搜尋成員')}
                        </Text>
                        <Text style={[styles.count, {color: theme.black.third}]}>
                            {t('共 {{count}} 人', {count: members.length})}
                        </Text>
                    </View>
                    <ScalePressable
                        accessibilityLabel={t('關閉')}
                        accessibilityRole="button"
                        hitSlop={scale(8)}
                        onPress={() => {
                            trigger();
                            sheetRef.current?.hide();
                        }}
                        style={styles.closeButton}>
                        <PhosphorFeatureIcon
                            weight="regular"
                            color={theme.black.second}
                            name="x"
                            size={scale(22)}
                        />
                    </ScalePressable>
                </View>
                <View
                    style={[
                        searchFieldStyles.field,
                        styles.searchBox,
                        {
                            backgroundColor: theme.tonal.primary08,
                            borderColor: theme.themeColorUltraLight,
                        },
                    ]}>
                    <PhosphorFeatureIcon
                        weight="regular"
                        color={theme.black.third}
                        name="search"
                        size={SEARCH_FIELD_ICON_SIZE}
                    />
                    <TextInput
                        autoCapitalize="none"
                        autoCorrect={false}
                        maxFontSizeMultiplier={SEARCH_FIELD_MAX_FONT_SIZE_MULTIPLIER}
                        onChangeText={setQuery}
                        placeholder={t('搜尋 username')}
                        placeholderTextColor={theme.black.third}
                        returnKeyType="search"
                        selectionColor={theme.themeColor}
                        style={[
                            searchFieldStyles.text,
                            searchFieldStyles.input,
                            {color: theme.black.main},
                        ]}
                        value={query}
                    />
                    {query ? (
                        <Pressable
                            accessibilityLabel={t('清除搜尋內容')}
                            accessibilityRole="button"
                            hitSlop={scale(8)}
                            onPress={() => {
                                trigger();
                                setQuery('');
                            }}
                            style={searchFieldStyles.clearButton}>
                            <PhosphorFeatureIcon
                                weight="fill"
                                color={theme.black.third}
                                name="x-circle"
                                size={SEARCH_FIELD_CLEAR_ICON_SIZE}
                            />
                        </Pressable>
                    ) : null}
                </View>
                <FlashList
                    renderScrollComponent={SheetScrollView}
                    contentContainerStyle={styles.memberListContent}
                    data={options}
                    keyboardShouldPersistTaps="handled"
                    keyExtractor={member => String(member.harborUserId)}
                    ListEmptyComponent={
                        <Text style={[styles.emptyText, {color: theme.black.third}]}>
                            {t('沒有符合的成員')}
                        </Text>
                    }
                    renderItem={({item}) => {
                        const key = String(item.harborUserId);
                        const name = item.username || t('成員');
                        const isMe =
                            myHarborUserId != null &&
                            key === String(myHarborUserId);
                        const selected = key === String(selectedId);
                        const avatarUri = item.avatarTemplate
                            ? ARK_HARBOR_AVATAR_TEMPLATE(item.avatarTemplate)
                            : null;
                        return (
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityState={{selected}}
                                onPress={() => {
                                    trigger();
                                    onSelect(item);
                                    sheetRef.current?.hide();
                                }}
                                style={[
                                    styles.memberRow,
                                    {
                                        backgroundColor: selected
                                            ? theme.tonal.primary15
                                            : undefined,
                                        borderBottomColor: theme.themeColorUltraLight,
                                    },
                                ]}>
                                {avatarUri ? (
                                    <Image
                                        source={{uri: avatarUri}}
                                        style={styles.avatar}
                                    />
                                ) : (
                                    <View
                                        style={[
                                            styles.avatar,
                                            {backgroundColor: theme.tonal.primary15},
                                        ]}
                                    />
                                )}
                                <View style={styles.memberContent}>
                                    <Text
                                        numberOfLines={1}
                                        style={[
                                            styles.memberName,
                                            {color: theme.black.main},
                                        ]}>
                                        {name}
                                        {isMe ? ` · ${t('我')}` : ''}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.sharingStatus,
                                            {
                                                color: item.sharedTimetable
                                                    ? theme.themeColor
                                                    : theme.black.third,
                                            },
                                        ]}>
                                        {item.sharedTimetable
                                            ? t('已共享課表')
                                            : t('未共享課表')}
                                    </Text>
                                </View>
                                {selected ? (
                                    <PhosphorFeatureIcon
                                        weight="fill"
                                        color={theme.themeColor}
                                        name="check-circle"
                                        size={scale(21)}
                                    />
                                ) : null}
                            </ScalePressable>
                        );
                    }}
                    showsVerticalScrollIndicator={false}
                    style={styles.memberList}
                />
            </View>
        </ActionSheet>
    );
};

const styles = StyleSheet.create({
    sheet: {paddingHorizontal: scale(16), paddingTop: verticalScale(14)},
    header: {alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between'},
    title: {...uiStyle.defaultText, fontSize: scale(18), fontWeight: '700'},
    count: {...uiStyle.defaultText, fontSize: scale(11), marginTop: verticalScale(2)},
    closeButton: {alignItems: 'center', borderRadius: scale(18), height: scale(36), justifyContent: 'center', width: scale(36)},
    searchBox: {borderWidth: StyleSheet.hairlineWidth, marginTop: verticalScale(12)},
    memberList: {flex: 1, marginTop: verticalScale(8)},
    memberListContent: {paddingBottom: verticalScale(8)},
    memberRow: {alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: verticalScale(62), paddingHorizontal: scale(6), paddingVertical: verticalScale(8)},
    avatar: {borderRadius: scale(22), height: scale(44), width: scale(44)},
    memberContent: {flex: 1, marginLeft: scale(11)},
    memberName: {...uiStyle.defaultText, fontSize: scale(14), fontWeight: '600'},
    sharingStatus: {...uiStyle.defaultText, fontSize: scale(11), marginTop: verticalScale(3)},
    emptyText: {...uiStyle.defaultText, fontSize: scale(13), paddingVertical: verticalScale(28), textAlign: 'center'},
});

export default memo(SharedTimetableMemberPickerSheet);
