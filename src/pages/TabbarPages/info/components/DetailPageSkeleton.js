import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '../../../../components/ThemeContext';
import Skeleton, { SkeletonBone } from '../../../../components/Skeleton';
import { scale, verticalScale } from 'react-native-size-matters';
import { WIDE_CONTENT_MAX_WIDTH } from '../../../../utils/windowSizeClass';
import { CLUB_HERO_HEIGHT } from './DetailHeroLayout';

const CLUB_PROFILE_LOGO_SIZE = scale(60);
const CLUB_CONTACT_ROWS = [
    { label: '28%', value: '62%' },
    { label: '34%', value: '70%' },
];
const EVENT_DETAIL_ROW_WIDTHS = ['88%', '76%'];

const SkeletonCover = ({ height }) => (
    <SkeletonBone height={height} style={[styles.cover, { borderRadius: 0 }]} />
);

/** 分組卡片標題佔位：圖標 + 標題 */
const SkeletonSectionHeader = () => (
    <View style={styles.sectionHeader}>
        <SkeletonBone
            width={scale(20)}
            height={scale(20)}
            style={{ marginRight: scale(8) }}
        />
        <SkeletonBone
            width="26%"
            height={verticalScale(15)}
        />
    </View>
);

/**
 * 活動詳情載入骨架：封面 + 標題卡 + 時間卡 + 主辦方卡 + 活動詳情卡
 */
export const EventDetailSkeleton = memo(function EventDetailSkeleton({ heroHeight }) {
    const { theme } = useTheme();
    const { bg_color, white, viewShadow } = theme;
    const cardStyle = {
        borderRadius: scale(18),
        backgroundColor: white,
        ...viewShadow,
    };

    return (
        <Skeleton fullPage style={[styles.page, { backgroundColor: bg_color }]}>
            <SkeletonCover height={heroHeight} />

            <View style={styles.contentWrapper}>
                {/* 標題卡 */}
                <View style={[styles.card, cardStyle, styles.titleCard]}>
                    <SkeletonBone
                        width="22%"
                        height={verticalScale(11)}
                        style={{ marginBottom: verticalScale(10) }}
                    />
                    <SkeletonBone
                        width="88%"
                        height={verticalScale(18)}
                        style={{ marginBottom: verticalScale(8) }}
                    />
                    <SkeletonBone
                        width="60%"
                        height={verticalScale(18)}
                        muted
                    />
                </View>

                {/* 時間卡：日期／時間兩欄 */}
                <View style={[styles.card, cardStyle, styles.scheduleCard]}>
                    <View style={styles.scheduleItem}>
                        <SkeletonBone
                            width={scale(20)}
                            height={scale(20)}
                            style={{ marginRight: scale(8) }}
                        />
                        <View style={styles.flexText}>
                            <SkeletonBone
                                width="42%"
                                height={verticalScale(10)}
                                muted
                                style={{ marginBottom: verticalScale(4) }}
                            />
                            <SkeletonBone
                                width="82%"
                                height={verticalScale(13)}
                            />
                        </View>
                    </View>
                    <View
                        style={[
                            styles.scheduleDivider,
                            { backgroundColor: theme.pressOverlay },
                        ]}
                    />
                    <View style={styles.scheduleItem}>
                        <SkeletonBone
                            width={scale(20)}
                            height={scale(20)}
                            style={{ marginRight: scale(8) }}
                        />
                        <View style={styles.flexText}>
                            <SkeletonBone
                                width="42%"
                                height={verticalScale(10)}
                                muted
                                style={{ marginBottom: verticalScale(4) }}
                            />
                            <SkeletonBone
                                width="70%"
                                height={verticalScale(13)}
                            />
                        </View>
                    </View>
                </View>

                {/* 主辦方卡 */}
                <View style={[styles.card, cardStyle, styles.organizerCard]}>
                    <SkeletonBone style={styles.organizerAvatar} />
                    <View style={styles.flexText}>
                        <SkeletonBone
                            width="24%"
                            height={verticalScale(11)}
                            muted
                        />
                        <SkeletonBone
                            width="46%"
                            height={verticalScale(15)}
                            style={{ marginTop: verticalScale(6) }}
                        />
                    </View>
                </View>

                {/* 活動詳情卡 */}
                <View style={[styles.card, cardStyle, styles.sectionCard]}>
                    <SkeletonSectionHeader />
                    {EVENT_DETAIL_ROW_WIDTHS.map((width, index) => (
                        <View
                            key={`event-detail-row-${index}`}
                            style={styles.infoRow}
                        >
                            <SkeletonBone
                                width={scale(18)}
                                height={scale(18)}
                                style={{ marginRight: scale(10) }}
                            />
                            <View style={styles.flexText}>
                                <SkeletonBone
                                    width="20%"
                                    height={verticalScale(11)}
                                    muted
                                    style={{ marginBottom: verticalScale(5) }}
                                />
                                <SkeletonBone
                                    width={width}
                                    height={verticalScale(13)}
                                />
                            </View>
                        </View>
                    ))}
                </View>
            </View>
        </Skeleton>
    );
});

