import React, {
    forwardRef,
    useCallback,
    useImperativeHandle,
    useState,
} from 'react';
import {View} from 'react-native';

/**
 * Web 替身：react-native-pager-view 9 在 RN Web 上會呼叫不存在的
 * codegenNativeCommands，導致整頁白屏。這裡用單頁 View 承接 setPage。
 */
const PagerView = forwardRef(function PagerView(
    {
        children,
        style,
        initialPage = 0,
        onPageSelected,
        onPageScrollStateChanged,
    },
    ref,
) {
    const pages = React.Children.toArray(children);
    const [page, setPageState] = useState(() =>
        Math.min(Math.max(0, initialPage), Math.max(0, pages.length - 1)),
    );

    const setPage = useCallback(index => {
        const next = Math.min(Math.max(0, index), Math.max(0, pages.length - 1));
        onPageScrollStateChanged?.({
            nativeEvent: {pageScrollState: 'settling'},
        });
        setPageState(next);
        onPageSelected?.({nativeEvent: {position: next}});
        onPageScrollStateChanged?.({
            nativeEvent: {pageScrollState: 'idle'},
        });
    }, [onPageScrollStateChanged, onPageSelected, pages.length]);

    useImperativeHandle(ref, () => ({
        setPage,
        setPageWithoutAnimation: setPage,
    }), [setPage]);

    return (
        <View style={style}>
            {pages[page] ?? null}
        </View>
    );
});

export default PagerView;
