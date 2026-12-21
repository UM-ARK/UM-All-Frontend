import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { usePushRegistration } from '../../contexts/PushRegistrationContext';
import { normalizeSearchText } from '../../utils/featureSearch';
import {
    canEditNotification,
    getNotificationPreferences,
    needsNotificationTransfer,
    preferenceTitle,
} from '../../utils/notificationPreferences';
import { CAMPUS_SANDBOX } from '../../utils/pathMap';

const normalize = text => normalizeSearchText(text)
    .replace(/設置/g, '設定')
    .replace(/[帳賬]號|賬戶/g, '帳戶');

// 只在搜尋期間取得可用通知類型。切換帳戶或離開頁面後，舊請求不能覆蓋新結果。
function useSearchPreferences(active, username, pushStatus) {
    const [result, setResult] = useState(null);
    const [retry, setRetry] = useState(0);
    useFocusEffect(useCallback(() => {
        if (!active) {return;}
        let cancelled = false;
        setResult(null);
        getNotificationPreferences().then(data => {
            if (!cancelled) {setResult({ username, data });}
        }).catch(() => {
            if (!cancelled) {setResult({ username, failed: true });}
        });
        return () => {cancelled = true;};
    }, [active, username, pushStatus, retry]));

    const current = active && result?.username === username ? result : null;
    return {
        preferences: current?.data,
        loading: active && !current,
        failed: current?.failed,
        retry: () => setRetry(value => value + 1),
    };
}

export default function useSettingSearch({ query, t, language, canLoadNotifications, username }) {
    const keyword = normalize(query);
    const terms = keyword.split(/\s+/);
    const { harborDisplayStatus } = usePushRegistration();
    const pushStatus = CAMPUS_SANDBOX ? null : harborDisplayStatus;
    const notifications = useSearchPreferences(!!keyword && canLoadNotifications, username, pushStatus);
    const { preferences } = notifications;
    const otherLanguage = language === 'en' ? 'tc' : 'en';

    // 標題和索引共用翻譯鍵，切換介面語言後仍可用原來的字詞搜尋。
    const label = (key, aliases = '', ...relatedKeys) => ({
        title: t(key),
        searchText: keyword ? [
            t(key, { lng: otherLanguage }), aliases,
            ...relatedKeys.flatMap(name => [t(name), t(name, { lng: otherLanguage })]),
        ].join(' ') : '',
    });

    const childrenFor = id => {
        if (id === 'account') {
            return [
                label('my:編輯個人資料', '頭像 暱稱 avatar nickname'),
                label('my:網頁版個人主頁'),
                !CAMPUS_SANDBOX && label('my:推送通知', '推播'),
                pushStatus === 'silent' && label('my:前往設定'),
                label('my:站內及電郵通知', '郵件 郵箱'),
                label('my:退出登錄', '解除連接 登出 退出登入 logout sign out'),
            ].filter(Boolean);
        }
        if (id === 'content') {
            return [
                label('common:顯示學生公告', 'student bulletin', 'common:澳大公告'),
                label('common:顯示教職員公告', 'staff bulletin 教職工公告', 'common:澳大公告'),
            ];
        }
        if (id !== 'notifications') {return [];}
        const deviceItems = [
            label('common:系統通知設定', '權限 聲音 鎖屏 permission sound lock screen'),
        ];
        if (!preferences) {return deviceItems;}
        const items = preferences.groups.flatMap(group => group.items
            .filter(item => canEditNotification(item, preferences))
            .map(item => ({
                id: item.id,
                title: preferenceTitle(item.title, language),
                searchText: [group.title['zh-HK'], group.title.en, item.title['zh-HK'], item.title.en].join(' '),
            })));
        if (needsNotificationTransfer(preferences, pushStatus)) {
            items.unshift(label('common:改用此裝置接收校園通知'));
        }
        return [...deviceItems, ...items];
    };

    const matches = text => terms.every(term => text.includes(term));

    const rowsFor = groups => groups.flatMap(([section, group]) => {
        const sectionMatch = keyword && [section.title, section.searchText]
            .some(text => normalize(text) === keyword);
        const visible = group.filter(Boolean).flatMap(item => {
            if (!keyword) {return [item];}
            const parent = normalize([item.title, item.searchText, item.value, item.subtitle,
                ...(item.actions?.map(action => action.title) ?? [])].filter(Boolean).join(' '));
            const results = [];
            if (sectionMatch || matches(parent)) {
                results.push(item);
            }
            // 保留原頁的操作與確認流程，搜尋結果只負責導覽。
            childrenFor(item.id).forEach((child, index) => {
                const text = normalize([child.title, child.searchText].join(' '));
                if (terms.some(term => text.includes(term)) && matches(parent + ' ' + text)) {
                    results.push({
                        id: `${item.id}-${child.id ?? index}`,
                        title: child.title,
                        subtitle: item.title,
                        icon: item.icon,
                        iconColor: item.iconColor,
                        onPress: item.onPress,
                    });
                }
            });
            return results;
        });
        if (!visible.length) {return [];}
        const items = visible.map((item, index) => ({
            ...item,
            first: index === 0,
            last: index === visible.length - 1,
        }));
        return [{ id: `heading-${group[0].id}`, heading: section.title }, ...items];
    });

    return { keyword, label, rowsFor, notifications };
}
