import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Alert, StyleSheet, View} from 'react-native';

import moment from 'moment-timezone';
import {scale, verticalScale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {fetchHarborWikiRevision, stripHtml} from '../../../../utils/harbor/harborApi';
import {trigger} from '../../../../utils/trigger';

// 保留連結文字。若改的是目的地，再列出可讀的網址。
function readableLine(text, includeUrls = false) {
    return text.replace(
        /\[([^\]]*)\]\((https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\)/gi,
        (_, label, url) => {
            if (!includeUrls) {
                return label;
            }
            try {
                return label + ' (' + decodeURI(url) + ')';
            } catch {
                return label + ' (' + url + ')';
            }
        },
    );
}

function appendChange(changes, oldLine, newLine) {
    let before = readableLine(oldLine);
    let after = readableLine(newLine);
    if (before === after) {
        before = readableLine(oldLine, true);
        after = readableLine(newLine, true);
    }
    if (before === after) {
        return;
    }
    // 整段前綴相同時，只顯示在末尾新增或移除的文字。
    if (before && after.startsWith(before)) {
        after = after.slice(before.length).trim();
        before = '';
    } else if (after && before.startsWith(after)) {
        before = before.slice(after.length).trim();
        after = '';
    }
    if (before) {
        changes.push({added: false, text: before});
    }
    if (after) {
        changes.push({added: true, text: after});
    }
}

// Discourse 每行依次提供舊版及新版。只取有變動的行，不渲染遠端 HTML。
function changedLines(revision) {
    const changes = [];
    const tables = [
        revision.title_changes?.side_by_side,
        revision.body_changes?.side_by_side_markdown,
    ];
    for (const table of tables) {
        if (typeof table !== 'string') {
            continue;
        }
        const rows = table.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
        for (const row of rows) {
            const cells = row.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi);
            if (cells?.length !== 2) {
                continue;
            }
            const [before, after] = cells.map(cell =>
                stripHtml(cell.replace(/<\/?(?:del|ins|span)\b[^>]*>/gi, '')),
            );
            if (before !== after) {
                appendChange(changes, before, after);
            }
        }
    }
    return changes;
}

export default function HarborWikiHistory({postId}) {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const [request, setRequest] = useState({revision: 'latest'});
    const [result, setResult] = useState(null);
    const [failed, setFailed] = useState(false);
    const [showAll, setShowAll] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        const {signal} = controller;
        fetchHarborWikiRevision(postId, request.revision, signal)
            .then(data => {
                if (!signal.aborted) {
                    setResult({data, changes: changedLines(data)});
                }
            })
            .catch(() => {
                if (!signal.aborted) {
                    setFailed(true);
                    Alert.alert(t('無法載入編輯歷史'));
                }
            });
        return () => controller.abort();
    }, [postId, request, t]);

    const action = (label, revision) => (
        <ScalePressable
            accessibilityRole="button"
            onPress={() => {
                trigger();
                if (revision == null) {
                    setShowAll(true);
                    return;
                }
                setResult(null);
                setFailed(false);
                setShowAll(false);
                setRequest({revision});
            }}
            style={styles.action}>
            <Text style={[styles.text, {color: theme.themeColor}]}>{label}</Text>
        </ScalePressable>
    );

    if (failed) {
        return action(t('重試'), request.revision);
    }
    if (!result) {
        return <ActivityIndicator color={theme.themeColor} style={styles.loading} />;
    }

    const {data, changes} = result;
    const {previous_revision: older, next_revision: newer} = data;
    const author = data.display_username || data.username;
    const date = moment.tz(data.created_at, 'Asia/Macau').format('YYYY/MM/DD HH:mm');
    const summary = [author, date].filter(Boolean).join(' · ');
    const muted = {color: theme.black.third};
    const preview = changes.slice(0, 6);
    const truncated = changes.length > preview.length ||
        preview.some(line => line.text.length > 180);

    return (
        <View style={[styles.panel, {backgroundColor: theme.bg_color}]}>
            <View style={styles.row}>
                <Text style={[styles.version, {color: theme.black.main}]}>
                    {t('第 {{version}} 版', {
                        version: data.current_version ?? data.current_revision,
                    })}
                </Text>
                <Text style={[styles.text, muted]}>{summary}</Text>
            </View>
            {data.edit_reason ? (
                <Text style={[styles.text, {color: theme.black.second}]}>
                    {data.edit_reason}
                </Text>
            ) : null}
            {changes.length === 0 ? (
                <Text style={[styles.text, muted]}>
                    {t('此版本沒有可顯示的文字差異')}
                </Text>
            ) : null}
            {(showAll ? changes : preview).map(({added, text}, index) => (
                <Text
                    key={index}
                    selectable
                    style={[styles.text, {
                        color: added ? theme.successForeground : theme.unreadForeground,
                    }]}>
                    {added ? '+ ' : '− '}
                    {!showAll && text.length > 180 ? text.slice(0, 180) + '…' : text}
                </Text>
            ))}
            {!showAll && truncated ? action(t('顯示全部變更'), null) : null}
            {older || newer ? (
                <View style={styles.row}>
                    {older ? action('‹ ' + t('較早一版'), older) : <View />}
                    {newer ? action(t('較新一版') + ' ›', newer) : null}
                </View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    panel: {
        borderRadius: scale(12),
        padding: scale(12),
        marginVertical: verticalScale(6),
        gap: verticalScale(5),
    },
    row: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: scale(6),
    },
    version: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        fontWeight: '600',
    },
    text: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        lineHeight: scale(19),
        flexShrink: 1,
    },
    action: {
        alignSelf: 'flex-start',
        paddingVertical: verticalScale(6),
    },
    loading: {
        paddingVertical: verticalScale(14),
    },
});
