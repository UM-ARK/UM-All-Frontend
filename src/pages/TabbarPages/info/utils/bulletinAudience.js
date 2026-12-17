import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getLocalStorage, setLocalStorageSilently } from '../../../../utils/storageKits';
import { CAMPUS_SANDBOX } from '../../../../utils/pathMap';

// 舊鍵記錄的是上次切換的分頁，不能視作長期偏好。
const key = CAMPUS_SANDBOX ? 'ARK_SANDBOX_BULLETIN_PREFERENCE_V1' : 'ARK_BULLETIN_PREFERENCE_V1';
const listeners = new Set();
let state = { audience: null, saving: false };
let loading;

function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function publish(audience, saving = false) {
    state = { audience, saving };
    listeners.forEach(listener => listener());
}

export function readAudience() {
    if (!loading) {
        loading = getLocalStorage(key).then(value => {
            publish(['student', 'staff', 'none'].includes(value) ? value : 'all');
        });
    }
    return loading.then(() => state.audience);
}

const snapshot = () => state;

export function useBulletinAudience() {
    const { t } = useTranslation('common');
    const { audience, saving } = useSyncExternalStore(subscribe, snapshot, snapshot);
    useEffect(() => {void readAudience();}, []);
    const select = async value => {
        if (state.saving || !state.audience || value === state.audience) {return;}
        publish(state.audience, true);
        const result = await setLocalStorageSilently(key, value);
        if (result === 'ok') {
            publish(value);
        } else {
            publish(state.audience);
            Alert.alert(t('未能儲存公告偏好，請稍後再試。'));
        }
    };
    return [audience, select, saving];
}

// 只在本次瀏覽校園頁時覆蓋預設篩選，離開後回復設定。
export function usePageBulletinAudience(active) {
    const [preference] = useBulletinAudience();
    const [temporary, setTemporary] = useState(null);
    useEffect(() => {
        if (!active) {setTemporary(null);}
    }, [active]);
    return [temporary ?? preference ?? 'none', setTemporary];
}
