const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const SRC_DIR = path.join(REPO_ROOT, 'src');

// 歷史存量棘輪白名單：禁止新增違規；重構清理既有檔案後請同步移除對應項目
const LEGACY_ASYNC_STORAGE_ALLOWLIST = new Set([
    'App.js',
    'src/components/Webviewer.js',
    'src/pages/Features/SettingPage.js',
    'src/pages/Features/SettingPage.web.js',
    'src/pages/TabbarPages/info/AboutPage.js',
    'src/pages/TabbarPages/info/home/index.js',
    'src/utils/storageKits.js',
]);

const LEGACY_KEYBOARD_AVOIDING_ALLOWLIST = new Set([
    'src/pages/TabbarPages/arkHarbor/HarborChatChannelPage.js',
    'src/pages/TabbarPages/my/components/HarborUsernameEditorModal.js',
]);

const LEGACY_TOUCHABLE_ALLOWLIST = new Set([
    'src/Nav.web.js',
    'src/components/ModalBottom.js',
    'src/components/TouchableScale.js',
    'src/pages/Features/UMOrg.js',
    'src/pages/TabbarPages/course/pages/courseSim/index.js',
    'src/pages/TabbarPages/info/AboutPage.js',
    'src/pages/TabbarPages/info/ClubPage.js',
    'src/pages/TabbarPages/info/club/AllEvents.js',
    'src/pages/TabbarPages/info/components/FilterTag.js',
    'src/pages/TabbarPages/info/home/components/HomeCard.js',
    'src/pages/TabbarPages/info/home/index.js',
]);

const LEGACY_FLATLIST_ALLOWLIST = new Set([
    'src/components/ScrollToTopButton.js',
    'src/pages/TabbarPages/course/pages/courseSim/index.js',
    'src/pages/TabbarPages/course/pages/what2Reg/components/FilterPanel.js',
    'src/pages/TabbarPages/course/pages/what2Reg/index.js',
    'src/pages/TabbarPages/course/pages/what2Reg/pages/LocalCourse.js',
    'src/pages/TabbarPages/info/ClubPage.js',
    'src/pages/TabbarPages/info/NewsPage.js',
    'src/pages/TabbarPages/info/club/AllEvents.js',
    'src/pages/TabbarPages/info/home/EventPage.js',
    'src/pages/TabbarPages/info/home/index.js',
]);

// 來自盲測消融實驗高頻失敗模式轉化：禁止在頁面新增硬編碼色值或 Dimensions.get
const LEGACY_PAGE_HARDCODED_COLOR_ALLOWLIST = new Set([
    'src/pages/TabbarPages/arkHarbor/composer/HarborTagPickerSheet.js',
    'src/pages/TabbarPages/arkHarbor/search/HarborSearchPanel.js',
    'src/pages/TabbarPages/course/pages/courseSim/index.js',
    'src/pages/TabbarPages/features/FeatureList.js',
    'src/pages/TabbarPages/info/components/ClubSearchBar.js',
    'src/pages/TabbarPages/info/components/FilterTag.js',
]);

const LEGACY_DIMENSIONS_GET_ALLOWLIST = new Set([
    'src/components/IntegratedWebView.js',
    'src/components/ModalBottom.js',
    'src/pages/TabbarPages/info/ClubPage.js',
    'src/pages/TabbarPages/info/news/NewsDetail.js',
    'src/utils/scaling.js',
    'src/utils/stylesKits.js',
]);

// zh-hk.js 既有 identity map（key === value）存量上限：禁止為新繁中 key 徒增冗餘條目
const MAX_LEGACY_ZH_HK_IDENTITY_ENTRIES = 297;

function stripComments(source) {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function collectSourceFiles(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === '__tests__' || entry.name === 'static') {
                continue;
            }
            files.push(...collectSourceFiles(fullPath));
        } else if (entry.isFile() && /\.(js|jsx|ts|tsx)$/.test(entry.name)) {
            files.push(fullPath);
        }
    }
    return files;
}

