// 只讀取已安裝的套件及隨專案保存的授權文字，不執行套件、下載檔案或連接服務。
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const root = path.resolve(__dirname, '..');
const modules = path.join(root, 'node_modules');
const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
const supplied = name => read(path.join(__dirname, 'third-party', name + '.txt'));
const apache = read(path.join(modules, 'opencc-js/LICENSES/Apache-2.0.txt'));
const expo = read(path.join(modules, 'expo/LICENSE'));
const mit = expo.slice(expo.indexOf('Permission is hereby granted'));
const entries = [];
const texts = [];
const textIds = new Map();

// 多個套件共用同一份原文，保留各自的版權行及 NOTICE。
function add(group, name, version, license, notices) {
    const ids = [];
    for (const notice of new Set(notices.filter(Boolean))) {
        if (!textIds.has(notice)) {
            textIds.set(notice, texts.length);
            texts.push(notice);
        }
        ids.push(textIds.get(notice));
    }
    entries.push({ group, name, version, license, ids });
}

add('asset', 'Twemoji', '', 'CC BY 4.0', [
    'Twemoji graphics by Twitter, Inc. and other contributors. Unmodified.\nhttps://github.com/jdecked/twemoji\nhttps://creativecommons.org/licenses/by/4.0/',
    read(path.join(root, 'src/static/Twemoji/LICENSE-GRAPHICS')),
]);
add('asset', 'Noto Sans TC', '', 'OFL-1.1', [read(path.join(root, 'src/static/fonts/NotoSansTC-OFL.txt'))]);
// 字體與 React Native 封裝套件的版本不同。只顯示封裝套件明確指定的字體版本。
const fontAwesome = JSON.parse(read(path.join(modules, '@react-native-vector-icons/fontawesome6/package.json')));
const fontVersion = fontAwesome.devDependencies?.['@fortawesome/fontawesome-free'] || '';
add('asset', 'Font Awesome Free', /^\d+\.\d+\.\d+$/.test(fontVersion) ? fontVersion : '', 'OFL-1.1 · CC BY 4.0 · MIT', [supplied('fontawesome')]);
add('asset', 'Material Symbols', '', 'Apache-2.0', [read(path.join(modules, '@expo/material-symbols/NOTICE')), apache]);

// 以下發行包沒有附上專案根目錄的完整授權，來源見 THIRD_PARTY_NOTICES.md。
const supplements = {
    '@expo/material-symbols': expo,
    '@expo/ui': expo,
    '@react-native-community/slider': supplied('slider'),
    '@rneui/base': supplied('elements'),
    '@rneui/themed': supplied('elements'),
    'react-native-countdown-circle-timer': supplied('countdown'),
    'react-native-quick-crypto': supplied('quick-crypto'),
};

function collectPackage(dir, pkg, group) {
    const { name, version } = pkg;
    if (name === 'react-native-html-parser' && version === '0.1.0') {
        const authors = [pkg.author, ...pkg.contributors].map(person => person.name);
        add(group, name, version, 'MIT', [
            read(path.join(dir, 'LICENSE 2')),
            'MIT · ' + authors.join(', ') + '\n\n' + mit,
        ]);
        return;
    }
    const files = fs.readdirSync(dir, { withFileTypes: true })
        .filter(file => file.isFile() && /^(licen[cs]es?|notice|copying|third.party.licenses?)([._ -].*)?$/i.test(file.name))
        .map(file => file.name).sort();
    const notices = files.map(file => read(path.join(dir, file)));
    const license = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type || '';
    if (Object.hasOwn(supplements, name)) {
        notices.push(supplements[name]);
    }
    if (license === 'Apache-2.0' && !notices.some(text => text.includes('END OF TERMS AND CONDITIONS'))) {
        notices.push(apache);
    }
    if (!notices.length && license === 'MIT') {
        const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
        notices.push([author, mit].filter(Boolean).join('\n\n'));
    }
    add(group, name, version, license, notices);
}

// 先收直接依賴，再按每個套件實際的 Node 解析路徑收間接依賴。
// 同一名稱可有不同版本。只處理本專案安裝的套件，不把全域套件帶進來。
const direct = Object.keys(require('../package.json').dependencies);
const pending = direct.map(name => path.join(modules, name));
const visited = new Set();
const collected = new Set();
for (const [index, folder] of pending.entries()) {
    const dir = fs.realpathSync(folder);
    if (visited.has(dir)) {continue;}
    visited.add(dir);
    const manifest = path.join(dir, 'package.json');
    const pkg = JSON.parse(read(manifest));
    const key = pkg.name + '@' + pkg.version;
    if (!collected.has(key)) {
        collectPackage(dir, pkg, index < direct.length ? 'direct' : 'indirect');
        collected.add(key);
    }
    const localRequire = createRequire(manifest);
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
        const paths = localRequire.resolve.paths(name) || [];
        const base = paths.find(p => (p === modules || p.startsWith(modules + path.sep))
            && fs.existsSync(path.join(p, name, 'package.json')));
        if (base) {pending.push(path.join(base, name));}
    }
}

add('asset', 'OpenStreetMap', '', 'ODbL-1.0', [
    '© OpenStreetMap contributors\nhttps://www.openstreetmap.org/copyright\nhttps://opendatacommons.org/licenses/odbl/1-0/\n\nCampus places and walking network adapted by ARK ALL under the Open Database License.\nhttps://github.com/UM-ARK/UM-All-Frontend/tree/HEAD/src/static/campusMap',
]);

const mapAssets = path.join(root, 'src/static/campusMap');
add('asset', 'MapLibre GL JS', require(path.join(mapAssets, 'maplibre.json')).version, 'BSD-3-Clause', [
    read(path.join(mapAssets, 'MapLibre-LICENSE.txt')),
]);

const groups = ['asset', 'direct', 'indirect'];
entries.sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group)
    || a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en'));
const output = path.join(root, 'src/static/thirdPartyNotices.json');
fs.writeFileSync(output, JSON.stringify({ entries, texts }, null, 4) + '\n');
