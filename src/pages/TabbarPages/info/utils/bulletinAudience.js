import { useEffect, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getLocalStorage, setLocalStorageSilently } from '../../../../utils/storageKits';

const key = 'ARK_BULLETIN_AUDIENCE_V1';
const listeners = new Set();
let current = null;
let loading;
let saving = false;

function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function publish(value) {
    current = value;
    listeners.forEach(listener => listener());
}

export function readAudience() {
    if (!loading) {
        loading = getLocalStorage(key).then(value => {
            publish(['student', 'staff'].includes(value) ? value : 'all');
        });
    }
    return loading.then(() => current);
}

const snapshot = () => current;

export function useBulletinAudience() {
    const { t } = useTranslation('common');
    const audience = useSyncExternalStore(subscribe, snapshot, snapshot);
    useEffect(() => {void readAudience();}, []);
    const select = async value => {
        if (saving || !current || value === current) {return;}
        saving = true;
        const result = await setLocalStorageSilently(key, value);
        saving = false;
        if (result === 'ok') {
            publish(value);
        } else {
            Alert.alert(t('未能儲存公告偏好，請稍後再試。'));
        }
    };
    return [audience, select];
}
