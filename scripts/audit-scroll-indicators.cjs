// 篩查手動設定指示器間距的 JSX。實際軌道位置仍須看裝置錄影。
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const manual = 'scrollIndicatorInsets';
const automatic = 'automaticallyAdjustsScrollIndicatorInsets';
const visible = 'showsVerticalScrollIndicator';

function inspect(file) {
    const code = fs.readFileSync(file, 'utf8');
    if (!code.includes(manual)) return;
    const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);

    function visit(node) {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
            const props = new Map();
            for (const prop of node.attributes.properties) {
                if (ts.isJsxSpreadAttribute(prop)) {
                    // 展開的 props 可以覆蓋前面的設定，交由人工追蹤呼叫端。
                    props.set(automatic, '?');
                    props.set(visible, '?');
                } else {
                    const value = prop.initializer;
                    props.set(prop.name.getText(source), value && ts.isJsxExpression(value)
                        ? value.expression?.getText(source) : 'true');
                }
            }
            if (props.has(manual) && props.get(visible) !== 'false' && props.get(manual) !== 'undefined') {
                const auto = props.get(automatic);
                const tag = node.tagName.getText(source);
                const list = /(^|\.)(Animated)?(ScrollView|FlashList|VirtualizedList|FlatList|SectionList|KeyboardAwareScrollView)$/.test(tag);
                const status = !list ? '追蹤封裝' : auto === 'false' ? '已關自動' :
                    !auto || auto === 'true' ? '可能疊加' : '追蹤傳參';
                const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
                console.log(`${status}  ${path.relative(root, file)}:${line + 1}  ${tag}`);
            }
        }
        ts.forEachChild(node, visit);
    }
    visit(source);
}

function scan(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory() && entry.name !== '__tests__') scan(file);
        if (entry.isFile() && /\.[jt]sx?$/.test(entry.name)) inspect(file);
    }
}

scan(path.join(root, 'src'));
