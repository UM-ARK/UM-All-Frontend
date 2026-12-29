import React, {useCallback, useLayoutEffect} from 'react';
import {Alert, StyleSheet, View} from 'react-native';
import {Globe} from 'phosphor-react-native/src/icons/Globe';
import {Info} from 'phosphor-react-native/src/icons/Info';
import {useTranslation} from 'react-i18next';
import {scale} from 'react-native-size-matters';

import ScalePressable from '../../../components/ScalePressable';
import {useTheme} from '../../../components/ThemeContext';
import {openLink} from '../../../utils/browser';
import {logToFirebase} from '../../../utils/firebaseAnalytics';
import {isLiquidGlassSupported} from '../../../utils/glassEffect';
import {UM_MAP} from '../../../utils/pathMap';

export function openMapWeb(url, funcName = 'campus_map_attribution') {
    logToFirebase('funcUse', {funcName, source: 'campus_map'});
    openLink({URL: url, mode: 'fullScreen'});
}

export const openOfficialMap = () => openMapWeb(UM_MAP, 'campus_map_official');

export function useMapHeader(navigation) {
    const {t} = useTranslation('features');
    const {theme} = useTheme();
    const color = theme.black.main;
    const about = useCallback(() => {
        Alert.alert(t('關於校園地圖'), [
            t('定位只用於顯示位置及在裝置上計算路線。地圖圖磚會按瀏覽範圍從網絡載入。'),
            t('步行時間只供參考。入口、樓梯及營業時間資料可能不完整，請留意現場指示及校方公告。'),
            '© OpenStreetMap contributors · ODbL · OpenFreeMap · OpenMapTiles',
        ].join('\n\n'), [
            {text: t('關閉'), style: 'cancel'},
            {text: t('地圖資料授權'), onPress: () => openMapWeb('https://www.openstreetmap.org/copyright')},
            {text: t('澳大官方地圖'), onPress: openOfficialMap},
        ]);
    }, [t]);

    useLayoutEffect(() => {
        navigation.setOptions({
            headerRight: isLiquidGlassSupported ? undefined : () => (
                <View style={styles.row}>
                    <ScalePressable accessibilityRole="button" accessibilityLabel={t('澳大官方地圖')}
                        onPress={openOfficialMap} style={styles.button}>
                        <Globe color={color} size={scale(21)} />
                    </ScalePressable>
                    <ScalePressable accessibilityRole="button" accessibilityLabel={t('關於校園地圖')}
                        onPress={about} style={styles.button}>
                        <Info color={color} size={scale(21)} />
                    </ScalePressable>
                </View>
            ),
            unstable_headerRightItems: !isLiquidGlassSupported ? undefined : () => [
                {
                    type: 'button', label: t('關於校園地圖'), accessibilityLabel: t('關於校園地圖'),
                    icon: {type: 'sfSymbol', name: 'info.circle'}, tintColor: color, onPress: about,
                },
                {
                    type: 'button', label: t('澳大官方地圖'), accessibilityLabel: t('澳大官方地圖'),
                    icon: {type: 'sfSymbol', name: 'globe'}, tintColor: color, onPress: openOfficialMap,
                },
            ],
        });
    }, [about, color, navigation, t]);
}

const styles = StyleSheet.create({
    row: {flexDirection: 'row', alignItems: 'center'},
    button: {width: scale(36), height: scale(38), alignItems: 'center', justifyContent: 'center'},
});
