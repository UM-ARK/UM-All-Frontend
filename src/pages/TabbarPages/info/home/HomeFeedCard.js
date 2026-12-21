import React, { useCallback } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { recordFeedCard } from '../../../../utils/contentStats';
import { isHarborWikiTopic } from '../../../../utils/harbor/harborWiki';
import useHomeCardTransition from './useHomeCardTransition';
import { BulletinCard } from '../BulletinPage';
import EventCard from '../components/EventCard';
import HarborFeedCard from '../components/HarborFeedCard';

// 列表與收合時共用同一張卡片。量度外層，不受按壓縮放或瀑布流間距影響。
export default function HomeFeedCard({ item, cardWidth, allowTransition = false, index }) {
    const navigation = useNavigation();
    const isTopic = item.type === 'HARBOR_TOPIC';
    const { cardRef, openDetail } = useHomeCardTransition(navigation, item, allowTransition && !isTopic);

    const trackClick = useCallback(() => recordFeedCard(item, true, index), [item, index]);
    const openTopic = useCallback((topic, initialPost) => {
        if (!topic?.topic_id) {return;}
        const isWiki = isHarborWikiTopic(topic);
        logToFirebase('funcUse', { funcName: 'home_harbor_topic' });
        trackClick();
        navigation.navigate('HarborTopicDetail', {
            topicId: topic.topic_id,
            topicTitle: topic.title,
            isWiki,
            initialPost: isWiki ? undefined : initialPost,
            initialReplyCount: topic.reply_count,
        });
    }, [navigation, trackClick]);

    const content = item.type === 'um_bulletin' ? (
        <BulletinCard item={item.bulletin} cardWidth={cardWidth} openDetail={openDetail} onCardClick={trackClick} />
    ) : isTopic ? (
        <HarborFeedCard data={item} cardWidth={cardWidth} onPress={openTopic} />
    ) : (
        <EventCard
            data={item}
            cardWidth={cardWidth}
            inFeed
            onCardClick={trackClick}
            openDetail={openDetail}
            allowCoverTransition={allowTransition}
        />
    );
    return openDetail ? (
        <View ref={cardRef} collapsable={false} style={{ width: cardWidth }}>{content}</View>
    ) : content;
}
