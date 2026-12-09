# Bake log тАФ st-george

Rewritten by `node tools/bake.mjs <room> <state|all>` (design ┬з3.2). Wall seconds are
measured by the driver around the Blender subprocess; everything else is deterministic.
The committed ktx2 bytes + sha256 below are the byte-identity gate (`--verify`).

| state | command | Blender | res | samples | denoiser | white point | peak | clipped | wall s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| day | `node tools/bake.mjs st-george day` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 30.753376922607423 | 35.8497 | 0.0001 | 303.2 |
| dusk | `node tools/bake.mjs st-george dusk` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 6.849593200683594 | 8.0196 | 0.0001 | 436.3 |
| nightChandeliers | `node tools/bake.mjs st-george nightChandeliers` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 2.0497754859924315 | 2.4152 | 0.0001 | 383.9 |

## Artifacts

| state | file | bytes | sha256 |
| --- | --- | --- | --- |
| dusk | probe/dusk.ktx2 | 7760 | e2d76d8e22fbd8a1a89c6420bdf3ffa7b2ef6c9451ee543c4aa2d4fa4eabd750 |

## Borrowed-hardware menu

No state exceeded the ~45 min/state threshold here.
