import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { isLiquidGlassSupported } from '../../../utils/glassEffect';
import { useHeaderHeight } from '@react-navigation/elements';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import { useTheme } from '../../../components/ThemeContext';
import { openHarborComposer } from '../../../utils/harbor/harborNavigation';
import { useWindowSizeClass } from '../../../utils/windowSizeClass';
import PhosphorFeatureIcon from '../info/home/search/components/PhosphorFeatureIcon';
import HarborTopicList from './components/HarborTopicList';

const HarborComposeButton = ({
    accessibilityLabel,
    onPress,
    themeColor,
}) => (
    <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => {
            onPress();
        }}
        style={styles.headerComposeButton}>
        <PhosphorFeatureIcon
            name="plus"
            size={scale(22)}
            color={themeColor}
            weight="regular"
        />
    </Pressable>
);

const createHarborComposeButton = props => () => (
    <HarborComposeButton {...props} />
);

const HarborTopicListPage = ({ route, navigation }) => {
    const { theme } = useTheme();
    const { isCompact } = useWindowSizeClass();
    const backgroundColor = isCompact ? theme.harbor_bg_color : theme.bg_color;
    const { t } = useTranslation(['harbor', 'my']);
    const headerHeight = useHeaderHeight();
    const categoryId = Number(route.params?.categoryId);
    const categorySlug = route.params?.categorySlug;
    const categoryName = route.params?.categoryName;
    const tag = route.params?.tag;
    const isTagPage = Boolean(tag);
    const isRecentReadsPage = route.name === 'HarborRecentReads';
    const isUnseenPage = route.name === 'HarborUnseenTopics';
    const isWatchingPage = route.name === 'HarborWatchingTopics';
    // 僅分類話題頁顯示發帖入口，並預選當前分類
    const canCompose =
        !isTagPage && Number.isFinite(categoryId) && categoryId > 0;
    const blockTopicPressUntilRef = useRef(0);

    const source = useMemo(
        () =>
            isRecentReadsPage
                ? { view: 'read' }
                : isUnseenPage
                ? { view: 'latest', filter: 'unseen' }
                : isWatchingPage
                ? { view: 'latest', filter: 'watching' }
                : isTagPage
                ? { view: 'latest', tag }
                : {
                    view: 'latest',
                    categoryId,
                    categorySlug,
                },
        [categoryId, categorySlug, isRecentReadsPage, isTagPage, isUnseenPage, isWatchingPage, tag],
    );

    const handleComposePress = useCallback(() => {
        openHarborComposer(navigation, {
            mode: 'newTopic',
            categoryId,
        });
    }, [categoryId, navigation]);

    useEffect(() => {
        navigation.setOptions({
            headerTitle: isRecentReadsPage
                ? t('最近閱讀', {ns: 'my'})
                : isUnseenPage
                    ? t('未看帖子')
                : isWatchingPage
                    ? t('關注話題')
                : isTagPage
                    ? `#${typeof tag === 'string' ? tag : tag?.name || ''}`
                    : categoryName || t('分類話題'),
            // 液態玻璃 iOS 使用原生 UIBarButtonItem，其餘平台回退為 JS 按鈕
            headerRight: canCompose
                ? isLiquidGlassSupported
                    ? undefined
                    : createHarborComposeButton({
                          accessibilityLabel: t('發佈話題'),
                          onPress: handleComposePress,
                          themeColor: theme.black.main,
                      })
                : undefined,
            unstable_headerRightItems:
                canCompose && isLiquidGlassSupported
                    ? () => [
                          {
                              type: 'button',
                              label: t('發佈話題'),
                              accessibilityLabel: t('發佈話題'),
                              icon: {
                                  type: 'sfSymbol',
                                  name: 'plus',
                              },
                              tintColor: theme.black.main,
                              onPress: () => {
                                  handleComposePress();
                              },
                          },
                      ]
                    : undefined,
        });
    }, [
        canCompose,
        categoryName,
        handleComposePress,
        isRecentReadsPage,
        isTagPage,
        isUnseenPage,
        isWatchingPage,
        navigation,
        t,
        tag,
        theme.black.main,
    ]);

    useEffect(() => {
        const blockTopicPress = () => {
            blockTopicPressUntilRef.current = Number.POSITIVE_INFINITY;
        };
        const releaseTopicPress = () => {
            blockTopicPressUntilRef.current = Date.now() + 180;
        };
        const unsubscribeGestureStart = navigation.addListener(
            'gestureStart',
            blockTopicPress,
        );
        const unsubscribeGestureEnd = navigation.addListener(
            'gestureEnd',
            releaseTopicPress,
        );
        const unsubscribeGestureCancel = navigation.addListener(
            'gestureCancel',
            releaseTopicPress,
        );

        return () => {
            unsubscribeGestureStart();
            unsubscribeGestureEnd();
            unsubscribeGestureCancel();
        };
    }, [navigation]);

    const isTopicPressAllowed = useCallback(
        () => Date.now() >= blockTopicPressUntilRef.current,
        [],
    );

    const contentStyle = useMemo(
        () => ({
            paddingTop: isLiquidGlassSupported
                ? headerHeight + verticalScale(10)
                : verticalScale(10),
        }),
        [headerHeight],
    );

    return (
        <View style={[styles.page, { backgroundColor }]}>
            <HarborTopicList
                source={source}
                navigation={navigation}
                preserveItemsUntilRefresh={!isWatchingPage}
                isTopicPressAllowed={isTopicPressAllowed}
                contentContainerStyle={contentStyle}
                contentInsetAdjustmentBehavior={
                    isLiquidGlassSupported ? 'never' : 'automatic'
                }
                automaticallyAdjustsScrollIndicatorInsets={!isLiquidGlassSupported}
                scrollIndicatorInsets={
                    isLiquidGlassSupported ? { top: headerHeight, right: 1 } : undefined
                }
                refreshProgressViewOffset={
                    isLiquidGlassSupported ? headerHeight + verticalScale(8) : 0
                }
                emptyDescription={isWatchingPage ? t('長按帖子選擇「關注話題」，有新回覆時就會收到通知。') : undefined}
                emptyTitle={
                    isRecentReadsPage
                        ? t('暫時沒有閱讀紀錄', {ns: 'my'})
                        : isUnseenPage
                        ? t('暫時沒有未看帖子')
                        : isWatchingPage
                        ? t('暫時沒有關注話題')
                        : isTagPage
                        ? t('這個標籤暫時沒有話題')
                        : t('這個分類暫時沒有話題')
                }
            />
        </View>
    );
};

const styles = StyleSheet.create({
    page: {
        flex: 1,
    },
    headerComposeButton: {
        width: scale(36),
        height: scale(36),
        borderRadius: scale(18),
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default HarborTopicListPage;
