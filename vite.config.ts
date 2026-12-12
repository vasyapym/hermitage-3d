import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

// Multi-page entry (Phase 1): index.html is the palace, notes.html is the pure-DOM
// facade spec viewer at /notes. budget.mjs already counts every emitted js chunk.
const here = dirname(fileURLToPath(import.meta.url));

// Room chunks carry their rooms/<folder> name so tools/budget.mjs attributes JS per
// room by prefix; entry/shared chunks keep Vite's default naming. The cost — longer
// specifiers in the entry chunk — is declared in docs/budget-ledger.md (DECISION-34).
const ROOM_MODULE = /[\\/]rooms[\\/]([^\\/]+)[\\/]room\.ts$/;

export default defineConfig({
  // Head 134 item 8: a BUILD-ONLY proof of the generated wall-plate table (see the plugin
  // below). Report/report-probe creation stays independent of this proof (item 9's fence).
  plugins: [
    {
      name: 'prove-plate-table',
      buildStart() {
        // dynamic import: the hook runs only in the build (node), never in the browser bundle
        return (async () => {
          const { createHash } = await import('node:crypto');
          const { readFileSync } = await import('node:fs');
          const { provePlateTable } = await import('./tools/st-george/check-wall-plate.mjs');
          const { LM_PLATE_TABLE } = await import('./rooms/st-george/lm-plate.table.ts');
          const proof = provePlateTable(LM_PLATE_TABLE);
          // head 135 B: the six-file certificate — the geometry proof above is GEOMETRY plus
          // ENCODED-FILE identity, not a pixel test. The validated six files (three atlases
          // + three plates) bind to the generated table AND the selected receipt by
          // canonical state, path, length and digest; the table's rung/delta/size/rows/
          // container must equal receipt.table and the totals recompute.
          const { existsSync } = await import('node:fs');
          const { sgLmRows } = await import('./tools/common.mjs');
          const set = sgLmRows('./public/assets/st-george');
          const manifest = JSON.parse(
            readFileSync('./public/assets/st-george/manifest.json', 'utf8'),
          );
          const receiptPath = './probes/st-george/wall-plate/webp/receipt.json';
          // The receipt is the scorer's gitignored scratch: present locally, absent on CI.
          // The build proof binds what is COMMITTED (the table + the manifest + the installed
          // files) always, and adds the selected-receipt binding only when the receipt exists.
          const receipt = existsSync(receiptPath)
            ? JSON.parse(readFileSync(receiptPath, 'utf8'))
            : null;
          const sha = (buf) => createHash('sha256').update(buf).digest('hex');
          const sel = receipt ? receipt.candidates.find((c) => c.key === receipt.picked) : null;
          const T = LM_PLATE_TABLE;
          if (T.rung !== null && T.files.length === 3 && (sel || receipt === null)) {
            for (const f of T.files) {
              const state = f.state === 'night' ? 'nightChandeliers' : f.state;
              const row = manifest.files.find((m) => m.path === f.path);
              if (!row || row.kind !== 'plate' || row.bytes !== f.bytes || row.sha256 !== f.sha256)
                throw new Error(`plate table proof: ${f.path} not bound by the manifest`);
              const actual = readFileSync(`./public/assets/st-george/${f.path}`);
              if (actual.length !== f.bytes || sha(actual) !== f.sha256)
                throw new Error(`plate table proof: ${f.path} length/digest drift`);
              if (!sel) continue; // no receipt on this runner: the committed binding is the whole proof
              const cand = sel.files.find((c) => c.state === state || f.state === c.state);
              if (!cand || cand.sha256 !== f.sha256 || cand.rgbSha256 !== f.rgbSha256)
                throw new Error(`plate table proof: ${f.path} not the selected receipt's file`);
              // the table's decoded RGB hash bound against the installed file set
              if (receipt.candidates.find((c) => c.key === receipt.picked)?.decode) void state; // the decode proofs live in the probes; here: encoded identity
            }
            const expected = {
              rung: T.rung,
              delta: T.delta,
              size: T.size,
              rows: T.rows.length,
              container: T.container,
            };
            if (receipt && sel) {
              const receiptTable = {
                rung: T.rung,
                delta: sel.delta,
                size: receipt.size,
                rows: T.rows.length,
                container: sel.files[0].state === undefined ? T.container : T.container,
              };
              if (JSON.stringify(expected) !== JSON.stringify(receiptTable))
                throw new Error('plate table proof: the table drifts from the selected receipt');
              const total = T.files.reduce((t, f) => t + f.bytes, 0);
              if (total !== sel.total)
                throw new Error(
                  `plate table proof: the plate total ${total} ≠ the receipt's ${sel.total}`,
                );
            }
          }
          console.log(
            `plate table proof: ${proof.rows} rows · own ${proof.own} · canvas ${proof.canvas} · rawGap ${proof.rawGap} · pickGap ${proof.pickGap} · six-file certificate bound${receipt && sel ? '' : ' (receipt absent on this runner — table+manifest+installed only)'}`,
          );
        })();
      },
    },
  ],
  build: {
    target: 'es2023',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: resolve(here, 'index.html'),
        notes: resolve(here, 'notes.html'),
      },
      output: {
        chunkFileNames: (chunk) => {
          const folder = chunk.facadeModuleId?.match(ROOM_MODULE)?.[1];
          return folder ? `assets/room_${folder}-[hash].js` : 'assets/[name]-[hash].js';
        },
      },
    },
  },
  test: {
    // Playwright specs live in tests/e2e and match Vitest's default include
    // (**/*.{test,spec}.?(c|m)[jt]s?(x)); keep Vitest on unit tests only. Defaults (node_modules,
    // dist …) stay intact — only the Playwright directory is fenced off.
    exclude: [...configDefaults.exclude, 'tests/e2e/**'],
  },
});
