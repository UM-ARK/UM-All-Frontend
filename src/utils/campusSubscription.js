import { AppState, Platform } from 'react-native';
import { useEffect } from 'react';
import axios from 'axios';
import { CAMPUS_SANDBOX, SANDBOX_BASE } from './pathMap';
import { getSchedulingDeviceId, loadSchedulingSession } from './scheduling/schedulingAuthStorage';
import { requestSchedulingWithAuth } from './scheduling/schedulingApi';

export const campusAvailable = Platform.OS !== 'web' &&
    process.env.EXPO_PUBLIC_CAMPUS_FEED_ENABLED === '1' &&
    process.env.EXPO_PUBLIC_FEED_ENV !== 'local';

let subscribed = false;

export async function campusRequest(action, data = {}) {
    if (CAMPUS_SANDBOX) {
        const response = await axios.post(SANDBOX_BASE + '/sandbox/campus/', {
            action, ...data, user: 1,
        }, { timeout: 5000, withCredentials: false });
        return response.data;
    }
    const installationId = await getSchedulingDeviceId();
    const result = await requestSchedulingWithAuth({
        method: 'post',
        url: '/push/campus',
        data: { installationId, action, ...data },
    });
    subscribed = result.sources.length > 0;
    return result;
}

export function useCampusPresence(status, user) {
    useEffect(() => {
        subscribed = false;
        if (!CAMPUS_SANDBOX && (!campusAvailable || status !== 'signedIn')) {
            return undefined;
        }
        let disposed = false;
        const update = async () => {
            if (AppState.currentState !== 'active' || (!CAMPUS_SANDBOX && !(await loadSchedulingSession())) || disposed) {
                return;
            }
            await campusRequest('active');
        };
        const refresh = () => update().catch(() => {});
        let timer = null;
        const syncPresence = state => {
            if (state !== 'active') {
                clearInterval(timer);
                timer = null;
            } else if (timer === null) {
                refresh();
                timer = setInterval(refresh, 5 * 60 * 1000);
            }
        };
        const listener = AppState.addEventListener('change', syncPresence);
        syncPresence(AppState.currentState);
        return () => {
            disposed = true;
            subscribed = false;
            listener.remove();
            clearInterval(timer);
        };
    }, [status, user]);
}

export function recordCampusRead(kind, id) {
    if ((CAMPUS_SANDBOX || (campusAvailable && subscribed)) && id) {
        campusRequest('read', { kind, id: String(id) }).catch(() => {});
    }
}
