'use strict';

const {execFileSync, spawn} = require('node:child_process');
const {existsSync, readFileSync} = require('node:fs');
const {networkInterfaces} = require('node:os');
const {resolve} = require('node:path');
const {parseEnv} = require('node:util');
const {isLanAddress} = require('../src/utils/localNetwork');
const {prepareMetro} = require('./metroRuntime');
const {watchEmulators} = require('./runWithAndroidEmulatorMetro');

const root = resolve(__dirname, '..');
const interfaces = networkInterfaces();
const addresses = Object.entries(interfaces).flatMap(([name, entries]) =>
    entries.filter(entry => !entry.internal && isLanAddress(entry.address))
        .map(entry => ({name, address: entry.address})),
);

function selectAddress() {
    const file = resolve(root, '.env.local');
    const override = (process.env.EXPO_PUBLIC_LOCAL_HOST ??
        (existsSync(file) ? parseEnv(readFileSync(file, 'utf8')).EXPO_PUBLIC_LOCAL_HOST : ''))?.trim();
    if (override) {
        if (!addresses.some(entry => entry.address === override)) {
            console.error('EXPO_PUBLIC_LOCAL_HOST 必須是本機可用的私人 IPv4。');
            process.exit(1);
        }
        return override;
    }
    if (process.platform === 'darwin') {
        try {
            const route = execFileSync('/sbin/route', ['-n', 'get', 'default'], {encoding: 'utf8'});
            const name = /interface:\s+(en\d+)/.exec(route)?.[1];
            const primary = addresses.find(entry => entry.name === name);
            if (primary) {
                return primary.address;
            }
        } catch {
            // VPN 或沒有預設路由時，只在實體網卡地址唯一時自動選擇。
        }
    }
    const candidates = addresses.filter(entry => /^(en|eth|wl)/.test(entry.name));
    return candidates.length === 1 ? candidates[0].address : null;
}

const host = selectAddress();

process.env.EXPO_PUBLIC_CAMPUS_SANDBOX = '1';
const port = '8019';
const children = new Set();
let stopping = false;
function stop(code) {
    if (stopping) {
        return;
    }
    stopping = true;
    process.exitCode = code;
    for (const child of children) {
        child.kill('SIGTERM');
    }
}

function start(command, args, cwd, env = process.env) {
    const child = spawn(command, args, {cwd, env, stdio: 'inherit'});
    children.add(child);
    child.on('error', error => {
        console.error(error.message);
        stop(1);
    });
    child.on('exit', code => {
        children.delete(child);
        stop(code ?? 1);
    });
    return child;
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
const args = ['start', host ? '--lan' : '--localhost', '--dev-client', ...process.argv.slice(2)];
prepareMetro(args, {lan: Boolean(host)}).then(metro => {
    if (stopping) {return;}
    if (host) {
        console.log(`局域網測試使用 ${host}，開放 Harbor 4200 及後端 ${port}。只限可信網絡，按 Ctrl+C 關閉。`);
        start('bash', ['scripts/sandbox/lan.sh', host], resolve(root, '../harbor-local'));
        start('sh', ['api/um_events/lan.sh', host, port], resolve(root, '../UM-All-Backend'));
    } else {
        console.log('未能選取局域網地址，僅供模擬器使用。真機請連接私人 Wi-Fi 或指定 EXPO_PUBLIC_LOCAL_HOST。');
    }
    const child = start('expo', args, root, {
        ...process.env,
        REACT_NATIVE_PACKAGER_HOSTNAME: host || '127.0.0.1',
        EXPO_PUBLIC_METRO_LAN_HOST: host || '',
        EXPO_PUBLIC_HARBOR_ENV: 'local',
        EXPO_PUBLIC_FEED_ENV: 'local',
        EXPO_PUBLIC_CAMPUS_FEED_ENABLED: '0',
        EXPO_PUBLIC_CAMPUS_SANDBOX: '1',
    });
    watchEmulators(child, metro);
}).catch(error => {
    console.error(error.message);
    stop(1);
});
