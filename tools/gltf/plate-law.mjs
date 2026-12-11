// The plate law: slot id = material name; each slot's art (raster stem) and sampler wrap. One table, three witnesses.
export const PLATE_LAW = {
  'eagle-plate': { stem: 'st-george-eagle', wrap: 33071 },
  'ornament-gilt': { stem: 'st-george-ornament-gilt', wrap: 33648 },
  'ornament-parquet': { stem: 'st-george-ornament-parquet', wrap: 33648 },
  relief: { stem: 'st-george-relief', wrap: 33071 },
};
function plateImage(json, slot, fail) {
  const mats = (json.materials ?? []).filter((m) => m.name === slot);
  if (mats.length !== 1) fail(`plate slot ${slot}: expected 1 material, got ${mats.length}`);
  const ti = mats[0].pbrMetallicRoughness?.baseColorTexture?.index;
  const tex = (json.textures ?? [])[ti] ?? {};
  const src = tex.extensions?.KHR_texture_basisu?.source ?? tex.source;
  if (!Number.isInteger(src) || !(json.images ?? [])[src])
    fail(`plate slot ${slot}: no base-colour image (texture ${ti})`);
  const sampler = (json.samplers ?? [])[tex.sampler] ?? {};
  const wrap = PLATE_LAW[slot].wrap;
  if (sampler.wrapS !== wrap || sampler.wrapT !== wrap)
    fail(
      'plate slot ' +
        slot +
        ': wrap ' +
        sampler.wrapS +
        '/' +
        sampler.wrapT +
        ', the law says ' +
        wrap,
    );
  return src;
}
// Bind time (images still carry Blender's names): Map(image index -> slot). No positional fallback, ever.
export function bindPlatesByMaterial(json, slots, fail) {
  const slotOfImage = new Map();
  for (const slot of slots) {
    if (!PLATE_LAW[slot]) fail(`plate slot ${slot} has no PLATE_LAW row: add it before it ships`);
    const src = plateImage(json, slot, fail);
    const name = json.images[src].name;
    if (name !== PLATE_LAW[slot].stem)
      fail(`plate slot ${slot} holds image ${name}, the law says ${PLATE_LAW[slot].stem}`);
    if (slotOfImage.has(src)) fail(`image ${src} claimed by ${slotOfImage.get(src)} and ${slot}`);
    slotOfImage.set(src, slot);
  }
  if (slotOfImage.size !== (json.images ?? []).length) fail('an image is bound to no plate slot');
  return slotOfImage;
}
// Finished glb json: material X => uri tex/X.ktx2 for every law row; no image outside the law.
export function assertPlateBinding(json, fail) {
  const uris = new Set();
  for (const slot of Object.keys(PLATE_LAW)) {
    const uri = json.images[plateImage(json, slot, fail)].uri;
    if (uri !== `tex/${slot}.ktx2`) fail(`WRONG PLATE: slot ${slot} is bound to ${uri}`);
    uris.add(uri);
  }
  if ((json.images ?? []).length !== uris.size)
    fail(`WRONG PLATE: ${json.images.length} images for ${uris.size} law rows`);
}
