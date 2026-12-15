import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { View, Dimensions, ScrollView, StyleSheet, Linking, Platform } from 'react-native';

import Text from '../../../../components/AppText';
import { recordCampusRead } from '../../../../utils/campusSubscription';
import { useTheme, themes, uiStyle, ThemeContext } from '../../../../components/ThemeContext';
import { ANDROID_UI_FONT_FAMILY } from '../../../../components/typography';
import ARKImageView from '../../../../components/ARKImageView';
import { openLink } from '../../../../utils/browser';
import { trigger } from '../../../../utils/trigger';
import NativeHeaderSegmentControl from '../../../../components/NativeHeaderSegmentControl';
import ScalePressable from '../../../../components/ScalePressable';
import { pickDefaultDetailLanguageIndex } from '../utils/umDetailLanguage';

import { Image } from 'expo-image';
import { FlatGrid } from 'react-native-super-grid';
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

const { height: PAGE_HEIGHT } = Dimensions.get('window');
const { width: PAGE_WIDTH } = Dimensions.get('window');

const NewsDetail = ({ route, navigation }) => {
    const { t, i18n } = useTranslation();
    const currentLanguage = i18n.resolvedLanguage || i18n.language;
    const { theme } = useTheme();
    const { white, black, viewShadow, bg_color, themeColor, imagePlaceholder } = theme;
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

    // 獲取上級路由傳遞的參數
    const newsData = route.params.data;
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

    // 自適應圖片寬度
    let COMPONENT_WIDTH = PAGE_WIDTH * 0.25;
    if (imageUrls.length === 2) {
        COMPONENT_WIDTH = PAGE_WIDTH * 0.4;
    } else if (imageUrls.length < 2) {
        COMPONENT_WIDTH = PAGE_WIDTH * 0.85;
    }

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

    useLayoutEffect(() => {
        navigation.setOptions({ headerTitle: t('澳大新聞') });
    }, [navigation, t]);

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

    const handleHyperLink = (url) => {
        if (!url || url.startsWith('#')) {
            return;
        }
        if (url.includes('mailto:')) {
            Linking.openURL(url);
        } else if (url.includes('http')) {
            openLink(url);
        }
    };

    // 用数组存储内容，便于根据语言筛选条件显示
    const title = [data.title_cn, data.title_en, data.title_pt];
    const content = [data.content_cn, data.content_en, data.content_pt];
    const chosenHtml = content[chooseMode] || '';
    // 扣除內容容器左右 margin + padding，供 RenderHTML 計算寬度
    const htmlContentWidth = PAGE_WIDTH - scale(10) * 2 - scale(15) * 2;
    const htmlSource = useMemo(
        () => ({html: repalceHtmlToText(chosenHtml)}),
        [chosenHtml],
    );
    const htmlRenderersProps = useMemo(
        () => ({
            a: {
                onPress: (_event, href) => {
                    if (!href || href.startsWith('#')) {
                        return;
                    }
                    trigger();
                    handleHyperLink(href);
                },
            },
        }),
        [],
    );

    return (
        <View style={{ backgroundColor: bg_color, flex: 1 }}>
            <ScrollView
                // 該頁面是圖片置頂，所以iOS26也無需調整inset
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
                                    trigger('selection');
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
                </View>

                {/* 圖片展示 */}
                <FlatGrid
                    itemDimension={COMPONENT_WIDTH}
                    data={data.imageUrls}
                    spacing={scale(15)}
                    renderItem={({ item, index }) => (
                        <ScalePressable
                            key={index}
                            style={{
                                width: COMPONENT_WIDTH,
                                height: COMPONENT_WIDTH,
                                backgroundColor: bg_color,
                                borderRadius: scale(10),
                                overflow: 'hidden',
                                ...viewShadow,
                            }}
                            onPress={() => {
                                trigger();
                                imageScrollViewer.current.handleOpenImage(index);
                            }}>
                            <Image
                                source={item}
                                style={{ width: '100%', height: '100%' }}
                                contentFit="cover"
                                placeholder={imagePlaceholder}
                                placeholderContentFit="cover"
                                transition={200}
                            />
                        </ScalePressable>
                    )}
                    itemContainerStyle={{
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                    scrollEnabled={false}
                />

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
                        renderersProps={htmlRenderersProps}
                        defaultTextProps={{selectable: true}}
                    />
                </View>

                {/* 彈出層展示圖片查看器 */}
                <ARKImageView
                    ref={imageScrollViewer}
                    imageUrls={data.imageUrls}
                />

                <View style={{ marginBottom: scale(50) }} />
            </ScrollView>
        </View>
    );
};

export default NewsDetail;
