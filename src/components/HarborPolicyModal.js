import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Alert, Modal, Platform, ScrollView, StyleSheet, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {useTranslation} from 'react-i18next';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {scale} from 'react-native-size-matters';

import {useAppUpdate} from '../contexts/AppUpdateContext';
import {useHarborSession} from '../contexts/HarborSessionContext';
import {useAppReducedMotion} from '../contexts/ReducedMotionContext';
import {fetchPolicies, fetchPolicyDocument} from '../utils/harbor/harborPolicies';
import {HARBOR_POLICY_LINKS, HARBOR_POLICIES_URI} from '../utils/pathMap';
import {openLink} from '../utils/browser';
import {logToFirebase} from '../utils/firebaseAnalytics';
import {useWindowSizeClass} from '../utils/windowSizeClass';
import PhosphorFeatureIcon from '../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import Text from './AppText';
import PageState, {PageLoadError} from './PageState';
import ScalePressable from './ScalePressable';
import SheetActionButton from './SheetActionButton';
import {uiStyle, useTheme} from './ThemeContext';

const actions = {
    accepted: '已接受',
    acknowledged: '已閱悉',
    declined: '已拒絕',
    withdrawn: '已撤回',
};

function PolicyCheckbox({checked, label, disabled, onPress, children}) {
    const {theme} = useTheme();
    return (
        <ScalePressable accessibilityRole="checkbox" accessibilityLabel={label}
            accessibilityState={{checked, disabled: !!disabled}} disabled={disabled}
            onPress={onPress} style={styles.checkbox}>
            {checked ? (
                <PhosphorFeatureIcon accessible={false} weight="fill" size={scale(24)}
                    name="check-square" color={theme.themeColor} />
            ) : (
                <View style={[styles.pending, {borderColor: theme.black.third}]} />
            )}
            {children}
        </ScalePressable>
    );
}

