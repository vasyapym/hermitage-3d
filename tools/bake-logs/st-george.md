# Bake log — st-george

Rewritten by `node tools/bake.mjs <room> <state|all>` (design §3.2). Wall seconds are
measured by the driver around the Blender subprocess; everything else is deterministic.
The committed ktx2 bytes + sha256 below are the byte-identity gate (`--verify`).

| state | command | Blender | res | samples | denoiser | white point | peak | clipped | wall s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| day | `node tools/bake.mjs st-george day` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 2.09 | 1.9834 | 0 | 97.1 |
| dusk | `node tools/bake.mjs st-george dusk` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 0.46 | 0.3982 | 0 | 174.3 |
| nightChandeliers | `node tools/bake.mjs st-george nightChandeliers` | Blender 4.2.23 LTS | 2048 | 128 | OPENIMAGEDENOISE | 1.07 | 0.9004 | 0 | 105.4 |

## Artifacts

| state | file | bytes | sha256 |
| --- | --- | --- | --- |
| day | lm/day.ktx2 | 16490 | 581ec3512fc073226c43182537539806c4a15ff67e70a0cba4f693ab4a1806f1 |
| dusk | lm/dusk.ktx2 | 13872 | cb7737351711a025b34a85c07571896c4ef8c0a85ba4f629d17c2ede220d2b6b |
| dusk | probe/dusk.ktx2 | 7916 | e15f7e01e027bc47a681f13e2bb7ed096fef2187d1079339c51aa39ec69fd946 |
| nightChandeliers | lm/night.ktx2 | 12002 | 03a6c22f2814578028dd5651ed3f4abb3110e42ec63e0359f249deca8b93c0a2 |

## Borrowed-hardware menu

No state exceeded the ~45 min/state threshold here.
