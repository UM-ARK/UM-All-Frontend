import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Alert, AppState} from 'react-native';
import {randomUUID} from 'expo-crypto';
import {useTranslation} from 'react-i18next';

import {fetchPolicies, submitPolicy} from '../utils/harbor/harborPolicies';
import {ARK_HARBOR_LOCAL, HARBOR_POLICIES_URI} from '../utils/pathMap';
import {getLocalStorage, setLocalStorageSilently} from '../utils/storageKits';
import {trigger} from '../utils/trigger';

const EMPTY = {documents: [], pendingIds: [], records: []};
const NOTICE_KEY = ARK_HARBOR_LOCAL ? 'policy_notice_local' : 'policy_notice';

// 憑證只在會話提供者內使用。切換身份或語言時，取消舊請求並丟棄舊畫面。
export default function useHarborPolicies(status, generation, credentialsRef, generationRef) {
    const {i18n, t} = useTranslation('common');
    const language = i18n.language === 'en' ? 'en-US' : 'zh-HK';
    const signedIn = status === 'signedIn';
    const enabled = Boolean(HARBOR_POLICIES_URI);
    const scope = useMemo(() => ({generation, language, signedIn}), [generation, language, signedIn]);
    const [state, setState] = useState({});
    const current = state.scope === scope ? state : {};
    const request = useRef(null);
    const eventIds = useRef(new Map());
    const snapshot = current.snapshot;
    const blocked = enabled && signedIn && (!snapshot || snapshot.pendingIds.length > 0);

    const refresh = useCallback(async (manual = false, afterSubmit = false) => {
        if (!enabled || generationRef.current !== generation || request.current?.submitting) {
            return;
        }
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        const credentials = signedIn ? credentialsRef.current : null;
        if (signedIn && !credentials) return;
        const valid = () => !controller.signal.aborted && generationRef.current === generation;
        setState(previous => ({
            ...(previous.scope === scope ? previous : {}),
            scope, loading: true, busy: false, failed: false,
            visible: manual || (previous.scope === scope && previous.visible),
        }));
        try {
            const next = await fetchPolicies(credentials, language, controller.signal);
            // 一般通知只在此裝置提醒，不能作為接受紀錄，也不影響登入。
            const notice = next.documents.filter(doc => doc.action === 'notice').map(doc => doc.id).sort().join(',');
            const showNotice = signedIn && !!notice && notice !== await getLocalStorage(NOTICE_KEY);
            if (!valid()) return;
            setState(previous => ({
                scope, snapshot: next, notice,
                visible: afterSubmit ? !!next.pendingIds.length :
                    previous.visible || showNotice || (!!next.pendingIds.length &&
                        next.pendingIds.some(id => !previous.snapshot?.pendingIds.includes(id))),
            }));
        } catch (error) {
            if (!valid()) return;
            // 舊後端沒有這組路由時沿用原有登入，不將斷線或已知待確認當作已完成。
            const unsupported = error.response?.status === 404;
            setState(previous => ({
                ...previous, loading: false, failed: true,
                snapshot: previous.snapshot ?? (unsupported ? EMPTY : null),
            }));
            if (manual || afterSubmit) {
                Alert.alert(t('未能載入協議，請稍後再試。'));
            }
        } finally {
            if (request.current === controller) request.current = null;
        }
    }, [credentialsRef, enabled, generation, generationRef, language, scope, signedIn, t]);

    useEffect(() => {
        if (!enabled) return;
        eventIds.current.clear();
        if (signedIn) void refresh();
        const subscription = AppState.addEventListener('change', next => {
            if (signedIn && next === 'active' && !request.current) void refresh();
        });
        return () => {
            subscription.remove();
            request.current?.abort();
            request.current = null;
        };
    }, [enabled, refresh, signedIn]);

    const submit = useCallback(async (documentId, action, logout) => {
        const credentials = credentialsRef.current;
        if (request.current || !signedIn || !credentials || generationRef.current !== generation ||
            !snapshot?.pendingIds.includes(documentId)) return;
        const controller = new AbortController();
        controller.submitting = true;
        request.current = controller;
        const valid = () => !controller.signal.aborted && generationRef.current === generation;
        const key = documentId + ':' + action;
        const requestId = eventIds.current.get(key) ?? randomUUID();
        eventIds.current.set(key, requestId);
        setState(previous => ({...previous, busy: true}));
        let reload = false;
        try {
            await submitPolicy(credentials, documentId, action, requestId, controller.signal);
            if (!valid()) return;
            eventIds.current.delete(key);
            trigger('success');
            reload = true;
        } catch (error) {
            if (!valid()) return;
            reload = error.response?.status === 409;
            trigger('error');
            Alert.alert(reload ? t('協議狀態有變，請重新查看。') :
                logout ? t('未能保存拒絕紀錄，仍會登出 Harbor。') : t('未能保存選擇，請重試。'));
        } finally {
            if (valid()) {
                if (logout) {
                    try {
                        await logout();
                    } catch {
                        Alert.alert(t('未能完成登出，請重試。'));
                    }
                }
                if (request.current === controller) {
                    request.current = null;
                    if (valid()) {
                        setState(previous => ({...previous, busy: false}));
                        if (reload && !logout) void refresh(false, true);
                    }
                }
            }
        }
    }, [credentialsRef, generation, generationRef, refresh, signedIn, snapshot, t]);

    const open = useCallback(() => refresh(true), [refresh]);
    const close = useCallback(() => {
        if (signedIn && current.notice) void setLocalStorageSilently(NOTICE_KEY, current.notice);
        setState(previous => ({...previous, visible: false}));
    }, [signedIn, current.notice]);
    return useMemo(() => ({
        enabled, blocked, ...(state.scope === scope ? state : {}), open, close, submit,
    }), [enabled, blocked, state, scope, open, close, submit]);
}
