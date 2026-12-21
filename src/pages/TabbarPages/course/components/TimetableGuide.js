import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { scale, verticalScale } from 'react-native-size-matters';
import { ArrowsClockwise } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { ChatCircle } from 'phosphor-react-native/src/icons/ChatCircle';
import { MapPin } from 'phosphor-react-native/src/icons/MapPin';

import Text from '../../../../components/AppText';
import { ScrollView } from '../../../../components/ControlledActionSheet';
import { AnimatedCalendarDots } from '../../../../components/AnimatedServiceIcons';
import SheetActionButton from '../../../../components/SheetActionButton';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { PROGRAMME_LEVELS } from '../../../../utils/courseProgramme';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';

const GuideSection = ({ icon: Icon, title, children }) => {
    const { theme } = useTheme();
    return (
        <View style={styles.section}>
            <Icon size={scale(20)} color={theme.themeColor} weight="duotone" />
            <View style={styles.copy}>
                <Text style={[styles.heading, { color: theme.black.main }]}>
                    {title}
                </Text>
                <Text style={[styles.body, { color: theme.black.second }]}>
                    {children}
                </Text>
            </View>
        </View>
    );
};

export default function TimetableGuide({ programmeLevel, onLayout, onContinue }) {
    const { theme } = useTheme();
    const { t } = useTranslation('timetable');
    const { height } = useWindowSizeClass();
    const isPostgraduate = programmeLevel === PROGRAMME_LEVELS.postgraduate;

    return (
        <View style={styles.content} onLayout={onLayout}>
            <ScrollView style={{ maxHeight: height * 0.65 }} bounces={false}>
                <View style={[styles.calendar, { backgroundColor: theme.tonal.primary15 }]}>
                    <AnimatedCalendarDots size={scale(32)} color={theme.themeColor} />
                </View>
                <Text accessibilityRole="header" style={[styles.title, { color: theme.black.main }]}>
                    {t('模擬課表說明')}
                </Text>
                <View style={[styles.card, { backgroundColor: theme.white }]}>
                    <GuideSection icon={MapPin} title={t('上課前，先確認課室')}>
                        {t('選課和開學初期常會換課室，出門前記得查看 ISW 的 Timetable 和校方電郵。加退選或轉班後，請重新複製並導入課表。')}
                    </GuideSection>
                    <GuideSection icon={ArrowsClockwise} title={t('課表怎樣更新？')}>
                        {isPostgraduate
                            ? t('模擬課表使用澳大 Open Data 的時間和課室。ARK 會在本機比對你導入的課節，有出入時會在課表上方提醒你。')
                            : t('ARK 每天自動檢查澳大 SharePoint 的選課 Excel，校方更新後才會同步。ARK 會在本機比對你導入的課節，有出入時會在課表上方提醒你。')}
                    </GuideSection>
                    <GuideSection icon={ChatCircle} title={t('課表資料有出入？')}>
                        {isPostgraduate
                            ? t('可以聯絡 ARK 幫忙排查，或手動檢查更新，再對照 Timetable。若校方資料有誤，請聯絡開課單位更正。')
                            : t('可以聯絡 ARK 幫忙排查，或在「⋯」選單手動檢查更新，再對照 SharePoint 的選課 Excel。若 Excel 有誤，請聯絡開課單位更正。')}
                    </GuideSection>
                </View>
            </ScrollView>
            <SheetActionButton
                style={{ marginTop: verticalScale(10) }}
                label={t('知道了')}
                checked
                onPress={onContinue}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    content: {
        paddingHorizontal: scale(14),
        paddingTop: verticalScale(6),
        paddingBottom: verticalScale(14),
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: scale(18),
        fontWeight: '700',
        textAlign: 'center',
        marginBottom: verticalScale(12),
    },
    card: {
        borderRadius: scale(14),
        padding: scale(14),
        rowGap: verticalScale(16),
    },
    section: {
        flexDirection: 'row',
        columnGap: scale(10),
    },
    copy: {
        flex: 1,
    },
    heading: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        fontWeight: '600',
    },
    body: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        lineHeight: scale(19),
        marginTop: verticalScale(4),
    },
    calendar: {
        alignSelf: 'center',
        width: scale(54),
        height: scale(54),
        borderRadius: scale(27),
        marginBottom: verticalScale(8),
        justifyContent: 'center',
        alignItems: 'center',
    },
});
