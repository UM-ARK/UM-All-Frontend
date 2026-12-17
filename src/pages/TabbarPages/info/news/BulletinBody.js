import React, { memo, useContext, useMemo } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import RenderHTML, {
    IMGElementContainer,
    IMGElementContentError,
    useIMGElementProps,
    useIMGElementState,
    useRendererProps,
} from '@native-html/render';
import { scale, verticalScale } from 'react-native-size-matters';

import ScalePressable from '../../../../components/ScalePressable';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { ANDROID_UI_FONT_FAMILY } from '../../../../components/typography';

import BulletinTable, { CellWidth } from './BulletinTable';

const BODY_FONT = Platform.select({ android: ANDROID_UI_FONT_FAMILY, default: undefined });
const CODE_FONT = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
const IGNORED_STYLES = ['height', 'width', 'minWidth', 'maxWidth'];
const IMG_SRC_PATTERN = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;

const decodeHtmlAttribute = value => String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');

export const resolveBulletinUrl = (value, baseUrl) => {
    if (typeof value !== 'string') {
        return '';
    }
    const raw = decodeHtmlAttribute(value).trim();
    if (!raw) {
        return '';
    }
    try {
        return new URL(raw, baseUrl || undefined).href;
    } catch {
        return raw;
    }
};

export const collectBulletinImageUrls = (html, baseUrl) => {
    if (!html) {
        return [];
    }
    const urls = [];
    const seen = new Set();
    IMG_SRC_PATTERN.lastIndex = 0;
    let match = IMG_SRC_PATTERN.exec(html);
    while (match) {
        const src = match[1] ?? match[2] ?? match[3] ?? '';
        const resolved = resolveBulletinUrl(src, baseUrl);
        if (
            resolved
            && !resolved.startsWith('#')
            && !/^(?:javascript|data|blob):/i.test(resolved)
            && !seen.has(resolved)
        ) {
            seen.add(resolved);
            urls.push(resolved);
        }
        match = IMG_SRC_PATTERN.exec(html);
    }
    return urls;
};

export const getImagePressAction = ({ parentUrl, sourceUrl, baseUrl, imageUrls }) => {
    const rawParent = typeof parentUrl === 'string' ? parentUrl.trim() : '';
    const rawSource = typeof sourceUrl === 'string' ? sourceUrl.trim() : '';
    const parent = rawParent && !rawParent.startsWith('#')
        ? resolveBulletinUrl(rawParent, baseUrl)
        : '';
    const source = rawSource && !rawSource.startsWith('#')
        ? resolveBulletinUrl(rawSource, baseUrl)
        : '';

    if (parent) {
        const parentIndex = imageUrls.indexOf(parent);
        if (parentIndex >= 0) {
            return { type: 'image', index: parentIndex };
        }
    }
    if (source) {
        const sourceIndex = imageUrls.indexOf(source);
        if (sourceIndex >= 0) {
            return { type: 'image', index: sourceIndex };
        }
    }
    if (parent && !/^(?:javascript|data|blob):/i.test(parent)) {
        return { type: 'link', url: parent };
    }
    if (source && !/^(?:javascript|data|blob):/i.test(source)) {
        return { type: 'link', url: source };
    }
    return null;
};

