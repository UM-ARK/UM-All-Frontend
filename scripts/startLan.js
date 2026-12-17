'use strict';

const {execFileSync, spawn} = require('node:child_process');
const {existsSync, readFileSync} = require('node:fs');
const {networkInterfaces} = require('node:os');
const {resolve} = require('node:path');
const {parseEnv} = require('node:util');
const {isLanAddress} = require('../src/utils/localNetwork');
const {prepareMetro} = require('./metroRuntime');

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
        return addresses.find(entry => entry.address === override)?.address;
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
if (!host) {
    console.error('無法選擇局域網地址，請連接 Wi-Fi 或用 EXPO_PUBLIC_LOCAL_HOST 指定本機私人 IPv4。');
    process.exit(1);
}

const sandbox = process.env.EXPO_PUBLIC_CAMPUS_SANDBOX === '1';
const port = sandbox ? '8019' : '8018';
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
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
const args = ['start', '--lan', '--dev-client', ...process.argv.slice(2)];
prepareMetro(args, {lan: true}).then(() => {
    if (stopping) {return;}
    console.log(`局域網測試使用 ${host}，開放 Harbor 4200 及活動 ${port}。只限可信網絡，按 Ctrl+C 關閉。`);
    start('bash', ['scripts/sandbox/lan.sh', host], resolve(root, '../harbor-local'));
    start('sh', ['api/um_events/lan.sh', host, port], resolve(root, '../UM-All-Backend'));
    start('expo', args, root, {
        ...process.env,
        REACT_NATIVE_PACKAGER_HOSTNAME: host,
        EXPO_PUBLIC_METRO_LAN_HOST: host,
        EXPO_PUBLIC_HARBOR_ENV: 'local',
        EXPO_PUBLIC_FEED_ENV: 'local',
        EXPO_PUBLIC_CAMPUS_FEED_ENABLED: '0',
        EXPO_PUBLIC_CAMPUS_SANDBOX: sandbox ? '1' : '0',
    });
}).catch(error => {
    console.error(error.message);
    stop(1);
});
