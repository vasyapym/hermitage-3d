# Bake log — st-george

Rewritten by `node tools/bake.mjs <room> <state|all>` (design §3.2). Wall seconds are
measured by the driver around the Blender subprocess; everything else is deterministic.
The committed ktx2 bytes + sha256 below are the byte-identity gate (`--verify`).

| state | command | Blender | res | samples | denoiser | white point | peak | clipped | wall s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| day | `node tools/bake.mjs st-george day` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 37.57 | 36.1222 | 0 | 216.2 |
| dusk | `node tools/bake.mjs st-george dusk` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 8.24 | 7.9149 | 0 | 279.5 |
| nightChandeliers | `node tools/bake.mjs st-george nightChandeliers` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 2.48 | 2.3763 | 0 | 253.7 |

## Artifacts

| state | file | bytes | sha256 |
| --- | --- | --- | --- |
| day | lm/day.ktx2 | 49483 | 86e4af1222be6c0b07900692ec876d18331c43f1cdda79537f32842ff2db17e9 |
| dusk | lm/dusk.ktx2 | 48447 | 4e011340ac54152c725815ee9fc1a59c0646e5aee302d477d8728353fdbe8f8b |
| dusk | probe/dusk.ktx2 | 7667 | 747df3aeb996db0701690847d7b4820126fbe8f6909763e3997ab969b0cb1f9f |
| nightChandeliers | lm/night.ktx2 | 71287 | a186251bfa511720598603207f1f8a32aee5cd76031023d726d359f5d9756191 |

## Borrowed-hardware menu

No state exceeded the ~45 min/state threshold here.
