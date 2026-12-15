import React from 'react';
import {StyleSheet, View} from 'react-native';

import {useTranslation} from 'react-i18next';
import Ionicons from '@react-native-vector-icons/ionicons';
import {scale, verticalScale} from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {trigger} from '../../../../utils/trigger';
import {myCardStyles} from './myCardStyles';

const SupportUsSection = ({onPress, outlined = false, style}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('common');

    return (
        <ScalePressable
            accessibilityRole="button"
            accessibilityLabel={t('支持我們')}
            accessibilityHint={t('選擇你方便的支持方式')}
            style={[
                styles.card,
                {backgroundColor: theme.white},
                theme.viewShadow,
                outlined && {
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: theme.featuresScreen.divider,
                },
                style,
            ]}
            onPress={() => {
                trigger();
                onPress?.();
            }}>
            <View style={myCardStyles.iconColumn}>
                <PhosphorFeatureIcon
                    name="hand-heart"
                    size={scale(22)}
                    color={theme.featureIconTones.pink.foreground}
                />
            </View>
            <View style={styles.content}>
                <Text
                    style={[styles.title, {color: theme.black.main}]}>
                    {t('支持我們')}
                </Text>
                <Text
                    style={[styles.description, {color: theme.black.third}]}>
                    {t('你的支持將用於伺服器與服務維運')}
                </Text>
            </View>
            <View style={myCardStyles.iconColumn}>
                <Ionicons
                    name="chevron-forward"
                    size={scale(17)}
                    color={theme.black.third}
                    accessible={false}
                />
            </View>
        </ScalePressable>
    );
};

const styles = StyleSheet.create({
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: verticalScale(60),
        borderRadius: scale(16),
        borderCurve: 'continuous',
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(12),
    },
    content: {
        flex: 1,
        minWidth: 0,
    },
    title: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        fontWeight: '650',
    },
    description: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        lineHeight: verticalScale(15),
        marginTop: verticalScale(2),
    },
});

export default SupportUsSection;
