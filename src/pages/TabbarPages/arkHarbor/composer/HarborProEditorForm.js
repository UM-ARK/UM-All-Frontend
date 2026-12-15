import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    ActivityIndicator,
    ScrollView,
    StyleSheet,
    Switch,
    View,
} from 'react-native';
import { File } from 'expo-file-system';
import Toast from 'react-native-simple-toast';
import { WebView } from 'react-native-webview';

import { isLiquidGlassSupported } from '../../../../utils/glassEffect';
import { useHeaderHeight } from '@react-navigation/elements';
import { scale, verticalScale } from 'react-native-size-matters';
import { useTranslation } from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import TextInput from '../../../../components/AppTextInput';
import { useTheme } from '../../../../components/ThemeContext';
import { trigger } from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import HarborCategoryIcon from '../components/HarborCategoryIcon';
import HarborCategoryPickerSheet from './HarborCategoryPickerSheet';
import HarborTagPickerSheet from './HarborTagPickerSheet';
import {
    applyMarkdownFormat,
    parseMarkdownSections,
    spliceMarkdownSection,
} from './harborProEditorUtils';
import {
    buildHarborWysiwygEditorHtml,
    markdownToWysiwygHtml,
} from './harborRichEditorHtml';
import HarborMapPickerModal from './HarborMapPickerModal';
import HarborProEditorToolbar from './HarborProEditorToolbar';
import { ARK_HARBOR } from '../../../../utils/pathMap';

