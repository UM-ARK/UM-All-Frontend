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
                title: t('課程資料'),
            };
        case 'club':
            return {
                description: t('查看組織資料與活動'),
                icon: 'users',
                label: t('ARK ALL · 組織'),
                title: t('校園組織'),
            };
        case 'event':
            return {
                description: t('查看校園活動詳情'),
                icon: 'calendar',
                label: t('ARK ALL · 活動'),
                title: t('校園活動'),
            };
        case 'umEvent':
            return {
                description: t('查看澳大活動詳情'),
                icon: 'calendar',
                label: t('ARK ALL · 澳大活動'),
                title: t('澳大活動'),
            };
        case 'umNews':
            return {
                description: t('閱讀澳大新聞'),
                icon: 'file-text',
                label: t('ARK ALL · 澳大新聞'),
                title: t('澳大新聞'),
            };
        case 'umBulletin':
            return {
                description: t('查看澳大公告'),
                icon: 'megaphone',
                label: t('ARK ALL · 澳大公告'),
                title: t('澳大公告'),
            };
        case 'harborTopic':
            if (appLink.params.isWiki) {
                return {
                    description: t('查看 Wiki 條目'),
                    icon: 'notebook',
                    label: t('ARK ALL · Wiki'),
                    title: appLink.params.focusWikiSection || t('Wiki 條目'),
                };
            }
            return {
                description: t('查看 Harbor 帖子與回覆'),
                icon: 'messages-square',
                label: t('ARK ALL · Harbor'),
                title: t('Harbor 帖子'),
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
