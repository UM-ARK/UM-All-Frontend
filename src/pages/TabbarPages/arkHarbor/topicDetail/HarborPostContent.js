import React, {
    memo,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    Image as NativeImage,
    Modal,
    Platform,
    Pressable,
    StyleSheet,
    View,
} from 'react-native';

import { Image } from 'expo-image';
import RenderHTML, {
    HTMLContentModel,
    HTMLElementModel,
    IMGElementContainer,
    IMGElementContentError,
    useIMGElementProps,
    useIMGElementState,
    useRendererProps,
} from '@native-html/render';
import { NavigationContext } from '@react-navigation/native';
import { Globe } from 'phosphor-react-native/src/icons/Globe';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { openLink } from '../../../../utils/browser';
import { APP_LINKING, parseArkAppLink, parseChatLink } from '../../../../utils/appLinks';
import ArkLinkCard, { LinkCopyButton } from '../components/ArkLinkCard';
import { preloadCourseLinkIndex } from '../../../../utils/harbor/harborCourseMentions';
import {
    groupConsecutiveHarborImages,
    replaceHarborEmojiImages,
    replaceHarborOneboxes,
    stripTrailingEmptyHarborHtml,
} from '../../../../utils/harbor/harborHtml';
import { hasHarborInteractiveContent } from '../../../../utils/harbor/harborPostEvent';
import { ARK_HARBOR, ARK_HARBOR_UPLOAD_URL } from '../../../../utils/pathMap';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import { getBubbleHighlight } from './harborBubbleQuotes';
import { getCampusLink, harborCampusLinkVisitors, harborLinkVisitors } from './harborLinkCards';
import {
    getHarborImagePressAction,
    normalizeHtmlUrl,
} from './harborTopicModels';
import styles from './styles';
import { headingText } from './wikiSections';

const iframeModel = HTMLElementModel.fromCustomModel({
    tagName: 'iframe',
    contentModel: HTMLContentModel.block,
    isOpaque: true,
});

// RenderHTML 預設把圖片視為區塊；Harbor emoji 需要留在文字流內。
const harborEmojiModel = HTMLElementModel.fromCustomModel({
    tagName: 'harbor-emoji',
    contentModel: HTMLContentModel.textual,
});

const harborImageGridModel = HTMLElementModel.fromCustomModel({
    tagName: 'harbor-image-grid',
    contentModel: HTMLContentModel.block,
});

const harborGridImgModel = HTMLElementModel.fromCustomModel({
    tagName: 'harbor-grid-img',
    contentModel: HTMLContentModel.block,
    isVoid: true,
});

const harborOneboxModel = HTMLElementModel.fromCustomModel({
    tagName: 'harbor-onebox',
    contentModel: HTMLContentModel.block,
    isOpaque: true,
});

const customHTMLElementModels = {
    'harbor-campus-link': HTMLElementModel.fromCustomModel({
        tagName: 'harbor-campus-link',
        contentModel: HTMLContentModel.block,
        isOpaque: true,
    }),
    'harbor-emoji': harborEmojiModel,
    'harbor-grid-img': harborGridImgModel,
    'harbor-image-grid': harborImageGridModel,
    'harbor-onebox': harborOneboxModel,
    iframe: iframeModel,
};

const HARBOR_IMAGE_GRID_COLUMNS = 3;

