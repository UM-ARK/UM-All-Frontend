'use strict';

const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {mkdirSync, readFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join, resolve} = require('node:path');

const root = resolve(__dirname, '..');
const statusPath = '/__ark_metro_runtime';

function branchName() {
    try {
        return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
            cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
    } catch {
        return 'no-git';
    }
}

function runtime(sandbox, lan) {
    const mode = (sandbox ? 'sandbox' : 'daily') + (lan ? '-lan' : '');
    const branch = branchName();
    const versions = {
        worklets: require('react-native-worklets/package.json').version,
        plugin: require(resolve(require.resolve('react-native-worklets/plugin'), '../../package.json')).version,
        reanimated: require('react-native-reanimated/package.json').version,
        babel: require('@babel/core').version,
        preset: require('babel-preset-expo/package.json').version,
        expo: require('expo/package.json').version,
    };
    // 只公開不含路徑、分支名及環境變數的快取識別碼。
    const key = createHash('sha256')
        .update(JSON.stringify({root, branch, mode, versions}))
        .update(readFileSync(join(root, 'babel.config.js')))
        .update(readFileSync(join(root, 'metro.config.js')))
        .digest('hex').slice(0, 20);
    return {mode, branch, versions, key, directory: join(tmpdir(), 'ark-metro', mode, key)};
}

function portFor(args, sandbox) {
    const index = args.findIndex(arg => arg === '--port' || arg === '-p');
    const value = index < 0 ? process.env.RCT_METRO_PORT || (sandbox ? '8082' : '8081')
        : args[index + 1];
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
        throw new Error('請用 --port 指定 1 至 65535 的埠號。');
    }
    return Number(value);
}

async function inspectPort(port) {
    try {
        const response = await fetch(`http://127.0.0.1:${port}${statusPath}`, {
            redirect: 'error', signal: AbortSignal.timeout(1200),
        });
        if (response.ok && response.headers.get('content-type')?.startsWith('application/json')) {
            const data = await response.json();
            if (data?.arkMetro === 1) {return data;}
        }
    } catch (error) {
        if (error.cause?.code === 'ECONNREFUSED') {return null;}
    }
    return {mode: '無法識別的服務或舊版 Metro'};
}

async function prepareMetro(args, {lan = false, doctor = false} = {}) {
    // pnpm run 可保留分隔符，Expo 的埠號參數統一使用 --port <數字>。
    const separator = args.indexOf('--');
    if (separator >= 0) {args.splice(separator, 1);}
    const inlinePort = args.findIndex(arg => arg.startsWith('--port='));
    if (inlinePort >= 0) {args.splice(inlinePort, 1, '--port', args[inlinePort].slice(7));}
    const sandbox = process.env.EXPO_PUBLIC_CAMPUS_SANDBOX === '1' || (doctor && args.includes('--sandbox'));
    const port = portFor(args, sandbox);
    const current = runtime(sandbox, lan);
    const {mode, versions, key, directory} = current;
    const running = await inspectPort(port);
    console.log(`[Metro] ${mode} · ${current.branch} · :${port} · Worklets ${versions.worklets} / Babel 插件 ${versions.plugin}`);
    if (doctor) {
        console.log('本機依賴', versions);
        console.log('快取目錄', directory);
        console.log('埠狀態', running ? running.mode : '未啟動');
        if (running?.versions) {console.log('進程啟動時的依賴', running.versions);}
    }
    if (versions.worklets !== versions.plugin) {
        throw new Error('Worklets 和 Babel 插件安裝版本不一致，請先處理依賴版本。');
    }
    if (running && running.key !== key) {
        throw new Error(`埠 ${port} 已有「${running.mode}」，與目前工作區、分支、環境或編譯設定不符。請指定其他 --port 或在原終端停止舊服務。`);
    }
    if (doctor) {
        if (running) {console.log('運行中的 Metro 與本機設定相符。');}
        return;
    }
    if (running && args.includes('start')) {
        throw new Error(`相同設定的 Metro 已在 ${port} 運行。可直接連線，或在原終端停止後再重啟。`);
    }
    if (!args.includes('--port') && !args.includes('-p')) {
        args.push('--port', String(port));
    }
    mkdirSync(directory, {recursive: true, mode: 0o700});
    Object.assign(process.env, {
        TMPDIR: directory, TEMP: directory, TMP: directory,
        RCT_METRO_PORT: String(port),
        EXPO_PUBLIC_CAMPUS_SANDBOX: sandbox ? '1' : '0',
        ARK_METRO_LAN: lan ? '1' : '0',
    });
    return {port, key};
}

module.exports = {runtime, statusPath, prepareMetro, inspectPort};

if (require.main === module) {
    const args = process.argv.slice(2);
    prepareMetro(args, {doctor: true, lan: args.includes('--lan')}).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
