import { Platform } from 'react-native';
import axios from 'axios';
import { UM_BUS_LIVE } from '../../utils/pathMap';
import { fetchUMPublicData } from '../../utils/umPublicData';
import { loadDepartmentSnapshot } from '../TabbarPages/info/utils/departmentDirectory';

// 按下至頁面接手之間只保留一次請求。滑走或長按未進頁時，短暫等候後放棄預取。
const PREFETCH_WINDOW_MS = 1500;

function createServiceRequest(load) {
    let pending;
    const start = () => {
        const controller = new AbortController();
        return { controller, promise: load(controller.signal) };
    };
    const discard = request => {
        if (pending !== request) return;
        pending = undefined;
        clearTimeout(request.timer);
        request.controller.abort();
    };
    const preload = () => {
        if (pending && Date.now() < pending.expiresAt) return;
        if (pending) discard(pending);
        const request = start();
        pending = request;
        request.expiresAt = Date.now() + PREFETCH_WINDOW_MS;
        request.timer = setTimeout(() => discard(request), PREFETCH_WINDOW_MS);
        // 未進頁就失敗的預取不提示，正式開啟時重新請求。
        request.promise.catch(() => discard(request));
    };
    const take = () => {
        if (pending && Date.now() >= pending.expiresAt) discard(pending);
        if (!pending) return start();
        const request = pending;
        pending = undefined;
        clearTimeout(request.timer);
        return request;
    };
    return { preload, take };
}

export const busLiveRequest = createServiceRequest(signal => axios.get(UM_BUS_LIVE, {
    signal,
    timeout: 8000,
    // 避免 Android OkHttp 的 HTTP 磁碟快取回傳過時的校巴快照。
    headers: { 'Cache-Control': 'no-cache' },
}));

export const carParkRequest = createServiceRequest(signal => fetchUMPublicData('car-park', signal));

// 服務頁與搜尋共用名錄，離開頁面只放棄本次顯示。
export const umOrgRequest = createServiceRequest(loadDepartmentSnapshot);

export function getServicePressIn(item) {
    if (Platform.OS === 'web' || item.needLogin) return undefined;
    switch (item.go_where) {
        case 'Bus': return busLiveRequest.preload;
        case 'CarPark': return carParkRequest.preload;
        case 'UMOrg': return umOrgRequest.preload;
    }
}
