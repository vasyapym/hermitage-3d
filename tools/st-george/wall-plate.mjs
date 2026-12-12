import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { PNG } from 'pngjs';
import {
  ASSETS_DIR,
  buildManifest,
  isRoomPlate,
  ROOT,
  readToolchain,
  STAGE_ROOT,
  sgLmRows,
  sha256,
} from '../common.mjs';
import { chartTap, readSpec } from '../probes/sg-chart-read.mjs';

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
def boxes(r):
    x,y,X,Y=r['domain'] if 'domain' in r else snap(pos[r['id']])
    dx,dy=r['d']
    return (x,y,X+1,Y+1),(x+dx,y+dy,X+1+dx,Y+1+dy)
src={}; fmt=j['fmt']; sha=lambda b:hashlib.sha256(b).hexdigest(); kernel=ImageFilter.Kernel((5,5),[x*y for x in (1,4,6,4,1) for y in (1,4,6,4,1)],256,0); cs=[]
for st,s in j['sources'].items():
    p=Path(s['png']); im=Image.open(p); assert im.format=='PNG' and im.mode=='RGB' and im.size==(2048,2048) and p.read_bytes()[24:26]==bytes([8,2]),str(p); im.load(); src[st]=im
assert all(src['day'].crop(boxes(r)[0]).getbbox() is not None for r in rows if r['class']=='walls'),'known stale black wall placement'
chart=j.get('chart')
if chart:
    hosts=chart['hosts']
    assert len(hosts)==len(pos)==1259 and {h['id'] for h in hosts}==set(pos),'host identity or multiplicity'
    refSize=(W,H)
    refs={r['id']:boxes(r)[1] for r in rows}
    def ext_raw(f):
        v=f['vertices']; e=[tuple(b[k]-a[k] for k in range(3)) for a,b in zip(v,v[1:]+v[:1])]; a=max(e,key=lambda x:math.sqrt(dot(x,x))); length=math.sqrt(dot(a,a)); u=[x/length for x in a]; n=f['normal']; t=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]]
        return [max(dot(p,k) for p in v)-min(dot(p,k) for p in v) for k in (u,t)]
    raw_span={}
    for g in groups(law):
        if g.get('lightmap')=='adopted': continue
        for inst in g['instances']:
            for f in inst['faces']:
                k=name(f); k=k if '/' in k else name(inst)+'/'+k; raw_span[k]=ext_raw(f)
    content={}
    clamped=0
    degenerate=0
    for k,(x,y,w,h) in pos.items():
        wr,hr=raw_span[k]
        if (w,h)!=(wr,hr): clamped+=1
        box=list(snap((x,y,wr,hr)))
        # Sub-texel slivers (the 8.5 mm canopy/valance returns) invert the snap by 1 px;
        # the minimal NON-EMPTY closed box keeps the single texel row/column the
        # sliver's pixel span touches.
        if box[2]<box[0]: box[2]=box[0]; degenerate+=1
        if box[3]<box[1]: box[3]=box[1]; degenerate+=1
        content[k]=box
    assert all(tuple(content[k])==pin for k,(m,pin) in vault.items()),'content / pinned wall indices disagree'
    W=H=c['finalRes']
    mask=Image.new('L',(W,H),0)
    rows=[]; own=halo=0
    for host in hosts:
        k=host['id']; x,y,X,Y=content[k]
        assert [x,y,X,Y]==host['domain'] and 0<=x<=X<W and 0<=y<=Y<H,(k,'law/domain drift',content[k],host['domain'])
        w=X-x+1; h=Y-y+1
        scratch=(w+4)*(h+4)-w*h
        own+=w*h; halo+=scratch
        mask.paste(255,(x,y,X+1,Y+1))
        rows.append({'id':k,'class':owner[k],'domain':[x,y,X,Y],'lo':[x+.5,y+.5],'hi':[X+.5,Y+.5],'d':[0,0],'referenceWall':k in refs,'ownTexels':w*h,'guardTexels':0,'filterHaloTexels':scratch})
    occupied=mask.histogram()[255]
    assert occupied==own,('chart content overlap',occupied,own)
    bounds=mask.getbbox()
    assert bounds==(8,8,2040,1512),('changed chart content extent',bounds,'min-clamped patches',clamped,'sliver axes',degenerate)
    black=Image.new('RGB',(W,H),(0,0,0))
    stage={}
    for st,im in src.items():
        assert sha(Path(j['sources'][st]['png']).read_bytes())==j['sources'][st]['pngSha256'],st
        exact=Image.composite(im,black,mask)
        red,green,blue=ImageChops.difference(im,exact).split()
        nonzero=W*H-ImageChops.lighter(red,ImageChops.lighter(green,blue)).histogram()[0]
        stage[st]=dict(rgbSha256=sha(im.tobytes()),maskedRgbSha256=sha(exact.tobytes()),nonblackExteriorTexels=nonzero)
    coverage=dict(lawPatches=len(pos),wallIndices={k:content[k] for k in vault},canvasTexels=W*H,ownTexels=own,guardTexels=0,zeroExteriorTexels=W*H-own,filterHaloTexelsPerPass=halo,ownBounds=[bounds[0],bounds[1],bounds[2]-1,bounds[3]-1],maskSha256=sha(mask.tobytes()),stage=stage)
