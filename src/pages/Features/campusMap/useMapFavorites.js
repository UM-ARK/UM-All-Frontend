import {useCallback, useMemo, useRef, useState} from 'react';
import {Alert} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';

import {getLocalStorage, setLocalStorage} from '../../../utils/storageKits';

const KEY = 'campusMapFavoriteIds';
const EMPTY = [];

export default function useMapFavorites(resolveId) {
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

    // 讀取時套用對照，保留原 ID，回退版本時仍可開啟原地點。
    const favorites = useMemo(() => ids ? [...new Set(ids.map(resolveId))] : EMPTY, [ids, resolveId]);
    const toggle = async id => {
        if (!ids || writing.current) return;
        writing.current = true;
        setSaving(true);
        const next = favorites.includes(id) ? ids.filter(value => resolveId(value) !== id) : [id, ...ids];
        const result = await setLocalStorage(KEY, next);
        if (result === 'ok') setIds(next);
        else Alert.alert(t('未能儲存收藏地點，請再試一次。'));
        writing.current = false;
        setSaving(false);
    };
    return {favorites, canSave: !!ids && !saving, toggle};
}
