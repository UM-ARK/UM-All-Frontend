const RESTRICTED_IMPORT_RULES = {
  rnText: {
    name: 'react-native',
    importNames: ['Text', 'TextInput'],
    message:
      'Text 請改用 src/components/AppText；TextInput 請改用 src/components/AppTextInput（皆為 default import，本地名稱可維持 Text／TextInput）。',
  },
  pullRefresh: {
    name: 'react-native',
    importNames: ['RefreshControl'],
    message: '下拉刷新請使用 src/components/TideRefresh.js 的 TideFlashList 或 TideScrollView。',
  },
  haptics: {
    name: 'expo-haptics',
    message: '觸覺回饋請統一透過 src/utils/trigger.js 的 trigger() 呼叫，勿直接 import expo-haptics。',
  },
  glassEffect: {
    name: 'expo-glass-effect',
    message: '液態玻璃請統一透過 src/utils/glassEffect.js 匯入 GlassView 與 isLiquidGlassSupported。',
  },
  removedLiquidGlass: {
    name: '@callstack/liquid-glass',
    message: '@callstack/liquid-glass 已移除，請改用 src/utils/glassEffect.js。',
  },
  expoMenu: {
    name: '@expo/ui/community/menu',
    message:
      'Tab 內頁面與動態列表禁止使用 @expo/ui/community/menu（matchContents 會觸發 Fabric ShadowTree abort），請改用 @react-native-menu/menu。',
  },
  keyboardProvider: {
    name: 'react-native-keyboard-controller',
    importNames: ['KeyboardProvider'],
    message: 'KeyboardProvider 已在 App.js／App.web.js 根層包裹，子元件不得重複使用。',
  },
};

const RESTRICTED_IMPORT_PATTERNS = [
  {
    group: ['**/utils/scaling', '**/utils/scaling.js'],
    message:
      '請從 react-native-size-matters 匯入 scale／verticalScale／moderateScale（metro.config.js 已自動映射至 src/utils/scaling.js），勿直接 import scaling.js。',
  },
];

function buildRestrictedImports(excludedKeys = []) {
  const excluded = new Set(excludedKeys);
  const paths = Object.entries(RESTRICTED_IMPORT_RULES)
    .filter(([key]) => !excluded.has(key))
    .map(([, rule]) => rule);
  return ['error', { paths, patterns: RESTRICTED_IMPORT_PATTERNS }];
}

module.exports = {
  root: true,
  extends: '@react-native',
  overrides: [
    {
      // 必須放在 overrides：@react-native 對 *.js 使用 babel parser，根級 rules 不會生效
      files: ['*.js', '*.jsx'],
      rules: {
        'no-restricted-imports': buildRestrictedImports(),
      },
    },
    {
      files: [
        'src/components/AppText.js',
        'src/components/AppTextInput.js',
      ],
      rules: {
        'no-restricted-imports': buildRestrictedImports(['rnText']),
      },
    },
    {
      files: [
        'src/utils/trigger.js',
        'src/utils/__tests__/trigger.test.js',
      ],
      rules: {
        'no-restricted-imports': buildRestrictedImports(['haptics']),
      },
    },
    {
      files: ['src/utils/glassEffect.js'],
      rules: {
        'no-restricted-imports': buildRestrictedImports(['glassEffect']),
      },
    },
    {
      files: ['src/pages/Features/SettingPage.js'],
      rules: {
        'no-restricted-imports': buildRestrictedImports(['expoMenu']),
      },
    },
    {
      files: ['App.js', 'App.web.js'],
      rules: {
        'no-restricted-imports': buildRestrictedImports(['keyboardProvider']),
      },
    },
  ],
};
