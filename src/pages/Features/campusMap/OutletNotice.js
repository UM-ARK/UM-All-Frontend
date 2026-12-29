import React, {useEffect, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {scale} from 'react-native-size-matters';

import Text from '../../../components/AppText';
import ScalePressable from '../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../components/ThemeContext';
import {bulletinTitle, openBulletin} from '../../TabbarPages/info/utils/bulletinDisplay';
import {loadBulletins} from '../../TabbarPages/info/utils/umBulletins';

const hoursPattern = /營業時間|暫停營業|暫停服務|暫停開放|business hours|opening hours|temporar(?:ily|y) clos|suspension of (?:service|operation)/i;
const outletsPattern = /校園商舖|校園商鋪|校內商舖|campus (shops|outlets)|UM shops/i;

function matchesNotice(item, place) {
    const subject = [item.titleZh, item.titleEn].join(' ').toLowerCase();
    if (!hoursPattern.test(subject)) return false;
    if (outletsPattern.test(subject)) return true;
    return [place.name, place.nameEn].some(name => name && name.length > 1 && subject.includes(name.toLowerCase()));
}

// 公告可能已過期或只適用於個別日子，保留日期及原文，勿據標題覆寫營業時間。
export default function OutletNotice({place, active, navigation}) {
    const [notice, setNotice] = useState(null);
    const {t, i18n} = useTranslation('features');
    const {theme} = useTheme();
    useEffect(() => {
        if (!active) return;
        let current = true;
        loadBulletins().then(items => {
            if (current) setNotice(items.find(item => matchesNotice(item, place)) || null);
        }).catch(() => {
            if (current) setNotice(null);
        });
        return () => { current = false; };
    }, [active, place]);
    if (!notice) return null;
    return (
        <ScalePressable accessibilityRole="button" onPress={() => openBulletin(navigation, notice, 'campus_map')}>
            <View style={[styles.row, {backgroundColor: theme.tonal.primary15}]}>
                <Text style={[styles.date, {color: theme.accentForeground}]}>
                    {t('營業公告')} · {notice.date}
                </Text>
                <Text style={[styles.title, {color: theme.black.main}]} numberOfLines={2}>
                    {bulletinTitle(notice, i18n.resolvedLanguage)}
                </Text>
            </View>
        </ScalePressable>
    );
}

const styles = StyleSheet.create({
    row: {marginVertical: scale(6), padding: scale(10), borderRadius: scale(12)},
    date: {...uiStyle.defaultText, fontSize: scale(11), fontWeight: '600'},
    title: {...uiStyle.defaultText, marginTop: scale(4), fontSize: scale(13)},
});
