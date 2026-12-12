import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import {
  ASSETS_DIR,
  buildManifest,
  isRoomPlate,
  ROOT,
  readToolchain,
  STAGE_ROOT,
  sha256,
} from '../common.mjs';

const ID = 'st-george',
  REF = '6273d72',
  ROOM = join(ASSETS_DIR, ID),
  TABLE = join(ROOT, 'rooms', ID, 'lm-plate.table.ts'),
  BASE = join(ROOT, 'probes', ID, 'wall-plate'),
  CAP = 480000,
  STOCK = 248622,
  ROOM_B = CAP - STOCK;
const STATES = { day: 'day', dusk: 'dusk', nightChandeliers: 'night' },
  CLASSES = [['walls', 'wall-marble', ['east-wall/front', 'north-wall/front', 'south-wall/front']]];
const ck = (ok, msg) => {
    if (!ok) throw new Error(msg);
  },
  read = (p) => JSON.parse(fs.readFileSync(p, 'utf8')),
  text = (v) => `${JSON.stringify(v, null, 2)}\n`,
  rel = (p) => relative(ROOT, p).split(sep).join('/'),
  hash = (p) => sha256(fs.readFileSync(p)),
  git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
const PY = String.raw`import sys,json,math,struct,hashlib,zlib,PIL
from pathlib import Path
from PIL import Image,ImageChops,ImageFilter,features
if not __debug__: raise RuntimeError('cutter proofs require Python assertions enabled')
j=json.load(sys.stdin); law=json.loads(Path(j['law']).read_text()); c=law['lighting']['lmChart']; C=c['canvasM']; D=c['densityFinalPxPerM']; pad=c['padPx']*C/1024; minimum=c['minPx']*C/1024
assert (c['patchCount'],C,c['finalRes'],D,c['padPx'],c['minPx'])==(1259,148.60614995162769,2048,13.781394650669828,2,8), 'wrong chart law'
assert PIL.__version__=='11.3.0' and features.check('webp'), 'need Pillow 11.3.0 with libwebp'
def groups(o):
    if isinstance(o,dict) and isinstance(o.get('instances'),list) and any(isinstance(i,dict) and 'faces' in i for i in o['instances']): yield o
    elif isinstance(o,(list,dict)):
        for v in (o.values() if isinstance(o,dict) else o): yield from groups(v)
def name(o): return next(o[k] for k in ('id','name','faceId','instanceId','classId','key') if isinstance(o.get(k),str) and o[k])
def dot(a,b): return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
def ext(f):
    v=f['vertices']; e=[tuple(b[k]-a[k] for k in range(3)) for a,b in zip(v,v[1:]+v[:1])]; a=max(e,key=lambda x:math.sqrt(dot(x,x))); length=math.sqrt(dot(a,a)); u=[x/length for x in a]; n=f['normal']; t=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]]
    return [max(minimum,max(dot(p,k) for p in v)-min(dot(p,k) for p in v)) for k in (u,t)]
patch=[]; pos={}; owner={}; free=[(pad,pad,C-2*pad,C-2*pad)]
for g in groups(law):
    if g.get('lightmap')=='adopted': continue
    for inst in g['instances']:
        for f in inst['faces']:
            k=name(f); k=k if '/' in k else name(inst)+'/'+k; w,h=ext(f); assert k not in owner,k; owner[k]=name(g); patch.append((k,w,h))
assert len(patch)==1259,'incomplete law geometry; do not substitute the gather for proof 1'
for k,w,h in sorted(patch,key=lambda p:(-p[2],-p[1],p[0])):
    a=w+2*pad; b=h+2*pad; i=next((i for i,r in enumerate(free) if a<=r[2] and b<=r[3]),None); assert i is not None,k; x,y,rw,rh=free[i]; pos[k]=(x+pad,y+pad,w,h); free[i:i+1]=[r for r in ((x+a,y,rw-a,b),(x,y+b,rw,rh-b)) if r[2]>0 and r[3]>0]
def snap(r): x,y,w,h=r; return (math.floor(x*D+.5),math.floor(y*D+.5),math.ceil((x+w)*D-.5)-1,math.ceil((y+h)*D-.5)-1)
vault={'east-wall/front':((.5804927732485456,28.941478319745634,17,10),(8,399,241,536)),'north-wall/front':((46.202652213163766,18.160985546497088,47,10),(637,250,1283,387)),'south-wall/front':((93.78314498641231,18.160985546497088,47,10),(1292,250,1939,387)),'west-wall/front':((18.160985546497088,28.941478319745634,17,10),(250,399,484,536))}
assert all(owner[k]=='walls' and snap(pos[k])==snap(m)==pin for k,(m,pin) in vault.items()),'law pack / vault metres / pinned indices disagree'
def rect(r): x,y,w,h=r; return (x*D,y*D,(x+w)*D,(y+h)*D)
def gap(a,b): return max(a[0]-b[2],b[0]-a[2],a[1]-b[3],b[1]-a[3])
rows=[]; shelves=[]; W=H=own=0
for cls,slot,selection in j['classes']:
    ids=selection if selection is not None else sorted(k for k in pos if owner[k]==cls); assert ids,cls
    for k in ids:
        assert owner[k]==cls and not any(r['id']==k for r in rows),k; x,y,X,Y=snap(pos[k]); w=X-x+1; h=Y-y+1; assert w>0 and h>0 and 0<=min(x,y) and max(X,Y)<2048,k; rows.append(dict(id=k,slot=slot,lo=[x+.5,y+.5],hi=[X+.5,Y+.5],d=[2-x,H+2-y],**{'class':cls})); shelves.append((0,H,w+4,H+h+4)); W=max(W,w+4); H+=h+4; own+=w*h
for slot in {r['slot'] for r in rows}:
    rr=[r for r in rows if r['slot']==slot]; assert len(rr)<=16,(sorted({r['class'] for r in rr}),slot,len(rr),'rows; vertex address not implemented')
assert all(0<=a<c1<=W and 0<=b<d<=H and (i==0 or b==shelves[i-1][3]) for i,(a,b,c1,d) in enumerate(shelves)); assert [r['d'] for r in rows[:3]]==[[-6,-397],[-635,-106],[-1290,36]]
active=sum((a2-a)*(b2-b) for a,b,a2,b2 in shelves); assert len(j['classes'])!=1 or (W,H,own,active)==(652,426,211002,218822)
rawGap=min(gap(rect(pos[r['id']]),rect(p)) for r in rows for k,p in pos.items() if k!=r['id']); pickGap=min(gap(a['lo']+a['hi'],b['lo']+b['hi'])-3 for i,a in enumerate(rows) for b in rows[i+1:] if a['slot']==b['slot']); assert rawGap>=8-1e-9 and pickGap>0,(rawGap,pickGap)
def axis(lo,hi,d):
    start=int(8*(lo-1.5)); end=int(8*(hi+1.5)); L=lo+d; U=hi+d
    for eighth in range(start,end+1):
        t=min(hi,max(lo,eighth/8))+d-.5; i=math.floor(t); f=t-i; a=(1-f)**3/6; b=(3*f**3-6*f*f+4)/6; c1=(-3*f**3+3*f*f+3*f+1)/6; e=f**3/6; assert abs(a+b+c1+e-1)<1e-12
        for tap in (i-.5+b/(a+b),i+1.5+e/(c1+e)):
            s=min(U,max(L,tap))-.5; p=math.floor(s); assert L<=p+.5<=U and (s==p or p+1.5<=U)
    return end-start+1
lattice=sum(math.prod(axis(r['lo'][a],r['hi'][a],r['d'][a]) for a in (0,1)) for r in rows)
def edge(im):
    w,h=im.size; p=Image.new('RGB',(w+4,h+4)); p.paste(im,(2,2)); nn=Image.Resampling.NEAREST
    for dst,i in ((0,0),(w+2,w-1)): p.paste(im.crop((i,0,i+1,h)).resize((2,h),nn),(dst,2))
    for dst,i in ((0,2),(h+2,h+1)): p.paste(p.crop((0,i,w+4,i+1)).resize((w+4,2),nn),(0,dst))
    return p
def chunks(b,fmt):
    if fmt=='webp':
        n=int.from_bytes(b[16:20],'little'); assert b[:4]==b'RIFF' and int.from_bytes(b[4:8],'little')==len(b)-8 and b[8:16]==b'WEBPVP8L' and b[20]==47 and len(b)==20+n+(n&1); return
    i=8; tags=[]; assert b[:8]==bytes.fromhex('89504e470d0a1a0a') and b[24:29]==bytes([8,2,0,0,0])
    while i<len(b): n=struct.unpack_from('>I',b,i)[0]; tags.append(b[i+4:i+8]); i+=12+n
    assert i==len(b) and tags[0]==b'IHDR' and set(tags[1:-1])=={b'IDAT'} and tags[-1]==b'IEND'
def boxes(r): x,y,X,Y=snap(pos[r['id']]); dx,dy=r['d']; return (x,y,X+1,Y+1),(x+dx,y+dy,X+1+dx,Y+1+dy)
src={}; fmt=j['fmt']; sha=lambda b:hashlib.sha256(b).hexdigest(); kernel=ImageFilter.Kernel((5,5),[x*y for x in (1,4,6,4,1) for y in (1,4,6,4,1)],256,0); cs=[]
for st,s in j['sources'].items():
    p=Path(s['png']); im=Image.open(p); assert im.format=='PNG' and im.mode=='RGB' and im.size==(2048,2048) and p.read_bytes()[24:26]==bytes([8,2]),str(p); im.load(); src[st]=im
assert all(src['day'].crop(boxes(r)[0]).getbbox() is not None for r in rows if r['class']=='walls'),'known stale black wall placement'
for delta in range(4):
    key='R1' if not delta else 'R2-d'+str(delta); dest=Path(j['work'])/key; dest.mkdir(parents=True,exist_ok=True); files=[]; proof={}
    for st,im in src.items():
        pack=Image.new('RGB',(W,H),(0,0,0)); proof[st]={}
        for r in rows:
            a,b=boxes(r); orig=im.crop(a); q=orig; w,h=q.size; lower=orig.point(lambda v:max(0,v-delta)); upper=orig.point(lambda v:min(255,v+delta))
            for _ in range(4 if delta else 0): q=ImageChops.darker(upper,ImageChops.lighter(lower,edge(q).filter(kernel).crop((2,2,w+2,h+2))))
            pack.paste(edge(q),(b[0]-2,b[1]-2))
        stem='plate-'+j['sources'][st]['name']; p=dest/(stem+'.'+fmt); pack.save(p,**({'lossless':True,'quality':100,'method':6} if fmt=='webp' else {'optimize':True})); data=p.read_bytes(); chunks(data,fmt); dec=Image.open(p); assert dec.mode=='RGB' and dec.size==(W,H); raw=dec.tobytes(); assert raw==pack.tobytes(),(key,st,'container changed RGB'); (dest/(stem+'.rgb')).write_bytes(raw); pix=dec.load()
        for r in rows:
            a,b=boxes(r); x,y,X,Y=b; orig=im.crop(a); diff=ImageChops.difference(dec.crop(b),orig); mx=max(z[1] for z in diff.getextrema()); assert mx<=delta,(key,st,r['id'],mx); assert X+2==W or dec.crop((X+2,y-2,W,Y+2)).getbbox() is None
            assert all(pix[u,v]==pix[min(X-1,max(x,u)),min(Y-1,max(y,v))] for v in range(y-2,Y+2) for u in range(x-2,X+2) if not (x<=u<X and y<=v<Y)),(key,st,r['id'],'ring')
            proof[st][r['id']]={'ownTexels':orig.width*orig.height,'stageCropSha256':sha(orig.tobytes()),'maxAbsRGB':mx,'changedChannels':sum(n for i,n in enumerate(diff.histogram()) if i%256)}
        files.append(dict(state=st,path='lm/'+p.name,bytes=len(data),sha256=sha(data),rgbSha256=sha(raw)))
    cs.append(dict(key=key,delta=delta,files=files,total=sum(f['bytes'] for f in files),decode=proof,wholePlateDifferingBytes=0))
print(json.dumps(dict(size=[W,H],rows=rows,candidates=cs,proof=dict(lawPatches=len(pos),wallIndices={k:snap(pos[k]) for k in vault},shelves=shelves,ownTexels=own,shelfTexels=active,canvasTexels=W*H,rawGapPx=rawGap,expandedPickGapPx=pickGap,eighthPxPairs=lattice,positiveForeignTaps=0,ringWeight=0),encoder=dict(pillow=PIL.__version__,webp=features.version('webp'),zlib=zlib.ZLIB_RUNTIME_VERSION))))`;
function scoreOK(sheet, rows, delta) {
  let pass = true;
  const nonneg = (n) => Number.isFinite(n) && n >= 0,
    validPair = (a) => a && nonneg(a.p50) && nonneg(a.p99) && a.p50 <= a.p99;
  for (const view of [...Object.keys(STATES), 'dim', 'bright'])
    for (const cls of new Set(rows.map((r) => r.class))) {
      const a = sheet?.[view]?.[cls],
        n = a?.new,
        o = a?.old;
      ck(
        validPair(n) && validPair(o) && nonneg(n.max) && n.max >= n.p99,
        `missing/invalid stored row ${view}/${cls}`,
      );
      ck(
        nonneg(n.ratio) || (n.ratio === null && n.max === 0),
        'undefined nonzero pooled localization',
      );
      const ratio2 = n.ratio === null ? null : Number(n.ratio.toFixed(2));
      n.ratio2 = ratio2;
      if (
        n.max > delta ||
        n.p50 > 1 ||
        n.p99 > 3 ||
        n.p50 > o.p50 ||
        n.p99 > o.p99 ||
        (ratio2 !== null && ratio2 > 1)
      )
        pass = false;
      for (const r of rows.filter((r) => r.class === cls)) {
        const b = a.cells?.[r.id];
        ck(validPair(b?.old) && validPair(b?.new), `missing cell comparison ${view}/${r.id}`);
        if (b.new.p50 > b.old.p50 || b.new.p99 > b.old.p99) pass = false;
      }
    }
  return pass;
}
/** W2 (head 133): the generated row table the runtime imports — Biome-formatted through the
 * same stdin call the install path uses. The awaiting-134 shape ships rows only. */
