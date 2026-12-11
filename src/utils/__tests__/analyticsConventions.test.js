const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const SRC_DIR = path.join(REPO_ROOT, 'src');

// 允許直接呼叫 logScreenViewToFirebase 的檔案白名單（集中追蹤器與非路由子視圖）
const ALLOWED_SCREEN_VIEW_CALLERS = new Set([
    'src/utils/firebaseAnalytics.js',
    'src/utils/navigationAnalytics.js',
    'src/pages/TabbarPages/info/index.js',
    'src/pages/TabbarPages/arkHarbor/HarborTopicDetail.js',
]);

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

describe('Firebase Analytics 埋點靜態回歸守門', () => {
    const sourceFiles = collectSourceFiles(SRC_DIR);

    it('全站 src/ 不得再出現已淘汰的 openPage 事件', () => {
        const offenders = [];
        const pattern = /logToFirebase\(\s*['"]openPage['"]/;

        for (const filePath of sourceFiles) {
            const content = fs.readFileSync(filePath, 'utf8');
            if (pattern.test(content)) {
                offenders.push(path.relative(REPO_ROOT, filePath));
            }
        }

        expect(offenders).toEqual([]);
    });

    it('全站 src/ 不得從 @react-native-firebase/analytics 匯入已棄用的 logScreenView', () => {
        const offenders = [];
        const pattern = /import\s*\{[^}]*\blogScreenView\b[^}]*\}\s*from\s*['"]@react-native-firebase\/analytics['"]/;

        for (const filePath of sourceFiles) {
            const content = fs.readFileSync(filePath, 'utf8');
            if (pattern.test(content)) {
                offenders.push(path.relative(REPO_ROOT, filePath));
            }
        }

        expect(offenders).toEqual([]);
    });

    it('頁面不得直接透過 logToFirebase 發送 screen_view，須交由集中追蹤或白名單呼叫 logScreenViewToFirebase', () => {
        const directScreenViewOffenders = [];
        const unapprovedManualCallers = [];
        const directPattern = /logToFirebase\(\s*['"]screen_view['"]/;
        const helperCallPattern = /\blogScreenViewToFirebase\s*\(/;

        for (const filePath of sourceFiles) {
            const relPath = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
            const content = fs.readFileSync(filePath, 'utf8');

            if (directPattern.test(content)) {
                directScreenViewOffenders.push(relPath);
            }
            if (helperCallPattern.test(content) && !ALLOWED_SCREEN_VIEW_CALLERS.has(relPath)) {
                unapprovedManualCallers.push(relPath);
            }
        }

        expect(directScreenViewOffenders).toEqual([]);
        expect(unapprovedManualCallers).toEqual([]);
    });

    it('app.json 須停用 iOS 與 Android 原生自動螢幕上報', () => {
        const appJson = JSON.parse(
            fs.readFileSync(path.join(REPO_ROOT, 'app.json'), 'utf8'),
        );

        expect(appJson.expo.ios.infoPlist.FirebaseAutomaticScreenReportingEnabled).toBe(false);
        expect(appJson.expo.plugins).toContain('./plugins/withFirebaseScreenReporting');
    });
});
