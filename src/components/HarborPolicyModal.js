import React, {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {useTranslation} from 'react-i18next';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {scale} from 'react-native-size-matters';

import {useAppUpdate} from '../contexts/AppUpdateContext';
import {useHarborSession} from '../contexts/HarborSessionContext';
import {useAppReducedMotion} from '../contexts/ReducedMotionContext';
import {fetchPolicies, fetchPolicyDocument} from '../utils/harbor/harborPolicies';
import {useWindowSizeClass} from '../utils/windowSizeClass';
import PhosphorFeatureIcon from '../pages/TabbarPages/info/home/search/components/PhosphorFeatureIcon';
import Text from './AppText';
import ScalePressable from './ScalePressable';
import SheetActionButton from './SheetActionButton';
import {uiStyle, useTheme} from './ThemeContext';

const actions = {
    accepted: '已接受',
    acknowledged: '已閱悉',
    declined: '已拒絕',
    withdrawn: '已撤回',
};

function PolicyReader({snapshot, loading, failed, busy, blocked, close, retry, submit, logout, onContinue}) {
    const {t} = useTranslation('common');
    const {theme} = useTheme();
    const insets = useSafeAreaInsets();
    const reducedMotion = useAppReducedMotion();
    const {isExpanded} = useWindowSizeClass();
    const [selected, setSelected] = useState(null);
    const [retrieving, setRetrieving] = useState(false);
    const historyRequest = useRef(null);
    const documents = snapshot?.documents ?? [];
    const pendingIds = snapshot?.pendingIds ?? [];
    const pending = !!pendingIds.length;
    const doc = selected?.document;
    const canSubmit = doc && !selected.history && pendingIds.includes(doc.id);
    const rows = [
        ...documents.map(document => ({document, id: document.id})),
        ...(snapshot?.records ?? []).map((record, index) => ({
            record, id: record.documentId + ':' + index, first: !index,
        })),
    ];
    const title = onContinue ? t('登入前請先閱讀') :
        pending ? t('查看協議更新') : t('協議及確認紀錄');
    const inactive = loading || busy || retrieving;
    const back = () => {
        if (busy) return;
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
        const status = confirmed ? t(actions[choice.action]) :
            required ? t(document.action === 'accept' ? '待接受' : '待閱悉') : null;
        return (
            <View>
                {item.first && (
                    <Text style={[styles.heading, {color: theme.black.main}]}>{t('確認紀錄')}</Text>
                )}
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={status ? [document.title, updated && t('有更新'), status, document.version, document.language, document.summary].filter(Boolean).join(', ') : undefined}
                    disabled={inactive}
                    onPress={() => read(item)}
                    style={[styles.row, {backgroundColor: required ? theme.tonal.primary08 : theme.white}]}>
                    <View style={styles.line}>
                        <Text style={[styles.name, {color: theme.black.main}]}>{(document || record).title}</Text>
                        {updated && (
                            <View style={[styles.badge, {backgroundColor: theme.featureIconTones.orange.background}]}>
                                <Text style={[styles.caption, {color: theme.featureIconTones.orange.foreground}]}>{t('有更新')}</Text>
                            </View>
                        )}
                        {required ? (
                            <View style={[styles.pending, {borderColor: theme.black.third}]} />
                        ) : confirmed ? (
                            <PhosphorFeatureIcon accessible={false} weight="fill" size={scale(20)}
                                name="check-circle" color={theme.success} />
                        ) : (
                            <Text style={[styles.caption, {color: theme.themeColor}]}>{record ? t(actions[record.action]) : t('查看全文')}</Text>
                        )}
                    </View>
                    <Text style={[styles.caption, {color: theme.black.third}]}>
                        {(document || record).version} · {(document || record).language}
                        {record ? ' · ' + new Date(record.at).toLocaleString() : ''}
                    </Text>
                    {!!document?.summary && (
                        <Text style={[styles.body, {color: theme.black.second}]}>{document.summary}</Text>
                    )}
                </ScalePressable>
            </View>
        );
    };

    const decline = () => Alert.alert(
        t('不同意並登出 Harbor？'),
        t('帳號和本機課表會保留，仍可使用校巴等公開功能。'),
        [
            {text: t('取消'), style: 'cancel'},
            {text: t('不同意並登出'), style: 'destructive', onPress: () => submit(doc.id, 'declined', logout)},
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
            visible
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
                    ) : (
                        <FlashList
                            data={rows}
                            keyExtractor={item => item.id}
                            renderItem={renderRow}
                            extraData={{inactive, pendingIds}}
                            ListHeaderComponent={pending || onContinue ? (
                                <Text style={[styles.note, {color: theme.black.second}]}>
                                    {onContinue ? t('登入後才會以你的 Harbor 帳號逐份確認。') :
                                        t('請打開全文逐份確認。稍後仍可在「我的」繼續。')}
                                </Text>
                            ) : null}
                            ListEmptyComponent={!loading && !failed ? (
                                <Text style={[styles.note, {color: theme.black.second}]}>{t('暫無已發佈的協議')}</Text>
                            ) : null}
                        />
                    )}
                    {(loading || retrieving) && <ActivityIndicator color={theme.themeColor} />}
                    {failed && !loading ? (
                        <SheetActionButton variant="tonal" label={t('重試')} onPress={retry} />
                    ) : canSubmit ? (
                        <View style={styles.actions}>
                            <SheetActionButton
                                label={t(doc.action === 'accept' ? '同意此協議' : '確認已閱悉')}
                                busy={busy}
                                disabled={inactive}
                                onPress={async () => {
                                    await submit(doc.id, doc.action === 'accept' ? 'accepted' : 'acknowledged');
                                    setSelected(null);
                                }}
                            />
                            {doc.action === 'accept' && (
                                <SheetActionButton compact variant="destructive" disabled={inactive}
                                    label={t('不同意並登出')} onPress={decline} />
                            )}
                        </View>
                    ) : onContinue && !doc ? (
                        <SheetActionButton disabled={inactive} label={t('繼續登入 Harbor')} onPress={onContinue} />
                    ) : null}
                    <View style={styles.line}>
                        {blocked && !doc && (
                            <SheetActionButton variant="text" style={styles.full} disabled={busy}
                                label={t('登出 Harbor')} onPress={leave} />
                        )}
                        <SheetActionButton variant="text" style={styles.full} disabled={busy} onPress={back}
                            label={doc ? t('返回文件列表') : pending ? t('稍後處理') : t('關閉')} />
                    </View>
                </View>
            </View>
        </Modal>
    );
}

