# Bake log — military-gallery

Rewritten by `node tools/bake.mjs <room> <state|all>` (design §3.2). Wall seconds are
measured by the driver around the Blender subprocess; everything else is deterministic.
The committed ktx2 bytes + sha256 below are the byte-identity gate (`--verify`).

| state | command | Blender | res | samples | denoiser | white point | peak | clipped | wall s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| day | `node tools/bake.mjs military-gallery day` | Blender 4.2.23 LTS | 2048+1024 | 128 | OPENIMAGEDENOISE | 1.5 | 4.1351 | 0.0117 | 1157.0 |
| dusk | `node tools/bake.mjs military-gallery dusk` | Blender 4.2.23 LTS | 2048+1024 | 128 | OPENIMAGEDENOISE | 0.15 | 0.2786 | 0.0016 | 1917.6 |
| nightChandeliers | `node tools/bake.mjs military-gallery nightChandeliers` | Blender 4.2.23 LTS | 2048+1024 | 128 | OPENIMAGEDENOISE | 0.3 | 93.592 | 0.0188 | 2292.0 |

## Artifacts

| state | file | bytes | sha256 |
| --- | --- | --- | --- |
| day | lm/day.ktx2 | 134365 | b0d3d57007c8f56a86c92291e64e8dc89a565fe0e2ca12cb4c30ecd2b0f5e627 |
| day | lm/kit-day.ktx2 | 24787 | e6e977f89787fc0a67e7af70b3db6f18dc210498c329c1a6496b392fbed0b29d |
| dusk | lm/dusk.ktx2 | 118054 | 6cedf425238a5935ff23b04275c14be63395577ce279b3880b1ba8447aea8555 |
| dusk | lm/kit-dusk.ktx2 | 16874 | 776e4f4e5e6f3e15938b0a5bf56ff0b77e0a44a0291966cd9a7e5b5bc6974916 |
| dusk | probe/dusk.ktx2 | 7528 | 8d1f48df2cdbf2c02630d6837faec74ef5315d950d98addeeaa499fe3d29e891 |
| nightChandeliers | lm/night.ktx2 | 182487 | f8decde0e930c78302216d7ab2c98e6dbcc6876374def92012e49462c5d4cf82 |
| nightChandeliers | lm/kit-night.ktx2 | 66504 | ecbb7058ebdf46e0a3492a80724a77d00c8eade523ae3ea322a08f9284349e60 |

## Borrowed-hardware menu

No state exceeded the ~45 min/state threshold here.
