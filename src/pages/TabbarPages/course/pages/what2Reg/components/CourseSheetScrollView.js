import React, { forwardRef, useImperativeHandle } from 'react';
import { Platform } from 'react-native';
import { LegacyScrollView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';

import { ScrollView, useSheetScrollable } from '../../../../../../components/ControlledActionSheet';

// ActionSheet 11 用 simultaneousHandlers 傳遞手勢引用，RNGH 3 的 LegacyScrollView 才接收這個介面。
const AnimatedScrollView = Animated.createAnimatedComponent(LegacyScrollView);
const CourseSheetScrollView = forwardRef((props, ref) => {
    const { ref: scrollRef, onScroll, simultaneousHandlers, scrollEventThrottle } = useSheetScrollable(undefined, props.onScroll);
    useImperativeHandle(ref, () => scrollRef.current);

    return (
        <AnimatedScrollView
            {...props}
            ref={scrollRef}
            onScroll={onScroll}
            simultaneousHandlers={simultaneousHandlers}
            scrollEventThrottle={scrollEventThrottle}
            bounces={false}
        />
    );
});

export default Platform.OS === 'ios' ? CourseSheetScrollView : ScrollView;