const HarborIframeRenderer = ({ tnode }) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const insets = useSafeAreaInsets();
    const embeddedWebViewRef = useRef(null);
    const [fullscreen, setFullscreen] = useState(false);
    const sourceUrl = normalizeHtmlUrl(tnode?.attributes?.src);
    const requestedHeight = Number(tnode?.attributes?.height);
    const height = Number.isFinite(requestedHeight)
        ? Math.min(
            Math.max(requestedHeight, verticalScale(180)),
            verticalScale(420),
        )
        : verticalScale(240);

    if (!sourceUrl) {
        return null;
    }

    const openFullscreen = () => {
        embeddedWebViewRef.current?.injectJavaScript(
            `document.querySelectorAll('video').forEach(video => video.pause()); true;`,
        );
        setFullscreen(true);
    };

    const closeFullscreen = () => {
        setFullscreen(false);
    };

    return (
        <>
            <View
                style={[
                    styles.iframeContainer,
                    { height, backgroundColor: theme.white },
                ]}>
                <WebView
                    ref={embeddedWebViewRef}
                    source={{ uri: sourceUrl }}
                    style={{ backgroundColor: theme.white }}
                    scrollEnabled={false}
                    allowsInlineMediaPlayback
                    allowsFullscreenVideo
                />
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('全螢幕播放')}
                    hitSlop={scale(8)}
                    onPress={openFullscreen}
                    style={({ pressed }) => [
                        styles.iframeExpandButton,
                        theme.floatingShadow,
                        {
                            backgroundColor: theme.trueWhite,
                            opacity: pressed ? 0.8 : 1,
                        },
                    ]}>
                    <PhosphorFeatureIcon
                        name="corners-out"
                        size={scale(22)}
                        color={theme.trueBlack}
                        weight="regular"
                    />
                </Pressable>
            </View>
            <Modal
                visible={fullscreen}
                animationType="fade"
                presentationStyle="fullScreen"
                statusBarTranslucent
                onRequestClose={closeFullscreen}>
                <View
                    style={[
                        styles.iframeFullscreenModal,
                        { backgroundColor: theme.trueBlack },
                    ]}>
                    {fullscreen ? (
                        <WebView
                            source={{ uri: sourceUrl }}
                            style={[
                                styles.iframeFullscreenWebView,
                                { backgroundColor: theme.trueBlack },
                            ]}
                            scrollEnabled={false}
                            allowsInlineMediaPlayback
                            allowsFullscreenVideo
                        />
                    ) : null}
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('關閉')}
                        hitSlop={scale(8)}
                        onPress={closeFullscreen}
                        style={({ pressed }) => [
                            styles.iframeFullscreenClose,
                            theme.floatingShadow,
                            {
                                top: Math.max(insets.top, verticalScale(12)),
                                backgroundColor: theme.trueWhite,
                                opacity: pressed ? 0.8 : 1,
                            },
                        ]}>
                        <PhosphorFeatureIcon
                            name="x"
                            size={scale(22)}
                            color={theme.trueBlack}
                            weight="regular"
                        />
                    </Pressable>
                </View>
            </Modal>
        </>
    );
};

const HarborEmojiRenderer = ({ tnode }) => {
    const sourceUrl = normalizeHtmlUrl(tnode?.attributes?.src);
    const label = tnode?.attributes?.alt || '';

    if (!sourceUrl) {
        return label ? <Text>{label}</Text> : null;
    }

    return (
        <NativeImage
            source={{ uri: sourceUrl }}
            style={styles.inlineEmoji}
            resizeMode="contain"
            accessible={Boolean(label)}
            accessibilityLabel={label || undefined}
        />
    );
};

const HarborImageRenderer = props => {
    const { theme } = useTheme();
    const imageProps = useIMGElementProps(props);
    const rendererProps = useRendererProps('img');
    // Discourse 本機 cooked 圖是 //localhost:4200/...；RenderHTML 只補協定不改 host。
    // 安卓模擬器必須改寫成 10.0.2.2，否則 Image.getSize 失敗、只剩 alt「活動海報」。
    const parentUrl = normalizeHtmlUrl(props.tnode?.parent?.attributes?.href);
    const sourceUrl = ARK_HARBOR_UPLOAD_URL(
        normalizeHtmlUrl(imageProps.source?.uri),
    );
    const resolvedImageProps = sourceUrl
        ? {
            ...imageProps,
            source: {
                ...imageProps.source,
                uri: sourceUrl,
            },
        }
        : imageProps;
    const state = useIMGElementState(resolvedImageProps);
    const onImageError = rendererProps.onImageError;
    useEffect(() => {
        if (state.type === 'error') {
            onImageError?.();
        }
    }, [onImageError, state.type]);

    if (state.type === 'error') {
        return (
            <IMGElementContainer
                style={state.containerStyle}
                onPress={() =>
                    rendererProps.onPress?.({ parentUrl, sourceUrl })
                }>
                <IMGElementContentError {...state} />
            </IMGElementContainer>
        );
    }

    return (
        <IMGElementContainer
            style={state.containerStyle}
            onPress={() => rendererProps.onPress?.({ parentUrl, sourceUrl })}>
            <Image
                source={{ uri: state.source?.uri }}
                onError={onImageError}
                style={[
                    state.dimensions,
                    state.type === 'success' ? state.imageStyle : null,
                ]}
                contentFit="cover"
                placeholder={theme.imagePlaceholder}
                placeholderContentFit="cover"
                transition={300}
                accessibilityLabel={state.alt || undefined}
            />
        </IMGElementContainer>
    );
};

