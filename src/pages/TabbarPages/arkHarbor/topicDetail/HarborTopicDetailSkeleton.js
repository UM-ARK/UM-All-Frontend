import React from 'react';
import {
    View,
} from 'react-native';

import Skeleton, { SkeletonBone } from '../../../../components/Skeleton';

import styles from './styles';

const HarborPostSkeleton = ({ theme, compact = false }) => {
    const { disabled, white, viewShadow } = theme;

    return (
        <View
            style={[
                styles.postCard,
                { backgroundColor: white, borderColor: disabled },
                viewShadow,
            ]}>
            <View style={styles.postHeader}>
                <SkeletonBone
                    style={styles.skeletonAvatar}
                />
                <View style={styles.skeletonAuthorArea}>
                    <SkeletonBone
                        style={styles.skeletonAuthorName}
                    />
                </View>
                <SkeletonBone
                    style={styles.skeletonPostNumber}
                />
            </View>
            <View style={styles.skeletonPostBody}>
                <SkeletonBone
                    style={styles.skeletonBodyLine}
                />
                <SkeletonBone
                    style={styles.skeletonBodyLineMedium}
                />
                {!compact ? (
                    <SkeletonBone
                        muted
                        style={styles.skeletonBodyLineShort}
                    />
                ) : null}
            </View>
            <View style={styles.postMetaRow}>
                <SkeletonBone
                    muted
                    style={styles.skeletonPostTime}
                />
                <View style={styles.postMetaStats}>
                    <SkeletonBone
                        style={styles.skeletonMetaItem}
                    />
                    <SkeletonBone
                        style={styles.skeletonMetaItem}
                    />
                </View>
            </View>
            <View style={styles.composerActionRow}>
                <SkeletonBone
                    style={[
                        styles.skeletonPostAction,
                        styles.reactionMenuButton,
                    ]}
                />
            </View>
            <View style={styles.postActionRow}>
                <SkeletonBone
                    style={[
                        styles.skeletonPostActionWide,
                        styles.reactionMenuView,
                    ]}
                />
                <SkeletonBone
                    style={styles.skeletonPostAction}
                />
            </View>
        </View>
    );
};

const HarborTopicDetailSkeleton = ({ topInset, theme, replyCount }) => {
    const { disabled, white, viewShadow } = theme;
    const contentInsetStyle = { paddingTop: topInset };

    return (
        <Skeleton fullPage style={[styles.page, { backgroundColor: white }]}>
            <View
                style={[
                    styles.skeletonContent,
                    contentInsetStyle,
                ]}>
                <View
                    style={[
                        styles.topicHeader,
                        {
                            backgroundColor: white,
                        },
                        viewShadow,
                    ]}>
                    <SkeletonBone
                        style={styles.skeletonTopicTitle}
                    />
                    <SkeletonBone
                        style={styles.skeletonTopicTitleShort}
                    />
                    <SkeletonBone
                        style={styles.skeletonCategory}
                    />
                    <View style={styles.skeletonTopicMeta}>
                        <SkeletonBone
                            style={styles.skeletonTopicMetaItem}
                        />
                        <SkeletonBone
                            style={styles.skeletonTopicMetaItem}
                        />
                        <SkeletonBone
                            style={styles.skeletonTopicMetaItem}
                        />
                    </View>
                    <SkeletonBone
                        muted
                        style={styles.skeletonLastUpdated}
                    />
                    <View style={styles.skeletonWebActions}>
                        <SkeletonBone
                            style={styles.skeletonWebActionWide}
                        />
                        <SkeletonBone
                            style={styles.skeletonWebAction}
                        />
                        <SkeletonBone
                            style={styles.skeletonWebAction}
                        />
                        <SkeletonBone
                            style={styles.skeletonWebAction}
                        />
                    </View>
                </View>
                <View
                    style={[
                        styles.topicHeaderDivider,
                        { backgroundColor: disabled },
                    ]}
                />

                <HarborPostSkeleton theme={theme} />
                {replyCount !== 0 ? <HarborPostSkeleton theme={theme} compact /> : null}
            </View>

        </Skeleton>
    );
};

export default HarborTopicDetailSkeleton;
