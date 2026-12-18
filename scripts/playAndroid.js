const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { setTimeout: wait } = require('node:timers/promises');
const { expo } = require('../app.json');

const android = path.resolve(__dirname, '../android');
const bundle = path.join(android, 'app/build/outputs/bundle/release/app-release.aab');
const output = path.join(require('node:os').homedir(), 'Desktop');
const { package: app, versionCode } = expo.android;
const base = '/androidpublisher/v3/applications/' + app;
const scope = 'https://www.googleapis.com/auth/androidpublisher';
const run = (file, args) => execFileSync(file, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trim();

function inspectBundle() {
    const cached = path.resolve(__dirname, '../build/tools/bundletool-all-1.18.3.jar');
    const jar = process.env.BUNDLETOOL_JAR || (fs.existsSync(cached) && cached);
    const tool = (...args) => jar ? run('java', ['-jar', jar, ...args]) : run('bundletool', args);
    if (!fs.existsSync(bundle)) throw Error('找不到 AAB，請先在 android 執行 ./gradlew bundleRelease。');
    tool('validate', '--bundle=' + bundle);
    const manifest = tool('dump', 'manifest', '--bundle=' + bundle).split('>')[0];
    for (const [key, value] of Object.entries({ package: app, 'android:versionCode': versionCode, 'android:versionName': expo.version })) {
        if (!manifest.includes(' ' + key + '="' + value + '"')) throw Error('AAB 與 app.json 的 ' + key + ' 不符，請重新建置。');
    }
    console.log('bundletool validate 通過：', app, expo.version, versionCode);
}

function playClient() {
    let token;
    try {
        const credentials = path.join(require('node:os').homedir(), '.config/ark-all/google-play.json');
        const env = fs.existsSync(credentials) ? { ...process.env, GOOGLE_APPLICATION_CREDENTIALS: credentials } : process.env;
        token = execFileSync('gcloud', ['auth', 'application-default', 'print-access-token', '--scopes=' + scope, '--quiet'], {
            encoding: 'utf8', env,
        }).trim();
    } catch {
        throw Error('未取得 Google Play 授權。請配置具 androidpublisher 權限的 ADC，詳見 README。');
    }
    return async (route, body) => {
        const media = Buffer.isBuffer(body);
        const response = await fetch('https://androidpublisher.googleapis.com' + (media ? '/upload' : '') + base + route, {
            method: body === undefined ? 'GET' : 'POST',
            headers: {
                Authorization: 'Bearer ' + token,
                ...(body == null ? {} : { 'Content-Type': media ? 'application/octet-stream' : 'application/json' }),
            },
            body: media || body == null ? body : JSON.stringify(body),
            signal: AbortSignal.timeout(600000),
        });
        if (!response.ok) {
            const data = await response.json().catch(() => null);
            throw Object.assign(Error('Google Play ' + response.status + '：' + (data?.error?.message || response.statusText)), { status: response.status });
        }
        return route.endsWith('?alt=media') ? response.body : response.json();
    };
}

async function universal(play, code) {
    const { generatedApks } = await play('/generatedApks/' + code);
    const choices = (generatedApks || []).filter(item => item.generatedUniversalApk?.downloadId);
    if (choices.length > 1) throw Error('有多個通用 APK 簽名，請從 Play Console 選擇與官網舊版相容的版本。');
    return choices[0];
}

async function download(play, code, poll) {
    let item;
    for (let attempt = 0; attempt < (poll ? 31 : 1); attempt++) {
        if (attempt) await wait(10000);
        try {
            item = await universal(play, code);
            if (item) break;
        } catch (error) {
            if (!poll || error.status !== 404) throw error;
        }
    }
    if (!item) throw Error('尚未取得通用 APK，稍後只需執行 pnpm play:download ' + code);
    const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(process.env.HOME, 'Library/Android/sdk');
    const tools = path.join(sdk, 'build-tools');
    const latest = fs.readdirSync(tools).filter(v => /^\d+\.\d+\.\d+$/.test(v)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop();
    if (!latest) throw Error('找不到 Android SDK Build Tools。');
    fs.mkdirSync(output, { recursive: true });
    const temp = fs.mkdtempSync(path.join(output, '.play-'));
    const apk = path.join(temp, 'download.apk');
    try {
        const id = encodeURIComponent(item.generatedUniversalApk.downloadId);
        const stream = await play('/generatedApks/' + code + '/downloads/' + id + ':download?alt=media');
        await pipeline(stream, fs.createWriteStream(apk));
        const info = run(path.join(tools, latest, 'aapt'), ['dump', 'badging', apk]);
        const version = info.match(/versionName='([\w.+-]+)'/)?.[1];
        if (!info.startsWith("package: name='" + app + "' versionCode='" + code + "'") || !version) throw Error('APK 套件或版本不符。');
        const cert = run(path.join(tools, latest, 'apksigner'), ['verify', '--print-certs', apk]);
        // Build Tools 37 使用 V3.0 Signer 等標籤，Source Stamp Signer 並非應用程式簽名。
        const signers = [...cert.matchAll(/^(?:V[\d.]+ )?Signer(?: #\d+)?:? certificate SHA-256 digest: ([a-f0-9]{64})$/gim)];
        const expected = item.certificateSha256Hash?.replaceAll(':', '').toLowerCase();
        if (!signers.length || signers.some(match => match[1].toLowerCase() !== expected)) throw Error('無法確認 APK 簽名與 Play 回傳的憑證一致。');
        const target = path.join(output, 'ARK-ALL-' + version + '-' + code + '-universal.apk');
        fs.linkSync(apk, target);
        console.log(target);
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
    }
}

async function commitEdit(play, edit) {
    await play(edit + ':commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW', null);
    console.log('已提交 AAB，未設定發佈渠道。');
}

async function upload(play) {
    try {
        await universal(play, versionCode);
        throw Error('Play 已有此版本，請直接執行 pnpm play:download ' + versionCode);
    } catch (error) {
        if (error.status !== 404) throw error;
    }
    const data = fs.readFileSync(bundle);
    const { id } = await play('/edits', {});
    const edit = '/edits/' + encodeURIComponent(id);
    const { bundles } = await play(edit + '/bundles');
    if (bundles?.some(b => Number(b.versionCode) >= versionCode)) throw Error('已有相同或更高的 versionCode，停止上傳。');
    console.log('開始上傳，edit ID：', id);
    const result = await play(edit + '/bundles?uploadType=media', data);
    if (Number(result.versionCode) !== versionCode) throw Error('Play 回傳的版本不符。');
    console.log('若提交失敗，請保留此 edit，勿重傳。補交指令：pnpm play:resume --commit', versionCode, id);
    await commitEdit(play, edit);
}

async function main([action, ...args]) {
    if (action === 'resume') {
        if (args.length !== 3 || args[0] !== '--commit' || args[1] !== String(versionCode) || !/^\d+$/.test(args[2])) {
            throw Error('補交原 edit：pnpm play:resume --commit ' + versionCode + ' <editId>');
        }
        const play = playClient();
        const edit = '/edits/' + args[2];
        const { bundles } = await play(edit + '/bundles');
        if (!bundles?.some(b => Number(b.versionCode) === versionCode)) throw Error('原 edit 找不到指定版本，已停止提交。');
        return commitEdit(play, edit);
    }
    if (action === 'download' && args.length <= 1 && /^\d+$/.test(args[0] ?? versionCode)) {
        return download(playClient(), args[0] ?? versionCode, false);
    }
    if (action === 'smoke' && (!args.length || (args.length === 1 && args[0] === '--online'))) {
        inspectBundle();
        if (args.length && !await universal(playClient(), versionCode)) throw Error('Play 暫未提供通用 APK。');
        console.log(args.length ? 'Play 唯讀查詢成功，已有通用 APK。' : '本機預檢完成，未連線 Google Play。');
        return;
    }
    if (!['release', 'upload'].includes(action) || (args.length && (args.length !== 2 || args[0] !== '--upload' || args[1] !== String(versionCode)))) {
        throw Error('參數有誤。正式上傳須指定 --upload ' + versionCode + '，預檢請用 pnpm play:smoke。');
    }
    if (!args.length) {
        console.log('預演：', action === 'release' ? 'bundleRelease → 上傳 → 下載' : '上傳', app, expo.version, versionCode);
        console.log('未執行建置或上傳。正式操作須加 --upload ' + versionCode);
        return;
    }
    if (action === 'release') execFileSync('./gradlew', ['bundleRelease'], { cwd: android, stdio: 'inherit' });
    inspectBundle();
    const play = playClient();
    try {
        await upload(play);
        if (action === 'release') await download(play, versionCode, true);
    } catch (error) {
        console.error('切勿直接重傳。若已提交，只需執行 pnpm play:download ' + versionCode + '。若提交失敗，請先查看原 edit 狀態。');
        throw error;
    }
}

main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
