import React from 'react';
import {StyleSheet, View} from 'react-native';

import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {openLink} from '../../../../utils/browser';
import {logToFirebase} from '../../../../utils/firebaseAnalytics';
import {trigger} from '../../../../utils/trigger';

export default function HarborWikiSource({source}) {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const secondary = {color: theme.black.third};

    const link = (text, url, funcName) => (
        <ScalePressable
            accessibilityRole="link"
            style={styles.link}
            onPress={() => {
                trigger();
                logToFirebase('funcUse', {funcName});
                openLink({URL: url, mode: 'fullScreen'});
            }}>
            <Text style={[styles.text, {color: theme.themeColor}]}>{text}</Text>
        </ScalePressable>
    );

    const row = (label, value, url, funcName) => value ? (
        <View style={styles.row}>
            <Text style={[styles.text, styles.label, secondary]}>{label}</Text>
            {url ? link(value, url, funcName) : (
                <Text selectable style={[styles.text, {color: theme.black.second}]}>
                    {value}
                </Text>
            )}
        </View>
    ) : null;

    return (
        <View style={styles.container}>
            {row(
                t('來源'),
                source.revision
                    ? t('ARK Wiki · 第 {{revision}} 版', {revision: source.revision})
                    : 'ARK Wiki',
                source.original,
                'harbor_wiki_original',
            )}
            {row(t('首次編輯'), source.firstEdit)}
            {row(t('原版更新'), source.updated)}
            {row(t('授權條款'), source.license, source.licenseUrl, 'harbor_wiki_license')}
            {source.original || source.history ? (
                <View style={styles.links}>
                    {source.original
                        ? link(t('查看原文'), source.original, 'harbor_wiki_original')
                        : null}
                    {source.history
                        ? link(t('歷次修改'), source.history, 'harbor_wiki_history')
                        : null}
                </View>
            ) : null}
            {source.hasLegacy ? (
                <Text style={[styles.note, secondary]}>
                    {t('舊站與本站帳號分開計次，同名也不合併。匿名修改按條目合計，不代表人數。')}
                </Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        paddingVertical: verticalScale(4),
        gap: verticalScale(3),
    },
    row: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: scale(10),
    },
    label: {
        minWidth: scale(64),
        flexShrink: 0,
    },
    text: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        lineHeight: scale(18),
        flexShrink: 1,
    },
    link: {
        flexShrink: 1,
        paddingVertical: verticalScale(2),
    },
    links: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: scale(16),
        marginVertical: verticalScale(3),
    },
    note: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        lineHeight: scale(17),
    },
});
