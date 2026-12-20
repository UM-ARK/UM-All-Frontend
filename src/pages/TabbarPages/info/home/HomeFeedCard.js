import React, { useCallback, useRef } from 'react';
import { Platform, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import { navigateAfterDismissingModals } from '../../../../navigation/modalNavigation';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { isLiquidGlassSupported } from '../../../../utils/glassEffect';
import { trigger } from '../../../../utils/trigger';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';
import { BulletinCard } from '../BulletinPage';
import EventCard from '../components/EventCard';
import HarborFeedCard from '../components/HarborFeedCard';

// 列表與收合時共用同一張卡片。量度外層，不受按壓縮放或瀑布流間距影響。
export default function HomeFeedCard({ item, cardWidth, allowTransition = false }) {
    const navigation = useNavigation();
    const cardRef = useRef(null);
    const { width, height } = useWindowSizeClass();
    const expand = allowTransition && Platform.OS === 'ios';
    const openCard = useCallback((screen, params) => {
        const openNormally = () => navigateAfterDismissingModals(navigation, screen, params);
        if (!cardRef.current) {return openNormally();}
        cardRef.current.measureInWindow((x, y, w, h) => {
            if (!(w > 0 && h > 0)) {return openNormally();}
            navigateAfterDismissingModals(navigation, 'HomeCardDetail', {
                screen,
                params: { ...params, fromHomeCard: true },
                card: item,
                cardFrame: {
                    x: x + w / 2, y: y + h / 2, width, height,
                    cardWidth: w, cardHeight: h,
                },
            });
        });
    }, [height, item, navigation, width]);

    const openTopic = useCallback(topic => {
        if (!topic?.topic_id) {return;}
        trigger();
        logToFirebase('funcUse', { funcName: 'home_harbor_topic' });
        logToFirebase('clickEvent', { content_type: 'harbor_topic', source: 'info_feed' });
        const params = {
            topicId: topic.topic_id,
            topicTitle: topic.title,
            ...(isLiquidGlassSupported ? {
                bubbleSkeleton: true,
                initialReplyCount: topic.reply_count,
            } : {}),
        };
        if (expand) {
            openCard('HarborTopicDetail', params);
        } else {
            navigation.navigate('HarborTopicDetail', params);
        }
    }, [expand, navigation, openCard]);

    const openDetail = expand ? openCard : undefined;
    const content = item.type === 'um_bulletin' ? (
        <BulletinCard item={item.bulletin} cardWidth={cardWidth} openDetail={openDetail} />
    ) : item.type === 'HARBOR_TOPIC' ? (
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
    return expand ? (
        <View ref={cardRef} collapsable={false} style={{ width: cardWidth }}>{content}</View>
    ) : content;
}
