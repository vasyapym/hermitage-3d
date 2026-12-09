# lm_controlled_encode.py — the 111-lm-fix M4 CONTROLLED path for the DAY state.
# Blender -b -P lm_controlled_encode.py -- --exr <day.exr> --out-dir <scratch>
#
# Loads the fresh bake's saved denoised EXR (ONE identical radiance source) and
# runs bake.py's OWN encode_ldr (extracted verbatim from the file — the same LDR
# clamp math the bake used) twice: at the OLD white point 37.57 and the NEW band
# white point 30.753376922607423, transfer linear (the lane's tag). Then toktx
# with the LANDED tuple encodes both PNGs -> the two controlled ktx2s for
# lm-invariance.mjs's comparison. The two PNGs differ ONLY by the white point.
import argparse
import hashlib
import re
import subprocess
import sys
from pathlib import Path

import numpy as np  # noqa: F401 — encode_ldr's exec namespace needs np

BAKE_PY = Path(r'C:\Users\v.argunov\Desktop\agent2\hermitage-3d\tools\bpy\bake.py')
TOKTX = r'C:\Users\v.argunov\Desktop\agent2\ktx-4.4.2\bin\toktx.exe'
WP_OLD = 37.57
WP_NEW = 30.753376922607423

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument('--exr', required=True)
parser.add_argument('--out-dir', required=True)
opts = parser.parse_args(argv)
exr_path = Path(opts.exr)
out_dir = Path(opts.out_dir)
out_dir.mkdir(parents=True, exist_ok=True)
if not exr_path.exists():
    raise SystemExit(f'lm_controlled_encode: the radiance EXR is missing: {exr_path}')

# encode_ldr verbatim from bake.py (the same lines the bake ran) — the exec
# namespace carries Blender's real np and bpy.
_text = BAKE_PY.read_text(encoding='utf-8')
_match = re.search(r'\ndef encode_ldr\(.*?(?=\n(def |class |[A-Z_]+ =))', _text, re.S)
if not _match:
    raise SystemExit('lm_controlled_encode: encode_ldr not found in bake.py')
_ns = {'np': np, 'bpy': __import__('bpy')}
exec(compile(_match.group(0), str(BAKE_PY), 'exec'), _ns)  # noqa: S102 — the tested text
encode_ldr = _ns['encode_ldr']

print('lm_controlled_encode: loading the radiance source ' + str(exr_path), flush=True)
image = __import__('bpy').data.images.load(str(exr_path))
print('lm_controlled_encode: source %dx%d channels %d' % (image.size[0], image.size[1], image.channels), flush=True)

pairs = [
    (WP_OLD, 'ZIMNY_CTRL_OLD', out_dir / 'ctrl-old.png'),
    (WP_NEW, 'ZIMNY_CTRL_NEW', out_dir / 'ctrl-new.png'),
]
ktx2s = []
for wp, name, png_path in pairs:
    peak, clipped = encode_ldr(image, wp, name, png_path, transfer='linear')
    print('lm_controlled_encode: %s wp=%r peak=%r clipped=%r' % (png_path.name, wp, peak, clipped), flush=True)
    ktx2 = png_path.with_suffix('.ktx2')
    subprocess.run([
        TOKTX, '--t2', '--encode', 'etc1s', '--qlevel', '255', '--clevel', '2',
        '--no_endpoint_rdo', '--no_selector_rdo', '--threads', '1',
        '--assign_oetf', 'linear', '--assign_primaries', 'bt709',
        str(ktx2), str(png_path),
    ], check=True)
    digest = hashlib.sha256(ktx2.read_bytes()).hexdigest()
    print('lm_controlled_encode: %s %d B sha256 %s' % (ktx2.name, ktx2.stat().st_size, digest), flush=True)
    ktx2s.append(ktx2)

print('lm_controlled_encode: DONE ' + str(ktx2s[0]) + ' | ' + str(ktx2s[1]), flush=True)
