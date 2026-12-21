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
const REVIEW_KEY = (ARK_HARBOR_LOCAL ? 'policy_review_local' : 'policy_review') +
    (HARBOR_POLICIES_URI ? '_account' : '_public');

function reviewVersions(documents) {
    const versions = ['terms', 'privacy', 'community'].map(kind =>
        documents.find(doc => doc.kind === kind && doc.action !== 'notice')?.version);
    return versions.every(Boolean) ? versions.join('|') : null;
}

function matchingChoices(snapshot, choices) {
    return snapshot.documents.filter(doc => snapshot.pendingIds.includes(doc.id) &&
        choices.some(choice => choice.id === doc.id && choice.kind === doc.kind &&
            choice.version === doc.version && choice.action === doc.action));
}

// 憑證只在會話提供者內使用。切換身份或語言時，取消舊請求並丟棄舊畫面。
export default function useHarborPolicies(status, generation, credentialsRef, generationRef, loginChoicesRef) {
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

    const canSkipLoginReview = useCallback(async () => {
        const versions = await getLocalStorage(REVIEW_KEY);
        if (typeof versions !== 'string' || !versions) return false;
        if (enabled) return true;
        // 只有公開閱讀服務時，版本變更仍須在登入前提示。
        try {
            const current = await fetchPolicies(null, language);
            return reviewVersions(current.documents) === versions;
        } catch {
            return false;
        }
    }, [enabled, language]);

    const saveChoices = useCallback(async (credentials, documents, controller, decline = false) => {
        for (const doc of documents) {
            if (controller.signal.aborted || generationRef.current !== generation) return;
            const action = decline ? 'declined' : doc.action === 'accept' ? 'accepted' : 'acknowledged';
            const key = doc.id + ':' + action;
            const requestId = eventIds.current.get(key) ?? randomUUID();
            eventIds.current.set(key, requestId);
            await submitPolicy(credentials, doc.id, action, requestId, controller.signal);
            eventIds.current.delete(key);
        }
    }, [generation, generationRef]);

    const refresh = useCallback(async (manual = false, afterSubmit = false) => {
        if (generationRef.current !== generation || request.current?.submitting) {
            return;
        }
        if (!enabled) {
            if (manual) setState({scope, visible: true});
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
        let savingLoginChoices = false;
        try {
            let next = await fetchPolicies(credentials, language, controller.signal);
            if (!valid()) return;
            const login = loginChoicesRef.current;
            if (signedIn && login?.generation === generation) {
                loginChoicesRef.current = null;
                // 只提交登入前勾選、目前仍生效且本人尚未確認的原文版本。
                const selected = matchingChoices(next, login.choices);
                if (selected.length) {
                    savingLoginChoices = true;
                    controller.submitting = true;
                    try {
                        await saveChoices(credentials, selected, controller);
                    } catch (error) {
                        if (!valid()) return;
                        Alert.alert(error.response?.status === 409 ? t('協議狀態有變，請重新查看。') :
                            t('未能保存選擇，請重試。'));
                    }
                    if (!valid()) return;
                    next = await fetchPolicies(credentials, language, controller.signal);
                    if (!valid()) return;
                }
            }
            if (signedIn && !next.pendingIds.length) {
                const versions = reviewVersions(next.documents);
                if (versions) void setLocalStorageSilently(REVIEW_KEY, versions);
            }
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
            // 未能核實本次登入的待確認版本時，重試只重新查詢，不在背景補交。
            if (loginChoicesRef.current?.generation === generation) loginChoicesRef.current = null;
            // 舊後端沒有這組路由時沿用原有登入，不將斷線或已知待確認當作已完成。
            const unsupported = !savingLoginChoices && !afterSubmit && error.response?.status === 404;
            setState(previous => ({
                ...previous, loading: false, failed: true,
                visible: previous.visible || (signedIn && !unsupported && !previous.snapshot),
                snapshot: previous.snapshot ?? (unsupported ? EMPTY : null),
            }));
            if (manual || afterSubmit || savingLoginChoices) {
                Alert.alert(t('未能載入協議，請稍後再試。'));
            }
        } finally {
            if (request.current === controller) request.current = null;
        }
    }, [credentialsRef, enabled, generation, generationRef, language, loginChoicesRef, saveChoices, scope, signedIn, t]);

    useEffect(() => {
        if (!enabled) {
            if (signedIn && loginChoicesRef.current?.generation === generation) {
                const versions = reviewVersions(loginChoicesRef.current.choices);
                loginChoicesRef.current = null;
                if (versions) void setLocalStorageSilently(REVIEW_KEY, versions);
            }
            return;
        }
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
    }, [enabled, generation, loginChoicesRef, refresh, signedIn]);

    const submit = useCallback(async (choices, logout) => {
        const credentials = credentialsRef.current;
        if (request.current || !signedIn || !credentials || generationRef.current !== generation ||
            !snapshot || !choices.length) return;
        const selected = matchingChoices(snapshot, choices);
        if (selected.length !== choices.length) return;
        const controller = new AbortController();
        controller.submitting = true;
        request.current = controller;
        const valid = () => !controller.signal.aborted && generationRef.current === generation;
        setState(previous => ({...previous, busy: true}));
        try {
            await saveChoices(credentials, selected, controller, !!logout);
            if (!valid()) return;
            trigger('success');
        } catch (error) {
            if (!valid()) return;
            trigger('error');
            Alert.alert(error.response?.status === 409 ? t('協議狀態有變，請重新查看。') :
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
                        // 多份文件可能只成功保存一部分，失敗後亦須按本人紀錄更新。
                        if (!logout) void refresh(false, true);
                    }
                }
            }
        }
    }, [credentialsRef, generation, generationRef, refresh, saveChoices, signedIn, snapshot, t]);

    const open = useCallback(() => refresh(true), [refresh]);
    const close = useCallback(() => {
        if (signedIn && current.notice) void setLocalStorageSilently(NOTICE_KEY, current.notice);
        setState(previous => ({...previous, visible: false}));
    }, [signedIn, current.notice]);
    return useMemo(() => ({
        enabled, blocked, ...(state.scope === scope ? state : {}), open, close, submit, canSkipLoginReview,
    }), [enabled, blocked, state, scope, open, close, submit, canSkipLoginReview]);
}
