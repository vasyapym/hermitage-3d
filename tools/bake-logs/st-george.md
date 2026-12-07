# Bake log — st-george

Rewritten by `node tools/bake.mjs <room> <state|all>` (design §3.2). Wall seconds are
measured by the driver around the Blender subprocess; everything else is deterministic.
The committed ktx2 bytes + sha256 below are the byte-identity gate (`--verify`).

| state | command | Blender | res | samples | denoiser | white point | peak | clipped | wall s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| day | `node tools/bake.mjs st-george day` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 36.08 | 34.6836 | 0 | 264.2 |
| dusk | `node tools/bake.mjs st-george dusk` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 7.98 | 7.6652 | 0 | 472.2 |
| nightChandeliers | `node tools/bake.mjs st-george nightChandeliers` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 2.39 | 2.2938 | 0 | 354.9 |

## Artifacts

| state | file | bytes | sha256 |
| --- | --- | --- | --- |
| day | lm/day.ktx2 | 59204 | f7072acf1dcb317fa3dfdd8cc9af3fd41f2456500d7c33e3b3be4892c8cfdfb1 |
| dusk | lm/dusk.ktx2 | 53994 | 8ae0ae5dee3a65070bf22c565e66ad8428557a71c2dfbbf6ea7acaf8eaaa4df6 |
| dusk | probe/dusk.ktx2 | 7881 | c63dd9d3cb9f817354cc2fca4562bd1e9744eb1bd1eeec6dbad364a641b1895a |
| nightChandeliers | lm/night.ktx2 | 83144 | caf1a82c20363e525255bfb21ed9ba91ccf23283ed249847d034da4946c57e71 |

## Borrowed-hardware menu

No state exceeded the ~45 min/state threshold here.
