import React, { useLayoutEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import ScalePressable from '../../../../../../components/ScalePressable';

export function DepartingCourseCard({ frame, cardStyle, progress, children }) {
    const motionStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.get() }));

    return (
        <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[cardStyle, { position: 'absolute', zIndex: 4 }, frame, motionStyle]}>
            {children}
        </Animated.View>
    );
}

function SectionCrossfade({ previousContent, progress, cardStyle, children }) {
    const outgoing = useAnimatedStyle(() => ({ opacity: 1 - progress.get() }));
    const incoming = useAnimatedStyle(() => ({ opacity: progress.get() }));
    const contentStyle = { ...cardStyle, backgroundColor: undefined };

    return (
        <>
            <Animated.View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[StyleSheet.absoluteFill, contentStyle, outgoing]}>
                {previousContent}
            </Animated.View>
            <Animated.View style={[contentStyle, incoming]}>
                {children}
            </Animated.View>
        </>
    );
}

function TimetableCourseCard({
    slotKey,
    registerCard,
    frameStyle,
    cardStyle,
    removalProgress,
    changeProgress,
    startOpacity,
    previousContent,
    children,
    accessibilityLabel,
    onPress,
}) {
    const isRemoving = Boolean(removalProgress);
    const fillsFrame = frameStyle.height != null;
    const cardRef = useRef(null);
    useLayoutEffect(() => {
        registerCard(slotKey, { node: cardRef.current, cardStyle, children });
        return () => registerCard(slotKey, null);
    }, [registerCard, slotKey, cardStyle, children]);

    const arrivalProgress = previousContent ? undefined : changeProgress;
    const motionStyle = useAnimatedStyle(() => {
        if (removalProgress) {
            return { opacity: (startOpacity ?? 1) * (1 - removalProgress.get()) };
        }
        if (arrivalProgress) {
            const start = startOpacity ?? 0;
            return { opacity: start + (1 - start) * arrivalProgress.get() };
        }
        return { opacity: 1 };
    });
    const pressableStyle = previousContent ? {
        width: cardStyle.width,
        height: cardStyle.height,
        borderRadius: cardStyle.borderRadius,
        backgroundColor: cardStyle.backgroundColor,
        overflow: 'hidden',
    } : cardStyle;

    return (
        <View
            ref={cardRef}
            collapsable={false}
            pointerEvents={isRemoving ? 'none' : 'auto'}
            accessibilityElementsHidden={isRemoving}
            importantForAccessibility={isRemoving ? 'no-hide-descendants' : 'auto'}
            style={frameStyle}>
            <Animated.View style={[fillsFrame && StyleSheet.absoluteFill, motionStyle]}>
                <ScalePressable
                    accessibilityRole="button"
                    accessibilityLabel={accessibilityLabel}
                    onPress={onPress}
                    style={pressableStyle}>
                    {previousContent ? (
                        <SectionCrossfade previousContent={previousContent} progress={changeProgress} cardStyle={cardStyle}>
                            {children}
                        </SectionCrossfade>
                    ) : children}
                </ScalePressable>
            </Animated.View>
        </View>
    );
}

export default TimetableCourseCard;
