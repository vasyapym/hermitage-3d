# tools/probes/sg-wall-witness-exr.py — 117-wall-witness leg 3 (COMMITTED code; run only at the round's
# capture phases, never by CI). The denoised EXR normalized and clipped by the shipped band white point
# with encode_ldr's own float math (bake.py:1633) BEFORE the 8-bit round, written top-down (the PNG file
# order) as RGBA float16 raw for the browser DataTexture; plus the EXR<->PNG identity receipt (dims,
# white point, orientation: the band rounded to bytes must reproduce the stage PNG; the flipped control
# must not). Blender-hosted — the repo's EXR reader law.
# blender -b --factory-startup -noaudio -P tools/probes/sg-wall-witness-exr.py -- \
# --exr <state.exr> --png <state.png> --wp <manifest lightmaps.intensity[state]> --out <state.rgba16f>
import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument('--exr', required=True)
parser.add_argument('--png', required=True)
parser.add_argument('--wp', type=float, required=True)
parser.add_argument('--out', required=True)
opts = parser.parse_args(argv)


def plane(path):
 image = bpy.data.images.load(str(path))
 image.colorspace_settings.name = 'Non-Color'
 width, height = image.size
 channels = image.channels
 buf = np.empty(width * height * channels, dtype=np.float32)
 image.pixels.foreach_get(buf)
 # Blender's pixel rows run bottom-up (bake.py paint_pane_cells); the PNG file is top-down.
 return np.flipud(buf.reshape(height, width, channels)), width, height, channels, bool(image.is_float)


exr, width, height, channels, is_float = plane(opts.exr)
png, png_w, png_h, _png_c, _ = plane(opts.png)
if (width, height) != (png_w, png_h):
 raise SystemExit(f'witness-exr: dims differ exr {width}x{height} png {png_w}x{png_h}')
rgb = exr[:, :, :3].astype(np.float32)
banded = np.clip(rgb / np.float32(opts.wp), 0.0, 1.0) # encode_ldr's math, float, no byte round
rounded = np.floor(banded * 255.0 + 0.5) / 255.0 # Blender's byte store (round half up)
diff = np.abs(rounded - png[:, :, :3]) * 255.0
diff_flipped = np.abs(np.flipud(rounded) - png[:, :, :3]) * 255.0
out = np.ones((height, width, 4), dtype=np.float16)
out[:, :, :3] = banded.astype(np.float16)
Path(opts.out).parent.mkdir(parents=True, exist_ok=True)
Path(opts.out).write_bytes(out.tobytes())
receipt = {
 'exr': str(opts.exr), 'exrSha256': hashlib.sha256(Path(opts.exr).read_bytes()).hexdigest(),
 'exrFloat': is_float, 'png': str(opts.png),
 'pngSha256': hashlib.sha256(Path(opts.png).read_bytes()).hexdigest(),
 'width': width, 'height': height, 'channels': channels, 'whitePoint': opts.wp,
 'peak': float(rgb.max()), 'clippedFraction': float(np.mean(np.any(rgb > opts.wp, axis=2))),
 'pngVsRoundedBand': {'eq0': int(np.count_nonzero(diff < 0.5)),
 'eq1': int(np.count_nonzero((diff >= 0.5) & (diff < 1.5))),
 'gt1': int(np.count_nonzero(diff >= 1.5))},
 'pngVsRoundedBandMeanAbs': float(diff.mean()), 'flippedControlMeanAbs': float(diff_flipped.mean()),
 'orientation': 'top-down rows (PNG file order); flipud applied to Blender pixel rows',
 'dtype': 'RGBA float16 little-endian, alpha 1', 'out': str(opts.out),
}
Path(opts.out + '.json').write_text(json.dumps(receipt, indent=1), encoding='utf-8')
print('ZIMNY_WITNESS_EXR ' + json.dumps(receipt, sort_keys=True), flush=True)

