import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { useTheme } from '../../../../components/ThemeContext';
import Skeleton, { SkeletonBone } from '../../../../components/Skeleton';
import { moderateScale, scale, verticalScale } from 'react-native-size-matters';
import { agendaRowStyles } from './EventAgendaRow';
import { NewsRowSeparator, newsRowStyles } from './NewsCard';

const DEFAULT_ROW_COUNT = 6;

/** 活動行程列骨架，佈局對齊 EventAgendaRow */
const AgendaRowSkeleton = memo(function AgendaRowSkeleton() {
    return (
        <View style={agendaRowStyles.row}>
            <View style={agendaRowStyles.timeColumn}>
                <SkeletonBone style={styles.timeLine} />
                <SkeletonBone muted style={styles.timeLineShort} />
            </View>
            <View style={agendaRowStyles.textColumn}>
                <SkeletonBone width="92%" style={styles.titleLine} />
                <SkeletonBone muted width="70%" style={styles.titleLine} />
                <SkeletonBone muted style={styles.dateLine} />
            </View>
            <SkeletonBone style={agendaRowStyles.thumbnail} />
        </View>
    );
});

/** 單列新聞骨架，沿用 NewsCard 的兩行標題和縮圖 */
const NewsRowSkeleton = memo(function NewsRowSkeleton({ titleWidths }) {
    return (
        <View style={newsRowStyles.row}>
            <View style={newsRowStyles.textColumn}>
                {titleWidths.map((width, index) => (
                    <SkeletonBone key={index} muted={index > 0} width={width} style={styles.titleLine} />
                ))}
                <SkeletonBone muted style={styles.dateLine} />
            </View>
            <SkeletonBone style={newsRowStyles.thumbnail} />
        </View>
    );
});

/** 新聞頁頭條大圖骨架 */
const TopNewsSkeleton = memo(function TopNewsSkeleton({ bg_color, height, fadeHeight }) {
    return (
        <View
            style={[
                styles.topNews,
                { height, backgroundColor: bg_color },
            ]}>
            <SkeletonBone style={styles.topNewsFill} />
            <LinearGradient
                colors={[`${bg_color}00`, bg_color]}
                style={[styles.topNewsFade, { height: fadeHeight }]}
            />
            <View style={[styles.topNewsOverlay, { paddingBottom: verticalScale(14) }]}>
                <SkeletonBone muted style={styles.topNewsBadge} />
                <SkeletonBone muted style={styles.topNewsTitle} />
                <SkeletonBone muted style={styles.topNewsTitleShort} />
            </View>
        </View>
    );
});

/**
 * 澳大新聞／活動列表共用骨架
 * @param {number} [count=6] - 列表列數
 * @param {number} [topNewsHeight=0] - 頭條大圖高度（新聞頁）
 * @param {number} [topNewsFadeHeight=0] - 頭條大圖底緣漸變高度
 * @param {number} [contentTopInset=0] - 懸浮頁頭所需的頂部間距
 * @param {'news'|'agenda'} [variant='news'] - 活動頁用行程列骨架
 */
const NewsListSkeleton = ({
    count = DEFAULT_ROW_COUNT,
    topNewsHeight = 0,
    topNewsFadeHeight = 0,
    contentTopInset = 0,
    variant = 'news',
}) => {
    const { theme } = useTheme();
    const { bg_color } = theme;
    const titleWidthSets = [
        ['92%', '78%'],
        ['84%', '48%'],
        ['90%', '82%'],
        ['78%', '56%'],
        ['94%', '70%'],
        ['86%', '62%'],
    ];

    return (
        <Skeleton
            style={[
                styles.container,
                { paddingTop: topNewsHeight ? 0 : contentTopInset + verticalScale(5) },
            ]}>
            {topNewsHeight ? (
                <TopNewsSkeleton
                    bg_color={bg_color}
                    height={topNewsHeight}
                    fadeHeight={topNewsFadeHeight}
                />
            ) : null}
            {Array.from({ length: count }, (_, index) => (
                <React.Fragment key={`news-skeleton-${index}`}>
                    {variant === 'agenda' && index % 3 === 0 ? (
                        <SkeletonBone width="26%" height={scale(17)} style={styles.dayHeader} />
                    ) : index > 0 && <NewsRowSeparator />}
                    {variant === 'agenda' ? (
                        <AgendaRowSkeleton />
                    ) : (
                        <NewsRowSkeleton
                            titleWidths={
                                titleWidthSets[index % titleWidthSets.length]
                            }
                        />
                    )}
                </React.Fragment>
            ))}
        </Skeleton>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        width: '100%',
        alignSelf: 'stretch',
    },
    dayHeader: {
        marginHorizontal: scale(16),
        marginTop: verticalScale(14),
        marginBottom: verticalScale(2),
    },
    titleLine: {
        height: moderateScale(15),
        borderRadius: scale(4),
    },
    timeLine: {
        height: moderateScale(13),
        width: '80%',
        borderRadius: scale(4),
    },
    timeLineShort: {
        height: moderateScale(12),
        width: '62%',
        borderRadius: scale(4),
        marginTop: scale(4),
    },
    dateLine: {
        height: moderateScale(12),
        width: '22%',
        borderRadius: scale(4),
    },
    topNews: {
        overflow: 'hidden',
    },
    topNewsFill: {
        ...StyleSheet.absoluteFillObject,
    },
    topNewsFade: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
    },
    topNewsOverlay: {
        ...StyleSheet.absoluteFillObject,
        paddingHorizontal: scale(16),
        justifyContent: 'flex-end',
    },
    topNewsBadge: {
        height: verticalScale(12),
        width: '22%',
        borderRadius: scale(4),
        marginBottom: verticalScale(6),
    },
    topNewsTitle: {
        height: verticalScale(16),
        width: '90%',
        borderRadius: scale(4),
        marginBottom: verticalScale(8),
    },
    topNewsTitleShort: {
        height: verticalScale(16),
        width: '62%',
        borderRadius: scale(4),
    },
});

export default memo(NewsListSkeleton);