/**
 * 組織詳情載入骨架：封面 + 檔案卡 + 簡介卡 + 聯繫方式卡
 */
export const ClubDetailSkeleton = memo(function ClubDetailSkeleton() {
    const { theme } = useTheme();
    const { bg_color, white, viewShadow } = theme;
    const cardStyle = {
        borderRadius: scale(18),
        backgroundColor: white,
        ...viewShadow,
    };

    return (
        <Skeleton fullPage style={[styles.page, { backgroundColor: bg_color }]}>
            <SkeletonCover height={CLUB_HERO_HEIGHT} />

            <View style={styles.contentWrapper}>
                {/* 檔案卡：Logo、分類標籤、名稱 */}
                <View style={[styles.card, cardStyle, styles.profileCard]}>
                    <SkeletonBone style={styles.clubLogo} />
                    <View style={styles.flexText}>
                        <SkeletonBone
                            width="30%"
                            height={verticalScale(18)}
                            muted
                        />
                        <SkeletonBone
                            width="64%"
                            height={verticalScale(18)}
                            style={{ marginTop: verticalScale(10) }}
                        />
                    </View>
                </View>

                {/* 簡介卡 */}
                <View style={[styles.card, cardStyle, styles.sectionCard]}>
                    <SkeletonSectionHeader />
                    {['92%', '86%', '64%'].map((width, index) => (
                        <SkeletonBone
                            key={`club-intro-line-${index}`}
                            width={width}
                            height={verticalScale(13)}
                            muted={index > 0}
                            style={
                                index === 0
                                    ? undefined
                                    : {
                                        marginTop: verticalScale(10),
                                    }
                            }
                        />
                    ))}
                </View>

                {/* 聯繫方式卡 */}
                <View style={[styles.card, cardStyle, styles.sectionCard]}>
                    <SkeletonSectionHeader />
                    {CLUB_CONTACT_ROWS.map((row, index) => (
                        <View
                            key={`club-contact-${index}`}
                            style={styles.infoRow}
                        >
                            <SkeletonBone
                                width={scale(18)}
                                height={scale(18)}
                                style={{ marginRight: scale(10) }}
                            />
                            <View style={styles.flexText}>
                                <SkeletonBone
                                    width={row.label}
                                    height={verticalScale(11)}
                                    muted
                                    style={{ marginBottom: verticalScale(5) }}
                                />
                                <SkeletonBone
                                    width={row.value}
                                    height={verticalScale(13)}
                                />
                            </View>
                        </View>
                    ))}
                </View>
            </View>
        </Skeleton>
    );
});

const styles = StyleSheet.create({
    page: {
        flex: 1,
    },
    cover: {
        width: '100%',
    },
    flexText: {
        flex: 1,
    },
    contentWrapper: {
        width: '100%',
        maxWidth: WIDE_CONTENT_MAX_WIDTH,
        alignSelf: 'center',
        marginTop: verticalScale(-30),
        paddingHorizontal: scale(14),
    },
    card: {
        overflow: 'hidden',
    },
    titleCard: {
        padding: scale(18),
    },
    scheduleCard: {
        flexDirection: 'row',
        marginTop: verticalScale(12),
        paddingVertical: verticalScale(14),
        paddingHorizontal: scale(14),
    },
    scheduleItem: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
    },
    scheduleDivider: {
        width: StyleSheet.hairlineWidth,
        marginHorizontal: scale(12),
    },
    organizerCard: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: verticalScale(12),
        paddingHorizontal: scale(16),
        paddingVertical: verticalScale(14),
    },
    organizerAvatar: {
        width: scale(42),
        height: scale(42),
        borderRadius: scale(21),
        marginRight: scale(12),
    },
    profileCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: scale(18),
    },
    clubLogo: {
        width: CLUB_PROFILE_LOGO_SIZE,
        height: CLUB_PROFILE_LOGO_SIZE,
        borderRadius: scale(30),
        marginRight: scale(14),
    },
    sectionCard: {
        marginTop: verticalScale(12),
        paddingHorizontal: scale(16),
        paddingTop: verticalScale(16),
        paddingBottom: verticalScale(8),
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingBottom: verticalScale(13),
    },
    infoRow: {
        flexDirection: 'row',
        paddingVertical: verticalScale(12),
        paddingBottom: verticalScale(8),
    },
});