function PolicyReader({snapshot, loading, failed, failureMessage, busy, blocked, close, retry, submit, logout, onContinue, publicOnly}) {
    const {t} = useTranslation('common');
    const {theme} = useTheme();
    const insets = useSafeAreaInsets();
    const reducedMotion = useAppReducedMotion();
    const {isExpanded} = useWindowSizeClass();
    const [selected, setSelected] = useState(null);
    const [checkedIds, setCheckedIds] = useState([]);
    const [retrieving, setRetrieving] = useState(false);
    const [dismissing, setDismissing] = useState(false);
    const historyRequest = useRef(null);
    const documents = snapshot?.documents ?? [];
    const pendingIds = onContinue ? documents.filter(item => item.action !== 'notice').map(item => item.id) :
        snapshot?.pendingIds ?? [];
    const pending = !!pendingIds.length;
    const requiredDocs = documents.filter(item => pendingIds.includes(item.id));
    const allChecked = pending && pendingIds.every(id => checkedIds.includes(id));
    const toggle = id => setCheckedIds(previous => previous.includes(id)
        ? previous.filter(value => value !== id) : [...previous, id]);
    const privacyOnly = pending && requiredDocs.every(item => item.action === 'acknowledge');
    const hasUpdate = requiredDocs.some(item => snapshot.records?.some(entry =>
        entry.kind === item.kind && entry.version !== item.version));
    const doc = selected?.document;
    const canSubmit = doc && !selected.history && pendingIds.includes(doc.id);
    const rows = [
        ...documents.map(document => ({document, id: document.id})),
        ...(snapshot?.records ?? []).map((record, index) => ({
            record, id: record.documentId + ':' + index, first: !index,
        })),
    ];
    const title = onContinue ? t('my:登入 Harbor') : publicOnly ? t('條款與政策') :
        pending ? t(hasUpdate ? '條款與政策有更新' : '確認條款與政策') : t('協議及確認紀錄');
    const loginNote = !HARBOR_POLICIES_URI ? t('請先閱讀以下文件。此處的勾選不會寫入帳號確認紀錄。') :
        documents.some(item => item.linkOnly) ? t('網頁連結只供閱讀。登入後會再核對需要確認的版本。') :
            t('請先閱讀以下文件。登入成功後才會以你的 Harbor 帳號保存選擇。');
    const publicNote = HARBOR_POLICIES_URI ? t('登入 Harbor 後，這裏會顯示你的確認紀錄。') :
        t('你可以在這裏閱讀文件。此版本尚未啟用帳號確認紀錄。');
    const selectAllLabel = requiredDocs.length === 3
        ? t('我已閱讀並同意服務條款及社群守則，並已閱悉私隱政策。')
        : t('全選待確認的文件');
    const inactive = loading || busy || retrieving || dismissing;
    const finishLogin = () => onContinue(requiredDocs.filter(item => !item.linkOnly)
        .map(({id, kind, version, action}) => ({id, kind, version, action})));
    const confirm = () => {
        if (inactive || !allChecked) return;
        if (!onContinue) {
            setCheckedIds([]);
            return submit(requiredDocs);
        }
        // iOS 須待全屏閱讀頁收起後，才可呈現系統登入視窗。
        if (Platform.OS === 'ios') setDismissing(true);
        else finishLogin();
    };
    const back = () => {
        if (busy || dismissing) return;
        if (doc) setSelected(null);
        else close();
    };
    useEffect(() => () => historyRequest.current?.abort(), []);
    useEffect(() => {
        if (doc && !selected.history && !documents.some(item => item.id === doc.id)) {
            setSelected(null);
        }
    }, [doc, documents, selected]);

    const read = async item => {
        if (item.document) {
            if (item.document.linkOnly) {
                const {kind, language} = item.document;
                logToFirebase('funcUse', {funcName: 'harbor_policy_' + kind, source: 'harbor_login'});
                return openLink(HARBOR_POLICY_LINKS[kind] + (language === 'en-US' ? '?language=en-US' : ''));
            }
            setSelected(item);
            return;
        }
        const controller = new AbortController();
        historyRequest.current?.abort();
        historyRequest.current = controller;
        setRetrieving(true);
        try {
            const document = await fetchPolicyDocument(item.record.documentId, controller.signal);
            if (!controller.signal.aborted) setSelected({document, history: true});
        } catch {
            if (!controller.signal.aborted) Alert.alert(t('未能載入協議，請稍後再試。'));
        } finally {
            if (!controller.signal.aborted) setRetrieving(false);
        }
    };

    const renderRow = ({item}) => {
        const {document, record} = item;
        const required = document && pendingIds.includes(document.id);
        const choice = document && snapshot.records?.find(entry =>
            entry.kind === document.kind && entry.version === document.version);
        const confirmed = !required && choice &&
            (choice.action === 'accepted' || choice.action === 'acknowledged');
        const updated = required && snapshot.records?.some(entry =>
            entry.kind === document.kind && entry.version !== document.version &&
            (entry.action === 'accepted' || entry.action === 'acknowledged'));
        const checked = required && checkedIds.includes(document.id);
        const status = confirmed ? t(actions[choice.action]) : null;
        const choiceLabel = required && t(document.action === 'accept' ? '我同意《{{title}}》' : '我已閱悉《{{title}}》',
            {title: document.title});
        return (
            <View>
                {item.first && (
                    <Text style={[styles.heading, {color: theme.black.main}]}>{t('確認紀錄')}</Text>
                )}
                <View style={[styles.row, {backgroundColor: required ? theme.tonal.primary08 : theme.white}]}>
                    {required && (
                        <PolicyCheckbox checked={checked} label={choiceLabel} disabled={inactive}
                            onPress={() => toggle(document.id)} />
                    )}
                    <ScalePressable
                        accessibilityRole="button"
                        accessibilityLabel={document ? [document.title, updated && t('有更新'), status, document.version,
                            confirmed && new Date(choice.at).toLocaleDateString(), t('查看全文')].filter(Boolean).join(', ') : undefined}
                        disabled={inactive}
                        onPress={() => read(item)}
                        style={styles.read}>
                        <View style={styles.line}>
                            <Text style={[styles.name, {color: theme.black.main}]}>{(document || record).title}</Text>
                            {updated && (
                                <View style={[styles.badge, {backgroundColor: theme.featureIconTones.orange.background}]}>
                                    <Text style={[styles.caption, {color: theme.featureIconTones.orange.foreground}]}>{t('有更新')}</Text>
                                </View>
                            )}
                            {confirmed ? (
                                <PhosphorFeatureIcon accessible={false} weight="fill" size={scale(20)}
                                    name="check-circle" color={theme.success} />
                            ) : record ? (
                                <Text style={[styles.caption, {color: theme.themeColor}]}>{t(actions[record.action])}</Text>
                            ) : (
                                <PhosphorFeatureIcon accessible={false} weight="regular" size={scale(16)}
                                    name={document.linkOnly ? 'arrow-square-up' : 'caret-right'} color={theme.black.third} />
                            )}
                        </View>
                        {!document?.linkOnly && (
                            <Text style={[styles.caption, {color: theme.black.third}]}>
                                {(document || record).version} · {(document || record).language}
                                {record ? ' · ' + new Date(record.at).toLocaleString() : ''}
                                {confirmed ? ' · ' + status + ' ' + new Date(choice.at).toLocaleDateString() : ''}
                            </Text>
                        )}
                        {updated && !!document.summary && (
                            <Text style={[styles.body, {color: theme.black.second}]}>{document.summary}</Text>
                        )}
                    </ScalePressable>
                </View>
            </View>
        );
    };

    const decline = () => Alert.alert(
        t('不同意並登出 Harbor？'),
        t('帳號和本機課表會保留，仍可使用校巴等公開功能。'),
        [
            {text: t('取消'), style: 'cancel'},
            {text: t('不同意並登出'), style: 'destructive', onPress: () => submit([doc], logout)},
        ],
    );
    const leave = () => Alert.alert(t('登出 Harbor？'), t('帳號和本機課表會保留，仍可使用校巴等公開功能。'), [
        {text: t('取消'), style: 'cancel'},
        {
            text: t('登出 Harbor'), style: 'destructive',
            onPress: () => logout().catch(() => Alert.alert(t('未能完成登出，請重試。'))),
        },
    ]);

    return (
        <Modal
            visible={!dismissing}
            onDismiss={dismissing ? finishLogin : undefined}
            presentationStyle="fullScreen"
            animationType={reducedMotion ? 'none' : 'slide'}
            onRequestClose={back}>
            <View style={[styles.full, {
                backgroundColor: theme.bg_color,
                paddingTop: insets.top + scale(12), paddingBottom: insets.bottom + scale(8),
                paddingLeft: insets.left + scale(16), paddingRight: insets.right + scale(16),
            }]}>
                <View style={[styles.full, isExpanded && styles.wide]}>
                    <Text accessibilityRole="header" style={[styles.title, {color: theme.black.main}]}>
                        {doc?.title || title}
                    </Text>
                    {doc ? (
                        <ScrollView key={doc.id} style={styles.full} contentContainerStyle={styles.copy}>
                            <Text style={[styles.caption, {color: theme.black.third}]}>
                                {doc.version} · {doc.language} · {t('生效日期')} {new Date(doc.effectiveAt).toLocaleString()}
                            </Text>
                            <Text selectable style={[styles.body, {color: theme.black.main}]}>{doc.body}</Text>
                        </ScrollView>
                    ) : !rows.length && loading ? (
                        <PageState fullPage loading />
                    ) : !rows.length && failed ? (
                        <PageLoadError fullPage title={failureMessage}
                            description={blocked ? t('暫時無法使用需要登入的 Harbor 功能。你仍可使用課表和校巴等功能。') : null} />
                    ) : (
                        <FlashList
                            data={rows}
                            keyExtractor={item => item.id}
                            renderItem={renderRow}
                            extraData={{inactive, pendingIds, checkedIds}}
                            ListHeaderComponent={pending || publicOnly ? (
                                <Text style={[styles.note, {color: theme.black.second}]}>
                                    {onContinue ? loginNote : publicOnly ? publicNote :
                                        t('點按標題可查看全文。只需勾選尚未確認的文件。')}
                                </Text>
                            ) : null}
                            ListEmptyComponent={!loading && !failed ? (
                                <Text style={[styles.note, {color: theme.black.second}]}>{t('暫無已發佈的協議')}</Text>
                            ) : null}
                        />
                    )}
                    {((loading && rows.length > 0) || retrieving) && <ActivityIndicator color={theme.themeColor} />}
                    {failed && !loading ? (
                        <>
                            {!!rows.length && !!failureMessage && (
                                <Text style={[styles.note, {color: theme.black.second}]}>{failureMessage}</Text>
                            )}
                            <SheetActionButton variant="tonal" label={t('重試')} onPress={retry} />
                        </>
                    ) : canSubmit ? (
                        <View style={styles.actions}>
                            <SheetActionButton
                                label={t(checkedIds.includes(doc.id) ? '取消勾選' :
                                    doc.action === 'accept' ? '勾選同意' : '勾選已閱悉')}
                                busy={busy}
                                disabled={inactive}
                                onPress={() => {
                                    toggle(doc.id);
                                    setSelected(null);
                                }}
                            />
                            {!onContinue && doc.action === 'accept' && (
                                <SheetActionButton compact variant="destructive" disabled={inactive}
                                    label={t('不同意並登出')} onPress={decline} />
                            )}
                        </View>
                    ) : pending && !doc ? (
                        <View style={styles.actions}>
                            {pendingIds.length > 1 && (
                                <PolicyCheckbox checked={allChecked} label={selectAllLabel} disabled={inactive}
                                    onPress={() => setCheckedIds(allChecked ? [] : pendingIds)}>
                                    <Text style={[styles.agreement, {color: theme.black.main}]}>{selectAllLabel}</Text>
                                </PolicyCheckbox>
                            )}
                            <SheetActionButton disabled={inactive || !allChecked} busy={busy}
                                label={t(onContinue ? '同意並登入 Harbor' : privacyOnly ? '確認已閱悉' : '同意並繼續')}
                                onPress={confirm} />
                        </View>
                    ) : null}
                    <View style={styles.line}>
                        {blocked && !doc && (
                            <SheetActionButton variant="text" style={styles.full} disabled={busy}
                                label={t('登出 Harbor')} onPress={leave} />
                        )}
                        <SheetActionButton variant="text" style={styles.full} disabled={busy} onPress={back}
                            label={doc ? t('返回文件列表') : onContinue ? t('取消') : pending ? t('稍後處理') : t('關閉')} />
                    </View>
                </View>
            </View>
        </Modal>
    );
}

