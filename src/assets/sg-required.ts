import type { PrefetchUnit } from '../world/prefetch';
import type {
  RoomFileRow,
  RoomManifest,
  RoomPayload,
  RowByteSink,
  StateId,
} from '../world/registry';
import { SG_GENERATION, SG_VALUE } from './sg-pin.generated';

export const SG_IMAGES = [
  ['day', 'lm/plate-day.webp'],
  ['dusk', 'lm/plate-dusk.webp'],
  ['nightChandeliers', 'lm/plate-night.webp'],
] as const satisfies readonly (readonly [StateId, string])[];

export async function digest(bytes: ArrayBuffer) {
  const data = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(data), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function requireChart(m: RoomManifest) {
  const l = m.lightmaps,
    c = l?.requiredChart;
  if (
    m.id !== 'st-george' ||
    c?.kind !== 'sg-chart' ||
    c.version !== 2 ||
    c.required !== true ||
    c.generation !== SG_GENERATION ||
    l.res !== 2048 ||
    !l.intensity ||
    l.states.length !== 3 ||
    m.files.filter((r) => r.kind === 'plate' || r.path.startsWith('lm/')).length !== 3 ||
    !SG_IMAGES.every(
      ([state, path], i) =>
        l.states[i] === state && m.files.some((f) => f.path === path && f.kind === 'plate'),
    ) ||
    (await digest(new TextEncoder().encode(JSON.stringify(m)).buffer)) !== SG_VALUE
  ) {
    throw new Error('st-george: required chart manifest mismatch');
  }
  return l.intensity;
}

async function verifyRow(row: RoomFileRow, bytes: ArrayBuffer | undefined) {
  if (!bytes || bytes.byteLength !== row.bytes || (await digest(bytes)) !== row.sha256)
    throw new Error(`st-george: size/sha256 mismatch ${row.path}`);
  return bytes;
}

export async function requirePayload(m: RoomManifest, p: RoomPayload) {
  const chart = p.chart;
  if (
    !chart ||
    chart.generation !== SG_GENERATION ||
    chart.images.size !== 3 ||
    p.ktx2.size + 4 !== m.files.length
  )
    throw new Error('st-george: incomplete generation');
  await Promise.all(
    m.files.map((r) =>
      verifyRow(
        r,
        r.kind === 'glb'
          ? p.glb
          : r.kind === 'plate'
            ? chart.images.get(r.path)
            : p.ktx2.get(r.path),
      ),
    ),
  );
  return chart.images;
}

// A completed value belongs to the session. A pending request belongs to its live waiters.
export function singleFlight<T>() {
  type Slot = { task: Promise<T>; controller: AbortController; waiters: number; settled: boolean };
  const slots = new Map<string, Slot>();
  return {
    async get(key: string, signal: AbortSignal | undefined, start: (s: AbortSignal) => Promise<T>) {
      signal?.throwIfAborted();
      let slot = slots.get(key);
      if (!slot) {
        const controller = new AbortController();
        const made: Slot = {
          controller,
          waiters: 0,
          settled: false,
          task: Promise.resolve().then(() => {
            controller.signal.throwIfAborted();
            return start(controller.signal);
          }),
        };
        slots.set(key, made);
        made.task.then(
          () => {
            made.settled = true;
          },
          () => {
            made.settled = true;
            if (slots.get(key) === made) slots.delete(key);
          },
        );
        slot = made;
      }
      slot.waiters++;
      let detach: (() => void) | undefined;
      try {
        if (!signal) return await slot.task;
        const cancel = new Promise<never>((_, reject) => {
          const abort = () => reject(signal.reason);
          signal.addEventListener('abort', abort, { once: true });
          detach = () => signal.removeEventListener('abort', abort);
        });
        const value = await Promise.race([slot.task, cancel]);
        signal.throwIfAborted();
        return value;
      } finally {
        detach?.();
        if (--slot.waiters === 0 && !slot.settled) {
          if (slots.get(key) === slot) slots.delete(key);
          slot.controller.abort();
        }
      }
    },
    clear() {
      for (const s of slots.values()) if (!s.settled) s.controller.abort();
      slots.clear();
    },
  };
}

type Pull = (
  row: RoomFileRow,
  signal: AbortSignal,
  sink: RowByteSink | null,
) => Promise<ArrayBuffer>;
export function requiredShelf(pull: Pull) {
  const cache = singleFlight<ArrayBuffer>();
  const read = async (row: RoomFileRow, signal?: AbortSignal, sink: RowByteSink | null = null) => {
    let started = false;
    const bytes = await cache.get(
      `${SG_GENERATION}:${row.sha256}:${row.path}`,
      signal,
      async (shared) => {
        started = true;
        const report: RowByteSink | null =
          sink &&
          ((p, n) => {
            if (!signal?.aborted) sink(p, n);
          });
        return verifyRow(row, await pull(row, shared, report));
      },
    );
    if (!started) sink?.(row.path, row.bytes);
    return bytes;
  };
  return {
    clear: cache.clear,
    async stageUnit(unit: PrefetchUnit, m: RoomManifest) {
      await requireChart(m);
      if (unit.roomId !== m.id || unit.kind === 'decode')
        throw new Error('st-george: bad chart unit');
      const row = m.files.find(
        (r) => r.kind === unit.kind && (unit.kind === 'glb' || r.path === unit.path),
      );
      if (!row) throw new Error('st-george: prefetch kind/path mismatch');
      await read(row);
    },
    async fetchRoom(
      m: RoomManifest,
      signal: AbortSignal,
      sink: RowByteSink | null,
    ): Promise<RoomPayload> {
      signal.throwIfAborted();
      await requireChart(m);
      const results = await Promise.allSettled(
        m.files.map(async (row) => {
          const source = await read(row, signal, sink);
          // KTX2Loader may transfer the buffer. Never lend out the verified shelf itself.
          return [row, source.slice(0)] as const;
        }),
      );
      signal.throwIfAborted();
      const ktx2 = new Map<string, ArrayBuffer>(),
        images = new Map<string, ArrayBuffer>();
      let glb: ArrayBuffer | undefined;
      for (const result of results) {
        if (result.status === 'rejected') throw result.reason;
        const [row, bytes] = result.value;
        if (row.kind === 'glb') glb = bytes;
        else (row.kind === 'plate' ? images : ktx2).set(row.path, bytes);
      }
      if (!glb || images.size !== 3) throw new Error('st-george: incomplete room');
      return { glb, ktx2, chart: { generation: SG_GENERATION, images } };
    },
  };
}