export const BulletinImageRenderer = props => {
    const { theme } = useTheme();
    const imageProps = useIMGElementProps(props);
    const rendererProps = useRendererProps('img');
    const cell = useContext(CellWidth);
    const state = useIMGElementState(cell ? { ...imageProps, contentWidth: cell.width } : imageProps);
    const parentUrl = props.tnode?.parent?.attributes?.href;
    const sourceUrl = imageProps.source?.uri;

    const handlePress = event => {
        event?.stopPropagation?.();
        rendererProps.onPress?.({ parentUrl, sourceUrl });
    };

    if (cell?.gallery && cell.width < imageProps.contentWidth && state.type !== 'error') {
        return (
            <ScalePressable
                accessibilityRole="imagebutton"
                accessibilityLabel={state.alt || undefined}
                onPress={handlePress}
                style={styles.imagePressable}>
                <Image
                    source={{ uri: sourceUrl }}
                    style={{ width: cell.width, height: cell.width * 1.25 }}
                    contentFit="contain"
                    placeholder={theme.imagePlaceholder}
                />
            </ScalePressable>
        );
    }

    if (state.type === 'error') {
        return (
            <IMGElementContainer style={state.containerStyle} onPress={handlePress}>
                <IMGElementContentError {...state} />
            </IMGElementContainer>
        );
    }

    return (
        <ScalePressable
            accessibilityRole="imagebutton"
            accessibilityLabel={state.alt || undefined}
            onPress={handlePress}
            style={[state.containerStyle, styles.imagePressable]}>
            <Image
                source={{ uri: state.source?.uri }}
                style={[
                    state.dimensions,
                    state.type === 'success' ? state.imageStyle : null,
                ]}
                contentFit="contain"
                placeholder={theme.imagePlaceholder}
                placeholderContentFit="contain"
                transition={200}
                accessibilityLabel={state.alt || undefined}
            />
        </ScalePressable>
    );
};

const htmlRenderers = { img: BulletinImageRenderer, table: BulletinTable };
const defaultTextProps = { selectable: true };

