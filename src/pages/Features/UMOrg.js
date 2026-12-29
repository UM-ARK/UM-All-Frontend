import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { View, TouchableOpacity, StyleSheet, Image, ImageBackground, ScrollView, Dimensions, TouchableWithoutFeedback, LayoutAnimation } from 'react-native';

// 引入本地工具
import Text from '../../components/AppText';
import { useTheme, themes, uiStyle, ThemeContext } from '../../components/ThemeContext';
import { TideScrollView } from '../../components/TideRefresh';
import Skeleton, { SkeletonBone } from '../../components/Skeleton';
import { PageLoadError } from '../../components/PageState';
import { umOrgRequest } from './serviceRequests';
import { openLink } from '../../utils/browser';

import PhosphorFeatureIcon from '../TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import { scale, verticalScale } from 'react-native-size-matters';
import { t } from 'i18next';
import Toast from 'react-native-simple-toast';
import lodash from 'lodash';
import * as OpenCC from 'opencc-js';
const converter = OpenCC.Converter({ from: 'cn', to: 'tw' }); // 簡體轉繁體

const SKELETON_CARDS = [
    { titleWidth: '72%', subtitleWidth: '88%', subUnitWidths: ['92%', '62%', '76%'] },
    { titleWidth: '58%', subtitleWidth: '66%', subUnitWidths: ['78%', '68%'] },
    { titleWidth: '64%', subtitleWidth: '74%', subUnitWidths: ['54%', '72%', '60%'] },
    { titleWidth: '52%', subtitleWidth: '82%', subUnitWidths: ['84%', '64%'] },
];

const UMOrgSkeleton = () => {
    const { theme } = useTheme();
    const { white, featuresScreen } = theme;

    return (
        <ScrollView
            style={styles.skeletonList}
            contentContainerStyle={styles.skeletonListContent}
            contentInsetAdjustmentBehavior="automatic"
            showsVerticalScrollIndicator={false}>
            {SKELETON_CARDS.map((card, cardIndex) => (
                <View
                    key={`org-skeleton-${cardIndex}`}
                    style={[styles.skeletonCard, { backgroundColor: white }]}>
                    <View style={styles.skeletonHeader}>
                        <View style={styles.skeletonTitleContainer}>
                            <SkeletonBone width={card.titleWidth} style={styles.skeletonTitle} />
                            <SkeletonBone muted width={card.subtitleWidth} style={styles.skeletonSubtitle} />
                        </View>
                        <SkeletonBone style={styles.skeletonSearchButton} />
                    </View>
                    {card.subUnitWidths.map((width, subUnitIndex) => (
                        <View
                            key={`org-skeleton-${cardIndex}-subunit-${subUnitIndex}`}
                            style={[
                                styles.skeletonSubUnit,
                                { width, backgroundColor: featuresScreen.divider },
                            ]}>
                            <SkeletonBone style={styles.skeletonSubUnitTitle} />
                            <SkeletonBone style={styles.skeletonSubUnitSubtitle} />
                        </View>
                    ))}
                </View>
            ))}
        </ScrollView>
    );
};