// 未登入時只取公開文件，勾選結果隨本次登入交回，這裏不提交。
function PublicPolicies({onCancel, onConfirm}) {
    const {i18n, t} = useTranslation('common');
    const language = i18n.language === 'en' ? 'en-US' : 'zh-HK';
    const [attempt, setAttempt] = useState(0);
    const [snapshot, setSnapshot] = useState(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        setFailed(false);
        fetchPolicies(null, language, controller.signal)
            .then(data => {
                if (!controller.signal.aborted) setSnapshot(data);
            })
            .catch(error => {
                if (controller.signal.aborted) return;
                if (error.response?.status === 404) setSnapshot({documents: []});
                else {
                    setFailed(true);
                    Alert.alert(t('未能載入協議，請稍後再試。'));
                }
            });
        return () => controller.abort();
    }, [attempt, language, t]);
    // 舊後端未提供正文時保留同一份清單，使用官網的公開閱讀入口。
    const titles = {
        terms: t('ARK ALL 服務條款'),
        privacy: t('ARK ALL 私隱政策'),
        community: t('Harbor 社群守則'),
    };
    const documents = (snapshot || failed) && Object.keys(titles).map(kind =>
        snapshot?.documents.find(item => item.kind === kind && (!onConfirm || item.action !== 'notice')) ?? {
            id: kind, kind, title: titles[kind], language, linkOnly: true,
            action: kind === 'privacy' ? 'acknowledge' : 'accept',
        });
    return <PolicyReader key={language} publicOnly snapshot={documents && {documents}} loading={!snapshot && !failed} failed={failed}
        retry={() => setAttempt(value => value + 1)} close={onCancel} onContinue={onConfirm} />;
}

