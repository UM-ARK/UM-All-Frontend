import React, {memo, useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {Image} from 'expo-image';
import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import ScalePressable from '../../../../components/ScalePressable';
import Text from '../../../../components/AppText';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {ARK_HARBOR_AVATAR_TEMPLATE} from '../../../../utils/pathMap';
import {trigger} from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';

import HarborWikiHistory from './HarborWikiHistory';
import HarborWikiSource from './HarborWikiSource';

const AVATAR_SIZE = scale(22);

const HarborWikiCredits = memo(({
    people,
    source,
    updatedTime,
    lastEditorUsername,
    historyVersion,
    onPressAuthor,
    historyPostId,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const contributors = Array.isArray(people) ? people : [];
    const hasPeople = contributors.length > 0;
    const hasLastEditor = Boolean(lastEditorUsername);
    const hasHistory = Boolean(historyPostId);
    const [expanded, setExpanded] = useState(false);
    const [showRevisions, setShowRevisions] = useState(false);
    const historyLabel = expanded ? t('收起編輯歷史') : t('查看編輯歷史');

    const label = source
        ? (expanded ? t('收起來源與編輯歷史') : t('查看來源與編輯歷史'))
        : historyLabel;

    if (!hasPeople && !hasLastEditor && !hasHistory && !source) {
        return null;
    }

    return (
        <View style={[styles.wrap, {backgroundColor: theme.bg_color}]}>
            {hasPeople ? (
                <>
                    <Text
                        style={[styles.title, {color: theme.black.main}]}>
                        {t('貢獻者')}
                    </Text>
                    <View style={styles.list}>
                        {contributors.map(person => {
                            const avatarUrl = person.avatarTemplate
                                ? ARK_HARBOR_AVATAR_TEMPLATE(
                                    person.avatarTemplate,
                                )
                                : '';
                            const initial = Array.from(
                                person.name || '',
                            )[0] || '?';
                            const content = (
                                <>
                                    {avatarUrl ? (
                                        <Image
                                            source={{uri: avatarUrl}}
                                            style={[
                                                styles.avatar,
                                                {
                                                    backgroundColor:
                                                        theme.tonal.primary15,
                                                },
                                            ]}
                                            contentFit="cover"
                                            placeholder={
                                                theme.imagePlaceholder
                                            }
                                            placeholderContentFit="cover"
                                            transition={180}
                                        />
                                    ) : (
                                        <View
                                            style={[
                                                styles.avatarFallback,
                                                {
                                                    backgroundColor:
                                                        theme.tonal.primary15,
                                                },
                                            ]}>
                                            <Text
                                                style={[
                                                    styles.initial,
                                                    {color: theme.themeColor},
                                                ]}>
                                                {initial}
                                            </Text>
                                        </View>
                                    )}
                                    <Text
                                        numberOfLines={1}
                                        style={[
                                            styles.name,
                                            {color: theme.black.second},
                                        ]}>
                                        {person.name}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.count,
                                            {color: theme.black.third},
                                        ]}>
                                        {t('×{{count}}', {
                                            count: person.count,
                                        })}
                                    </Text>
                                </>
                            );
                            if (!person.username || person.anonymous) {
                                return (
                                    <View
                                        key={person.key}
                                        style={styles.item}>
                                        {content}
                                    </View>
                                );
                            }
                            return (
                                <ScalePressable
                                    key={person.key}
                                    accessibilityRole="link"
                                    accessibilityLabel={person.username}
                                    onPress={() => {
                                        trigger();
                                        onPressAuthor?.(person.username);
                                    }}
                                    style={styles.item}>
                                    {content}
                                </ScalePressable>
                            );
                        })}
                    </View>
                </>
            ) : null}
            {hasLastEditor ? (
                <ScalePressable
                    accessibilityRole="link"
                    accessibilityLabel={lastEditorUsername}
                    onPress={() => {
                        trigger();
                        onPressAuthor?.(lastEditorUsername);
                    }}
                    style={styles.lastEditor}>
                    <Text
                        style={[
                            styles.lastEditorText,
                            {color: theme.black.third},
                        ]}>
                        {updatedTime
                            ? t('最後由 {{username}} 於 {{time}} 編輯', {
                                username: lastEditorUsername,
                                time: updatedTime,
                            })
                            : t('最後由 {{username}} 編輯', {
                                username: lastEditorUsername,
                            })}
                    </Text>
                </ScalePressable>
            ) : null}
            {source || hasHistory ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{expanded}}
                    onPress={() => {
                        trigger();
                        const next = !expanded;
                        setExpanded(next);
                        setShowRevisions(false);
                    }}
                    style={styles.history}>
                    <PhosphorFeatureIcon
                        name={expanded ? 'caret-down' : 'caret-right'}
                        size={scale(14)}
                        color={theme.themeColor}
                        weight="regular"
                    />
                    <Text style={[styles.historyText, {color: theme.themeColor}]}>
                        {label}
                        {!source && hasHistory ? ` · ${historyVersion - 1}` : ''}
                    </Text>
                </ScalePressable>
            ) : null}
            {expanded && source ? (
                <HarborWikiSource source={source} />
            ) : null}
            {expanded && source && hasHistory ? (
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityState={{expanded: showRevisions}}
                    onPress={() => {
                        trigger();
                        const next = !showRevisions;
                        setShowRevisions(next);
                    }}
                    style={styles.history}>
                    <PhosphorFeatureIcon
                        name={showRevisions ? 'caret-down' : 'caret-right'}
                        size={scale(14)}
                        color={theme.themeColor}
                        weight="regular"
                    />
                    <Text style={[styles.historyText, {color: theme.themeColor}]}>
                        {t('本站修訂')} · {historyVersion - 1}
                    </Text>
                </ScalePressable>
            ) : null}
            {expanded && hasHistory && (!source || showRevisions) ? (
                <HarborWikiHistory
                    key={historyPostId + '-' + historyVersion}
                    postId={historyPostId}
                />
            ) : null}
        </View>
    );
});

const styles = StyleSheet.create({
    wrap: {
        borderRadius: scale(12),
        padding: scale(12),
        marginTop: verticalScale(10),
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '700',
        marginBottom: verticalScale(6),
    },
    list: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
    },
    item: {
        flexDirection: 'row',
        alignItems: 'center',
        maxWidth: '100%',
        marginRight: scale(12),
        marginBottom: verticalScale(6),
    },
    avatar: {
        width: AVATAR_SIZE,
        height: AVATAR_SIZE,
        borderRadius: AVATAR_SIZE / 2,
    },
    avatarFallback: {
        width: AVATAR_SIZE,
        height: AVATAR_SIZE,
        borderRadius: AVATAR_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    initial: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '700',
    },
    name: {
        ...uiStyle.defaultText,
        flexShrink: 1,
        fontSize: scale(12),
        marginLeft: scale(6),
    },
    count: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        marginLeft: scale(4),
    },
    lastEditor: {
        alignSelf: 'flex-start',
        marginTop: verticalScale(2),
        marginBottom: verticalScale(4),
    },
    lastEditorText: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
    },
    history: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: verticalScale(4),
    },
    historyText: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '600',
        marginHorizontal: scale(4),
    },
});

export default HarborWikiCredits;