for delta in range(4):
    key='R1' if not delta else 'R2-d'+str(delta); dest=Path(j['work'])/key; dest.mkdir(parents=True,exist_ok=True); files=[]; proof={}
    for st,im in src.items():
        pack=Image.new('RGB',(W,H),(0,0,0)); proof[st]={}
        for r in rows:
            a,b=boxes(r); orig=im.crop(a); q=orig; w,h=q.size; lower=orig.point(lambda v:max(0,v-delta)); upper=orig.point(lambda v:min(255,v+delta))
            for _ in range(4 if delta else 0): q=ImageChops.darker(upper,ImageChops.lighter(lower,edge(q).filter(kernel).crop((2,2,w+2,h+2))))
            if chart: pack.paste(q,b)
            else: pack.paste(edge(q),(b[0]-2,b[1]-2))
        stem='plate-'+j['sources'][st]['name']; p=dest/(stem+'.'+fmt); pack.save(p,**({'lossless':True,'quality':100,'method':6} if fmt=='webp' else {'optimize':True})); data=p.read_bytes(); chunks(data,fmt); dec=Image.open(p); assert dec.mode=='RGB' and dec.size==(W,H); raw=dec.tobytes(); assert raw==pack.tobytes(),(key,st,'container changed RGB'); (dest/(stem+'.rgb')).write_bytes(raw); pix=dec.load()
        if chart:
            assert Image.composite(black,dec,mask).getbbox() is None,(key,st,'exterior not black')
            if delta==0: assert sha(raw)==stage[st]['maskedRgbSha256'],(st,'R1 changed legal samples')
            refPath=Path(chart['reference'])/key/(stem+'.rgb')
            ref=Image.frombytes('RGB',refSize,refPath.read_bytes())
        for r in rows:
            a,b=boxes(r); x,y,X,Y=b; orig=im.crop(a); sample=dec.crop(b)
            diff=ImageChops.difference(sample,orig)
            mx=max(z[1] for z in diff.getextrema())
            assert mx<=delta,(key,st,r['id'],mx)
            if not chart:
                assert X+2==W or dec.crop((X+2,y-2,W,Y+2)).getbbox() is None,(key,st,r['id'],'shelf tail')
                assert all(pix[u,v]==pix[min(X-1,max(x,u)),min(Y-1,max(y,v))] for v in range(y-2,Y+2) for u in range(x-2,X+2) if not (x<=u<X and y<=v<Y)),(key,st,r['id'],'ring')
            elif r['id'] in refs:
                assert sample.tobytes()==ref.crop(refs[r['id']]).tobytes(),(key,st,r['id'],'shelf mismatch')
            proof[st][r['id']]={'ownTexels':orig.width*orig.height,'stageCropSha256':sha(orig.tobytes()),'maxAbsRGB':mx,'changedChannels':sum(n for i,n in enumerate(diff.histogram()) if i%256)}
            if chart: proof[st][r['id']]['rgbSha256']=sha(sample.tobytes())
        files.append(dict(state=st,path='lm/'+p.name,bytes=len(data),sha256=sha(data),rgbSha256=sha(raw)))
    cs.append(dict(key=key,delta=delta,files=files,total=sum(f['bytes'] for f in files),decode=proof,wholePlateDifferingBytes=0))