const OrgInfo = (props) => {
    const { orgData } = props;
    const [isExpanded, setIsExpanded] = useState(true);
    const { theme } = useTheme();
    const { bg_color, white, black, themeColor, secondThemeColor, themeColorLight, themeColorUltraLight, viewShadow, eventColor } = theme;

    // 為折疊子部門添加動畫
    const toggleExpand = () => {
        // 添加动画
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setIsExpanded(prev => !prev);
    };

    const openGoogleSearch = useCallback((query) => {
        const searchUrl = `https://www.google.com/search?q=${encodeURIComponent('site:umall.one OR site:um.edu.mo ' + query)}`;
        openLink(searchUrl);
    }, [orgData]);

    return (
        <View style={{
            marginBottom: verticalScale(16),
            paddingHorizontal: scale(10), paddingTop: verticalScale(10),
            backgroundColor: white, borderRadius: scale(8),
        }}>
            <View style={{
                flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                paddingBottom: verticalScale(10),
            }}>
                {/* 點擊主部門標題可觸發折疊 */}
                <TouchableOpacity style={{ width: '90%' }}
                    activeOpacity={0.8}
                    onPress={() => {
                        if (orgData.subUnit && orgData.subUnit.length > 1) {
                            toggleExpand();
                        } else {
                            openGoogleSearch(orgData.unitName);
                        }
                    }}>
                    <Text style={{ ...uiStyle, fontWeight: 'bold', color: black.main, fontSize: verticalScale(16) }}>
                        {orgData.chinUnitName}
                        <Text style={{ color: isExpanded ? black.third : themeColor, fontSize: verticalScale(12) }}>{orgData.unitCode}</Text>
                        {orgData.subUnit && orgData.subUnit.length > 1 && (
                            <PhosphorFeatureIcon weight="regular" name={isExpanded ? 'caret-down' : 'caret-up'}
                                size={scale(14)}
                                color={isExpanded ? black.second : themeColor} />
                        )}
                    </Text>
                    <Text style={{ ...uiStyle, color: black.third, fontSize: verticalScale(12) }}>{lodash.startCase(lodash.toLower(orgData.unitName))}</Text>
                    {/* 葡語名，一般很少說 */}
                    {/* <Text style={{ ...uiStyle, color: black.third, fontSize: verticalScale(11) }}>{orgData.portUnitName}</Text> */}
                </TouchableOpacity>
                {/* 搜索按鈕 */}
                <TouchableOpacity
                    style={{
                        backgroundColor: eventColor.imageCard,
                        padding: scale(9), borderRadius: scale(50),
                        alignSelf: 'flex-start',
                    }}
                    onPress={() => openGoogleSearch(orgData.unitName)}>
                    <PhosphorFeatureIcon
                        weight="regular"
                        name="search"
                        color={black.second}
                        size={scale(18)} />
                </TouchableOpacity>
            </View>

            {/* 子部門 */}
            <ScrollView style={{ height: isExpanded ? 'auto' : 0 }}>
                {orgData.subUnit && orgData.subUnit.map((subUnit, unit_key) => {
                    return subUnit && (
                        <TouchableOpacity
                            key={unit_key}
                            style={{
                                marginBottom: verticalScale(8),
                                backgroundColor: eventColor.imageCard,
                                padding: scale(5), borderRadius: scale(5),
                                alignSelf: 'flex-start',
                            }} onPress={() => openGoogleSearch(subUnit.subUnitName)}>
                            <Text style={{ ...uiStyle, color: black.second }}>
                                {subUnit.chinSubUnitName}
                                <Text style={{ color: black.third }}>{subUnit.subUnitCode}</Text>
                            </Text>
                            <Text style={{ ...uiStyle, color: black.second, fontSize: verticalScale(10) }}>{lodash.startCase(lodash.toLower(subUnit.subUnitName))}</Text>
                        </TouchableOpacity>
                    );
                })}

            </ScrollView>
        </View>
    );
};

