import {dirname} from 'node:path';
import React, {act} from 'react';
import {StyleSheet, useWindowDimensions} from 'react-native';

import HarborTopicList from '../components/HarborTopicList';
import HarborSearchResults from '../search/HarborSearchResults';
import {fetchHarborQueryCache, invalidateHarborQueryCache} from '../../../../utils/harbor/harborQueryCache';

const {createRoot} = require(require.resolve('test-renderer', {
    paths: [dirname(require.resolve('jest-expo/package.json'))],
}));

// 保留實際的按壓處理，只將原生動畫同步推到終點。
jest.mock('react-native', () => ({
    StyleSheet: jest.requireActual('react-native').StyleSheet,
    useWindowDimensions: jest.fn(),
    View: 'View',
    Pressable: 'Pressable',
    ActivityIndicator: 'ActivityIndicator',
    useAnimatedValue: initial => require('react').useRef({
        value: initial,
        setValue(next) { this.value = next; },
    }).current,
    Animated: {
        View: 'AnimatedView',
        timing: (value, {toValue}) => ({start: () => value.setValue(toValue)}),
    },
}));
jest.mock('react-native-size-matters', () => ({scale: n => n, verticalScale: n => n}));
jest.mock('react-i18next', () => ({useTranslation: () => ({t: key => key, i18n: {language: 'zh-HK'}})}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('react-native-lift', () => ({useLiftScrollLock: () => true}));
jest.mock('react-native-keyboard-controller', () => ({KeyboardAwareScrollView: 'ScrollView'}));
jest.mock('react-native-toast-message', () => ({}));
jest.mock('expo-image', () => ({Image: 'Image'}));
jest.mock('../../../../components/AppText', () => 'Text');
jest.mock('../../../../components/TouchableScale', () => 'ScaleButton');
jest.mock('../../../../components/SheetActionButton', () => 'SheetButton');
jest.mock('../../../../components/ControlledActionSheet', () => () => null);
jest.mock('../../../../components/Skeleton', () => 'Skeleton');
jest.mock('../../../../components/ThemeContext', () => ({
    uiStyle: {defaultText: {}},
    useTheme: () => ({
        theme: {
            pressOverlay: '#00000012', disabled: '#ccc', white: '#fff',
            black: {main: '#111', second: '#333', third: '#666666'}, tonal: {},
        },
    }),
}));
jest.mock('../../../../contexts/ReducedMotionContext', () => ({useAppReducedMotion: () => false}));
jest.mock('../../../../contexts/HarborSessionContext', () => ({
    useHarborSession: () => ({status: 'signedOut', sessionGeneration: 1}),
}));
jest.mock('../../../../utils/contentStats', () => ({usePublicTopicStats: () => ({onTopicClick: jest.fn()})}));
jest.mock('../../../../utils/firebaseAnalytics', () => ({}));
jest.mock('../../../../utils/pathMap', () => ({}));
jest.mock('../../../../utils/harbor/harborAnalytics', () => ({logHarborOperation: jest.fn()}));
jest.mock('../../../../utils/harbor/harborApi', () => ({}));
jest.mock('../../../../utils/harbor/harborChat', () => ({formatHarborChatListTime: () => ''}));
jest.mock('../../../../utils/harbor/harborManualUnread', () => ({useManualUnread: () => null}));
jest.mock('../../../../utils/harbor/harborQueryCache', () => ({
    fetchHarborQueryCache: jest.fn(),
    invalidateHarborQueryCache: jest.fn(),
    setHarborQueryNamespaceLimit: jest.fn(),
    readHarborQueryCache: () => ({items: mockTopics, hasMore: false}),
}));
jest.mock('../../../../utils/harbor/harborSearch', () => ({
    buildGroupedHarborSearchItems: items => items,
    getHarborEncyclopediaCategoryId: () => null,
    isHarborEncyclopediaSearchItem: () => false,
}));
jest.mock('../../info/home/search/components/PhosphorFeatureIcon', () => 'Icon');
jest.mock('../components/HarborCategoryIcon', () => 'CategoryIcon');
jest.mock('../components/HarborListStates', () => ({
    HarborFullState: 'Empty', HarborInlineRetry: 'Retry', HarborTopicSkeleton: 'SkeletonRow',
}));
jest.mock('../topicDetail/HarborBubbleBackground', () => 'Background');
jest.mock('../search/HarborSearchResultCard', () => 'User');
jest.mock('../components/HarborTopicMenu', () => require('../components/HarborTopicCard'));

// 渲染列表交給原生虛擬化元件的內容，包括相鄰項目之間的分隔線。
function mockList({data, renderItem, ItemSeparatorComponent: Separator}) {
    return data.map((item, index) => (
        <React.Fragment key={item.id}>
            {index > 0 && Separator ? <Separator leadingItem={data[index - 1]} trailingItem={item} /> : null}
            {renderItem({item, index})}
        </React.Fragment>
    ));
}
jest.mock('@shopify/flash-list', () => ({AnimatedFlashList: 'LoadingList', FlashList: mockList}));
jest.mock('../../../../components/TideRefresh', () => ({TideAnimatedFlashList: mockList}));

const mockTopics = [{id: 1, title: '搵課'}, {id: 2, title: '校巴'}];
const originalAct = global.IS_REACT_ACT_ENVIRONMENT;
let root;

beforeEach(() => {
    global.IS_REACT_ACT_ENVIRONMENT = true;
    fetchHarborQueryCache.mockReset();
    invalidateHarborQueryCache.mockClear();
    root = createRoot();
});

afterEach(async () => {
    await act(async () => root.unmount());
    global.IS_REACT_ACT_ENVIRONMENT = originalAct;
});

const topicButton = () => root.container.queryAll(node =>
    node.props?.accessibilityLabel === '搵課' && node.props.accessibilityRole === 'button',
)[0].props;
const separators = () => root.container.queryAll(node =>
    node.type === 'View' && StyleSheet.flatten(node.props.style)?.height === StyleSheet.hairlineWidth,
);

function pressTopic() {
    const button = topicButton();
    expect(button.unstable_pressDelay ?? 0).toBe(0);
    expect(separators()).toHaveLength(1);
    const [overlay] = root.container.queryAll(node => node.type === 'AnimatedView');
    const style = StyleSheet.flatten(overlay.props.style);
    expect(style).toMatchObject({
        position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#00000012',
    });
    expect(style.opacity.value).toBe(0);
    button.onPressIn();
    expect(style.opacity.value).toBe(1);
    button.onPressOut();
    expect(style.opacity.value).toBe(0);
    button.onPress();
}

describe.each([
    ['手機', 390, false],
    ['中等窗口', 768, false],
    ['寬屏分欄', 1024, true],
    ['大螢幕分欄', 1366, true],
])('%s 的 Harbor 單欄列表', (_, width, split) => {
    beforeEach(() => {
        useWindowDimensions.mockReturnValue({width, height: 844});
    });

    it('按下即整行高亮，放手恢復並只開啟一次詳情', async () => {
        const navigate = jest.fn();
        const select = jest.fn();
        await act(async () => {
            root.render(
                <HarborTopicList
                    source={{view: 'latest'}}
                    navigation={{navigate}}
                    topicPressDelay={80}
                    onTopicPress={split ? select : undefined}
                />,
            );
        });
        pressTopic();
        if (split) {
            expect(select).toHaveBeenCalledTimes(1);
            expect(select).toHaveBeenCalledWith(expect.objectContaining({id: 1}));
            expect(navigate).not.toHaveBeenCalled();
        } else {
            expect(navigate).toHaveBeenCalledTimes(1);
            expect(navigate).toHaveBeenCalledWith('HarborTopicDetail', expect.objectContaining({topicId: 1}));
        }
    });

    it('搜尋話題保留相同的整行高亮及分隔線', async () => {
        const items = mockTopics.map(topic => ({id: topic.id, kind: 'topic', topic}));
        const open = jest.fn();
        await act(async () => {
            root.render(
                <HarborSearchResults
                    results={{items, hasSearched: true}}
                    history={{items: []}}
                    actions={{}}
                    resultTab="topics"
                    onResultPress={open}
                />,
            );
        });
        pressTopic();
        expect(open).toHaveBeenCalledTimes(1);
        expect(open.mock.calls[0][0]).toEqual(items[0]);
    });
});

it('同一寬屏實際排成雙欄瀑布流時，保留獨立圓角卡片', async () => {
    useWindowDimensions.mockReturnValue({width: 1024, height: 844});
    await act(async () => {
        root.render(<HarborTopicList source={{view: 'latest'}} isTwoColumn />);
    });
    expect(StyleSheet.flatten(topicButton().style).borderRadius).toBeGreaterThan(0);
    expect(separators()).toHaveLength(0);
});

describe('論壇首頁角標', () => {
    const newTopic = {id: 3, title: '新帖', createdAt: '2026-07-31T09:00:00Z'};
    const showLatest = (forumBadge, isActive = true) => act(async () => {
        root.render(
            <HarborTopicList
                source={{view: 'latest'}}
                preserveItemsUntilRefresh
                isActive={isActive}
                forumBadge={forumBadge}
            />,
        );
    });

    beforeEach(() => {
        useWindowDimensions.mockReturnValue({width: 390, height: 844});
    });

    it('有快取時仍刷新，訪客看見對應新帖的紅點後才確認角標', async () => {
        const badge = {pending: true, guestTopicIds: [3], onLatestLoaded: jest.fn()};
        let finish;
        fetchHarborQueryCache.mockReturnValueOnce(new Promise(resolve => {finish = resolve;}));
        await showLatest(badge, false);
        expect(fetchHarborQueryCache).not.toHaveBeenCalled();
        await showLatest(badge);
        expect(invalidateHarborQueryCache).toHaveBeenCalledWith(
            ['topic-list', 'latest::::', 1], {cancelInFlight: true},
        );
        expect(fetchHarborQueryCache).toHaveBeenCalledWith(
            ['topic-list', 'latest::::', 1], expect.any(Function), expect.objectContaining({force: true}),
        );
        expect(badge.onLatestLoaded).not.toHaveBeenCalled();
        await act(async () => finish({items: [newTopic], hasMore: false}));
        expect(badge.onLatestLoaded).toHaveBeenCalledWith([{...newTopic, isNew: true}]);
        await showLatest({...badge, pending: false, guestTopicIds: []});
        expect(root.container.queryAll(node => node.props?.accessibilityLabel === '新話題')).toHaveLength(1);
        expect(fetchHarborQueryCache).toHaveBeenCalledTimes(1);
    });

    it('先從首頁看過的帖子不再亮點，其他新帖和未讀回覆仍保留', async () => {
        const badge = {pending: true, readTopicIds: [3, 5], onLatestLoaded: jest.fn()};
        fetchHarborQueryCache.mockResolvedValueOnce({
            items: [
                {...newTopic, isNew: true},
                {id: 4, title: '另一篇', isNew: true},
                {id: 5, title: '有回覆', isNew: true, unreadCount: 2},
            ],
            hasMore: false,
        });
        await showLatest(badge);
        expect(badge.onLatestLoaded).toHaveBeenCalledWith([
            {...newTopic, isNew: false},
            {id: 4, title: '另一篇', isNew: true},
            {id: 5, title: '有回覆', isNew: false, unreadCount: 2},
        ]);
        expect(root.container.queryAll(node => node.props?.accessibilityLabel === '新話題')).toHaveLength(1);
    });

    it('刷新失敗保留角標，再次點擊論壇成功後才確認', async () => {
        const badge = {pending: true, onLatestLoaded: jest.fn()};
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            fetchHarborQueryCache.mockRejectedValueOnce(new Error('offline'));
            await showLatest(badge);
            expect(badge.onLatestLoaded).not.toHaveBeenCalled();
            fetchHarborQueryCache.mockResolvedValueOnce({items: [newTopic], hasMore: false});
            await showLatest({...badge, press: 2});
            expect(badge.onLatestLoaded).toHaveBeenCalledTimes(1);
            expect(badge.onLatestLoaded).toHaveBeenCalledWith([newTopic]);
        } finally {
            warn.mockRestore();
        }
    });

    it('離開最新分頁後的回應不能清零，返回時舊請求也不能覆蓋新列表', async () => {
        const badge = {pending: true, onLatestLoaded: jest.fn()};
        let finishHidden;
        let finishOld;
        fetchHarborQueryCache
            .mockReturnValueOnce(new Promise(resolve => {finishHidden = resolve;}))
            .mockReturnValueOnce(new Promise(resolve => {finishOld = resolve;}))
            .mockResolvedValueOnce({items: [newTopic], hasMore: false});
        await showLatest(badge);
        await showLatest(badge, false);
        await act(async () => finishHidden({items: mockTopics, hasMore: false}));
        expect(badge.onLatestLoaded).not.toHaveBeenCalled();
        await showLatest(badge);
        await showLatest({...badge, press: 2});
        await act(async () => finishOld({items: mockTopics, hasMore: false}));
        expect(badge.onLatestLoaded).toHaveBeenCalledTimes(1);
        expect(badge.onLatestLoaded).toHaveBeenCalledWith([newTopic]);
        expect(root.container.queryAll(node =>
            node.props?.accessibilityRole === 'button' && node.props.accessibilityLabel?.includes('新帖'),
        )).toHaveLength(1);
    });
});
