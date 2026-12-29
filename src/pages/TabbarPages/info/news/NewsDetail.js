import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import { View, Dimensions, ScrollView, StyleSheet, Linking, Platform } from 'react-native';

import Text from '../../../../components/AppText';
import { CloudSlash } from 'phosphor-react-native/src/icons/CloudSlash';
import PageState from '../../../../components/PageState';
import InlineRetry from '../../../../components/InlineRetry';
import useCampusFavoriteHeader from '../components/useCampusFavoriteHeader';
import { useAppShare } from '../../../../contexts/AppShareContext';
import { useOpenAppLink } from '../../../../navigation/useOpenAppLink';
import { ARK_UM_NEWS_SHARE_URL } from '../../../../utils/pathMap';
import { fetchUMPublicData, loadSharedNews } from '../../../../utils/umPublicData';
import { syncCampusFavorites } from '../utils/campusFavorites';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { recordCampusRead } from '../../../../utils/campusSubscription';
import { useTheme, themes, uiStyle, ThemeContext } from '../../../../components/ThemeContext';
import { ANDROID_UI_FONT_FAMILY } from '../../../../components/typography';
import ARKImageView from '../../../../components/ARKImageView';
import { openLink } from '../../../../utils/browser';
import NativeHeaderSegmentControl from '../../../../components/NativeHeaderSegmentControl';
import { pickDefaultDetailLanguageIndex } from '../utils/umDetailLanguage';
import { getUmOriginalUrl } from '../utils/umOriginalUrl';
import {
    BulletinImageRenderer,
    collectBulletinImageUrls,
    getImagePressAction,
} from './BulletinBody';

