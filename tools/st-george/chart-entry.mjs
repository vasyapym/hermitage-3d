import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const ts = req('typescript').ScriptTarget
  ? req('typescript')
  : req('/tmp/sg141-ts5/package/lib/typescript.js');

// Emit diffs against the actual caller and bake entry; never infer visitor intent from a URL.
const list = process.argv[2] === '--list',
  roles = process.argv[3] ?? '';
if (!list && process.argv[2] !== '--diff') throw Error('--list | --diff EPP…');
const changes = new Map();
let count = 0;
for (const name of readdirSync('src', { recursive: true }).sort()) {
  if (!/\.tsx?$/.test(name) || name === 'assets/manifests.ts') continue;
  const file = `src/${name}`,
    source = readFileSync(file, 'utf8');
  if (!/fetchManifest|\.mount\(|\.load\(/.test(source)) continue;
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const lines = source.split('\n');
  function walk(node) {
    if (ts.isCallExpression(node)) {
      const expr = node.expression.getText(ast);
      const direct = expr === 'fetchManifest';
      if (direct || /\.(load|mount)$/.test(expr)) {
        const { line, character } = ast.getLineAndCharacterOfPosition(node.getStart(ast));
        if (list) {
          console.log(direct ? `MANIFEST ${count + 1}` : 'HOLD?', `${file}:${line + 1}`);
          console.log(lines.slice(Math.max(0, line - 6), line + 10).join('\n'));
          for (let p = node.parent; p; p = p.parent) {
            if (ts.isTryStatement(p) && p.catchClause) {
              console.log(p.catchClause.getText(ast));
              break;
            }
          }
        }
        if (direct && roles[count++] === 'E') {
          if (!changes.has(file)) changes.set(file, new Map());
          const patch = changes.get(file);
          if (patch.has(line)) throw Error('split foreground calls sharing one source line');
          const at = character + expr.length,
            old = lines[line];
          patch.set(line, [old, old.slice(0, at) + '.entry' + old.slice(at)]);
        }
      }
    }
    ts.forEachChild(node, walk);
  }
  walk(ast);
}
if (list)
  console.log(
    `${count} direct calls. Verify forwarded references separately. E=entry, P=prefetch.`,
  );
else {
  if (!/^[EP]+$/.test(roles) || !roles.includes('E') || roles.length !== count)
    throw Error('classify every actual caller');
  const header = (f) => console.log(`--- a/${f}\n+++ b/${f}`);
  for (const [file, patch] of changes) {
    header(file);
    for (const [n, [old, value]] of patch)
      console.log(`@@ -${n + 1} +${n + 1} @@\n-${old}\n+${value}`);
  }
  const file = 'tools/bake.mjs',
    lines = readFileSync(file, 'utf8').split('\n');
  const n = lines.findIndex((s) => /^import\s/.test(s));
  if (n < 0 || lines.some((s) => s.includes('--bake-sg-chart'))) throw Error('check bake dispatch');
  header(file);
  console.log(
    `@@ -${n + 1} +${n + 1},5 @@\n+if (process.argv.length === 3 && process.argv[2] === '--bake-sg-chart') {\n+ await import('./st-george/chart-switch.mjs');\n+ process.exit(0);\n+}\n ${lines[n]}`,
  );
}
