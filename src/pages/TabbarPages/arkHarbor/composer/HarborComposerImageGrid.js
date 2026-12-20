import React, {useCallback, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    View,
} from 'react-native';

import {Image} from 'expo-image';
import Animated, {useAnimatedRef} from 'react-native-reanimated';
import {scale} from 'react-native-size-matters';
import {useTranslation} from 'react-i18next';

import Text from '../../../../components/AppText';
import ScalePressable from '../../../../components/ScalePressable';
import ARKImageView from '../../../../components/ARKImageView';
import {uiStyle, useTheme} from '../../../../components/ThemeContext';
import {trigger} from '../../../../utils/trigger';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {HarborComposerDraggableImage} from './HarborComposerImageDrag';

const GRID_GAP = scale(7);

const HarborComposerImageGrid = ({
    compact = false,
    deleteTargetRef,
    dragOverlayRef,
    dragState,
    handleAddImages,
    handleMoveImage,
    handleRemoveImage,
    handleRetryImage,
    images,
    isDraggingImage,
    isPreparingImages,
    isSubmitting,
    isUploadingImages,
    onDraggedImageChange,
}) => {
    const {theme} = useTheme();
    const {t} = useTranslation('harbor');
    const imageViewerRef = useRef(null);
    const gridRef = useAnimatedRef();
    const [gridWidth, setGridWidth] = useState(0);
    const columns = compact ? 5 : 3;
    const dragToDelete = Boolean(deleteTargetRef);
    const imageActionsDisabled = isSubmitting || isDraggingImage;
    const addImageDisabled = imageActionsDisabled || isPreparingImages || isUploadingImages;
    const itemSize = gridWidth > 0
        ? Math.floor((gridWidth - GRID_GAP * (columns - 1)) / columns)
        : 0;
    const itemSizeStyle = useMemo(
        () => itemSize > 0
            ? {height: itemSize, width: itemSize}
            : null,
        [itemSize],
    );
    const stride = itemSize + GRID_GAP;
    const tileCount = images.length + (handleAddImages ? 1 : 0);
    const imageOrder = JSON.stringify(images.map(image => image.id));
    useLayoutEffect(() => {
        dragState.set(null);
        onDraggedImageChange(null);
    }, [dragState, imageOrder, itemSize, onDraggedImageChange]);

    const handleDragStart = useCallback((id, uri, size) => {
        trigger('dragStart');
        onDraggedImageChange({id, uri, size});
    }, [onDraggedImageChange]);

    const handleDragFinish = useCallback((imageId, offset, remove) => {
        if (remove) {
            handleRemoveImage(imageId);
        } else if (offset !== 0) {
            handleMoveImage(imageId, offset);
        }
        onDraggedImageChange(null);
    }, [handleMoveImage, handleRemoveImage, onDraggedImageChange]);

    const previewItems = useMemo(
        () => images
            .map(image => ({
                id: image.id,
                uri: image.localUri || image.remoteUrl,
            }))
            .filter(item => item.uri),
        [images],
    );
    const imageUrls = useMemo(
        () => previewItems.map(item => item.uri),
        [previewItems],
    );
    const previewIndexById = useMemo(
        () => new Map(
            previewItems.map((item, index) => [item.id, index]),
        ),
        [previewItems],
    );

    if (tileCount === 0) {
        return null;
    }

    return (
        <>
            <Animated.View
                collapsable={false}
                pointerEvents="box-none"
                ref={gridRef}
                onLayout={event => {
                    const nextWidth = event.nativeEvent.layout.width;
                    if (nextWidth > 0 && nextWidth !== gridWidth) {
                        setGridWidth(nextWidth);
                    }
                }}
                style={[
                    styles.grid,
                    compact && styles.compactGrid,
                    itemSize > 0 && {
                        height: Math.ceil(tileCount / columns) * stride - GRID_GAP,
                    },
                ]}>
                {images.map((image, index) => {
                    const isBusy =
                        image.status === 'pending' ||
                        image.status === 'uploading';
                    const isFailed = image.status === 'failed';
                    const isNew = image.isNew === true;
                    const imageUri = image.localUri || image.remoteUrl;
                    const previewIndex = previewIndexById.get(image.id);
                    const tile = (
                        <View
                            key={image.id}
                            style={[
                                styles.item,
                                itemSizeStyle,
                                {
                                    backgroundColor: theme.tonal.primary08,
                                    borderColor: isFailed
                                        ? theme.unread
                                        : isNew
                                            ? theme.success
                                            : compact ? theme.harborWallpaper.topLeft : theme.themeColorUltraLight,
                                    borderWidth: isNew
                                        ? scale(2)
                                        : compact ? scale(1) : StyleSheet.hairlineWidth,
                                },
                            ]}>
                            <Pressable
                                accessibilityLabel={t('預覽第 {{count}} 張圖片', {
                                    count: index + 1,
                                })}
                                accessibilityRole="button"
                                accessibilityHint={images.length > 1 ? t('長按並拖動圖片排序') : undefined}
                                accessibilityActions={imageActionsDisabled ? [] : [
                                    ...(index > 0 ? [{name: 'earlier', label: t('圖片向前移')}] : []),
                                    ...(index < images.length - 1 ? [{name: 'later', label: t('圖片向後移')}] : []),
                                ]}
                                onAccessibilityAction={({nativeEvent}) => {
                                    if (!imageActionsDisabled && ['earlier', 'later'].includes(nativeEvent.actionName)) {
                                        handleMoveImage(image.id, nativeEvent.actionName === 'earlier' ? -1 : 1);
                                    }
                                }}
                                accessibilityState={{
                                    disabled: previewIndex == null || isDraggingImage,
                                }}
                                disabled={previewIndex == null || isDraggingImage}
                                onPress={() => {
                                    trigger();
                                    imageViewerRef.current?.handleOpenImage(
                                        previewIndex,
                                    );
                                }}
                                style={StyleSheet.absoluteFill}>
                                <Image
                                    draggable={false}
                                    contentFit="cover"
                                    placeholder={theme.imagePlaceholder}
                                    source={{uri: imageUri}}
                                    style={styles.image}
                                />
                            </Pressable>

                            {!dragToDelete && images.length > 1 && !isDraggingImage ? (
                                <View
                                    pointerEvents="none"
                                    style={[
                                        styles.indexBadge,
                                        {backgroundColor: theme.trueBlack + '99'},
                                    ]}>
                                    <Text
                                        style={[
                                            styles.indexText,
                                            {color: theme.trueWhite},
                                        ]}>
                                        {index + 1}
                                    </Text>
                                </View>
                            ) : null}

                            {isNew ? (
                                <View
                                    style={[
                                        styles.newBadge,
                                        {backgroundColor: theme.success},
                                    ]}>
                                    <Text
                                        style={[
                                            styles.newBadgeText,
                                            {color: theme.trueWhite},
                                        ]}>
                                        {t('新加入')}
                                    </Text>
                                </View>
                            ) : null}

                            {!dragToDelete ? (
                                <ScalePressable
                                    accessibilityLabel={t('移除第 {{count}} 張圖片', {
                                        count: index + 1,
                                    })}
                                    accessibilityRole="button"
                                    disabled={imageActionsDisabled}
                                    hitSlop={scale(5)}
                                    onPress={() => handleRemoveImage(image.id)}
                                    style={[
                                        styles.removeButton,
                                        {backgroundColor: theme.trueBlack + 'B3'},
                                    ]}>
                                    <PhosphorFeatureIcon
                                        name="x"
                                        size={scale(14)}
                                        color={theme.trueWhite}
                                        weight="regular"
                                    />
                                </ScalePressable>
                            ) : null}

                            {isBusy || isFailed ? (
                                <Pressable
                                    accessibilityLabel={
                                        isFailed ? t('重試圖片上傳') : undefined
                                    }
                                    accessibilityRole={
                                        isFailed ? 'button' : undefined
                                    }
                                    disabled={!isFailed || imageActionsDisabled}
                                    onPress={() => handleRetryImage(image)}
                                    style={[
                                        StyleSheet.absoluteFill,
                                        styles.statusOverlay,
                                        {backgroundColor: theme.trueBlack},
                                    ]}>
                                    {isFailed ? (
                                        <PhosphorFeatureIcon
                                            name="arrow-clockwise"
                                            size={scale(22)}
                                            color={theme.trueWhite}
                                            weight="regular"
                                        />
                                    ) : (
                                        <ActivityIndicator
                                            size="small"
                                            color={theme.trueWhite}
                                        />
                                    )}
                                </Pressable>
                            ) : null}

                        </View>
                    );
                    return (
                        <HarborComposerDraggableImage
                            key={image.id}
                            columns={columns}
                            count={images.length}
                            deleteTargetRef={deleteTargetRef}
                            disabled={isPreparingImages || isSubmitting || isUploadingImages || (!dragToDelete && images.length < 2)}
                            dragOverlayRef={dragOverlayRef}
                            dragState={dragState}
                            gridRef={gridRef}
                            imageId={image.id}
                            imageUri={imageUri}
                            index={index}
                            itemSize={itemSize}
                            onDragStart={handleDragStart}
                            onDragFinish={handleDragFinish}
                            stride={stride}>
                            {tile}
                        </HarborComposerDraggableImage>
                    );
                })}
                {handleAddImages && itemSize > 0 ? (
                    <ScalePressable
                        accessibilityLabel={t(isPreparingImages ? '正在處理圖片…' : '新增圖片')}
                        accessibilityRole="button"
                        accessibilityState={{busy: isPreparingImages, disabled: addImageDisabled}}
                        disabled={addImageDisabled}
                        onPress={handleAddImages}
                        style={[
                            styles.item,
                            styles.addTile,
                            itemSizeStyle,
                            {
                                left: (images.length % columns) * stride,
                                top: Math.floor(images.length / columns) * stride,
                                backgroundColor: theme.tonal.primary08,
                                borderColor: theme.themeColorUltraLight,
                                opacity: addImageDisabled && !isPreparingImages ? 0.55 : 1,
                            },
                        ]}>
                        {isPreparingImages ? (
                            <ActivityIndicator color={theme.themeColor} />
                        ) : (
                            <PhosphorFeatureIcon
                                name="plus"
                                size={scale(29)}
                                color={theme.themeColor}
                                weight="regular"
                            />
                        )}
                    </ScalePressable>
                ) : null}
            </Animated.View>
            <ARKImageView ref={imageViewerRef} imageUrls={imageUrls} />
        </>
    );
};