import moment from 'moment-timezone';
import RenderHTML from '@native-html/render';
import { moderateScale, scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

// 正文字體：Android 用內置 Noto Sans TC，iOS 保留系統字體
const BODY_FONT = Platform.select({ android: ANDROID_UI_FONT_FAMILY, default: undefined });

// 澳大新聞 HTML 常帶表格固定 height／width，RenderHTML 會裁切文字；先清掉再渲染
const NEWS_IGNORED_STYLES = ['height', 'width', 'minWidth', 'maxWidth'];

// HTML正則篩數據，並在每個段落開頭插入全形空格實現首行縮進
function repalceHtmlToText(str) {
    // Word 書籤錨點：無 href 的 <a name/id>，勿當成可點連結
    str = str.replace(/<a\b(?![^>]*\bhref\s*=)[^>]*>([\s\S]*?)<\/a>/gi, '$1');
    str = str.replace(/<br\s*\/?>/g, '');
    str = str.replace(/<p><\s*\/?p>/g, '');
    str = str.replace(/<div><\s*\/?div>/g, '');
    // 段首加兩個全形空格模擬縮進
    str = str.replace(/<p(\s[^>]*)?>/gi, '<p$1>\u3000\u3000');
    str = str.replace(/<div(\s[^>]*)?>/gi, '<div$1>\u3000\u3000');
    // 移除聯繫資訊表格中的空白列，避免多餘大段空白
    str = str.replace(
        /<tr\b[^>]*>\s*(?:<td\b[^>]*>\s*(?:&nbsp;|\u00a0|\s)*<\/td>\s*){1,2}<\/tr>/gi,
        '',
    );
    return str;
}

const escapeHtmlAttribute = value => String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;');

const buildNewsImageTag = url => `<p><img src="${escapeHtmlAttribute(url)}" /></p>`;

// 統一以主機＋路徑比對（忽略 http／https 差異），避免同一張圖在正文重複出現
const getNewsImageKey = url => {
    try {
        const parsed = new URL(url);
        return `${parsed.host}${parsed.pathname}${parsed.search}`;
    } catch {
        return String(url || '');
    }
};

// 澳大新聞正文一般無內嵌圖片，照片只在 common.imageUrls；獨立圖片依序放喺各有效正文段落開頭之前，超出段落數嘅只保留喺查看器
function insertNewsImages(html, commonImageUrls) {
    if (!html || !Array.isArray(commonImageUrls) || commonImageUrls.length === 0) {
        return html;
    }
    const inlineKeys = new Set(collectBulletinImageUrls(html).map(getNewsImageKey));
    const pendingImageUrls = [];
    const pendingKeys = new Set();
    commonImageUrls.forEach(url => {
        const key = getNewsImageKey(url);
        if (url && key && !inlineKeys.has(key) && !pendingKeys.has(key)) {
            pendingKeys.add(key);
            pendingImageUrls.push(url);
        }
    });
    if (pendingImageUrls.length === 0) {
        return html;
    }

    // 只在表格外找段落，避免插入位置落在表格格內或破壞表格結構；空段、來源同媒體聯絡段落跳過
    const paragraphStartIndexes = [];
    let tableDepth = 0;
    const tagPattern = /<(\/?)(table|p)\b[^>]*>/gi;
    let match = tagPattern.exec(html);
    while (match) {
        const isClosing = match[1] === '/';
        if (match[2].toLowerCase() === 'table') {
            tableDepth = Math.max(0, tableDepth + (isClosing ? -1 : 1));
        } else if (!isClosing && tableDepth === 0) {
            const closePattern = /<\/p\s*>/gi;
            closePattern.lastIndex = tagPattern.lastIndex;
            const closeMatch = closePattern.exec(html);
            if (!closeMatch) {
                break;
            }
            const paragraphHtml = html.slice(tagPattern.lastIndex, closeMatch.index);
            const paragraphText = paragraphHtml
                .replace(/<[^>]*>/g, '')
                .replace(/&nbsp;|&#0*160;|&amp;/gi, ' ')
                .replace(/[\s\u3000]+/g, '');
            const isFooterParagraph = /^(來源|資料來源|出處|傳媒查詢|媒體查詢|新聞查詢|傳媒聯絡|媒體聯絡|傳訊部|source|mediaenquiries?|formedioenquiries?)[:：]/i.test(paragraphText);
            if (paragraphText && !isFooterParagraph) {
                paragraphStartIndexes.push(match.index);
            }
            tagPattern.lastIndex = closePattern.lastIndex;
        }
        match = tagPattern.exec(html);
    }

    // 無有效段落時喺開頭展示首圖，其餘只喺查看器滑動；有多出圖片時亦唔好追加到文末
    if (paragraphStartIndexes.length === 0) {
        return `${buildNewsImageTag(pendingImageUrls[0])}${html}`;
    }
    let result = html;
    const insertCount = Math.min(pendingImageUrls.length, paragraphStartIndexes.length);
    for (let index = insertCount - 1; index >= 0; index--) {
        const paragraphStartIndex = paragraphStartIndexes[index];
        result = `${result.slice(0, paragraphStartIndex)}${buildNewsImageTag(pendingImageUrls[index])}${result.slice(paragraphStartIndex)}`;
    }
    return result;
}

const { height: PAGE_HEIGHT } = Dimensions.get('window');
const { width: PAGE_WIDTH } = Dimensions.get('window');

const NewsDetail = ({ route, navigation }) => {
    const { t } = useTranslation();
    const { data, fromCampusFavorites } = route.params || {};
    const newsId = fromCampusFavorites ? data?._id : route.params?.newsId;
    const [loaded, setLoaded] = useState(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!newsId) {return;}
        let active = true;
        const finish = (article, fallback) => {
            if (active) {setLoaded({ newsId, article, fallback });}
        };
        if (fromCampusFavorites) {
            // ARK 新聞只有列表接口。每次開啟都向後端確認最新一批，304 亦是有效回應。
            fetchUMPublicData('news').then(({ items }) => {
                const article = items.find(item => item._id === newsId);
                if (article) {syncCampusFavorites({ news: [article] });}
                finish(article || data, article ? null : 'missing');
            }, () => finish(data, 'error'));
        } else {
            loadSharedNews(newsId).then(finish, () => finish(null));
        }
        return () => { active = false; };
    }, [newsId, attempt, fromCampusFavorites, data]);

    const retry = () => {
        setLoaded(null);
        setAttempt(value => value + 1);
    };

    if (newsId && loaded?.newsId !== newsId) {
        return <PageState fullPage loading tone="orange" />;
    }
    const article = newsId ? loaded.article : data;
    if (!article) {
        return (
            <PageState
                fullPage
                tone="orange"
                icon={CloudSlash}
                title={t('新聞可能已下架，或網絡暫時無法連線。')}
                actionLabel={t('重試')}
                onAction={retry}
            />
        );
    }
    return <NewsContent key={article._id} navigation={navigation} newsData={article}
        fallback={fromCampusFavorites && loaded?.fallback} retry={retry} />;
};

