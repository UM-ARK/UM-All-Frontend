import {useCallback, useRef, useState} from 'react';
import {Alert} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';

import {getLocalStorage, setLocalStorage} from '../../../utils/storageKits';

const KEY = 'campusMapFavoriteIds';
const EMPTY = [];

export default function useMapFavorites() {
    const {t} = useTranslation('features');
    const [ids, setIds] = useState(null);
    const [saving, setSaving] = useState(false);
    const writing = useRef(false);
    useFocusEffect(useCallback(() => {
        let active = true;
        if (!writing.current) {
            getLocalStorage(KEY).then(value => {
                if (!active || writing.current) return;
                if (value !== undefined && !Array.isArray(value)) {
                    setIds(null);
                    Alert.alert(t('未能讀取收藏地點'));
                    return;
                }
                setIds(value || EMPTY);
            });
        }
        return () => { active = false; };
    }, [t]));

    const toggle = async id => {
        if (!ids || writing.current) return;
        writing.current = true;
        setSaving(true);
        const next = ids.includes(id) ? ids.filter(value => value !== id) : [id, ...ids];
        const result = await setLocalStorage(KEY, next);
        if (result === 'ok') setIds(next);
        else Alert.alert(t('未能儲存收藏地點，請再試一次。'));
        writing.current = false;
        setSaving(false);
    };
    return {favorites: ids || EMPTY, canSave: !!ids && !saving, toggle};
}