const collectHarborGridImages = tnode => {
    const images = [];
    const walk = node => {
        if (!node) {
            return;
        }
        if (node.tagName === 'harbor-grid-img') {
            const src = ARK_HARBOR_UPLOAD_URL(
                normalizeHtmlUrl(node.attributes?.src),
            );
            const href = normalizeHtmlUrl(node.attributes?.href) || src;
            if (src) {
                images.push({
                    src,
                    href,
                    alt: node.attributes?.alt || '',
                });
            }
            return;
        }
        node.children?.forEach(walk);
    };
    walk(tnode);
    return images;
};

const HarborImageGridRenderer = ({ tnode }) => {
    const { theme } = useTheme();
    const rendererProps = useRendererProps('harbor-image-grid');
    const contentWidth = Number(rendererProps?.contentWidth) || 0;
    const onPressImage = rendererProps?.onPressImage;
    const images = useMemo(() => collectHarborGridImages(tnode), [tnode]);
    const gap = scale(4);
    const cellSize =
        contentWidth > 0
            ? Math.floor(
                (contentWidth - gap * (HARBOR_IMAGE_GRID_COLUMNS - 1)) /
                HARBOR_IMAGE_GRID_COLUMNS,
            )
            : scale(100);

    if (images.length === 0) {
        return null;
    }

    return (
        <View style={[styles.imageGrid, { gap }]}>
            {images.map((image, index) => (
                <Pressable
                    key={`${image.href || image.src}-${index}`}
                    accessibilityRole="imagebutton"
                    accessibilityLabel={image.alt || undefined}
                    onPress={() => onPressImage?.(image)}
                    style={({ pressed }) => [
                        styles.imageGridItem,
                        {
                            width: cellSize,
                            height: cellSize,
                            opacity: pressed ? 0.85 : 1,
                        },
                    ]}>
                    <Image
                        source={{ uri: image.src }}
                        onError={rendererProps?.onImageError}
                        style={styles.imageGridImage}
                        contentFit="cover"
                        placeholder={theme.imagePlaceholder}
                        placeholderContentFit="cover"
                        transition={300}
                        accessibilityLabel={image.alt || undefined}
                    />
                </Pressable>
            ))}
        </View>
    );
};

