'use strict';

const {spawn, execFileSync} = require('node:child_process');
const http = require('node:http');

const APP_PACKAGE = 'one.umall';
const DEV_CLIENT_SCHEME = 'exp+arkall';

const parseMetroPort = argv => {
    const flagIndex = argv.indexOf('--port');
    if (flagIndex >= 0 && argv[flagIndex + 1]) {
        return argv[flagIndex + 1];
    }
    return process.env.RCT_METRO_PORT || '8081';
};

const emulatorSerials = () => {
    try {
        const out = execFileSync('adb', ['devices'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        });
        return out
            .split('\n')
            .map(line => line.trim())
            .filter(line => /^emulator-\d+\s+device$/.test(line))
            .map(line => line.split(/\s+/)[0]);
    } catch {
        return [];
    }
};

const isAppInstalled = serial => {
    try {
        const out = execFileSync(
            'adb',
            ['-s', serial, 'shell', 'pm', 'path', APP_PACKAGE],
            {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']},
        );
        return out.includes('package:');
    } catch {
        return false;
    }
};

const openDevClient = (serial, port) => {
    const url =
        `${DEV_CLIENT_SCHEME}://expo-development-client/?url=` +
        encodeURIComponent(`http://10.0.2.2:${port}`);
    execFileSync(
        'adb',
        [
            '-s',
            serial,
            'shell',
            'am',
            'start',
            '-a',
            'android.intent.action.VIEW',
            '-d',
            url,
            APP_PACKAGE,
        ],
        {stdio: ['ignore', 'ignore', 'inherit']},
    );
};

const metroReady = port =>
    new Promise(resolve => {
        const req = http.get(
            {host: '127.0.0.1', port, path: '/status', timeout: 800},
            res => {
                let body = '';
                res.setEncoding('utf8');
                res.on('data', chunk => {
                    body += chunk;
                });
                res.on('end', () => {
                    resolve(body.includes('running'));
                });
            },
        );
        req.on('error', () => resolve(false));
        req.on('timeout', () => {
            req.destroy();
            resolve(false);
        });
    });

const main = () => {
    const command = process.argv.slice(2);
    if (!command.length) {
        console.error(
            '用法：node scripts/runWithAndroidEmulatorMetro.js <command>...',
        );
        process.exit(1);
    }

    const port = parseMetroPort(command);
    const child = spawn(command[0], command.slice(1), {
        stdio: 'inherit',
        env: process.env,
    });

    const opened = new Set();
    let stopping = false;
    let ticking = false;
    const timer = setInterval(() => {
        if (stopping || ticking) {
            return;
        }
        ticking = true;
        metroReady(port)
            .then(ready => {
                if (!ready) {
                    return;
                }
                for (const serial of emulatorSerials()) {
                    if (opened.has(serial) || !isAppInstalled(serial)) {
                        continue;
                    }
                    try {
                        openDevClient(serial, port);
                        opened.add(serial);
                        console.log(
                            `[android-emulator] 已用 http://10.0.2.2:${port} 開啟 ARK ALL（不需 adb reverse）`,
                        );
                    } catch (error) {
                        console.warn(
                            `[android-emulator] 無法開啟 ${serial}: ${error.message}`,
                        );
                    }
                }
            })
            .finally(() => {
                ticking = false;
            });
    }, 2000);

    const shutdown = code => {
        stopping = true;
        clearInterval(timer);
        process.exit(code);
    };

    child.on('exit', (code, signal) => {
        shutdown(signal ? 1 : code ?? 0);
    });

    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.on(signal, () => {
            stopping = true;
            child.kill(signal);
        });
    }
};

main();
