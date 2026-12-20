import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {Image} from 'expo-image';

import {useTheme} from '../../../../components/ThemeContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';

export const ChatAvatar = ({avatarUrl, isGroup, size}) => {
    const {theme} = useTheme();
    const [failedUrl, setFailedUrl] = useState(null);
    const frame = {width: size, height: size, borderRadius: size / 2};

    if (avatarUrl && avatarUrl !== failedUrl) {
        return (
            <Image
                contentFit="cover"
                onError={() => setFailedUrl(avatarUrl)}
                placeholder={theme.imagePlaceholder}
                placeholderContentFit="cover"
                recyclingKey={avatarUrl}
                source={{uri: avatarUrl}}
                style={frame}
                transition={160}
            />
        );
    }

    return (
        <View
            style={[
                frame,
                styles.avatarFallback,
                {backgroundColor: theme.harborChat.surface},
            ]}>
            <PhosphorFeatureIcon
                color={theme.harborChat.accent}
                name={isGroup ? 'users' : 'user'}
                size={size * 0.55}
            />
        </View>
    );
};

export const getArkAppLinkCardContent = (appLink, t) => {
    switch (appLink.type) {
        case 'course':
            return {
                description: t('查看課程資料、班別與時間'),
                icon: 'book-open',
                label: t('ARK ALL · 課程'),
                title: appLink.params.courseCode,
            };
        case 'club':
            return {
                description: t('查看社團資料與活動'),
                icon: 'users',
                label: t('ARK ALL · 社團'),
                title: t('社團 #{{id}}', {id: appLink.params.clubNum}),
            };
        case 'event':
            return {
                description: t('查看校園活動詳情'),
                icon: 'calendar',
                label: t('ARK ALL · 活動'),
                title: t('校園活動'),
            };
        case 'harborTopic':
            return {
                description: t('查看 Harbor 帖子與回覆'),
                icon: 'messages-square',
                label: t('ARK ALL · Harbor'),
                title: t('Harbor 帖子 #{{id}}', {
                    id: appLink.params.topicId,
                }),
            };
        case 'team':
            return {
                description: t('查看活動詳情與共享課表'),
                icon: 'calendar-check',
                label: t('ARK ALL · 組隊約時間'),
                title: t('組隊活動'),
            };
        default:
            return null;
    }
};

const styles = StyleSheet.create({
    avatarFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
});