const HarborOneboxRenderer = ({ tnode }) => {
    const rendererProps = useRendererProps('harbor-onebox');
    const onPressLink = rendererProps?.onPressLink;
    const compact = Boolean(rendererProps?.compact);

    const url = normalizeHtmlUrl(tnode?.attributes?.url);
    const domain = tnode?.attributes?.domain || url;
    const originalTitle = tnode?.attributes?.title;
    const description = tnode?.attributes?.description || '';
    const part = useMemo(() => {
        const appLink = parseChatLink(url);
        if (!appLink) {return null;}
        const generic = !originalTitle || originalTitle === domain || originalTitle === url ||
            /^(?:ARK ALL|Harbor|Wiki|課程|活動|組織|社團|澳大公告|澳大新聞|澳大活動|Harbor 帖子)\s*(?:#?\w+)?(?: · ARK ALL)?$/i.test(originalTitle);
        return { appLink, title: generic ? '' : originalTitle, fallbackDescription: description };
    }, [description, domain, originalTitle, url]);
    if (!url) {return null;}
    if (part) {
        return <ArkLinkCard part={part} onPressLink={onPressLink} variant={compact ? 'reply' : 'post'} />;
    }

    return (
        <ExternalLinkCard
            key={url}
            url={url}
            title={originalTitle || url}
            domain={domain}
            iconUrl={normalizeHtmlUrl(tnode?.attributes?.icon)}
            description={compact ? '' : description}
            onPressLink={onPressLink}
        />
    );
};

const ExternalLinkCard = ({ url, title, domain, iconUrl, description, onPressLink }) => {
    const { theme } = useTheme();
    const [iconFailed, setIconFailed] = useState(false);
    const handleOpen = () => {
        onPressLink?.(url);
    };

    return (
        <ScalePressable
            accessibilityRole="link"
            accessibilityLabel={title}
            onPress={handleOpen}
            style={[
                styles.oneboxCard,
                theme.viewShadow,
                {
                    backgroundColor: theme.white,
                },
            ]}>
            <View style={styles.oneboxHeaderRow}>
                <View
                    style={[
                        styles.oneboxIconWrap,
                        { backgroundColor: theme.tonal.primary08 },
                    ]}>
                    {iconUrl && !iconFailed ? (
                        <Image
                            source={{ uri: iconUrl }}
                            style={styles.oneboxIconImage}
                            contentFit="contain"
                            onError={() => setIconFailed(true)}
                        />
                    ) : (
                        <Globe
                            size={scale(18)}
                            color={theme.themeColor}
                            weight="duotone"
                        />
                    )}
                </View>
                <View style={styles.oneboxHeaderText}>
                    <Text
                        numberOfLines={2}
                        style={[
                            styles.oneboxTitle,
                            { color: theme.black.main },
                        ]}>
                        {title}
                    </Text>
                    <Text
                        numberOfLines={1}
                        style={[
                            styles.oneboxDomain,
                            { color: theme.black.third },
                        ]}>
                        {domain}
                    </Text>
                </View>
                <LinkCopyButton url={url} />
            </View>
            {description ? (
                <Text
                    numberOfLines={2}
                    style={[
                        styles.oneboxDescription,
                        { color: theme.black.second },
                    ]}>
                    {description}
                </Text>
            ) : null}
        </ScalePressable>
    );
};

const HarborAnchorRenderer = ({ InternalRenderer, ...props }) => {
    const { tnode } = props;
    const href = tnode.attributes.href;
    const inlineLink = tnode.type !== 'block' && href && APP_LINKING.prefixes.some(prefix => href.startsWith(prefix))
        ? parseArkAppLink(href) : null;
    return (
        <>
            <InternalRenderer {...props} />
            {inlineLink ? <LinkCopyButton key={href} url={inlineLink.url} inline /> : null}
        </>
    );
};

const HarborCampusLink = ({ tnode }) => {
    const navigation = React.useContext(NavigationContext);
    const { theme } = useTheme();
    const { t } = useTranslation('features');
    const point = getCampusLink(tnode.domNode);
    if (!point || !navigation) {return null;}

    const label = point.label || `${point.lat}, ${point.lng}`;
    return (
        <ScalePressable
            accessibilityRole="button"
            style={[styles.interactiveFallback, { backgroundColor: theme.tonal.primary15, marginTop: verticalScale(4) }]}
            onPress={event => {
                event?.stopPropagation?.();
                navigation.navigate('CampusMap', { point });
            }}>
            <PhosphorFeatureIcon name="map-pin" size={scale(16)} color={theme.accentForeground} />
            <Text style={[styles.interactiveFallbackText, { color: theme.accentForeground, flexShrink: 1 }]}>
                {t('在校園地圖查看')} · {label}
            </Text>
        </ScalePressable>
    );
};

const htmlRenderers = {
    a: HarborAnchorRenderer,
    'harbor-campus-link': HarborCampusLink,
    'harbor-emoji': HarborEmojiRenderer,
    'harbor-image-grid': HarborImageGridRenderer,
    'harbor-onebox': HarborOneboxRenderer,
    iframe: HarborIframeRenderer,
    img: HarborImageRenderer,
};

// 量度原句所在的區塊。行內文字在原生端可能沒有獨立的 View。
const QuoteAnchor = ({ InternalRenderer, ...props }) => {
    const { anchor, onHighlightLayout } = useRendererProps('harbor-quote-hit');
    const ref = useRef(null);
    if (props.tnode.domNode !== anchor || !onHighlightLayout) {
        return <InternalRenderer {...props} />;
    }
    const measure = () => {
        const view = ref.current;
        view?.measureInWindow((x, y, width, height) => {
            if (ref.current === view && height > 0 && Number.isFinite(y)) {
                onHighlightLayout(y);
            }
        });
    };
    return (
        <InternalRenderer
            {...props}
            viewProps={{ ...props.viewProps, ref, collapsable: false, onLayout: measure }}
        />
    );
};

const WikiRegistry = React.createContext(null);

const WikiHeading = ({ TDefaultRenderer, ...props }) => {
    const registry = React.useContext(WikiRegistry);
    const ref = useRef(null);
    const { tnode } = props;
    useEffect(() => {
        const title = headingText(tnode).replace(/\s+/g, ' ').trim();
        if (title && ref.current) {
            return registry.add(ref.current, {
                title,
                level: Number(tnode.tagName.slice(1)),
            });
        }
    }, [registry, tnode]);
    return (
        <View ref={ref} collapsable={false} onLayout={registry.measure}>
            <TDefaultRenderer {...props} />
        </View>
    );
};

const wikiRenderers = {
    ...htmlRenderers,
    h1: WikiHeading,
    h2: WikiHeading,
    h3: WikiHeading,
    h4: WikiHeading,
    h5: WikiHeading,
    h6: WikiHeading,
};

const HarborPostContent = memo(
    ({
        cooked,
        wikiRegistry,
        showCampusLinks = false,
        highlightText,
        onHighlightLayout,
        contentWidth,
        imageUrls,
        onImageError,
        onOpenImage,
        onPressLink,
        postUrl,
        forceInteractiveFallback = false,
        // 回覆帖用較小字級，主帖維持預設
        compact = false,
        children,
    }) => {
        const { theme } = useTheme();
        const { t } = useTranslation('harbor');
        const { black, disabled, themeColor, tonal, white } = theme;
        const normalizedCooked = useMemo(() => {
            return stripTrailingEmptyHarborHtml(
                groupConsecutiveHarborImages(
                    replaceHarborOneboxes(
                        replaceHarborEmojiImages(cooked || ''),
                    ),
                ),
            );
        }, [cooked]);
        useEffect(() => {
            // 回覆或只顯示連結標題的帖子未必會觸發首樓課號識別。
            if (APP_LINKING.prefixes.some(prefix => normalizedCooked.includes(`${prefix}/course/`))) {
                preloadCourseLinkIndex();
            }
        }, [normalizedCooked]);
        const visitors = Platform.OS !== 'web' && showCampusLinks && normalizedCooked.includes('data-ark-map')
            ? harborCampusLinkVisitors : harborLinkVisitors;
        const highlight = useMemo(() => {
            if (wikiRegistry || !highlightText) {return null;}
            const result = getBubbleHighlight(normalizedCooked, highlightText);
            // 引用定位直接傳入 DOM，會略過 RenderHTML 的解析回調。
            if (result) {visitors.onDocument(result.dom);}
            return result;
        }, [highlightText, normalizedCooked, visitors, wikiRegistry]);
        const renderers = useMemo(() => {
            if (wikiRegistry) {
                return wikiRenderers;
            }
            return highlight
                ? { ...htmlRenderers, [highlight.anchor.name]: QuoteAnchor }
                : htmlRenderers;
        }, [highlight, wikiRegistry]);
        const requiresInteractiveFallback = useMemo(() => {
            return (
                forceInteractiveFallback || hasHarborInteractiveContent(cooked)
            );
        }, [cooked, forceInteractiveFallback]);

        const bodyFontSize = scale(compact ? 13 : 14);
        // compact 回覆用更緊行高，避免短文下方被撐出大塊空白
        const bodyLineHeight = scale(compact ? 17 : 21);

        const baseStyle = useMemo(
            () => ({
                ...uiStyle.defaultText,
                color: black.second,
                fontSize: bodyFontSize,
                lineHeight: bodyLineHeight,
                margin: 0,
                padding: 0,
            }),
            [black.second, bodyFontSize, bodyLineHeight],
        );

        const tagsStyles = useMemo(
            () => ({
                body: {
                    color: black.second,
                    margin: 0,
                    padding: 0,
                },
                div: {
                    marginTop: 0,
                    marginBottom: 0,
                },
                p: {
                    marginTop: 0,
                    // compact 去掉段底距，避免短回覆下方被撐高
                    marginBottom: compact ? 0 : verticalScale(4),
                },
                a: {
                    color: themeColor,
                    fontSize: scale(12),
                    lineHeight: scale(18),
                    textDecorationLine: 'underline',
                },
                h1: {
                    color: black.main,
                    fontSize: scale(21),
                    lineHeight: scale(28),
                    marginTop: verticalScale(10),
                    marginBottom: verticalScale(8),
                },
                h2: {
                    color: black.main,
                    fontSize: scale(18),
                    lineHeight: scale(25),
                    marginTop: verticalScale(9),
                    marginBottom: verticalScale(7),
                },
                h3: {
                    color: black.main,
                    fontSize: scale(16),
                    lineHeight: scale(23),
                    marginTop: verticalScale(8),
                    marginBottom: verticalScale(6),
                },
                blockquote: {
                    backgroundColor: tonal.primary08,
                    borderLeftColor: themeColor,
                    borderLeftWidth: scale(3),
                    paddingHorizontal: scale(10),
                    paddingVertical: verticalScale(8),
                    marginVertical: verticalScale(8),
                },
                pre: {
                    color: black.second,
                    backgroundColor: tonal.primary08,
                    borderColor: disabled,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderRadius: scale(8),
                    padding: scale(10),
                    marginVertical: verticalScale(8),
                },
                code: {
                    color: black.second,
                    backgroundColor: tonal.primary15,
                    fontFamily: 'monospace',
                },
                img: {
                    borderRadius: scale(8),
                    marginVertical: verticalScale(5),
                    // 限制單圖高度，避免多圖／直圖把帖子撐得過長
                    maxHeight: verticalScale(200),
                },
                hr: {
                    backgroundColor: disabled,
                    height: StyleSheet.hairlineWidth,
                    marginVertical: verticalScale(10),
                },
                table: {
                    borderColor: disabled,
                    borderWidth: StyleSheet.hairlineWidth,
                    marginVertical: verticalScale(8),
                },
                th: {
                    color: black.main,
                    backgroundColor: tonal.primary15,
                    borderColor: disabled,
                    borderWidth: StyleSheet.hairlineWidth,
                    padding: scale(6),
                },
                td: {
                    color: black.second,
                    backgroundColor: white,
                    borderColor: disabled,
                    borderWidth: StyleSheet.hairlineWidth,
                    padding: scale(6),
                },
            }),
            [
                black.main,
                black.second,
                compact,
                disabled,
                themeColor,
                tonal.primary08,
                tonal.primary15,
                white,
            ],
        );

        const classesStyles = useMemo(
            () => ({
                ...(highlight ? {
                    'harbor-quote-hit': { backgroundColor: tonal.secondary50 },
                } : {}),
                meta: { display: 'none' },
                onebox: {
                    backgroundColor: tonal.primary08,
                    borderColor: disabled,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderRadius: scale(10),
                    padding: scale(10),
                    marginVertical: verticalScale(8),
                },
                quote: {
                    backgroundColor: tonal.primary08,
                    borderLeftColor: themeColor,
                    borderLeftWidth: scale(3),
                    padding: scale(10),
                    marginVertical: verticalScale(8),
                },
            }),
            [disabled, highlight, themeColor, tonal.primary08, tonal.secondary50],
        );

        const renderersProps = useMemo(
            () => ({
                ...(highlight ? {
                    'harbor-quote-hit': { anchor: highlight.anchor, onHighlightLayout },
                } : {}),
                a: {
                    onPress: (event, href) => {
                        event?.stopPropagation?.();
                        const normalizedUrl = normalizeHtmlUrl(href);
                        const imageIndex = imageUrls.indexOf(normalizedUrl);
                        if (imageIndex >= 0) {
                            onOpenImage(imageIndex);
                            return;
                        }

                        if (!normalizedUrl || normalizedUrl.startsWith('#')) {
                            return;
                        }

                        onPressLink(normalizedUrl);
                    },
                },
                img: {
                    enableExperimentalPercentWidth: true,
                    onImageError,
                    initialDimensions: {
                        width: Math.min(contentWidth, scale(240)),
                        height: verticalScale(160),
                    },
                    onPress: ({ parentUrl, sourceUrl }) => {
                        const action = getHarborImagePressAction({
                            parentUrl,
                            sourceUrl,
                            imageUrls,
                        });
                        if (action?.type === 'image') {
                            onOpenImage(action.imageIndex, normalizeHtmlUrl(sourceUrl));
                            return;
                        }
                        if (action?.type === 'link') {
                            onPressLink(action.url);
                        }
                    },
                },
                'harbor-image-grid': {
                    contentWidth,
                    onImageError,
                    onPressImage: ({ href, src }) => {
                        const action = getHarborImagePressAction({
                            parentUrl: href,
                            sourceUrl: src,
                            imageUrls,
                        });
                        if (action?.type === 'image') {
                            onOpenImage(action.imageIndex, normalizeHtmlUrl(src));
                            return;
                        }
                        if (action?.type === 'link') {
                            onPressLink(action.url);
                        }
                    },
                },
                'harbor-onebox': {
                    compact,
                    onPressLink,
                },
            }),
            [compact, contentWidth, highlight, imageUrls, onHighlightLayout, onImageError, onOpenImage, onPressLink],
        );

        return (
            <View>
                <WikiRegistry.Provider value={wikiRegistry}>
                    <RenderHTML
                        source={highlight
                            ? { dom: highlight.dom, baseUrl: ARK_HARBOR }
                            : { html: normalizedCooked, baseUrl: ARK_HARBOR }}
                        contentWidth={contentWidth}
                        pressableHightlightColor={theme.pressOverlay}
                        baseStyle={baseStyle}
                        tagsStyles={tagsStyles}
                        classesStyles={classesStyles}
                        renderers={renderers}
                        renderersProps={renderersProps}
                        customHTMLElementModels={customHTMLElementModels}
                        domVisitors={visitors}
                        ignoredDomTags={['svg']}
                        defaultTextProps={{
                            selectable: !compact,
                            style: styles.renderedText,
                        }}
                        enableExperimentalBRCollapsing
                        enableExperimentalGhostLinesPrevention
                        enableExperimentalMarginCollapsing
                    />
                </WikiRegistry.Provider>
                {children}
                {requiresInteractiveFallback ? (
                    <ScalePressable
                        onPress={() => {
                            console.warn(
                                '[HarborPostContent] Web fallback link:',
                                postUrl,
                            );
                            openLink({ URL: postUrl, mode: 'fullScreen' });
                        }}
                        style={[
                            styles.interactiveFallback,
                            {
                                backgroundColor: tonal.primary15,
                            },
                        ]}>
                        <PhosphorFeatureIcon
                            name="arrow-square-out"
                            size={scale(15)}
                            color={themeColor}
                            weight="regular"
                        />
                        <Text
                            style={[
                                styles.interactiveFallbackText,
                                { color: themeColor },
                            ]}>
                            {t('在 Web 查看完整詳情')}
                        </Text>
                    </ScalePressable>
                ) : null}
            </View>
        );
    },
);


export default HarborPostContent;
