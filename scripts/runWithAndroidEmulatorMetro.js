'use strict';

const {spawn, execFileSync} = require('node:child_process');
const {prepareMetro, inspectPort} = require('./metroRuntime');

const APP_PACKAGE = 'one.umall';
const DEV_CLIENT_SCHEME = 'exp+arkall';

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

const main = async () => {
    const command = process.argv.slice(2);
    if (!command.length) {
        console.error(
            '用法：node scripts/runWithAndroidEmulatorMetro.js <command>...',
        );
        process.exit(1);
    }

    const metro = command.includes('--no-bundler') ? null : await prepareMetro(command);
    const child = spawn(command[0], command.slice(1), {
        stdio: 'inherit',
        env: process.env,
    });
    // iOS 只共用啟動前的環境與埠號處理，不操作 Android 模擬器。
    child.on('error', error => {
        console.error(error.message);
        process.exit(1);
    });
    if (!metro || command.includes('run:ios')) {
        child.on('exit', (code, signal) => {
            process.exitCode = signal ? 1 : code ?? 0;
        });
        return;
    }
    watchEmulators(child, metro);
    child.on('exit', (code, signal) => {
        process.exit(signal ? 1 : code ?? 0);
    });
    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.on(signal, () => child.kill(signal));
    }
};

function watchEmulators(child, {port, key}) {
    const opened = new Set();
    let stopping = false;
    let ticking = false;
    const timer = setInterval(() => {
        if (stopping || ticking) {
            return;
        }
        ticking = true;
        inspectPort(port)
            .then(running => {
                if (running?.key !== key) {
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

    const shutdown = () => {
        stopping = true;
        clearInterval(timer);
    };

    child.once('exit', shutdown);
    child.once('error', shutdown);
}

module.exports = {watchEmulators};

if (require.main === module) {
    main().catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