const NewsContent = ({ newsData, navigation, fallback, retry }) => {
    const { t, i18n } = useTranslation();
    const { openShare } = useAppShare();
    const openAppLink = useOpenAppLink(navigation);
    const currentLanguage = i18n.resolvedLanguage || i18n.language;
    const { theme } = useTheme();
    const { white, black, viewShadow, bg_color, themeColor } = theme;
    const styles = StyleSheet.create({
        // 編輯式標題區：左對齊、緊行距、略收字距；與正文卡水平節奏對齊
        headerBlock: {
            paddingHorizontal: scale(16),
            paddingTop: verticalScale(10),
            paddingBottom: verticalScale(6),
        },
        title: {
            ...uiStyle.defaultText,
            color: black.main,
            fontSize: moderateScale(22),
            fontWeight: '700',
            lineHeight: moderateScale(28),
            letterSpacing: scale(-0.3),
            textAlign: 'left',
        },
        metaRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: verticalScale(12),
        },
        date: {
            ...uiStyle.defaultText,
            color: black.third,
            fontSize: moderateScale(12),
            fontWeight: '500',
            marginLeft: scale(10),
        },
        contentContainer: {
            marginHorizontal: scale(10),
            paddingHorizontal: scale(15),
            paddingVertical: scale(10),
            borderRadius: scale(10),
            backgroundColor: white,
            ...viewShadow,
        },
    });
    // RenderHTML 的 tagsStyles 需為可讀取的 plain object（勿用 StyleSheet.create）
    const htmlStyles = useMemo(
        () => ({
            p: {
                ...uiStyle.defaultText,
                fontFamily: BODY_FONT,
                color: black.second,
                lineHeight: scale(22),
                marginBottom: scale(8),
                textAlign: 'justify',
            },
            span: {
                ...uiStyle.defaultText,
                fontFamily: BODY_FONT,
                color: black.second,
                lineHeight: scale(22),
            },
            div: {
                ...uiStyle.defaultText,
                fontFamily: BODY_FONT,
                color: black.second,
                lineHeight: scale(22),
                marginBottom: scale(8),
                textAlign: 'justify',
            },
            table: {
                width: '100%',
                marginTop: scale(8),
            },
            td: {
                ...uiStyle.defaultText,
                fontFamily: BODY_FONT,
                color: black.third,
                lineHeight: scale(20),
                paddingVertical: scale(2),
            },
            a: {
                ...uiStyle.defaultText,
                fontFamily: BODY_FONT,
                color: themeColor,
                textDecorationLine: 'underline',
            },
            h1: {
                fontFamily: BODY_FONT,
                fontWeight: 'bold',
                fontSize: scale(20),
                color: black.first,
                marginBottom: scale(8),
                lineHeight: scale(28),
            },
            h2: {
                fontFamily: BODY_FONT,
                fontWeight: 'bold',
                fontSize: scale(18),
                color: black.first,
                marginBottom: scale(6),
                lineHeight: scale(26),
            },
            h3: {
                fontFamily: BODY_FONT,
                fontWeight: '600',
                fontSize: scale(16),
                color: black.first,
                marginBottom: scale(6),
                lineHeight: scale(24),
            },
            strong: {
                fontFamily: BODY_FONT,
                fontWeight: 'bold',
                color: black.first,
            },
            li: {
                fontFamily: BODY_FONT,
                color: black.second,
                lineHeight: scale(22),
                marginBottom: scale(4),
            },
        }),
        [black.first, black.second, black.third, themeColor],
    );

    const imageScrollViewer = useRef(null);

    useEffect(() => {
        recordCampusRead('news', newsData._id);
    }, [newsData._id]);

    // 匹配對應語言的標題，經測試：有時只有1 or 2 or 3種文字的標題、內容
    // 中文
    let title_cn = '';
    let content_cn = '';
    // 英文
    let title_en = '';
    let content_en = '';
    // 葡文
    let title_pt = '';
    let content_pt = '';

    newsData.details.forEach(item => {
        if (item.locale === 'en_US') {
            title_en = item.title;
            content_en = item.content;
        } else if (item.locale === 'pt_PT') {
            title_pt = item.title;
            content_pt = item.content;
        } else if (item.locale === 'zh_TW') {
            title_cn = item.title;
            content_cn = item.content;
        }
    });

    let imageUrls = newsData.common.imageUrls ?
        newsData.common.imageUrls.map(item => item.replace('http:', 'https:'))
        : [];

    // 語言模式初始設定
    const [LanguageMode, setLanguageMode] = useState(() => [
        {
            locale: 'cn',
            available: title_cn.length > 0 ? 1 : 0,
            name: '中',
        },
        {
            locale: 'en',
            available: title_en.length > 0 ? 1 : 0,
            name: 'EN',
        },
        {
            locale: 'pt',
            available: title_pt.length > 0 ? 1 : 0,
            name: 'PT',
        },
    ]);

    const [chooseMode, setChooseMode] = useState(() => (
        pickDefaultDetailLanguageIndex(currentLanguage, [
            title_cn.length > 0,
            title_en.length > 0,
            title_pt.length > 0,
        ])
    ));

    // 存放新聞數據
    const [data] = useState({
        publishDate: newsData.common.publishDate,
        lastModified: newsData.lastModified,
        title_cn,
        content_cn,
        title_en,
        content_en,
        title_pt,
        content_pt,
        imageUrls,
    });

    const shareLocale = LanguageMode[chooseMode].locale;
    const shareTitle = data[`title_${shareLocale}`] || t('澳大新聞');
    const headerActions = useCampusFavoriteHeader('news', newsData);
    useLayoutEffect(() => {
        navigation.setOptions({
            headerTitle: t('澳大新聞'),
            ...headerActions({
                accessibilityLabel: t('分享'),
                onPress: /^[a-f\d]{24}$/i.test(newsData._id) ? () => openShare({
                    title: shareTitle,
                    summary: data[`content_${shareLocale}`] || data.publishDate,
                    url: ARK_UM_NEWS_SHARE_URL(newsData._id),
                    originalUrl: getUmOriginalUrl(newsData, shareLocale),
                }) : undefined,
                themeColor: black.main,
            }),
        });
    }, [black.main, data, headerActions, navigation, newsData, openShare, shareLocale, shareTitle, t]);

    // 判斷語言是否存在，更新 LanguageMode.available
    useEffect(() => {
        setLanguageMode(prev => {
            const newModes = [...prev];
            newModes[0].available = data.title_cn.length > 0 ? 1 : 0;
            newModes[1].available = data.title_en.length > 0 ? 1 : 0;
            newModes[2].available = data.title_pt.length > 0 ? 1 : 0;
            // 如果當前選擇的語言不可用，切換到第一個可用語言
            if (newModes[chooseMode].available === 0) {
                const firstAvailableIndex = newModes.findIndex(m => m.available === 1);
                if (firstAvailableIndex !== -1) { setChooseMode(firstAvailableIndex); }
            }
            return newModes;
        });
    }, [data, chooseMode]);

    // 僅含可用語言；保留 langIndex 對應 title/content 陣列索引
    const languageSegmentOptions = useMemo(() => (
        LanguageMode
            .map((item, langIndex) => ({ ...item, langIndex }))
            .filter(item => item.available === 1)
            .map(item => ({
                key: item.locale,
                label: item.name,
                langIndex: item.langIndex,
            }))
    ), [LanguageMode]);

    const languageSegmentSelectedIndex = useMemo(() => {
        const i = languageSegmentOptions.findIndex(o => o.langIndex === chooseMode);
        return i >= 0 ? i : 0;
    }, [languageSegmentOptions, chooseMode]);

    const handleHyperLink = useCallback(url => {
        if (!url || url.startsWith('#') || openAppLink(url)) {
            return;
        }
        if (url.includes('mailto:')) {
            Linking.openURL(url);
        } else if (url.includes('http')) {
            logToFirebase('funcUse', { funcName: 'um_news', source: 'news_detail_link' });
            openLink(url);
        }
    }, [openAppLink]);

    // 用数组存储内容，便于根据语言筛选条件显示
    const title = [data.title_cn, data.title_en, data.title_pt];
    const content = [data.content_cn, data.content_en, data.content_pt];
    const chosenHtml = content[chooseMode] || '';
    // 扣除內容容器左右 margin + padding，供 RenderHTML 計算寬度
    const htmlContentWidth = PAGE_WIDTH - scale(10) * 2 - scale(15) * 2;
    const htmlWithImages = useMemo(
        () => insertNewsImages(repalceHtmlToText(chosenHtml), data.imageUrls),
        [chosenHtml, data.imageUrls],
    );
    const htmlSource = useMemo(() => ({html: htmlWithImages}), [htmlWithImages]);
    // 查看器依正文出現順序列出內嵌與已插入嘅 common 圖片；超出段落數嘅獨立圖片補喺最後，點按後可左右滑動
    const viewerImageUrls = useMemo(
        () => {
            const urls = collectBulletinImageUrls(htmlWithImages);
            const seenKeys = new Set(urls.map(getNewsImageKey));
            (data.imageUrls || []).forEach(url => {
                const key = getNewsImageKey(url);
                if (url && key && !seenKeys.has(key)) {
                    seenKeys.add(key);
                    urls.push(url);
                }
            });
            return urls;
        },
        [data.imageUrls, htmlWithImages],
    );
    const htmlRenderersProps = useMemo(
        () => ({
            a: {
                onPress: (_event, href) => {
                    if (!href || href.startsWith('#')) {
                        return;
                    }
                    handleHyperLink(href);
                },
            },
            img: {
                enableExperimentalPercentWidth: true,
                initialDimensions: {
                    width: Math.min(htmlContentWidth, scale(260)),
                    height: verticalScale(160),
                },
                onPress: ({parentUrl, sourceUrl}) => {
                    const action = getImagePressAction({
                        parentUrl,
                        sourceUrl,
                        imageUrls: viewerImageUrls,
                    });
                    if (!action) {
                        return;
                    }
                    if (action.type === 'image') {
                        imageScrollViewer.current?.handleOpenImage(action.index);
                        return;
                    }
                    handleHyperLink(action.url);
                },
            },
        }),
        [handleHyperLink, htmlContentWidth, viewerImageUrls],
    );

    return (
        <View style={{ backgroundColor: bg_color, flex: 1 }}>
            <ScrollView
                contentInsetAdjustmentBehavior={'automatic'}>
                {/* 標題 + 語言／日期（編輯式頭區，自然換行） */}
                <View style={styles.headerBlock}>
                    <Text
                        style={styles.title}
                        selectable={true}
                        textBreakStrategy="balanced">
                        {title[chooseMode]}
                    </Text>
                    <View style={styles.metaRow}>
                        {languageSegmentOptions.length > 0 ? (
                            <NativeHeaderSegmentControl
                                options={languageSegmentOptions}
                                selectedIndex={languageSegmentSelectedIndex}
                                onChange={(segIdx) => {
                                    const opt = languageSegmentOptions[segIdx];
                                    if (!opt || opt.langIndex === chooseMode) {
                                        return;
                                    }
                                    setChooseMode(opt.langIndex);
                                }}
                                compact
                            />
                        ) : (
                            <View />
                        )}
                        <Text style={styles.date}>
                            {moment
                                .tz(data.lastModified, 'Asia/Macau')
                                .format('YYYY/MM/DD')}
                        </Text>
                    </View>
                    {fallback === 'error' ? (
                        <InlineRetry style={{ marginTop: verticalScale(10) }} message={t('未能更新新聞，現顯示本機副本')}
                            actionLabel={t('重試')} onRetry={retry} />
                    ) : fallback === 'missing' ? (
                        <Text style={[styles.date, { marginLeft: 0, marginTop: verticalScale(10) }]}>
                            {t('這篇新聞已不在近期列表，現顯示本機副本')}
                        </Text>
                    ) : null}
                </View>

                {/* 正文 */}
                <View style={styles.contentContainer}>
                    <RenderHTML
                        source={htmlSource}
                        contentWidth={htmlContentWidth}
                        pressableHightlightColor={theme.pressOverlay}
                        baseStyle={{
                            ...uiStyle.defaultText,
                            fontFamily: BODY_FONT,
                            color: black.second,
                            lineHeight: scale(22),
                        }}
                        tagsStyles={htmlStyles}
                        // 忽略後台寫死的表格高寬，避免文字被裁切、超出螢幕
                        ignoredStyles={NEWS_IGNORED_STYLES}
                        renderers={{img: BulletinImageRenderer}}
                        renderersProps={htmlRenderersProps}
                        defaultTextProps={{selectable: true}}
                    />
                </View>

                {/* 彈出層展示圖片查看器 */}
                <ARKImageView
                    ref={imageScrollViewer}
                    imageUrls={viewerImageUrls}
                />

                <View style={{ marginBottom: scale(50) }} />
            </ScrollView>
        </View>
    );
};

export default NewsDetail;