if chart:
    for candidate in cs: candidate['wholeChartDifferingBytes']=candidate.pop('wholePlateDifferingBytes')
    print(json.dumps(dict(size=[W,H],origin=[0,0],rows=rows,candidates=cs,proof=coverage,encoder=dict(pillow=PIL.__version__,webp=features.version('webp'),zlib=zlib.ZLIB_RUNTIME_VERSION))))
    sys.exit(0)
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

// A clamped fractional tap has both integer neighbours in the closed cell.
// Exercise the actual separable twin with only ONE host red; everything else green.
function chartSupport({ boxes, e }) {
  ck(e === 3, '138 admission drift');
  const inside = Buffer.from([255, 0, 0, 255]);
  const outside = Buffer.from([0, 255, 0, 255]);
  const image = Buffer.alloc(4 * 2048 * 2048, outside);
  const mask = Buffer.alloc(2048 ** 2);
  let ownTexels = 0,
    eighthPxPairs = 0;
  for (const box of boxes) {
    const [l, t, r, b] = box;
    const paint = (color) => {
      for (let y = t; y <= b; y++) image.fill(color, 4 * (2048 * y + l), 4 * (2048 * y + r + 1));
    };
    const axis = (k) => {
      const p = [l + 0.5, t + 0.5];
      const lo = 8 * (p[k] - e);
      const hi = 8 * (box[k + 2] + 0.5 + e);
      for (let i = lo; i <= hi; i++) {
        p[k] = i / 8;
        const [mass, foreign] = chartTap(image, box, p[0], p[1]);
        ck(foreign === 0 && Math.abs(mass - 1) < 1e-12, `chart support ${box} at ${p}`);
      }
      return hi - lo + 1;
    };
    paint(inside);
    eighthPxPairs += axis(0) * axis(1);
    paint(outside);
    for (let y = t; y <= b; y++) mask.fill(255, 2048 * y + l, 2048 * y + r + 1);
    ownTexels += (r - l + 1) * (b - t + 1);
  }
  return {
    admissionPx: e,
    ownTexels,
    maskSha256: sha256(mask),
    eighthPxPairs,
    positiveForeignTaps: 0,
    ringWeight: 0,
  };
}

// The outer probe may nest captureC. Bind its numeric proof, not just the run's status.
function readWitness(label, report, coverage, spec) {
  const gpu = [];
  let censusChecks = 0;
  function visit(x) {
    if (!x || typeof x !== 'object') return;
    if (x.gpu && 'admissionPx' in x) ck(x.admissionPx === spec.e, `138 admission ${label}`);
    if ('unmatched' in x) {
      const n = Array.isArray(x.unmatched) ? x.unmatched.length : x.unmatched;
      ck(n === 0, `138 unmatched ${label}`);
      censusChecks++;
    }
    if ('guard' in x && 'max' in x && 'n' in x) {
      const { n, max, guard, vertices, cases } = x;
      const pins = n - 225 * (spec.boxes.length + 4);
      ck(
        Number.isSafeInteger(n) && pins > 0 && (vertices === undefined || pins === vertices),
        `138 sample count ${label}`,
      );
      ck(guard === 0 && Number.isFinite(max) && max >= 0 && max <= 1e-3, `138 GPU bound ${label}`);
      if (cases !== undefined) {
        const ids = ['day', 'discrete', 'night', 'mix', 'late', 'black', 'white', 'rt'];
        ck(
          Array.isArray(cases) &&
            cases.length === ids.length &&
            ids.every((id) =>
              cases.some(
                (c) => c.id === id && Number.isFinite(c.max) && c.max >= 0 && c.max <= max,
              ),
            ),
          `138 paths ${label}`,
        );
      }
      gpu.push({ n, max, guard, paths: cases?.length ?? null });
    }
    for (const child of Array.isArray(x) ? x : Object.values(x)) visit(child);
  }
  visit(report);
  visit(coverage);
  ck(
    gpu.length > 0 && (censusChecks > 0 || gpu.some((g) => g.paths === 8)),
    `incomplete 138 proof ${label}`,
  );
  return { gpu, unmatched: censusChecks ? 0 : null };
}

