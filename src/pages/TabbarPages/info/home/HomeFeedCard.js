import React, { useCallback } from 'react';
import { Platform, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { isLiquidGlassSupported } from '../../../../utils/glassEffect';
import useHomeCardTransition from './useHomeCardTransition';
import { BulletinCard } from '../BulletinPage';
import EventCard from '../components/EventCard';
import HarborFeedCard from '../components/HarborFeedCard';

// 列表與收合時共用同一張卡片。量度外層，不受按壓縮放或瀑布流間距影響。
export default function HomeFeedCard({ item, cardWidth, allowTransition = false }) {
    const navigation = useNavigation();
    const isTopic = item.type === 'HARBOR_TOPIC';
    const { cardRef, openDetail } = useHomeCardTransition(navigation, item, allowTransition && !isTopic);

    const openTopic = useCallback(topic => {
        if (!topic?.topic_id) {return;}
        logToFirebase('funcUse', { funcName: 'home_harbor_topic' });
        logToFirebase('clickEvent', { content_type: 'harbor_topic', source: 'info_feed' });
        navigation.navigate('HarborTopicDetail', {
            topicId: topic.topic_id,
            topicTitle: topic.title,
            ...(isLiquidGlassSupported || Platform.OS === 'android' ? {
                bubbleSkeleton: true,
                initialReplyCount: topic.reply_count,
            } : {}),
        });
    }, [navigation]);

    const content = item.type === 'um_bulletin' ? (
        <BulletinCard item={item.bulletin} cardWidth={cardWidth} openDetail={openDetail} />
    ) : isTopic ? (
        <HarborFeedCard data={item} cardWidth={cardWidth} onPress={openTopic} />
    ) : (
        <EventCard
            data={item}
            cardWidth={cardWidth}
            inFeed
            openDetail={openDetail}
            allowCoverTransition={allowTransition}
        />
    );
    return openDetail ? (
        <View ref={cardRef} collapsable={false} style={{ width: cardWidth }}>{content}</View>
    ) : content;
}