// 登入前只讀公開文件，不以尚未核實的身份提交同意紀錄。
export function BeforeHarborLogin({onCancel, onConfirm, fallback}) {
    const {i18n, t} = useTranslation('common');
    const [attempt, setAttempt] = useState(0);
    const [snapshot, setSnapshot] = useState(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        setFailed(false);
        fetchPolicies(null, i18n.language === 'en' ? 'en-US' : 'zh-HK', controller.signal)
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
    }, [attempt, i18n.language, t]);
    if (snapshot && !snapshot.documents.length) return fallback;
    return <PolicyReader snapshot={snapshot} loading={!snapshot && !failed} failed={failed}
        retry={() => setAttempt(value => value + 1)} close={onCancel} onContinue={onConfirm} />;
}

export default function HarborPolicyModal() {
    const {policies, logout, authorizationPhase, sessionGeneration} = useHarborSession();
    const {isSheetVisible} = useAppUpdate();
    if (!policies.visible || isSheetVisible || authorizationPhase) return null;
    return <PolicyReader key={sessionGeneration} {...policies} logout={logout} retry={policies.open} />;
}

const styles = StyleSheet.create({
    full: {flex: 1},
    wide: {width: '100%', maxWidth: 680, alignSelf: 'center'},
    title: {...uiStyle.defaultText, fontWeight: '700', fontSize: scale(21), marginBottom: scale(14)},
    heading: {...uiStyle.defaultText, fontWeight: '600', fontSize: scale(16), marginVertical: scale(12)},
    name: {...uiStyle.defaultText, fontWeight: '600', fontSize: scale(15), flex: 1},
    badge: {borderRadius: scale(6), paddingHorizontal: scale(6), paddingVertical: scale(3)},
    pending: {width: scale(16), height: scale(16), borderRadius: scale(8), borderWidth: scale(1.5), margin: scale(2)},
    body: {...uiStyle.defaultText, fontSize: scale(14), lineHeight: scale(23)},
    caption: {...uiStyle.defaultText, fontSize: scale(12)},
    note: {...uiStyle.defaultText, fontSize: scale(13), marginBottom: scale(14)},
    row: {borderRadius: scale(14), padding: scale(14), gap: scale(7), marginBottom: scale(10)},
    line: {flexDirection: 'row', alignItems: 'center', gap: scale(8)},
    copy: {paddingBottom: scale(20), gap: scale(12)},
    actions: {paddingTop: scale(8), gap: scale(6)},
});
