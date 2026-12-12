// src/assets/manifests.ts
/**
 * Room manifest fetching — design-staircase.md §8.1 (generated manifests) and §1.3 (a
 * manifest-only fetch is legal ahead of need; no decode). SG also pins the raw manifest.
 *
 * Speculative calls never surface a visitor error. Only .entry is foreground.
 */
import { LIGHT_STATES } from '../content/lightmap-look';
import type { RoomManifest } from '../world/registry';
import { SG_RAW } from './sg-pin.generated';
import { digest, requireChart, singleFlight } from './sg-required';
import { offerChartRetry } from './sg-retry';

const required = singleFlight<RoomManifest>();
const cache = new Map<string, RoomManifest>();

const SHA_PATTERN = /^[0-9a-f]{64}$/;

// Reserve the old PNG names too: no image may masquerade as KTX2.
const PLATE_PATHS = new Set([
  'lm/plate-day.webp',
  'lm/plate-dusk.webp',
  'lm/plate-night.webp',
  'lm/plate-day.png',
  'lm/plate-dusk.png',
  'lm/plate-night.png',
]);

const isIntensityRow = (value: unknown): value is RoomManifest['lightmaps']['intensity'] => {
  if (value === null) return true;
  if (typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return LIGHT_STATES.every((state) => {
    const entry = record[state];
    return typeof entry === 'number' && Number.isFinite(entry) && entry > 0;
  });
};

const isManifest = (value: unknown, id: string): value is RoomManifest => {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  if (m.id !== id || !Array.isArray(m.files) || m.files.length === 0) return false;
  const lightmaps = m.lightmaps as Record<string, unknown> | undefined;
  if (typeof lightmaps !== 'object' || lightmaps === null) return false;
  if (id !== 'st-george' && 'requiredChart' in lightmaps) return false;
  if (!('intensity' in lightmaps) || !isIntensityRow(lightmaps.intensity)) return false;
  const budget = m.budget as Record<string, unknown> | undefined;
  if (
    typeof budget !== 'object' ||
    budget === null ||
    !['trianglesMax', 'drawsMax', 'textureBytesMax', 'payloadBytesMax'].every(
      (k) =>
        typeof budget[k] === 'number' &&
        Number.isFinite(budget[k] as number) &&
        (budget[k] as number) > 0,
    )
  ) {
    return false;
  }
  return m.files.every((row) => {
    if (!row || typeof row !== 'object') return false;
    const r = row as Record<string, unknown>;
    const platePath = typeof r.path === 'string' && PLATE_PATHS.has(r.path);
    const kindOk =
      r.kind === 'glb' ||
      (r.kind === 'ktx2' && !platePath) ||
      (r.kind === 'plate' && id === 'st-george' && platePath && String(r.path).endsWith('.webp'));
    return (
      typeof r.path === 'string' &&
      r.path.length > 0 &&
      typeof r.bytes === 'number' &&
      typeof r.sha256 === 'string' &&
      SHA_PATTERN.test(r.sha256) &&
      kindOk
    );
  });
};

function fetchCore(
  id: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<RoomManifest> {
  if (id === 'st-george')
    return required.get(SG_RAW, signal, async (shared) => {
      const res = await fetchImpl(`/assets/${id}/manifest.json`, {
        signal: shared,
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`manifest: ${res.status} for ${id}`);
      const raw = await res.arrayBuffer();
      if ((await digest(raw)) !== SG_RAW) throw new Error('manifest: st-george sha256 mismatch');
      const m: unknown = JSON.parse(new TextDecoder().decode(raw));
      if (!isManifest(m, id)) throw new Error(`manifest: bad shape for ${id}`);
      await requireChart(m);
      function freeze(value: unknown): void {
        if (!value || typeof value !== 'object') return;
        for (const child of Object.values(value)) freeze(child);
        Object.freeze(value);
      }
      freeze(m);
      return m;
    });
  const cached = cache.get(id);
  if (cached) return Promise.resolve(cached);
  return fetchImpl(`/assets/${id}/manifest.json`, { signal }).then(async (res) => {
    if (!res.ok) throw new Error(`manifest: ${res.status} for ${id}`);
    const json: unknown = await res.json();
    if (!isManifest(json, id)) throw new Error(`manifest: bad shape for ${id}`);
    cache.set(id, json);
    return json;
  });
}

export const fetchManifest = Object.assign(fetchCore, {
  async entry(...args: Parameters<typeof fetchCore>): Promise<RoomManifest> {
    try {
      return await fetchCore(...args);
    } catch (error) {
      if (args[0] === 'st-george' && !args[1].aborted) offerChartRetry();
      throw error;
    }
  },
});