export default function HarborPolicyModal() {
    const {policies, loginReview, logout, authorizationPhase, sessionGeneration, status} = useHarborSession();
    const {isSheetVisible} = useAppUpdate();
    if (isSheetVisible || authorizationPhase) return null;
    if (loginReview) return <PublicPolicies {...loginReview} />;
    if (!policies.visible) return null;
    if (!policies.enabled) return <PublicPolicies onCancel={policies.close} />;
    return <PolicyReader key={sessionGeneration} {...policies} publicOnly={status === 'signedOut'}
        logout={logout} retry={policies.open} />;
}

const styles = StyleSheet.create({
    full: {flex: 1},
    wide: {width: '100%', maxWidth: 680, alignSelf: 'center'},
    title: {...uiStyle.defaultText, fontWeight: '700', fontSize: scale(21), marginBottom: scale(14)},
    heading: {...uiStyle.defaultText, fontWeight: '600', fontSize: scale(16), marginVertical: scale(12)},
    name: {...uiStyle.defaultText, fontWeight: '600', fontSize: scale(15), flex: 1},
    badge: {borderRadius: scale(6), paddingHorizontal: scale(6), paddingVertical: scale(3)},
    pending: {width: scale(18), height: scale(18), borderRadius: scale(4), borderWidth: scale(1.5), margin: scale(3)},
    checkbox: {flexDirection: 'row', alignItems: 'center', minHeight: scale(44), paddingHorizontal: scale(10), gap: scale(8)},
    agreement: {...uiStyle.defaultText, fontSize: scale(14), lineHeight: scale(20), flex: 1},
    body: {...uiStyle.defaultText, fontSize: scale(14), lineHeight: scale(23)},
    caption: {...uiStyle.defaultText, fontSize: scale(12)},
    note: {...uiStyle.defaultText, fontSize: scale(13), marginBottom: scale(14)},
    row: {borderRadius: scale(14), flexDirection: 'row', marginBottom: scale(10)},
    read: {flex: 1, padding: scale(12), gap: scale(6)},
    line: {flexDirection: 'row', alignItems: 'center', gap: scale(8)},
    copy: {paddingBottom: scale(20), gap: scale(12)},
    actions: {paddingTop: scale(8), gap: scale(6)},
});