const styles = StyleSheet.create({
    addTile: {
        alignItems: 'center',
        borderWidth: StyleSheet.hairlineWidth,
        justifyContent: 'center',
        position: 'absolute',
    },
    grid: {
        width: '100%',
        maxWidth: scale(350),
    },
    compactGrid: {
        marginBottom: scale(7),
    },
    image: {
        borderRadius: scale(9),
        height: '100%',
        width: '100%',
    },
    indexBadge: {
        alignItems: 'center',
        borderRadius: scale(6),
        bottom: scale(4),
        height: scale(16),
        justifyContent: 'center',
        left: scale(4),
        minWidth: scale(16),
        paddingHorizontal: scale(4),
        position: 'absolute',
        zIndex: 3,
    },
    indexText: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontWeight: '700',
    },
    item: {
        borderRadius: scale(9),
        overflow: 'hidden',
    },
    newBadge: {
        borderRadius: scale(8),
        paddingHorizontal: scale(6),
        paddingVertical: scale(3),
        position: 'absolute',
        right: scale(29),
        top: scale(5),
        zIndex: 3,
    },
    newBadgeText: {
        fontSize: scale(9),
        fontWeight: '700',
    },
    removeButton: {
        alignItems: 'center',
        borderRadius: scale(10),
        height: scale(20),
        justifyContent: 'center',
        position: 'absolute',
        right: scale(5),
        top: scale(5),
        width: scale(20),
        zIndex: 4,
    },
    statusOverlay: {
        alignItems: 'center',
        justifyContent: 'center',
        opacity: 0.62,
        zIndex: 2,
    },
});

export default HarborComposerImageGrid;
