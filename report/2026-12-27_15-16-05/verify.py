"""Verify local artifacts and independent MAP BENCH snapshots from the BASE root."""
import json
from pathlib import Path
app=Path('apps/taro_drive_mode')
import struct,subprocess,hashlib,tarfile,zlib
report=Path(__file__).resolve().parent
src=Path('dist')/app.name/'source/javascript'
artifacts=[Path('dist')/(app.name+'@0.1.8.'+ext) for ext in ('mgu','tgz')]
def unpack(raw):
 n=struct.unpack('<I',raw[8:12])[0]+12
 meta=json.loads(zlib.decompress(raw[12:n],-15))
 return {name:zlib.decompress(raw[n+i:n+i+size],-15) for name,(i,size) in meta['files'].items()}
packed=(src/'gear.pack').read_bytes()
files=unpack(packed)
dim=json.loads(files['sizes.json'])
info={}
for f in sorted((app/'assets/cluster/main').glob('*.png')):
 png=f.read_bytes()
 w,h=struct.unpack('>II',png[16:24])
 raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(f),'-frames:v','1','-pix_fmt','rgba','-f','rawvideo','-'])
 if w==392:cells=list('PRND')
 elif w==946:cells=list('0123456789-')
 elif f.name.startswith('gear_drive'):cells=['dl'+f.stem[-1]]
 elif f.stem.startswith('gear_'):cells=['auto'+f.stem[-1]]
 else:cells=['bar']
 data=[files[t+'.rgba'] for t in cells]
 stride=w*4//len(cells)
 joined=b''.join(row[y:y+stride] for y in range(0,stride*h,stride) for row in data)
 assert joined==raw,f.name
 spans=[]
 for key,b in zip(cells,data):
  assert dim[key]==[w//len(cells),h]
  if len(cells)>1:
   x=[i%(stride//4) for i,v in enumerate(b[::4]) if v]
   assert min(x)>0 and max(x)<stride//4-1
   spans.append([key,min(x),max(x)])
 info[f.name]=dict(w=w,h=h,minAlpha=min(raw[3::4]),maxAlpha=max(raw[3::4]),sha256=hashlib.sha256(png).hexdigest(),exact=True,ink=spans)
assert len(info)==14
(report/'sprites.json').write_text(json.dumps(info,indent=2)+chr(10))
files.pop('sizes.json')
print('PASS RGBA 14/14, 2 atlas round trips, original alpha and glyph margins, sprites',len(files),'RGBA',sum(map(len,files.values())), 'pack',len(packed))
print('pixel bytes per connection full cache',sum(len(files[n+'.rgba']) for n in dim if n not in '09-')+4*(300*65+150*75*3))
assert not any(k.endswith('png') for k in unpack((src/'assets.pack').read_bytes()))
for artifact,base in zip(artifacts,['source/javascript/','package/javascript/']):
 with tarfile.open(artifact) as ar:
  for name in ['gear.pack','gear.js','binary.js','detail.js','subscription.js','panel_icons.pack','hud.js']:
   assert ar.extractfile(base+name).read()==(src/name).read_bytes()
  assert not any('cluster/main/' in n or 'test_taro' in n or 'bench_taro' in n for n in ar.getnames())
print('PASS mgu/tgz staged packs, JS and no source assets or host tests')
(report/'SHA256SUMS').write_text(''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  '+f.name+chr(10) for f in artifacts))
import json,math,os,hashlib
out=Path(__file__).resolve().parent
def read(name):
 return [j for j in json.loads((out/('bench-'+name+'.json')).read_bytes()) if j['target']=='map' and j['visible']]
def byref(label):return {x['ref']:x for x in read(label)}
def initial(name):return sum(4*l['iw']*l['ih'] for l in read(name))
def box(l):return [l['x'],l['y'],l['w'],l['h']]
keys=['D4-dl1','D4-dl2','D4-dl3']
for f,g in zip(keys,keys[1:]):
 a,b=byref(f),byref(g)
 diff={k for i in a for k in a[i] if a[i][k]!=b[i][k]}
 assert diff=={'opacity'} and sum(a[i]!=b[i] for i in a)==1
for i,f in enumerate(keys):
 assert sorted(l['opacity'] for l in read(f) if l['iw']==48)==[0.5]*(2-i)+[1]*(i+1)
d4=read('D4-dl1')
print('D4 MAP layers',len(d4),[box(t) for t in d4 if t['iw'] not in (300,150)],initial('D4-dl1'))
total=0
for fp in sorted(out.glob('bench-*.json')):
 sample=fp.stem[6:]
 rows=read(sample)
 if len(rows)<=1:continue
 total+=1
 for entry in rows:
  x,y,w,h=box(entry)
  assert 286<=x and x+w<=790 and y>=72 and y+h<=440,(sample,entry)
 cluster=[e for e in rows if e['iw'] not in (510,150,300)]
 if cluster and sample not in ('offset','individual'):
  mid=(min(l['x'] for l in cluster)+max(l['x']+l['w'] for l in cluster))/2
  assert abs(mid-544)<=.5,(sample,mid)
 if sample.startswith(('M','D')) and sample[-1] in '12345678':
  assert sum(l['iw']==98 for l in rows)==int(sample[0]=='D')
first=byref('md-fresh')
after=byref('offset')
assert first==byref('reset')
for k,layer in after.items():
 dx,dy=(3,12) if layer['iw']==510 else (15,12) if layer['iw'] not in (300,150) else (0,0)
 assert (layer['x'],layer['y'],layer['sha256'])==(first[k]['x']+dx,first[k]['y']+dy,first[k]['sha256'])
assert byref('held')==byref('M8')
print('PASS',total,'safe bounds, offset/reset, layers, refs, live, M8 hold >2s, D1-D3 sha/ref')
print('bytes D4',initial('D4-dl1'),'M4',initial('M4'))
print('all', len(list(out.glob('map-*.png'))),'png')

# Keep automatic and manual programs visually distinct.
for sample in ('P','R','N','D-missing','missing-dl','P-blank','md-down','md-wait','md-fresh'):
 print(sample,'visible layers',len(read(sample)))
def active(name):
 return [t for t in read(name) if t['iw'] not in (150,300,510)]
assert len(active('P'))==4 and len(active('P-blank'))==1
assert len(active('R'))==len(active('N'))==1
assert len(active('D-missing'))==4 and len(active('missing-dl'))==2
assert len(active('md-down'))==len(active('md-wait'))==0
assert len(active('md-fresh'))==5
for sample in ('bmw-start','cp-start','unknown'):
 assert len(read(sample))==1 and box(read(sample)[0])==[309,411,51,49]
for sample in ('bmw-end','cp-end'):
 assert len(read(sample))==9
for n in range(1,9):
 auto=read('D'+str(n))
 assert len(auto)==10
 assert any(k['iw']==98 for k in auto)
 assert any(k['ih'] in (43,44,45) and k['opacity']==0.5 for k in auto)
 manual=read('M'+str(n))
 assert len(manual)==9
 assert sum(k['iw']==86 and k['opacity']==1 for k in manual)==1
 assert all(k['iw']!=98 for k in manual)
print('PASS 8 D and 8 M gears, selectors, invalid DL, guidance, offline and fresh')
for v in [7]:
 b=Path(f'dist/taro_drive_mode/source/rhmiData/uiDescriptions/ID{v}/uiDescription.json')
 tree=json.loads(b.read_bytes())
 actions=[k for st in tree['containers'].values() for k in st['components'].values() if len(k.get('rows',[]))==101]
 assert len(actions)==10
 assert all(c['rows']==actions[0]['rows'] for c in actions)
 assert len(set(json.dumps(t,sort_keys=True) for t in actions[0]['rows']))==101
 print('ID',v,'10 menus, 101 shared labels each')
