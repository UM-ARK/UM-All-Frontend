const path = require('path');
const https = require('https');
const http = require('http');
const { getDefaultConfig } = require('expo/metro-config');
const { wrapWithReanimatedMetroConfig } = require('react-native-reanimated/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('expo/metro-config').MetroConfig}
 */
const config = getDefaultConfig(__dirname);
const {runtime, statusPath} = require('./scripts/metroRuntime');
const session = process.env.ARK_METRO_LAN === undefined ? null : runtime(
    process.env.EXPO_PUBLIC_CAMPUS_SANDBOX === '1', process.env.ARK_METRO_LAN === '1',
);
if (session) {
    config.cacheVersion = `${config.cacheVersion || ''}:${session.key}`;
}

// web 平台下，把只有 iOS/Android 實現的原生模塊指向 src/web-stubs 裡的替身，
// 避免 Metro 報「Importing native-only module」；手機端打包不受影響
const WEB_STUBS = {
    '@react-native-firebase/analytics': 'firebase-analytics.js',
    '@react-native-firebase/app': 'firebase-app.js',
    '@react-native-menu/menu': 'menu.js',
    'react-native-simple-toast': 'simple-toast.js',
    'expo-media-library': 'media-library.js',
    'react-native-quick-crypto': 'quick-crypto.js',
    'react-native-pager-view': 'pager-view.js',
};
// 全平台：把 react-native-size-matters 指向本地替身，寬屏（iPad／桌面）下把縮放係數封頂，
// 手機行為不變；3000 多處 scale() 調用無需逐一修改。替身本身不得再 import 該包，否則自我循環
const SCALING_SHIM = path.resolve(__dirname, 'src/utils/scaling.js');
const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (moduleName === 'react-native-size-matters') {
        return { type: 'sourceFile', filePath: SCALING_SHIM };
    }
    if (platform === 'web' && WEB_STUBS[moduleName]) {
        return {
            type: 'sourceFile',
            filePath: path.resolve(__dirname, 'src/web-stubs', WEB_STUBS[moduleName]),
        };
    }
    return defaultResolveRequest
        ? defaultResolveRequest(context, moduleName, platform)
        : context.resolveRequest(context, moduleName, platform);
};

// web 本地調試：umall.one/api 不回 CORS 頭，瀏覽器直連會被擋，於是讓 Metro 開發服務器把
// /api/* 轉發到所選後端。正式 Web 構建不經過 Metro。
const localProxy = process.env.EXPO_PUBLIC_CAMPUS_SANDBOX === '1' ||
    process.env.EXPO_PUBLIC_FEED_ENV === 'local' || process.env.EXPO_PUBLIC_HARBOR_ENV === 'local';
const API_PROXY_HOST = localProxy ? '127.0.0.1' : 'umall.one';
const API_PROXY_PREFIX = '/api/';
const defaultEnhanceMiddleware = config.server.enhanceMiddleware;
config.server = {
    ...config.server,
    enhanceMiddleware: (metroMiddleware, server) => {
        const inner = defaultEnhanceMiddleware
            ? defaultEnhanceMiddleware(metroMiddleware, server)
            : metroMiddleware;
        return (req, res, next) => {
            if (session && req.url === statusPath && req.method === 'GET' &&
                ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
                const {mode, versions, key} = session;
                res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
                res.end(JSON.stringify({arkMetro: 1, mode, versions, key}));
                return;
            }
            if (!req.url.startsWith(API_PROXY_PREFIX)) {
                return inner(req, res, next);
            }
            // 本機 Web 只接受本機讀取，不能經由 Metro 把控制檯或寫入操作開放給局域網。
            if (localProxy && (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
                req.method !== 'GET' || req.url.startsWith('/api/v2/sandbox/'))) {
                res.writeHead(403);
                res.end();
                return;
            }
            const { origin, referer, ...headers } = req.headers;
            const upstream = (localProxy ? http : https).request(
                { hostname: API_PROXY_HOST, port: localProxy ? 8019 : 443, path: req.url, method: req.method,
                    headers: localProxy ? { host: '127.0.0.1:8019', accept: headers.accept || '*/*' }
                        : { ...headers, host: API_PROXY_HOST } },
                (upRes) => {
                    res.writeHead(upRes.statusCode, upRes.headers);
                    upRes.pipe(res);
                },
            );
            upstream.on('error', (err) => {
                res.writeHead(502, { 'content-type': 'text/plain' });
                res.end(`API proxy error: ${err.message}`);
            });
            req.pipe(upstream);
        };
    },
};

// 最後用 Reanimated 包裹配置
module.exports = wrapWithReanimatedMetroConfig(config);