const HarborProEditorForm = ({
    categorySheetRef,
    composer,
    imagesState,
    onOpenCategorySheet,
    onOpenTagSheet,
    onPressContext,
    onSelectCategory,
    proEditor,
    route,
    submit,
    tagSheetRef,
}) => {
    const { theme } = useTheme();
    const { t } = useTranslation('harbor');
    const headerHeight = useHeaderHeight();
    const {
        categories,
        categoryId,
        editMetadata,
        isEdit,
        isEditingFirstPost,
        isNewTopic,
        isTagCountValid,
        maximumPostLength,
        maximumTagCount,
        raw,
        selectedCategory,
        selectedTagNames,
        selectedTags,
        setRaw,
        setSelectedTags,
        setTitle,
        tags,
        title,
        visibleTextLength,
    } = composer;
    const {
        handleAddImages,
        hasReachedImageLimit,
        images,
        isPreparingImages,
        isUploadingImages,
    } = imagesState;
    const { isSubmitting, submitError } = submit;
    const {
        editReason,
        isAnonymousEdit,
        setEditReason,
        setIsAnonymousEdit,
    } = proEditor;

    const [editorReady, setEditorReady] = useState(false);
    const [editorMode, setEditorMode] = useState('wysiwyg');
    const [activeSectionIndex, setActiveSectionIndex] = useState(null);
    const [activeFormats, setActiveFormats] = useState({});
    const [mapModalState, setMapModalState] = useState({
        visible: false,
        mapId: null,
        initialRaw: '',
    });
    const sectionAnchorRef = useRef(null);
    const cursorRef = useRef({ start: 0, end: 0 });
    const localPreviews = useRef(new Map());
    const rawRef = useRef(raw);
    rawRef.current = raw;
    const webViewRef = useRef(null);
    const markdownFocusedRef = useRef(false);
    const lastWebViewRawRef = useRef(null);
    const editorModeRef = useRef(editorMode);
    editorModeRef.current = editorMode;
    const mapModalStateRef = useRef(mapModalState);
    mapModalStateRef.current = mapModalState;

    const canEditAnonymously = Boolean(
        editMetadata?.canEditAnonymously ??
        editMetadata?.can_edit_anonymously,
    );
    const canEditTopic = Boolean(
        route.params?.canEditTopic ??
        editMetadata?.canEditTopic ??
        editMetadata?.can_edit_topic ??
        editMetadata?.canEdit,
    );
    const isEncyclopediaContext = Boolean(
        route.params?.isEncyclopediaFirstPost ||
        route.params?.isWikiPost ||
        editMetadata?.isEncyclopedia ||
        editMetadata?.wiki,
    );
    const isRawOnlyEdit = Boolean(
        isEdit && (!canEditTopic || isAnonymousEdit),
    );
    const allowImageInsert = !isAnonymousEdit && !(
        isEncyclopediaContext && !canEditTopic
    );
    const showMetadataEditor =
        !isRawOnlyEdit && (isNewTopic || isEditingFirstPost);

    const sections = useMemo(() => parseMarkdownSections(raw), [raw]);
    const showSectionBar = sections.length >= 2;

    useEffect(() => {
        if (
            sectionAnchorRef.current &&
            sectionAnchorRef.current.end > raw.length
        ) {
            sectionAnchorRef.current = null;
            setActiveSectionIndex(null);
        }
    }, [raw]);

    const activeSection = useMemo(() => {
        if (activeSectionIndex == null) {
            return null;
        }
        return sections.find(section => section.index === activeSectionIndex) || null;
    }, [activeSectionIndex, sections]);

    useEffect(() => {
        if (activeSectionIndex != null && !activeSection) {
            sectionAnchorRef.current = null;
            setActiveSectionIndex(null);
        }
    }, [activeSection, activeSectionIndex]);

    const editorValue = useMemo(() => {
        const anchor = sectionAnchorRef.current;
        if (activeSectionIndex == null || !anchor) {
            return raw;
        }
        return raw.slice(
            Math.max(0, Math.min(anchor.start, raw.length)),
            Math.max(0, Math.min(anchor.end, raw.length)),
        );
    }, [activeSectionIndex, raw]);

    const imageUrlMap = useMemo(() => {
        const map = {};
        (images || []).forEach(image => {
            if (image.inlineUrl) {
                map[image.inlineUrl] = localPreviews.current.get(image.inlineUrl) || image.remoteUrl;
            }
            if (image?.shortUrl && !map[image.shortUrl] && (image.remoteUrl || image.localUri)) {
                map[image.shortUrl] = image.remoteUrl || image.localUri;
            }
        });
        return map;
    }, [images]);

    const editorValueRef = useRef(editorValue);
    editorValueRef.current = editorValue;
    const imageUrlMapRef = useRef(imageUrlMap);
    imageUrlMapRef.current = imageUrlMap;

    // 對齊 HarborPostContent.js 與 HarborPostCard.js 的詳情頁排版與色階
    const themeColors = useMemo(() => ({
        bg: theme.white,
        headingText: theme.black.main,
        text: theme.black.second,
        secondaryText: theme.black.second,
        placeholder: theme.black.third,
        accent: theme.themeColor,
        accentBg: theme.tonal.primary08,
        tonalFill: theme.tonal.primary15,
        border: theme.disabled,
        codeBg: theme.tonal.primary15,
        bodyFontSize: scale(14),
        bodyLineHeight: scale(21),
        h1FontSize: scale(21),
        h2FontSize: scale(18),
        h3FontSize: scale(16),
        isDark: !theme.isLight,
    }), [theme]);

    const [mountContent] = useState({ raw, imageUrlMap });
    const webViewHtml = useMemo(
        () => buildHarborWysiwygEditorHtml({
            initialHtml: markdownToWysiwygHtml(
                typeof mountContent.raw === 'string' ? mountContent.raw : '',
                mountContent.imageUrlMap,
            ),
            placeholder: t('分享你的想法…內容將自動儲存'),
            themeColors,
        }),
        [mountContent, t, themeColors],
    );

    const injectEditorCommand = useCallback((cmd, payload) => {
        try {
            webViewRef.current?.injectJavaScript(
                `window.__harborEditor && window.__harborEditor.applyCommand(${JSON.stringify(cmd)}, ${JSON.stringify(payload || {})})`,
            );
        } catch {
            // WebView 未就緒時忽略指令，等待 ready 事件回填
        }
    }, []);

    const pushSectionToWebView = useCallback(nextSectionRaw => {
        const text = typeof nextSectionRaw === 'string' ? nextSectionRaw : '';
        lastWebViewRawRef.current = text;
        const html = markdownToWysiwygHtml(text, imageUrlMapRef.current);
        try {
            webViewRef.current?.injectJavaScript(
                `window.__harborEditor && window.__harborEditor.setContent(${JSON.stringify(html)})`,
            );
        } catch {
            // WebView 未就緒時等待 ready 事件回填
        }
    }, []);

    const handleWebViewMessage = useCallback(event => {
        let payload = null;
        try {
            payload = JSON.parse(event?.nativeEvent?.data);
        } catch {
            return;
        }
        if (!payload || typeof payload !== 'object') {
            return;
        }
        if (payload.type === 'ready') {
            if (editorValueRef.current !== mountContent.raw ||
                imageUrlMapRef.current !== mountContent.imageUrlMap ||
                localPreviews.current.size > 0) {
                pushSectionToWebView(editorValueRef.current);
            } else {
                lastWebViewRawRef.current = mountContent.raw;
            }
            setEditorReady(true);
            return;
        }
        if (payload.type === 'change') {
            const nextText = typeof payload.raw === 'string' ? payload.raw : '';
            if (nextText === lastWebViewRawRef.current) {
                return;
            }
            lastWebViewRawRef.current = nextText;
            const anchor = sectionAnchorRef.current;
            if (activeSectionIndex == null || !anchor) {
                setRaw(nextText);
                return;
            }
            const start = Math.max(0, Math.min(anchor.start, rawRef.current.length));
            const end = Math.max(start, Math.min(anchor.end, rawRef.current.length));
            const nextRaw =
                rawRef.current.slice(0, start) + nextText + rawRef.current.slice(end);
            sectionAnchorRef.current = {
                start,
                end: start + nextText.length,
            };
            setRaw(nextRaw);
            return;
        }
        if (payload.type === 'imageDragStart') {
            trigger('selection');
            return;
        }
        if (payload.type === 'editMap') {
            trigger('selection');
            setMapModalState({
                visible: true,
                mapId: payload.mapId || null,
                initialRaw: String(payload.raw || ''),
            });
            return;
        }
        if (payload.type === 'selection') {
            const formats = payload.activeFormats;
            if (formats && typeof formats === 'object') {
                setActiveFormats(formats);
            }
        }
    }, [activeSectionIndex, mountContent, pushSectionToWebView, setRaw]);

    const handleSelectSection = useCallback(sectionIndex => {
        trigger('selection');
        if (sectionIndex == null) {
            sectionAnchorRef.current = null;
            setActiveSectionIndex(null);
            if (editorModeRef.current === 'wysiwyg') {
                pushSectionToWebView(rawRef.current);
            }
            return;
        }
        const target = parseMarkdownSections(rawRef.current).find(
            section => section.index === sectionIndex,
        );
        if (!target) {
            return;
        }
        sectionAnchorRef.current = {
            start: target.startOffset,
            end: target.endOffset,
        };
        setActiveSectionIndex(sectionIndex);
        cursorRef.current = { start: 0, end: 0 };
        if (editorModeRef.current === 'wysiwyg') {
            pushSectionToWebView(
                rawRef.current.slice(target.startOffset, target.endOffset),
            );
        }
    }, [pushSectionToWebView]);

    const handleChangeText = useCallback(nextText => {
        const anchor = sectionAnchorRef.current;
        if (activeSectionIndex == null || !anchor) {
            setRaw(nextText);
            return;
        }
        const start = Math.max(0, Math.min(anchor.start, rawRef.current.length));
        const end = Math.max(start, Math.min(anchor.end, rawRef.current.length));
        const nextRaw =
            rawRef.current.slice(0, start) + nextText + rawRef.current.slice(end);
        sectionAnchorRef.current = {
            start,
            end: start + nextText.length,
        };
        setRaw(nextRaw);
    }, [activeSectionIndex, setRaw]);

    const handleSelectionChange = useCallback(event => {
        const nextSelection = event?.nativeEvent?.selection;
        if (!nextSelection) {
            return;
        }
        cursorRef.current = {
            start: Number(nextSelection.start) || 0,
            end: Number(nextSelection.end) || 0,
        };
    }, []);

    const handleMarkdownFormatAction = useCallback(actionKey => {
        const currentAnchor = sectionAnchorRef.current;
        const baseText =
            activeSectionIndex == null || !currentAnchor
                ? rawRef.current
                : rawRef.current.slice(currentAnchor.start, currentAnchor.end);
        const result = applyMarkdownFormat(
            baseText,
            cursorRef.current,
            actionKey,
        );
        if (activeSectionIndex == null || !currentAnchor) {
            setRaw(result.text);
        } else {
            const nextRaw = spliceMarkdownSection(
                rawRef.current,
                { startOffset: currentAnchor.start, endOffset: currentAnchor.end },
                result.text,
            );
            sectionAnchorRef.current = {
                start: currentAnchor.start,
                end: currentAnchor.start + result.text.length,
            };
            setRaw(nextRaw);
        }
        cursorRef.current = result.selection;
    }, [activeSectionIndex, setRaw]);

    const handleInsertImage = useCallback(async () => {
        if (!allowImageInsert) {
            return;
        }
        const end = editorValueRef.current.length;
        const cursor = markdownFocusedRef.current ? cursorRef.current : { start: end, end };
        const selected = await handleAddImages({ inline: true });
        if (!selected?.length) {
            return;
        }
        if (editorModeRef.current === 'markdown') {
            const text = selected.map(image => `![圖片](${image.inlineUrl})`).join('\n\n');
            const source = editorValueRef.current;
            const start = Math.min(cursor.start, source.length);
            const before = source.slice(0, start);
            const after = source.slice(cursor.end);
            const prefix = before && !before.endsWith('\n') ? '\n\n' : '';
            const suffix = after && !after.startsWith('\n') ? '\n\n' : '';
            handleChangeText(before + prefix + text + suffix + after);
            const position = start + prefix.length + text.length + suffix.length;
            cursorRef.current = { start: position, end: position };
            return;
        }
        for (const image of selected) {
            injectEditorCommand('image', {
                shortUrl: image.inlineUrl,
                previewUrl: imageUrlMapRef.current[image.inlineUrl],
            });
        }
    }, [allowImageInsert, handleAddImages, handleChangeText, injectEditorCommand]);

    const handlePressToolbarAction = useCallback(actionKey => {
        if (editorModeRef.current === 'wysiwyg' && !editorReady) {
            return;
        }
        if (actionKey === 'map') {
            trigger('selection');
            setMapModalState({ visible: true, mapId: null, initialRaw: '' });
            return;
        }
        if (actionKey === 'image') {
            handleInsertImage();
            return;
        }
        if (editorModeRef.current === 'wysiwyg') {
            trigger('selection');
            injectEditorCommand(actionKey, {});
            return;
        }
        trigger('selection');
        handleMarkdownFormatAction(actionKey);
    }, [editorReady, handleInsertImage, handleMarkdownFormatAction, injectEditorCommand]);

    const handleChangeEditorMode = useCallback(nextMode => {
        if (nextMode !== 'markdown' && nextMode !== 'wysiwyg') {
            return;
        }
        if (nextMode === editorModeRef.current) {
            return;
        }
        trigger('selection');
        markdownFocusedRef.current = false;
        setEditorReady(false);
        setEditorMode(nextMode);
        setActiveFormats({});
    }, []);

    const handleEditorError = useCallback(() => {
        if (editorModeRef.current !== 'wysiwyg') {
            return;
        }
        setEditorMode('markdown');
        setEditorReady(false);
        setActiveFormats({});
        Toast.show(t('未能載入視覺編輯器，已切換至 Markdown。'));
    }, [t]);

    useEffect(() => {
        if (editorMode !== 'wysiwyg' || editorReady) {
            return;
        }
        const timer = setTimeout(handleEditorError, 15000);
        return () => clearTimeout(timer);
    }, [editorMode, editorReady, handleEditorError]);

    // 上傳後只更新圖片來源，避免重設正文及游標。
    const previousImageUrls = useRef(imageUrlMap);
    useEffect(() => {
        const previous = previousImageUrls.current;
        previousImageUrls.current = imageUrlMap;
        if (!editorReady || editorMode !== 'wysiwyg') {
            return;
        }
        images.forEach(({inlineUrl, remoteUrl}) => {
            if (inlineUrl && remoteUrl && !previous[inlineUrl] && !localPreviews.current.has(inlineUrl)) {
                webViewRef.current?.injectJavaScript(
                    `window.__harborEditor?.showLocalImage(${JSON.stringify(inlineUrl)}, ${JSON.stringify(remoteUrl)});true;`,
                );
            }
        });
    }, [editorMode, editorReady, imageUrlMap, images]);

    // WebView 不能直接讀取相簿檔案。預覽只留在記憶體，草稿只記錄本機代號。
    useEffect(() => {
        let active = true;
        for (const image of images) {
            if (!image.inlineUrl || !image.localUri?.startsWith('file://') || localPreviews.current.has(image.inlineUrl)) {
                continue;
            }
            Promise.resolve().then(() => new File(image.localUri).base64()).then(data => {
                if (!active) {
                    return;
                }
                const src = `data:image/jpeg;base64,${data}`;
                localPreviews.current.set(image.inlineUrl, src);
                imageUrlMapRef.current[image.inlineUrl] = src;
                webViewRef.current?.injectJavaScript(
                    `window.__harborEditor?.showLocalImage(${JSON.stringify(image.inlineUrl)}, ${JSON.stringify(src)});true;`,
                );
            }).catch(() => {
                if (active) {
                    Toast.show(t('圖片檔案已遺失，請重新選擇。'));
                }
            });
        }
        return () => { active = false; };
    }, [images, t]);

    const handleCloseMapModal = useCallback(() => {
        setMapModalState({ visible: false, mapId: null, initialRaw: '' });
    }, []);

    const handleConfirmMap = useCallback(formattedRaw => {
        const editingMapId = mapModalStateRef.current.mapId;
        setMapModalState({ visible: false, mapId: null, initialRaw: '' });
        const nextRaw = typeof formattedRaw === 'string' ? formattedRaw : '';
        if (!nextRaw) {
            return;
        }
        if (editingMapId) {
            try {
                webViewRef.current?.injectJavaScript(
                    `window.__harborEditor && window.__harborEditor.updateMapCard(${JSON.stringify(editingMapId)}, ${JSON.stringify(nextRaw)})`,
                );
            } catch {
                // WebView 未就緒時忽略，等待 ready 事件回填
            }
            return;
        }
        if (editorModeRef.current === 'wysiwyg') {
            injectEditorCommand('map', { raw: nextRaw });
            return;
        }
        const currentAnchor = sectionAnchorRef.current;
        const source =
            activeSectionIndex == null || !currentAnchor
                ? rawRef.current
                : rawRef.current.slice(currentAnchor.start, currentAnchor.end);
        const start = Math.max(0, Number(cursorRef.current.start) || 0);
        const end = Math.max(start, Number(cursorRef.current.end) || start);
        const atLineStart = start === 0 || source[start - 1] === '\n';
        const inserted = atLineStart ? `${nextRaw}\n` : `\n\n${nextRaw}\n`;
        const nextText = source.slice(0, start) + inserted + source.slice(end);
        if (activeSectionIndex == null || !currentAnchor) {
            setRaw(nextText);
        } else {
            const nextFullRaw = spliceMarkdownSection(
                rawRef.current,
                { startOffset: currentAnchor.start, endOffset: currentAnchor.end },
                nextText,
            );
            sectionAnchorRef.current = {
                start: currentAnchor.start,
                end: currentAnchor.start + nextText.length,
            };
            setRaw(nextFullRaw);
        }
        cursorRef.current = {
            start: start + inserted.length,
            end: start + inserted.length,
        };
    }, [activeSectionIndex, injectEditorCommand, setRaw]);

    const handleToggleAnonymous = useCallback(value => {
        trigger(value ? 'toggleOn' : 'toggleOff');
        setIsAnonymousEdit(value);
    }, [setIsAnonymousEdit]);

    return (
        <View
            style={[
                styles.container,
                {
                    backgroundColor: theme.white,
                    paddingTop: isLiquidGlassSupported ? headerHeight : 0,
                },
            ]}>
            {(showSectionBar || isEdit) ? (
                <View style={styles.topRow}>
                    {showSectionBar ? (
                        <ScrollView
                            horizontal
                            contentContainerStyle={styles.sectionBarContent}
                            keyboardShouldPersistTaps="handled"
                            showsHorizontalScrollIndicator={false}
                            style={styles.sectionBar}>
                            <ScalePressable
                                accessibilityRole="button"
                                accessibilityState={{ selected: activeSectionIndex == null }}
                                onPress={() => handleSelectSection(null)}
                                style={[
                                    styles.sectionChip,
                                    {
                                        backgroundColor:
                                            activeSectionIndex == null
                                                ? theme.themeColor
                                                : theme.tonal.primary08,
                                    },
                                ]}>
                                <Text
                                    style={[
                                        styles.sectionChipText,
                                        {
                                            color:
                                                activeSectionIndex == null
                                                    ? theme.trueWhite
                                                    : theme.black.second,
                                        },
                                    ]}>
                                    {t('全文')}
                                </Text>
                            </ScalePressable>
                            {sections.map(section => (
                                <ScalePressable
                                    key={`pro-section-${section.index}`}
                                    accessibilityRole="button"
                                    accessibilityState={{
                                        selected: activeSectionIndex === section.index,
                                    }}
                                    onPress={() => handleSelectSection(section.index)}
                                    style={[
                                        styles.sectionChip,
                                        {
                                            backgroundColor:
                                                activeSectionIndex === section.index
                                                    ? theme.themeColor
                                                    : theme.tonal.primary08,
                                        },
                                    ]}>
                                    <Text
                                        numberOfLines={1}
                                        style={[
                                            styles.sectionChipText,
                                            {
                                                color:
                                                    activeSectionIndex === section.index
                                                        ? theme.trueWhite
                                                        : theme.black.second,
                                            },
                                        ]}>
                                        {section.title}
                                    </Text>
                                </ScalePressable>
                            ))}
                        </ScrollView>
                    ) : (
                        <View style={styles.topRowSpacer} />
                    )}
                    {isEdit ? (
                        <ScalePressable
                            accessibilityRole="button"
                            accessibilityLabel={t('查看原帖')}
                            onPress={onPressContext}
                            style={styles.contextButton}>
                            <PhosphorFeatureIcon
                                name="pencil-simple"
                                size={scale(20)}
                                color={theme.themeColor}
                            />
                        </ScalePressable>
                    ) : null}
                </View>
            ) : null}

            {isRawOnlyEdit ? (
                <View
                    style={[
                        styles.rawOnlyPill,
                        { backgroundColor: theme.tonal.primary08 },
                    ]}>
                    <PhosphorFeatureIcon
                        name="book-open"
                        size={scale(16)}
                        color={theme.themeColor}
                    />
                    <Text
                        style={[
                            styles.rawOnlyText,
                            { color: theme.black.second },
                        ]}>
                        {t('共筆模式：僅修訂正文')}
                    </Text>
                </View>
            ) : null}

            {showMetadataEditor ? (
                <View
                    style={[
                        styles.metadataBlock,
                        {
                            backgroundColor: theme.white,
                            borderBottomColor: theme.themeColorUltraLight,
                        },
                    ]}>
                    <View style={styles.metadataRow}>
                        <ScalePressable
                            accessibilityRole="button"
                            onPress={onOpenCategorySheet}
                            style={[
                                styles.metadataSelector,
                                {
                                    backgroundColor: theme.tonal.primary08,
                                },
                            ]}>
                            {selectedCategory ? (
                                <HarborCategoryIcon
                                    category={selectedCategory}
                                    color={theme.themeColor}
                                    size={scale(14)}
                                />
                            ) : null}
                            <Text
                                numberOfLines={1}
                                style={[
                                    styles.metadataSelectorText,
                                    {
                                        color: selectedCategory
                                            ? theme.themeColor
                                            : theme.black.third,
                                    },
                                ]}>
                                {selectedCategory?.name || t('選擇分類')}
                            </Text>
                        </ScalePressable>
                        <ScalePressable
                            accessibilityRole="button"
                            onPress={onOpenTagSheet}
                            style={[
                                styles.metadataSelector,
                                {
                                    backgroundColor: theme.tonal.primary08,
                                },
                            ]}>
                            <Text
                                numberOfLines={1}
                                style={[
                                    styles.metadataSelectorText,
                                    {
                                        color: selectedTagNames.length
                                            ? theme.themeColor
                                            : theme.black.third,
                                    },
                                ]}>
                                {selectedTagNames.length
                                    ? selectedTagNames
                                        .map(name => `#${name}`)
                                        .join('  ')
                                    : t('選擇標籤（可多選）')}
                            </Text>
                        </ScalePressable>
                    </View>
                    <TextInput
                        accessibilityLabel={t('話題標題')}
                        multiline
                        onChangeText={setTitle}
                        placeholder={t('新增標題')}
                        placeholderTextColor={theme.black.third}
                        style={[
                            styles.titleInput,
                            { color: theme.black.main },
                        ]}
                        value={title}
                    />
                    {isTagCountValid === false ? (
                        <Text
                            style={[
                                styles.metadataHint,
                                { color: theme.unread },
                            ]}>
                            {t('此分類不接受已選擇的部分標籤，請重新選擇。')}
                        </Text>
                    ) : null}
                </View>
            ) : null}

            {canEditAnonymously && isEdit ? (
                <View
                    style={[
                        styles.anonymousRow,
                        {
                            backgroundColor: theme.white,
                            borderColor: theme.themeColorUltraLight,
                        },
                    ]}>
                    <PhosphorFeatureIcon
                        name="eye-slash"
                        size={scale(18)}
                        color={theme.themeColor}
                    />
                    <Text
                        style={[
                            styles.anonymousLabel,
                            { color: theme.black.main },
                        ]}>
                        {t('匿名提交修訂')}
                    </Text>
                    <Switch
                        onValueChange={handleToggleAnonymous}
                        value={isAnonymousEdit}
                    />
                </View>
            ) : null}

            {isEdit && !isAnonymousEdit ? (
                <TextInput
                    accessibilityLabel={t('修改說明')}
                    onChangeText={setEditReason}
                    placeholder={t('修改說明（選填，如：修正錯字、補充資料）')}
                    placeholderTextColor={theme.black.third}
                    style={[
                        styles.editReasonInput,
                        {
                            backgroundColor: theme.white,
                            borderColor: theme.themeColorUltraLight,
                            color: theme.black.main,
                        },
                    ]}
                    value={editReason}
                />
            ) : null}

            <View
                style={[
                    styles.editorBlock,
                    {
                        backgroundColor: theme.white,
                    },
                ]}>
                {editorMode === 'wysiwyg' ? (
                    <WebView
                        ref={webViewRef}
                        originWhitelist={['*']}
                        source={{ html: webViewHtml, baseUrl: ARK_HARBOR }}
                        javaScriptEnabled
                        hideKeyboardAccessoryView
                        keyboardDisplayRequiresUserAction={false}
                        nestedScrollEnabled
                        scrollEnabled
                        showsVerticalScrollIndicator={false}
                        style={styles.webView}
                        onLoadStart={() => setEditorReady(false)}
                        onError={handleEditorError}
                        onMessage={handleWebViewMessage}
                    />
                ) : (
                    <TextInput
                        accessibilityLabel={t('內容')}
                        autoCapitalize="sentences"
                        multiline
                        onChangeText={handleChangeText}
                        onFocus={() => { markdownFocusedRef.current = true; }}
                        onSelectionChange={handleSelectionChange}
                        placeholder={t('分享你的想法…內容將自動儲存')}
                        placeholderTextColor={theme.black.third}
                        scrollEnabled
                        style={[
                            styles.editorInput,
                            { color: theme.black.main },
                        ]}
                        textAlignVertical="top"
                        value={editorValue}
                    />
                )}
                {editorMode === 'wysiwyg' && !editorReady ? (
                    <View style={[styles.editorLoading, { backgroundColor: theme.white }]}>
                        <ActivityIndicator color={theme.themeColor} />
                        <Text style={[styles.loadingLabel, { color: theme.black.second }]}>
                            {t('正在載入編輯器…')}
                        </Text>
                    </View>
                ) : null}
                {maximumPostLength != null &&
                visibleTextLength > maximumPostLength ? (
                    <Text
                        style={[
                            styles.counter,
                            { color: theme.unread },
                        ]}>
                        {`${visibleTextLength}/${maximumPostLength}`}
                    </Text>
                ) : null}
            </View>

            {submitError ? (
                <Text
                    style={[
                        styles.submitError,
                        { color: theme.unread },
                    ]}>
                    {submitError}
                </Text>
            ) : null}

            <HarborProEditorToolbar
                mode={editorMode}
                onBlurEditor={() => webViewRef.current?.injectJavaScript(
                    'document.getElementById("editor").blur();true;',
                )}
                onChangeEditorMode={handleChangeEditorMode}
                onPressAction={handlePressToolbarAction}
                activeFormats={activeFormats}
                allowImageInsert={allowImageInsert}
                imageActionDisabled={
                    isPreparingImages ||
                    isUploadingImages ||
                    hasReachedImageLimit ||
                    isSubmitting
                }
            />

            <HarborCategoryPickerSheet
                ref={categorySheetRef}
                categories={categories}
                onSelect={onSelectCategory}
                selectedCategoryId={categoryId}
            />
            <HarborTagPickerSheet
                ref={tagSheetRef}
                maximumTagCount={maximumTagCount}
                onChange={setSelectedTags}
                selectedTags={selectedTags}
                tags={tags}
            />
            <HarborMapPickerModal
                visible={mapModalState.visible}
                initialRaw={mapModalState.initialRaw}
                onClose={handleCloseMapModal}
                onConfirm={handleConfirmMap}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    anonymousLabel: {
        flex: 1,
        fontSize: scale(13),
        fontWeight: '600',
    },
    anonymousRow: {
        alignItems: 'center',
        borderRadius: scale(12),
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: scale(8),
        marginHorizontal: scale(12),
        marginTop: verticalScale(8),
        paddingHorizontal: scale(14),
        paddingVertical: verticalScale(8),
    },
    container: {
        flex: 1,
    },
    contextButton: {
        paddingHorizontal: scale(8),
        paddingVertical: verticalScale(6),
    },
    counter: {
        alignSelf: 'flex-end',
        fontSize: scale(11),
        fontWeight: '600',
        marginTop: verticalScale(4),
    },
    editReasonInput: {
        borderRadius: scale(10),
        borderWidth: StyleSheet.hairlineWidth,
        fontSize: scale(12),
        marginHorizontal: scale(12),
        marginTop: verticalScale(8),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(8),
    },
    editorBlock: {
        flex: 1,
        paddingHorizontal: 0,
        paddingTop: verticalScale(2),
    },
    editorLoading: {
        ...StyleSheet.absoluteFillObject,
        alignItems: 'center',
        justifyContent: 'center',
        gap: scale(8),
    },
    loadingLabel: {
        fontSize: scale(13),
    },
    editorInput: {
        flex: 1,
        fontSize: scale(14),
        lineHeight: scale(21),
        paddingHorizontal: scale(14),
        paddingVertical: verticalScale(8),
        textAlignVertical: 'top',
    },
    metadataBlock: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        gap: verticalScale(6),
        paddingBottom: verticalScale(8),
        paddingHorizontal: scale(14),
        paddingTop: verticalScale(8),
    },
    metadataHint: {
        fontSize: scale(11),
        lineHeight: scale(16),
    },
    metadataRow: {
        flexDirection: 'row',
        gap: scale(8),
    },
    metadataSelector: {
        alignItems: 'center',
        borderRadius: scale(10),
        flexDirection: 'row',
        gap: scale(5),
        maxWidth: '50%',
        paddingHorizontal: scale(10),
        paddingVertical: verticalScale(5),
    },
    metadataSelectorText: {
        fontSize: scale(12),
        fontWeight: '600',
        lineHeight: scale(16),
    },
    rawOnlyPill: {
        alignItems: 'center',
        alignSelf: 'flex-start',
        borderRadius: scale(16),
        flexDirection: 'row',
        gap: scale(6),
        marginHorizontal: scale(12),
        marginTop: verticalScale(8),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(6),
    },
    rawOnlyText: {
        fontSize: scale(12),
        fontWeight: '600',
    },
    sectionBar: {
        flex: 1,
    },
    sectionBarContent: {
        gap: scale(8),
        paddingVertical: verticalScale(2),
    },
    sectionChip: {
        borderRadius: scale(14),
        maxWidth: scale(160),
        paddingHorizontal: scale(12),
        paddingVertical: verticalScale(6),
    },
    sectionChipText: {
        fontSize: scale(12),
        fontWeight: '600',
    },
    submitError: {
        fontSize: scale(11),
        lineHeight: scale(16),
        marginHorizontal: scale(12),
        marginTop: verticalScale(6),
        textAlign: 'center',
    },
    titleInput: {
        fontSize: scale(16),
        fontWeight: '700',
        lineHeight: scale(22),
        paddingHorizontal: 0,
        paddingVertical: verticalScale(2),
    },
    topRow: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: scale(4),
        paddingBottom: verticalScale(6),
        paddingLeft: scale(14),
        paddingRight: scale(6),
        paddingTop: verticalScale(6),
    },
    topRowSpacer: {
        flex: 1,
    },
    webView: {
        backgroundColor: 'transparent',
        flex: 1,
    },
});

export default HarborProEditorForm;