const UMOrg = ({ navigation }) => {
    const { theme } = useTheme();
    const { bg_color, white, black } = theme;

    const [orgData, setOrgData] = useState([]);
    const [displayOrgData, setDisplayOrgData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [searchText, setSearchText] = useState('');

    const controllerRef = useRef(null);
    const searchBarRef = useRef(null);

    async function getUMOrg() {
        controllerRef.current?.abort();
        if (!orgData.length) setLoading(true);
        const { controller, promise } = umOrgRequest.take();
        controllerRef.current = controller;
        try {
            const { rows, savedAt, stale } = await promise;
            if (controller.signal.aborted) return;
            setLoadFailed(false);
            setOrgData(rows);
            setDisplayOrgData(rows);
            if (stale) {
                Toast.show(t('未能更新部門名錄，正顯示 {{time}} 的資料', {
                    ns: 'common', time: new Date(savedAt).toLocaleString(),
                }));
            }
            setLoading(false);
            return !stale;
        } catch (error) {
            if (controller.signal.aborted) return;
            setLoadFailed(true);
            Toast.show(t('未能載入部門名錄，請稍後再試', { ns: 'common' }));
            setLoading(false);
        }
    }

    useEffect(() => {
        getUMOrg();

        return () => {
            controllerRef.current?.abort();
        };
    }, []);

    // 配置導航欄搜索框
    React.useLayoutEffect(() => {
        navigation.setOptions({
            headerSearchBarOptions: {
                ref: searchBarRef,
                placeholder: 'Search...',
                hideWhenScrolling: false, // 重要：設置為 false 確保搜索框固定顯示
                placement: 'automatic',
                barTintColor: theme.white, // 搜索框背景色
                tintColor: theme.themeColor, // 光標和取消按鈕顏色
                textColor: theme.black.main, // 搜索文字顏色
                hintTextColor: theme.black.third, // 提示文字顏色
                onChangeText: (event) => {
                    const searchText = event.nativeEvent.text.toLowerCase();
                    setSearchText(searchText);
                    setDisplayOrgData(orgData.filter(org => {
                        // 检查主组织的名称和代码
                        const matchesMainOrg =
                            org.chinUnitName?.toLowerCase().includes(converter(searchText)) ||
                            org.unitName?.toLowerCase().includes(searchText) ||
                            org.unitCode?.toLowerCase().includes(searchText);

                        // 检查子组织的名称和代码
                        const matchesSubUnit =
                            org.subUnit &&
                            Array.isArray(org.subUnit) && // 确保 org.subUnit 是数组
                            org.subUnit.some(
                                (subUnit) =>
                                    subUnit && (
                                        subUnit.subUnitName?.toLowerCase().includes(searchText) ||
                                        subUnit.subUnitCode?.toLowerCase().includes(searchText) ||
                                        subUnit.chinSubUnitName?.toLowerCase().includes(converter(searchText))
                                    ));

                        return matchesMainOrg || matchesSubUnit;
                    }));
                },
                onCancelButtonPress: () => {
                    setSearchText('');
                    setDisplayOrgData(orgData);
                },
            },
        });
    }, [orgData, theme, navigation]);

    return (
        <View style={{ flex: 1, backgroundColor: bg_color }}>
            {/* TODO: 增加下滑刷新 */}
            {displayOrgData && displayOrgData.length > 0 ? (
                <ScrollView contentInsetAdjustmentBehavior="automatic">
                    {displayOrgData.map((org, index) => {
                        return org ? (
                            <OrgInfo orgData={org} key={index} />
                        ) : null;
                    })}
                </ScrollView>
            ) : (<View style={{ flex: 1, alignItems: 'center' }}>
                {loading ? (
                    <Skeleton style={styles.skeletonList}>
                        <UMOrgSkeleton />
                    </Skeleton>
                ) : (
                    <TideScrollView
                        tideContainerStyle={styles.skeletonList}
                        contentContainerStyle={{ alignItems: 'center' }}
                        refreshing={isRefreshing}
                        onRefresh={() => {
                            setIsRefreshing(true);
                            searchBarRef.current?.clearText();
                            return getUMOrg().finally(() => setIsRefreshing(false));
                        }}>
                        {loadFailed && !orgData.length ? (
                            <PageLoadError title={t('未能載入部門名錄，請稍後再試', { ns: 'common' })} onAction={getUMOrg} />
                        ) : (
                            <Text style={{ ...uiStyle, color: black.main }}>{t('沒有相關結果', { ns: 'home' })}</Text>
                        )}
                    </TideScrollView>
                )}
            </View>)}
        </View>
    );
};

const styles = StyleSheet.create({
    skeletonList: {
        alignSelf: 'stretch',
    },
    skeletonListContent: {
        paddingBottom: verticalScale(16),
    },
    skeletonCard: {
        marginBottom: verticalScale(16),
        paddingHorizontal: scale(10),
        paddingTop: verticalScale(10),
        borderRadius: scale(8),
    },
    skeletonHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        paddingBottom: verticalScale(10),
    },
    skeletonTitleContainer: {
        flex: 1,
        paddingTop: verticalScale(2),
        marginRight: scale(12),
    },
    skeletonTitle: {
        height: verticalScale(16),
        borderRadius: scale(4),
    },
    skeletonSubtitle: {
        height: verticalScale(11),
        marginTop: verticalScale(6),
        borderRadius: scale(4),
    },
    skeletonSearchButton: {
        width: scale(36),
        height: scale(36),
        borderRadius: scale(50),
    },
    skeletonSubUnit: {
        marginBottom: verticalScale(8),
        padding: scale(5),
        borderRadius: scale(5),
    },
    skeletonSubUnitTitle: {
        width: '82%',
        height: verticalScale(11),
        borderRadius: scale(3),
    },
    skeletonSubUnitSubtitle: {
        width: '68%',
        height: verticalScale(9),
        marginTop: verticalScale(4),
        borderRadius: scale(3),
    },
});

export default UMOrg;
