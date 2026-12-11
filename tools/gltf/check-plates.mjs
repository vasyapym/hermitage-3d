import { readFileSync } from 'node:fs';
import { assertPlateBinding } from './plate-law.mjs';

const path = process.argv[2];
const glb = readFileSync(path);
if (glb.readUInt32LE(0) !== 0x46546c67 || glb.readUInt32LE(16) !== 0x4e4f534a)
  throw new Error(`${path}: not a glb`);
const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
assertPlateBinding(json, (m) => {
  console.error(`REFUSED ${path}: ${m}`);
  process.exit(1);
});
console.log(`plates OK ${path}`);
