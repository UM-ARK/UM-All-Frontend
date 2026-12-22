import {useCallback, useRef} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';
import Toast from 'react-native-simple-toast';
import {useHarborSession} from './HarborSessionContext';

export default function useHarborPushRead(push, loaded) {
    const {markOpenedPushRead, status} = useHarborSession();
    const {t} = useTranslation('my');
    const opened = useRef(null);
    useFocusEffect(useCallback(() => {
        if (!push || !loaded || status !== 'signedIn' || opened.current === push) {
            return;
        }
        opened.current = push;
        markOpenedPushRead(push).catch(() => {
            opened.current = null;
            Toast.show(t('通知已讀狀態更新失敗，請稍後再試。'));
        });
    }, [loaded, markOpenedPushRead, push, status, t]));
}