function emitTable(rows, size) {
  const t = {
    version: 1,
    atlasRes: 2048,
    size,
    ring: 2,
    container: 'webp',
    rung: null,
    delta: null,
    rows,
    files: [],
  };
  const ts = execFileSync(
    process.execPath,
    [
      join(ROOT, 'node_modules', '@biomejs', 'biome', 'bin', 'biome'),
      'format',
      `--stdin-file-path=${rel(TABLE)}`,
    ],
    {
      cwd: ROOT,
      input: `// Generated by tools/st-george/wall-plate.mjs. Do not edit.\nimport type { LmPlateTable } from './wall-plate';\nexport const LM_PLATE_TABLE: LmPlateTable = ${JSON.stringify(t)};\n`,
    },
  );
  fs.mkdirSync(join(ROOT, 'rooms', ID), { recursive: true });
  fs.writeFileSync(TABLE, ts);
}
function install(changes) {
  const saved = new Map(
    [...changes.keys()].map((p) => [p, fs.existsSync(p) ? fs.readFileSync(p) : null]),
  );
  const put = (p, b) => {
    if (b === null) {
      fs.rmSync(p, { force: true });
      return;
    }
    const t = p + '.132-tmp';
    try {
      fs.writeFileSync(t, b, { flag: 'wx' });
      fs.renameSync(t, p);
    } finally {
      fs.rmSync(t, { force: true });
    }
  };
  const done = [];
  try {
    for (const [p, b] of changes) {
      put(p, b);
      done.push(p);
    }
  } catch (e) {
    for (const p of done.reverse()) put(p, saved.get(p));
    throw e;
  }
}
let receiptPath, receipt;
async function main() {
  const args = process.argv.slice(2);
  ck(
    !args.length || (args.length === 2 && args[0] === '--png-after-webp-mismatch'),
    'usage: node tools/st-george/wall-plate.mjs [--png-after-webp-mismatch <run6.json>]',
  );
  const fmt = args.length ? 'png' : 'webp',
    work = join(BASE, fmt);
  fs.mkdirSync(work, { recursive: true });
  receiptPath = join(work, 'receipt.json');
  receipt = { status: 'measuring', picked: null, container: fmt };
  fs.writeFileSync(receiptPath, text(receipt));
  const laws = git('ls-files', '-z', '--', ':(glob)**/law.json')
    .split('\0')
    .filter((p) => p && read(join(ROOT, p)).lighting?.lmChart?.canvasM === 148.60614995162769);
  ck(laws.length === 1, 'need exactly one tracked law.json for the 148.60614995162769 m chart');
  const law = laws[0],
    old = read(join(ROOM, 'manifest.json')),
    baseline = JSON.parse(git('show', `${REF}:public/assets/st-george/manifest.json`)),
    sources = {};
  for (const [state, name] of Object.entries(STATES)) {
    const path = `lm/${name}.ktx2`,
      atlas = join(ROOM, path),
      dir = join(STAGE_ROOT, ID, `bake-${name}`),
      png = join(dir, 'lm', `${name}.png`),
      s = read(join(dir, 'summary.json')),
      a = baseline.files.find((f) => f.path === path),
      b = old.files.find((f) => f.path === path);
    ck(
      a?.kind === 'ktx2' &&
        b?.sha256 === a.sha256 &&
        hash(atlas) === a.sha256 &&
        fs.statSync(atlas).size === a.bytes,
      `stock atlas changed: ${path}`,
    );
    ck(
      !s.preview && s.res === 2048 && s.files.some((f) => f.rel === `lm/${name}.png`),
      `wrong stage summary: ${state}`,
    );
    sources[state] = {
      name,
      png: rel(png),
      pngSha256: hash(png),
      atlas: rel(atlas),
      atlasBytes: a.bytes,
      atlasSha256: a.sha256,
    };
  }
  ck(
    Object.values(sources).reduce((n, s) => n + s.atlasBytes, 0) === STOCK,
    'wrong stock byte sum',
  );
  const sourceKey = sha256(
    Buffer.from(text({ law: hash(join(ROOT, law)), sources, classes: CLASSES })),
  );
  Object.assign(receipt, {
    law,
    sourceKey,
    sources,
    atlasBytes: STOCK,
    ceiling: CAP,
    room: ROOM_B,
  });
  if (fmt === 'png') {
    const w = read(join(BASE, 'webp', 'receipt.json')),
      e = read(args[1]),
      f = w.candidates?.find((c) => c.key === w.picked)?.files.find((f) => f.state === e.state);
    ck(
      w.status === 'cut' &&
        w.sourceKey === sourceKey &&
        f &&
        hash(join(ROOM, f.path)) === f.sha256 &&
        e.fileSha256 === f.sha256 &&
        e.expectedRgbSha256 === f.rgbSha256 &&
        /^[0-9a-f]{64}$/.test(e.actualRgbSha256) &&
        e.actualRgbSha256 !== f.rgbSha256 &&
        Number.isInteger(e.differingRgbBytes) &&
        e.differingRgbBytes > 0 &&
        e.differingRgbBytes <= 3 * w.size[0] * w.size[1] &&
        typeof e.browser === 'string' &&
        e.browser.length > 0,
      'PNG requires a run-6 mismatch for this exact WebP set',
    );
    receipt.webpReadbackFailure = e;
  }
  const job = { law, sources, classes: CLASSES, fmt, work: rel(work) };
  const cut = JSON.parse(
    execFileSync('python3', ['-c', PY], {
      cwd: ROOT,
      input: JSON.stringify(job),
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    }),
  );
  Object.assign(receipt, cut);
  const { size, rows, candidates } = cut;
  for (const c of candidates)
    console.log(
      `${c.key}: ${c.files.map((f) => `${f.state}=${f.bytes}`).join(' ')} sum=${c.total} room=${ROOM_B}`,
    );
  fs.writeFileSync(receiptPath, text(receipt));
  receipt.slotProof = {
    venue:
      'runtime receipt (the mount proof; the 128 law: the glb uv1 accessor is EXT_meshopt_compressed and the runtime test is the normative one)',
    note: 'the mount proof at load is the hard gate — any miss takes the whole slot to stock light with the one warning; the frame probe receipts the serve census',
  };
  const tables = {};
  for (const c of candidates) {
    tables[c.key] = {
      version: 1,
      atlasRes: 2048,
      size,
      ring: 2,
      container: fmt,
      rung: c.delta ? 'R2' : 'R1',
      delta: c.delta,
      rows,
      files: c.files,
    };
    fs.writeFileSync(join(work, c.key, 'table.json'), text(tables[c.key]));
  }
  const request = { version: 1, sourceKey, sources, work: rel(work), tables };
  request.key = sha256(Buffer.from(text(request)));
  const req = join(work, 'score-request.json'),
    scorer = join(ROOT, 'tools', ID, 'wall-plate-score.mjs');
  fs.writeFileSync(req, text(request));
  let sheets = null;
  if (fs.existsSync(scorer)) {
    const s = JSON.parse(
      execFileSync(process.execPath, [scorer, '--request', req], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
        maxBuffer: 32 * 1024 * 1024,
      }),
    );
    ck(s.key === request.key && s.rungs, 'wrong score packet');
    sheets = s.rungs;
  }
  for (const c of candidates) {
    c.fits = c.total <= ROOM_B;
    c.scores = sheets?.[c.key] ?? null;
    c.metricPass = c.delta ? (sheets ? scoreOK(c.scores, rows, c.delta) : null) : true;
  }
  const winner = candidates.find((c) => c.fits && c.metricPass === true);
  if (!winner) {
    receipt.status = candidates.some((c) => c.fits && c.metricPass === null)
      ? 'awaiting-134'
      : 'no-rung';
    // W2 (head 133): the runtime needs the row table even while nothing ships — the
    // awaiting-134 shape (files [], rung/delta null) makes the lane fail loudly
    // ('table names no rung') and the wall keeps the stock light with the one warning.
    emitTable(rows, size);
    fs.writeFileSync(receiptPath, text(receipt));
    console.error(`${receipt.status}: no publication; ${rel(receiptPath)}`);
    process.exitCode = receipt.status === 'awaiting-134' ? 3 : 1;
    return;
  }
  const t = tables[winner.key],
    ts = execFileSync(
      process.execPath,
      [
        join(ROOT, 'node_modules', '@biomejs', 'biome', 'bin', 'biome'),
        'format',
        `--stdin-file-path=${rel(TABLE)}`,
      ],
      {
        cwd: ROOT,
        input: `// Generated by tools/st-george/wall-plate.mjs. Do not edit.\nexport const LM_PLATE_TABLE = ${JSON.stringify(t)} as const;\n`,
      },
    );
  const shadow = fs.mkdtempSync(join(work, 'room-'));
  try {
    fs.cpSync(ROOM, shadow, {
      recursive: true,
      filter: (p) => !isRoomPlate(ID, relative(ROOM, p).split(sep).join('/')),
    });
    const changes = new Map();
    for (const name of Object.values(STATES)) {
      const p = join(ROOM, 'lm', `plate-${name}.${fmt === 'webp' ? 'png' : 'webp'}`);
      if (fs.existsSync(p)) changes.set(p, null);
    }
    for (const f of winner.files) {
      const b = fs.readFileSync(join(work, winner.key, basename(f.path)));
      ck(b.length === f.bytes && sha256(b) === f.sha256, 'candidate changed');
      fs.writeFileSync(join(shadow, f.path), b);
      changes.set(join(ROOM, f.path), b);
    }
    const m = { ...old, ...buildManifest(old, shadow, readToolchain()) },
      body = text(m),
      plates = m.files.filter((f) => f.kind === 'plate');
    ck(
      plates.length === 3 &&
        winner.files.every((f) =>
          plates.some((p) => p.path === f.path && p.bytes === f.bytes && p.sha256 === f.sha256),
        ),
      'manifest does not describe the selected triplet',
    );
    ck(
      m.files.reduce((n, f) => n + f.bytes, Buffer.byteLength(body)) <= m.budget.payloadBytesMax,
      'walked payload including manifest exceeds cap',
    );
    for (const s of Object.values(sources))
      ck(
        hash(join(ROOT, s.atlas)) === s.atlasSha256 && hash(join(ROOT, s.png)) === s.pngSha256,
        'input changed during cut',
      );
    Object.assign(receipt, {
      status: 'cut',
      picked: winner.key,
      plateBytes: winner.total,
      lmBytes: STOCK + winner.total,
      remainingPlateBytes: ROOM_B - winner.total,
    });
    changes.set(TABLE, ts);
    changes.set(join(ROOM, 'manifest.json'), body);
    changes.set(receiptPath, text(receipt));
    install(changes);
    console.log(
      `CUT ${winner.key}: LM ${receipt.lmBytes}/${CAP} B; ${receipt.remainingPlateBytes} B left for other classes; ${rel(receiptPath)}`,
    );
  } finally {
    fs.rmSync(shadow, { recursive: true, force: true });
  }
}
main().catch((e) => {
  if (receiptPath) {
    Object.assign(receipt, { status: 'error', picked: null, error: String(e.message ?? e) });
    fs.writeFileSync(receiptPath, text(receipt));
  }
  console.error(e.message ?? e);
  process.exitCode = 1;
});