// Independent stage decoder and native row strides: no shared Pillow crop, mask or translation.
function nativeAudit(hosts, sources, cut) {
  const blank = Buffer.alloc(3 * 2048 ** 2);
  const stage = {};
  const result = { decoder: 'pngjs', canvases: 0, crops: 0 };
  cut.proof.nativeAudit = result;
  for (const [state, source] of Object.entries(sources)) {
    const bytes = fs.readFileSync(join(ROOT, source.png));
    ck(sha256(bytes) === source.pngSha256, `source changed ${state}`);
    const { width, height, depth, data } = PNG.sync.read(bytes);
    ck(
      width === 2048 &&
        height === 2048 &&
        depth === 8 &&
        bytes[25] === 2 &&
        data.length === 4 * 2048 ** 2,
      `PNG ${state}`,
    );
    const rgb = Buffer.alloc(blank.length);
    for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
      rgb[j] = data[i];
      rgb[j + 1] = data[i + 1];
      rgb[j + 2] = data[i + 2];
    }
    ck(sha256(rgb) === cut.proof.stage[state].rgbSha256, `stage RGB disagreement ${state}`);
    stage[state] = rgb;
  }
  return (c, state, pixels) => {
    const rest = Buffer.from(pixels),
      src = stage[state],
      records = c.decode[state];
    ck(Object.keys(records).length === hosts.length, `row count ${c.key}/${state}`);
    for (const {
      id,
      domain: [l, t, r, b],
    } of hosts) {
      const before = createHash('sha256'),
        after = createHash('sha256');
      let max = 0,
        changed = 0;
      for (let y = t; y <= b; y++) {
        const start = 3 * (2048 * y + l),
          end = 3 * (2048 * y + r + 1);
        before.update(src.subarray(start, end));
        after.update(pixels.subarray(start, end));
        for (let i = start; i < end; i++) {
          const d = Math.abs(src[i] - pixels[i]);
          if (d) changed++;
          max = Math.max(max, d);
        }
        rest.fill(0, start, end);
      }
      const p = records[id];
      ck(
        p?.ownTexels === (r - l + 1) * (b - t + 1) &&
          p.maxAbsRGB === max &&
          max <= c.delta &&
          p.changedChannels === changed &&
          p.stageCropSha256 === before.digest('hex') &&
          p.rgbSha256 === after.digest('hex'),
        `native RGB ${c.key}/${state}/${id}`,
      );
      result.crops++;
    }
    ck(rest.equals(blank), `nonblack exterior ${c.key}/${state}`);
    result.canvases++;
  };
}

function bindTriplets(dir, cut, audit) {
  const keys = ['R1', 'R2-d1', 'R2-d2', 'R2-d3'];
  ck(cut.candidates.length === keys.length, 'incomplete ladder');
  for (const [i, c] of cut.candidates.entries()) {
    ck(c.key === keys[i] && c.delta === i && c.files.length === 3, `rung ${i}`);
    const encoded = createHash('sha256');
    const raw = createHash('sha256');
    for (const [j, f] of c.files.entries()) {
      const state = Object.keys(STATES)[j];
      ck(f.state === state && f.path === `lm/plate-${STATES[state]}.webp`, `state ${c.key}/${j}`);
      const path = join(dir, c.key, basename(f.path));
      const bytes = fs.readFileSync(path);
      const pixels = fs.readFileSync(path.replace(/\.webp$/, '.rgb'));
      ck(bytes.length === f.bytes && sha256(bytes) === f.sha256, `encoded drift ${path}`);
      ck(
        pixels.length === 3 * cut.size[0] * cut.size[1] && sha256(pixels) === f.rgbSha256,
        `RGB drift ${path}`,
      );
      audit?.(c, state, pixels);
      encoded.update(bytes);
      raw.update(pixels);
    }
    ck(c.total === c.files.reduce((n, f) => n + f.bytes, 0), `set length ${c.key}`);
    c.setSha256 = encoded.digest('hex');
    c.rgbSetSha256 = raw.digest('hex');
  }
}