function findOffenders(files, pattern, allowlist = new Set()) {
    const offenders = [];
    for (const filePath of files) {
        const relPath = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
        if (allowlist.has(relPath)) {
            continue;
        }
        const content = stripComments(fs.readFileSync(filePath, 'utf8'));
        if (pattern.test(content)) {
            offenders.push(relPath);
        }
    }
    return offenders.sort();
}

// 只檢查捲動容器的下拉刷新。按鈕、資料來源和轉交給 Tide 的業務元件也會用 onRefresh。
function nativePullRefreshLines(source) {
    if (!/\b(?:RefreshControl|refreshControl|onRefresh)\b/.test(source)) {
        return [];
    }
    const ts = require('typescript');
    const file = ts.createSourceFile('screen.tsx', source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
    const lists = new Set(['ScrollView', 'SectionList', 'FlatList', 'VirtualizedList', 'FlashList', 'AnimatedFlashList']);
    const options = new Set();
    const lines = new Set();
    const nameOf = node => node?.name?.text;
    const isList = node => lists.has(node?.text || nameOf(node));
    const hasRefresh = node => {
        if (ts.isIdentifier(node)) {
            return options.has(node.text);
        }
        return ts.isObjectLiteralExpression(node) && node.properties.some(prop =>
            ['onRefresh', 'refreshControl'].includes(nameOf(prop)) ||
            (ts.isSpreadAssignment(prop) && hasRefresh(prop.expression)),
        );
    };
    function visit(node) {
        if (ts.isImportSpecifier(node) && lists.has(node.propertyName?.text)) {
            lists.add(nameOf(node));
        }
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
            const value = node.initializer;
            if (hasRefresh(value)) {
                options.add(nameOf(node));
            }
            if (isList(value) || (ts.isCallExpression(value) &&
                nameOf(value.expression) === 'createAnimatedComponent' && isList(value.arguments[0]))) {
                lists.add(nameOf(node));
            }
        }
        const nativeControl = ts.isIdentifier(node) && node.text === 'RefreshControl';
        const nativeProps = (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
            node.attributes.properties.some(prop => nameOf(prop) === 'refreshControl' ||
                (isList(node.tagName) && (nameOf(prop) === 'onRefresh' ||
                    (ts.isJsxSpreadAttribute(prop) && hasRefresh(prop.expression)))));
        if (nativeControl || nativeProps) {
            lines.add(file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1);
        }
        ts.forEachChild(node, visit);
    }
    visit(file);
    return [...lines];
}

describe('ARK ALL 程式碼規範靜態守門', () => {
    const srcFiles = collectSourceFiles(SRC_DIR);
    const pageFiles = srcFiles.filter(f =>
        path.relative(REPO_ROOT, f).replace(/\\/g, '/').startsWith('src/pages/'),
    );
    const rootEntryFiles = ['App.js', 'App.web.js']
        .map(name => path.join(REPO_ROOT, name))
        .filter(p => fs.existsSync(p));
    const allAppFiles = [...srcFiles, ...rootEntryFiles];

    it('下拉刷新統一經 TideRefresh，禁止原生 RefreshControl 及列表內建刷新', () => {
        const offenders = allAppFiles.flatMap(file =>
            nativePullRefreshLines(fs.readFileSync(file, 'utf8')).map(line =>
                `${path.relative(REPO_ROOT, file)}:${line} 請改用 TideFlashList 或 TideScrollView`,
            ),
        );
        expect(offenders).toEqual([]);
    });

    it.each([
        "import { RefreshControl as Refresh } from 'react-native'",
        '<RN.RefreshControl />',
        '<ScrollView refreshControl={control} />',
        '<Animated.FlatList renderItem={item => <Row />} onRefresh={refresh} />',
        "import { FlashList as Feed } from '@shopify/flash-list'; <Feed onRefresh={refresh} />",
        'const Feed = Animated.createAnimatedComponent(SectionList); <Feed onRefresh={refresh} />',
        'const pull = { refreshing, onRefresh }; <FlashList {...pull} />',
    ])('能攔截繞過潮汐的寫法 %s', source => {
        expect(nativePullRefreshLines(source)).toEqual([1]);
    });

    it('允許潮汐、手動刷新按鈕、一般載入提示與資料更新回調', () => {
        expect(nativePullRefreshLines(`
            const pull = { refreshing, onRefresh };
            loadDirectory({ onRefresh });
            <><TideFlashList {...pull} /><TideScrollView onRefresh={refresh} />
            <BusArrivalPanel onRefresh={refresh} /><ActivityIndicator />
            <FlashList onEndReached={loadMore} /></>;
        `)).toEqual([]);
    });

    it('僅 AppText／AppTextInput 可從 react-native 匯入 Text 或 TextInput', () => {
        const offenders = findOffenders(
            allAppFiles,
            /import\s*\{[^}]*\b(Text|TextInput)\b[^}]*\}\s*from\s*['"]react-native['"]/,
            new Set([
                'src/components/AppText.js',
                'src/components/AppTextInput.js',
            ]),
        );
        expect(offenders).toEqual([]);
    });

    it('分開渲染的捲動頂欄須傳入 blurTarget，普通列表可直接用 ScrollEdgeContent', () => {
        const offenders = findOffenders(
            pageFiles,
            /<(?:Top|Harbor)ScrollEdgeBackdrop\b(?![^>]*\bblurTarget\s*=)/,
        );
        expect(offenders).toEqual([]);
    });

    it('僅 src/utils/trigger.js 可直接匯入 expo-haptics', () => {
        const offenders = findOffenders(
            allAppFiles,
            /from\s*['"]expo-haptics['"]|require\(\s*['"]expo-haptics['"]\s*\)/,
            new Set(['src/utils/trigger.js']),
        );
        expect(offenders).toEqual([]);
    });

    it('大按鈕主色只由 SheetActionButton 套用，頁面及其他元件使用 variant', () => {
        const offenders = findOffenders(
            allAppFiles,
            /\.sheetAction\b/,
            new Set(['src/components/ThemeContext.js', 'src/components/SheetActionButton.js']),
        );
        expect(offenders).toEqual([]);
    });

    it('僅 src/components/ControlledActionSheet.js 可直接匯入 react-native-actions-sheet', () => {
        const offenders = findOffenders(
            allAppFiles,
            /from\s*['"]react-native-actions-sheet['"]|require\(\s*['"]react-native-actions-sheet['"]\s*\)/,
            new Set(['src/components/ControlledActionSheet.js']),
        );
        expect(offenders).toEqual([]);
    });

    it('僅 src/utils/glassEffect.js 可匯入 expo-glass-effect，且禁止使用已移除的 @callstack/liquid-glass 或手寫 iOS 26 版本判斷', () => {
        const glassOffenders = findOffenders(
            allAppFiles,
            /from\s*['"]expo-glass-effect['"]|require\(\s*['"]expo-glass-effect['"]\s*\)/,
            new Set(['src/utils/glassEffect.js']),
        );
        const removedLibOffenders = findOffenders(
            allAppFiles,
            /@callstack\/liquid-glass/,
        );
        const versionSniffOffenders = findOffenders(
            allAppFiles,
            /Platform\.Version\s*>=?\s*26/,
        );

        expect(glassOffenders).toEqual([]);
        expect(removedLibOffenders).toEqual([]);
        expect(versionSniffOffenders).toEqual([]);
    });

    it('禁止直接匯入 src/utils/scaling.js（須透過 react-native-size-matters）', () => {
        const offenders = findOffenders(
            allAppFiles,
            /from\s*['"][^'"]*utils\/scaling(?:\.js)?['"]|require\(\s*['"][^'"]*utils\/scaling(?:\.js)?['"]\s*\)/,
        );
        expect(offenders).toEqual([]);
    });

    it('僅 SettingPage.js 可使用 @expo/ui/community/menu（其餘列表與動態頁須用 @react-native-menu/menu）', () => {
        const offenders = findOffenders(
            allAppFiles,
            /@expo\/ui\/community\/menu/,
            new Set(['src/pages/Features/SettingPage.js']),
        );
        expect(offenders).toEqual([]);
    });

    it('僅根入口 App.js／App.web.js 可使用 KeyboardProvider', () => {
        const offenders = findOffenders(
            allAppFiles,
            /\bKeyboardProvider\b/,
            new Set(['App.js', 'App.web.js']),
        );
        expect(offenders).toEqual([]);
    });

    it('禁止新增直接使用 AsyncStorage 的檔案（請走 src/utils/storageKits.js）', () => {
        const offenders = findOffenders(
            allAppFiles,
            /@react-native-async-storage\/async-storage/,
            LEGACY_ASYNC_STORAGE_ALLOWLIST,
        );
        expect(offenders).toEqual([]);
    });

    it('禁止新增使用 KeyboardAvoidingView 的檔案（請用 KeyboardAwareScrollView）', () => {
        const offenders = findOffenders(
            allAppFiles,
            /\bKeyboardAvoidingView\b/,
            LEGACY_KEYBOARD_AVOIDING_ALLOWLIST,
        );
        expect(offenders).toEqual([]);
    });

    it('禁止新增使用 TouchableOpacity／Highlight／WithoutFeedback／NativeFeedback 的檔案（請用 ScalePressable）', () => {
        const offenders = findOffenders(
            allAppFiles,
            /\bTouchable(?:Opacity|Highlight|WithoutFeedback|NativeFeedback)\b/,
            LEGACY_TOUCHABLE_ALLOWLIST,
        );
        expect(offenders).toEqual([]);
    });

    it('禁止新增使用 FlatList／VirtualizedList 的檔案（請用 FlashList）', () => {
        const offenders = findOffenders(
            allAppFiles,
            /\b(?:FlatList|VirtualizedList)\b/,
            LEGACY_FLATLIST_ALLOWLIST,
        );
        expect(offenders).toEqual([]);
    });

    it('禁止在 src/pages/ 新增硬編碼 hex／rgb／rgba 色值（請一律透過 useTheme() 取得）', () => {
        const offenders = findOffenders(
            pageFiles,
            /['"]#[0-9a-fA-F]{3,8}['"]|rgba?\s*\(\s*\d+/,
            LEGACY_PAGE_HARDCODED_COLOR_ALLOWLIST,
        );
        expect(offenders).toEqual([]);
    });

    it('禁止在 src/ 新增 Dimensions.get()（請用 useWindowSizeClass() 或 useWindowDimensions()）', () => {
        const offenders = findOffenders(
            srcFiles,
            /Dimensions\.get\s*\(/,
            LEGACY_DIMENSIONS_GET_ALLOWLIST,
        );
        expect(offenders).toEqual([]);
    });

    it('src/i18n/zh-hk.js 不得新增繁中 identity map（key === value）條目', () => {
        const zhPath = path.join(SRC_DIR, 'i18n', 'zh-hk.js');
        const lines = fs.readFileSync(zhPath, 'utf8').split('\n');
        let identityCount = 0;
        for (const line of lines) {
            const match = line.match(/^\s*['"]?([^'":]+)['"]?\s*:\s*['"]([^'"]+)['"]/);
            if (match && match[1] === match[2]) {
                identityCount += 1;
            }
        }
        expect(identityCount).toBeLessThanOrEqual(MAX_LEGACY_ZH_HK_IDENTITY_ENTRIES);
    });

    it('Web 子路徑配置在 app.json 與 src/Nav.web.js 須保持一致', () => {
        const appJson = JSON.parse(
            fs.readFileSync(path.join(REPO_ROOT, 'app.json'), 'utf8'),
        );
        const navWebSource = fs.readFileSync(path.join(SRC_DIR, 'Nav.web.js'), 'utf8');
        const match = navWebSource.match(/const\s+WEB_BASE_PATH\s*=\s*['"]([^'"]+)['"]/);

        expect(match).not.toBeNull();
        expect(appJson.expo.experiments.baseUrl).toBe(`/${match[1]}`);
    });

    it('src/static/UMCourses/ 離線後備課程目錄檔案必須完整存在', () => {
        const requiredFiles = [
            'preenrollCatalog.json',
            'adddropCatalog.json',
            'adddropCatalogPG.json',
            'courseCatalogs.js',
        ];
        for (const fileName of requiredFiles) {
            const fullPath = path.join(SRC_DIR, 'static', 'UMCourses', fileName);
            expect(fs.existsSync(fullPath)).toBe(true);
        }
    });
});