const BulletinBody = memo(function BulletinBody({
    section,
    baseUrl,
    contentWidth,
    imageUrls,
    onOpenImage,
    onOpenLink,
}) {
    const { theme } = useTheme();
    const html = section?.html || '';
    const resolvedImageUrls = useMemo(
        () => (Array.isArray(imageUrls) ? imageUrls : []),
        [imageUrls],
    );
    const source = useMemo(() => ({ html, baseUrl }), [baseUrl, html]);
    const baseStyle = useMemo(() => ({
        ...uiStyle.defaultText,
        fontFamily: BODY_FONT,
        color: theme.black.second,
        fontSize: scale(15),
        lineHeight: scale(23),
    }), [theme.black.second]);
    const htmlStyles = useMemo(() => {
        const borderColor = theme.tonal.primary30;
        const textColor = theme.black.second;
        const headingColor = theme.black.main;
        const linkColor = theme.themeColor;
        return {
            p: {
                ...uiStyle.defaultText,
                fontFamily: BODY_FONT,
                color: textColor,
                fontSize: scale(15),
                lineHeight: scale(23),
                marginTop: 0,
                marginBottom: scale(9),
                textAlign: 'justify',
            },
            div: {
                ...uiStyle.defaultText,
                fontFamily: BODY_FONT,
                color: textColor,
                fontSize: scale(15),
                lineHeight: scale(23),
                marginBottom: scale(9),
                textAlign: 'justify',
            },
            span: {
                ...uiStyle.defaultText,
                fontFamily: BODY_FONT,
                color: textColor,
                fontSize: scale(15),
                lineHeight: scale(23),
            },
            a: {
                ...uiStyle.defaultText,
                fontFamily: BODY_FONT,
                color: linkColor,
                textDecorationLine: 'underline',
            },
            strong: {
                fontFamily: BODY_FONT,
                fontWeight: '700',
                color: headingColor,
            },
            b: {
                fontFamily: BODY_FONT,
                fontWeight: '700',
                color: headingColor,
            },
            em: {
                fontStyle: 'italic',
                color: textColor,
            },
            h1: {
                fontFamily: BODY_FONT,
                fontWeight: '700',
                fontSize: scale(21),
                lineHeight: scale(28),
                color: headingColor,
                marginTop: scale(6),
                marginBottom: scale(8),
            },
            h2: {
                fontFamily: BODY_FONT,
                fontWeight: '700',
                fontSize: scale(19),
                lineHeight: scale(26),
                color: headingColor,
                marginTop: scale(6),
                marginBottom: scale(7),
            },
            h3: {
                fontFamily: BODY_FONT,
                fontWeight: '600',
                fontSize: scale(17),
                lineHeight: scale(24),
                color: headingColor,
                marginTop: scale(4),
                marginBottom: scale(6),
            },
            h4: {
                fontFamily: BODY_FONT,
                fontWeight: '600',
                fontSize: scale(15),
                lineHeight: scale(22),
                color: headingColor,
                marginTop: scale(4),
                marginBottom: scale(5),
            },
            ul: {
                marginTop: 0,
                marginBottom: scale(9),
                paddingLeft: scale(20),
            },
            ol: {
                marginTop: 0,
                marginBottom: scale(9),
                paddingLeft: scale(20),
            },
            li: {
                fontFamily: BODY_FONT,
                color: textColor,
                fontSize: scale(15),
                lineHeight: scale(22),
                marginBottom: scale(4),
            },
            blockquote: {
                backgroundColor: theme.tonal.primary08,
                borderLeftColor: linkColor,
                borderLeftWidth: scale(3),
                paddingHorizontal: scale(10),
                paddingVertical: scale(8),
                marginVertical: scale(8),
            },
            pre: {
                backgroundColor: theme.tonal.primary08,
                borderRadius: scale(8),
                padding: scale(10),
                marginVertical: scale(8),
            },
            code: {
                fontFamily: CODE_FONT,
                color: headingColor,
                fontSize: scale(13),
                backgroundColor: theme.tonal.primary08,
            },
            th: {
                fontWeight: '700', color: headingColor, fontSize: scale(13), lineHeight: scale(19),
            },
            td: {
                color: textColor, fontSize: scale(13), lineHeight: scale(19), textAlign: 'center',
            },
            hr: {
                backgroundColor: borderColor,
                height: StyleSheet.hairlineWidth,
                marginVertical: scale(12),
            },
        };
    }, [theme.black.main, theme.black.second, theme.themeColor, theme.tonal.primary08, theme.tonal.primary30]);
    const renderersProps = useMemo(() => {
        const initialWidth = contentWidth > 0
            ? Math.min(contentWidth, scale(260))
            : scale(260);
        return {
            a: {
                onPress: (event, href) => {
                    event?.stopPropagation?.();
                    const raw = typeof href === 'string' ? href.trim() : '';
                    if (!raw || raw.startsWith('#')) {
                        return;
                    }
                    const resolved = resolveBulletinUrl(raw, baseUrl);
                    if (!resolved || /^(?:javascript|data|blob):/i.test(resolved)) {
                        return;
                    }
                    onOpenLink?.(resolved);
                },
            },
            img: {
                enableExperimentalPercentWidth: true,
                initialDimensions: {
                    width: initialWidth,
                    height: verticalScale(160),
                },
                onPress: ({ parentUrl, sourceUrl }) => {
                    const action = getImagePressAction({
                        parentUrl,
                        sourceUrl,
                        baseUrl,
                        imageUrls: resolvedImageUrls,
                    });
                    if (!action) {
                        return;
                    }
                    if (action.type === 'image') {
                        onOpenImage?.(action.index);
                        return;
                    }
                    onOpenLink?.(action.url);
                },
            },
        };
    }, [baseUrl, contentWidth, onOpenImage, onOpenLink, resolvedImageUrls]);

    return (
        <RenderHTML
            source={source}
            contentWidth={contentWidth}
            pressableHightlightColor={theme.pressOverlay}
            baseStyle={baseStyle}
            tagsStyles={htmlStyles}
            ignoredStyles={IGNORED_STYLES}
            renderers={htmlRenderers}
            renderersProps={renderersProps}
            defaultTextProps={defaultTextProps}
        />
    );
});

const styles = StyleSheet.create({
    imagePressable: {
        marginVertical: verticalScale(6),
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default BulletinBody;