function chartCut() {
  const base = join(ROOT, 'probes', ID, 'chart-cut');
  const target = join(base, 'webp');
  for (const dir of [join(ROOT, 'probes'), join(ROOT, 'probes', ID), base]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    ck(fs.lstatSync(dir).isDirectory(), `redirected cut directory ${dir}`);
  }
  if (fs.existsSync(target))
    fs.renameSync(target, join(fs.mkdtempSync(join(base, 'previous-')), 'webp'));
  const work = fs.mkdtempSync(join(base, 'measuring-'));
  const reference = join(work, 'wall-reference');
  receiptPath = join(work, 'receipt.json');
  receipt = { version: 2, status: 'MEASURING', picked: null, container: 'webp', work: rel(target) };
  fs.writeFileSync(receiptPath, text(receipt));

  const pins = {};
  const pin = (path) => {
    const bytes = fs.readFileSync(path);
    pins[rel(path)] = sha256(bytes);
    return bytes;
  };
  const load = (path) => JSON.parse(pin(path).toString('utf8'));
  const probe = join(ROOT, 'probes', 'sg-wall-plate');
  const tools = join(ROOT, 'tools', ID);
  const law = rel(join(tools, 'law.json'));
  const geometry = load(join(ROOT, law));
  ck(pins[law] === 'b7c6deaa98fdc90068c018e9c9b7e7f0d6d65525b1586a0a52ab5994c5cb8542', 'law drift');
  const layout = load(join(probe, 'hosts.json'));
  const evidence = load(join(tools, 'lm-plate.evidence.json'));
  ck(
    evidence.fingerprint === 'a39aea817ce9a33ec633c665ce2ec1248e42af5debd18897b2880f880c8cc999',
    'wall evidence drift',
  );
  pin(join(ROOT, 'tools', 'probes', 'sg-chart-read.mjs'));
  pin(join(tools, 'wall-plate.mjs'));
  const manifest = join(ROOM, 'manifest.json');
  const old = load(manifest);
  const walked = buildManifest(old, ROOM, readToolchain()).files;
  ck(walked.length === old.files.length, 'installed file count');
  for (const f of walked) {
    const m = old.files.find((v) => v.path === f.path);
    ck(m && m.kind === f.kind && m.bytes === f.bytes && m.sha256 === f.sha256, `walk ${f.path}`);
    pins[rel(join(ROOM, f.path))] = f.sha256;
  }
  const sum = (files) => files.reduce((n, f) => n + f.bytes, 0);
  const light = sgLmRows(ROOM, old, walked);
  const atlasBytes = sum(light.filter((f) => f.kind === 'ktx2'));
  const plateBytes = sum(light.filter((f) => f.kind === 'plate'));
  const prior = sum(light);
  const texture = sum(walked.filter((f) => f.kind === 'ktx2' || f.kind === 'plate'));
  const manifestBytes = fs.statSync(manifest).size;
  const payload = sum(walked) + manifestBytes;
  ck(
    light.length === 6 && atlasBytes === STOCK && plateBytes === 210962 && prior === 459584,
    'prior light',
  );
  ck(texture === 1950035 && old.budget.textureBytesMax === 2400000, 'texture recount');
  ck(old.budget.payloadBytesMax === 4000000 && payload <= 4000000, 'payload recount');
  const envelope = Math.min(1128271, 2400000 - texture + prior, 4000000 - payload + prior);
  ck(envelope === 909549, 'replacement envelope changed');
  const budget = {
    atlasBytes,
    plateBytes,
    prior,
    texture,
    payload,
    manifestBytes,
    first: CAP,
    envelope,
  };

  const sources = {};
  const intensity = old.lightmaps.intensity;
  for (const [i, [state, name]] of Object.entries(STATES).entries()) {
    const dir = join(STAGE_ROOT, ID, `bake-${name}`);
    const s = load(join(dir, 'summary.json'));
    const png = join(dir, 'lm', `${name}.png`);
    const bytes = pin(png);
    const a = light.find((f) => f.path === `lm/${name}.ktx2`);
    const wall = light.find((f) => f.path === `lm/plate-${name}.webp`);
    ck(
      !s.preview && s.res === 2048 && s.files.some((f) => f.rel === `lm/${name}.png`),
      `summary ${state}`,
    );
    ck(
      bytes.length === [811061, 750288, 1006556][i] &&
        pins[rel(png)] === evidence.hashes.stagePngSha256[state],
      `stage ${state}`,
    );
    ck(
      a?.sha256 === evidence.hashes.atlasSha256[state] &&
        wall?.sha256 === evidence.hashes.plateSha256[state],
      `installed ${state}`,
    );
    ck(
      intensity[state] === [30.753376922607423, 6.849593200683594, 2.0497754859924315][i],
      `white point ${state}`,
    );
    sources[state] = {
      name,
      png: rel(png),
      pngBytes: bytes.length,
      pngSha256: pins[rel(png)],
      atlas: rel(join(ROOM, a.path)),
      atlasBytes: a.bytes,
      atlasSha256: a.sha256,
      wall: rel(join(ROOM, wall.path)),
      wallBytes: wall.bytes,
      wallSha256: wall.sha256,
      intensity: intensity[state],
    };
  }

  const run = (dir, chart) => {
    const input = JSON.stringify({
      law,
      sources,
      classes: CLASSES,
      fmt: 'webp',
      work: rel(dir),
      chart,
    });
    const cut = JSON.parse(
      execFileSync('python3', ['-c', PY], {
        cwd: ROOT,
        input,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      }),
    );
    bindTriplets(dir, cut, chart ? nativeAudit(chart.hosts, sources, cut) : undefined);
    return cut;
  };
  const wall = run(reference);
  ck(wall.proof.ownTexels === 211002 && wall.proof.shelfTexels === 218822, 'reference geometry');
  ck(
    wall.candidates.every((c, i) => c.total === [249822, 219868, 210962, 207504][i]),
    'DECISION-6 ladder drift',
  );
  for (const f of wall.candidates[2].files) {
    const expected = evidence.installed.plateFiles.find((v) => v.state === f.state);
    ck(
      expected?.path === f.path &&
        expected.bytes === f.bytes &&
        expected.sha256 === f.sha256 &&
        expected.rgbSha256 === f.rgbSha256 &&
        sources[f.state].wallSha256 === f.sha256,
      `reference ${f.state}`,
    );
  }
  const spec = readSpec(layout, geometry, wall);
  const witnesses = {};
  for (const label of ['h2-dim', 'h3-bright']) {
    const folder = join(probe, 'live', `${label}-read`);
    const report = load(join(folder, 'receipt.json'));
    const coverage = load(join(folder, 'coverage.json'));
    ck(
      report.status === 'MEASURED' && Array.isArray(report.errors) && !report.errors.length,
      `138 ${label}`,
    );
    ck(
      coverage && typeof coverage === 'object' && Object.keys(coverage).length > 0,
      `missing coverage ${label}`,
    );
    witnesses[label] = readWitness(label, report, coverage, spec);
  }
  const support = chartSupport(spec);
  const cut = run(work, { hosts: layout.hosts, reference: rel(reference) });
  const { rows, size, origin, candidates, proof } = cut;
  ck(size[0] === 2048 && size[1] === 2048 && origin.every((x) => x === 0), 'native coordinates');
  ck(
    rows.length === spec.boxes.length &&
      proof.ownTexels === support.ownTexels &&
      proof.maskSha256 === support.maskSha256,
    'own mask drift',
  );
  for (const [i, row] of rows.entries()) {
    const centers = [...row.lo, ...row.hi];
    ck(
      row.id === layout.hosts[i].id &&
        row.guardTexels === 0 &&
        row.d.length === 2 &&
        row.d.every((d) => d === 0) &&
        spec.boxes[i].every((n, j) => row.domain[j] === n && centers[j] === n + 0.5),
      `native geometry ${i}`,
    );
  }
  for (const state of Object.keys(STATES)) sources[state].rgbSha256 = proof.stage[state].rgbSha256;
  Object.assign(proof, support, {
    witnesses,
    wallOwnDifferingBytes: 0,
    filterRadius: 2,
    maskEncoding: 'L8 own=255 exterior=0',
  });
  const sourceKey = sha256(Buffer.from(text({ pins, sources, encoder: cut.encoder })));
  const schema = {
    version: 2,
    kind: 'sg-chart',
    atlasRes: 2048,
    size,
    origin,
    ring: 0,
    container: 'webp',
    encoding: 'linear RGB8',
    rowsDown: true,
    levels: 1,
    rows,
    referenceWallIds: wall.rows.map((r) => r.id),
  };
  const tables = {};
  const legacy = rows.filter((r) => r.referenceWall);
  ck(
    legacy.length === 3 && legacy.reduce((n, r) => n + r.ownTexels, 0) === 211002,
    'reference subset',
  );
  for (const c of candidates) {
    const { key, delta, files, total, setSha256, rgbSetSha256 } = c;
    const proposedTextureBytes = texture - prior + total;
    const payloadBeforeManifest = payload - manifestBytes - prior + total;
    c.budget = {
      priorLightBytes: prior,
      proposedLightBytes: total,
      change: total - prior,
      margin480000: CAP - total,
      margin909549: envelope - total,
      proposedTextureBytes,
      payloadBeforeManifest,
      payloadAtCurrentManifestBytes: payloadBeforeManifest + manifestBytes,
      maxReplacementManifestBytes: 4000000 - payloadBeforeManifest,
      actualReplacementPayloadBytes: null,
      fitsFirstBytes: total <= CAP,
      fitsAmendedBytes: total <= envelope,
    };
    c.referenceWallMax = Object.fromEntries(
      files.map(({ state }) => [
        state,
        Math.max(...legacy.map((r) => c.decode[state][r.id].maxAbsRGB)),
      ]),
    );
    c.referenceWallMaxMiss = Object.values(c.referenceWallMax).some((max) => max > 2);
    c.metricPass = null;
    tables[key] = {
      ...schema,
      rung: delta ? 'R2' : 'R1',
      delta,
      files,
      setSha256,
      rgbSetSha256,
      filterPasses: delta ? 4 : 0,
      sourceKey,
    };
    fs.writeFileSync(join(work, key, 'table.json'), text(tables[key]));
  }
  for (const [path, digest] of Object.entries(pins))
    ck(hash(join(ROOT, path)) === digest, `input changed: ${path}`);
  const request = {
    version: 2,
    kind: 'sg-chart',
    sourceKey,
    sources,
    work: receipt.work,
    pins,
    proof,
    tables,
  };
  request.key = sha256(Buffer.from(text(request)));
  fs.writeFileSync(join(work, 'score-request.json'), text(request));
  const minimum = Math.min(...candidates.map((c) => c.total));
  Object.assign(receipt, cut, {
    status: 'MEASURED',
    errors: [],
    law,
    pins,
    sourceKey,
    sources,
    budget,
    requestKey: request.key,
    setOrder: Object.keys(STATES),
    setHashInput: 'concatenated file bytes in setOrder',
    wallReference: wall,
    minimumBytes: minimum,
    firstShortfall: Math.max(0, minimum - CAP),
    amendedShortfall: Math.max(0, minimum - envelope),
    admission: 'PENDING-140',
  });
  fs.writeFileSync(receiptPath, text(receipt));
  fs.renameSync(work, target);
  receiptPath = join(target, 'receipt.json');
  console.log(
    JSON.stringify({
      sourceKey,
      budget,
      proof,
      referenceBytes: wall.candidates.map((c) => c.total),
    }),
  );
  for (const c of candidates)
    console.log(
      JSON.stringify({
        key: c.key,
        delta: c.delta,
        size,
        origin,
        rows: rows.length,
        own: proof.ownTexels,
        guard: proof.guardTexels,
        files: c.files,
        total: c.total,
        setSha256: c.setSha256,
        rgbSetSha256: c.rgbSetSha256,
        referenceWallMax: c.referenceWallMax,
        referenceWallMaxMiss: c.referenceWallMaxMiss,
        budget: c.budget,
        metricPass: null,
        rowsAt: `${rel(receiptPath)}#/candidates/${c.delta}/decode`,
      }),
    );
  console.log(
    `MEASURED minimum=${minimum} firstMiss=${receipt.firstShortfall} amendedMiss=${receipt.amendedShortfall} picked=null ${rel(receiptPath)}`,
  );
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--chart-python') return process.stdout.write(PY);
  if (args.length === 1 && args[0] === '--chart-cut') return chartCut();
  ck(
    !args.length || (args.length === 2 && args[0] === '--png-after-webp-mismatch'),
    'usage: node tools/st-george/wall-plate.mjs [--chart-cut | --chart-python | --png-after-webp-mismatch <run6.json>]',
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
