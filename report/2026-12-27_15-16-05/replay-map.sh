#!/bin/bash
export DRIVE_MODE_FRAMES="${DRIVE_MODE_FRAMES:?Use a new empty folder for the BENCH captures}"
set -e
export NODE_BIN="$(python3 kit/tools/node22.py)"
python3 - <<'PY'
import json,os,signal,subprocess,time,urllib.request as http,urllib.parse,hashlib
from pathlib import Path
out=Path(os.environ['DRIVE_MODE_FRAMES'])
out.mkdir(parents=True,exist_ok=True)
os.environ['NODE_OPTIONS']='--require='+str(Path('kit/tools/bench_taro_gearbox.js').resolve())
for name,port in [('map',28218)]:
    base='http://127.0.0.1:'+str(port)
    p=subprocess.Popen([os.environ['NODE_BIN'],'bench/server.js','taro_drive_mode'],cwd='../apps',env=dict(os.environ,BENCH_PORT=str(port),BENCH_LAYER_CAP='64',BENCH_TARGET='map',BENCH_NODE=os.environ['NODE_BIN'],PATH=str(Path(os.environ['NODE_BIN']).parent)+':'+os.environ['PATH']),start_new_session=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        time.sleep(2.6)
        assert p.poll() is None
        import struct,zlib
        original=json.loads(Path('../apps/bench/.data/taro_drive_mode/settings.json').read_text())
        def post(endpoint,sample,delay=.29):
            http.urlopen(base+'/'+endpoint,json.dumps(sample).encode(),timeout=3).close()
            time.sleep(delay)
        def option(k,v):
            post('setting',{'key':k,'value':v})
        def feed(frame):
            post('signals',{'mode':'manual','values':{'gearbox':frame}})
        def grab(label,count,head=2):
            with http.urlopen(base+'/events',timeout=3) as stream:
                for line in stream:
                    if line.startswith(b'data: '):
                        msg=json.loads(line[6:])
                        if msg['t']=='scene':break
            raw=msg['layers']
            layers=[l for l in raw if l['visible']]
            rows=[l for l in layers if l['target']=='map']
            bars=[l for l in layers if l['target']=='hud']
            print(label,len(rows),len(bars),[l['state'] for l in rows][:1],flush=True)
            assert len(rows)==count and len(rows)+len(bars)==len(layers)
            assert len(bars)==int(head>0)
            rgba=bytearray(1088*480*4)
            for l in layers:
                assert not l['exclusive'] and l['state']=='shown'
                data=http.urlopen(base+'/px?'+urllib.parse.urlencode(dict(key=l['key'],x=0,y=0,w=l['iw'],h=l['ih'])),timeout=3).read()
                assert len(data)==4*l['iw']*l['ih']
                l['sha256']=hashlib.sha256(data).hexdigest()
                if l['target']=='hud':
                    assert (l['x'],l['y'],l['h'],l['w'])==(182,300,head,128)
                    continue
                if l['w']!=l['iw'] or l['h']!=l['ih'] or l['opacity']!=1:
                    data=subprocess.check_output(['magick','-size',str(l['iw'])+'x'+str(l['ih']),'-depth','8','rgba:-','-filter','triangle','-resize',str(l['w'])+'x'+str(l['h'])+'!','-channel','A','-evaluate','multiply',str(l['opacity']),'+channel','-depth','8','rgba:-'],input=data)
                x,y,w,h=(l[k] for k in ('x','y','w','h'))
                if count==1: assert [x,y,w,h]==[309,411,51,49]
                elif label!='offset': assert x>=286 and x+w<=790 and y>=72 and y+h<=440
                for i in range(h):
                    idx=((y+i)*1088+x)*4
                    rgba[idx:idx+4*w]=data[i*w*4:i*w*4+w*4]
            (out/('bench-'+label+'.json')).write_text(json.dumps(raw,indent=2)+'\n')
            # Composite raw BENCH /px responses using the advertised positions, scales and opacity.
            def png(key,b):
                return struct.pack('>I',len(b))+key+b+struct.pack('>I',zlib.crc32(key+b))
            pixels=b''.join(b'\x00'+rgba[j:j+4352] for j in range(0,len(rgba),4352))
            (out/('map-'+label+'.png')).write_bytes(b'\x89PNG\r\n\x1a\n'+png(b'IHDR',struct.pack('>IIBBBBB',1088,480,8,6,0,0,0))+png(b'IDAT',zlib.compress(pixels))+png(b'IEND',b''))
            return {l['ref']:l for l in rows}
        try:
            option('cluster',True)
            option('clusterDetail',True)
            option('clusterAuto',True)
            option('clusterIcon',True)
            option('hud',True)
            post('drive',{'value':1},1.6)
            grab('unknown',1)
            feed({'VI':{'statusGearboxDrive':{'statusActualStageDrive':'D','statusActualGearDrive':'G4'}},'NAV':{'guidanceState':'INACTIVE'},'CP':{'projectedGuidanceActive':False},'AA':{'projectedGuidanceActive':False}})
            def shift(code,dl):
                feed({'MD':{'dataDisplayGearbox':{'displayProgramGearbox':code,'displayDriveLogicGearbox':dl}}})
            def vi(pos,num):
                feed({'VI':{'statusGearboxDrive':{'statusActualStageDrive':pos,'statusActualGearDrive':num}}})
            blank,manual='DUNKELSCHALTUNG','M_MINUS_PROGRAMM'
            shift(blank,'_1')
            initial=grab('D4-dl1',10)
            for n in [2,3,2,1]:
                shift(blank,'_'+str(n))
                now=grab('D4-dl'+str(n),10)
                assert initial.keys()==now.keys()
                assert sorted(k for k in now if now[k]!=initial[k]) and sum(now[k]['opacity']!=initial[k]['opacity'] for k in now)==1
                initial=now
            for pos in ('P','R','N'):
                vi(pos,'G4')
                grab(pos,9 if pos=='P' else 6)
            shift(blank,blank)
            vi('P','G4')
            grab('P-blank',6)
            vi('D','G4')
            grab('missing-dl',7)
            shift(blank,'_3')
            vi('D','--')
            grab('D-missing',9)
            for prefix,prog,no in [('D',blank,10),('M',manual,9)]:
                shift(prog,'_3')
                for i in range(1,9):
                    vi('D','G'+str(i))
                    grab(prefix+str(i),no)
            time.sleep(2.4)
            grab('held',9)
            feed({'MD':{'online':False}})
            grab('md-down',5)
            feed({'MD':{'online':True}})
            grab('md-wait',5)
            shift(blank,'_2')
            grab('md-fresh',10)
            for key in ['clusterGearModeX','clusterGearNumberX','clusterDrivelogicY','clusterBottomBarY']:
                option(key,6)
            grab('individual',10)
            for key in ['clusterGearModeX','clusterGearNumberX','clusterDrivelogicY','clusterBottomBarY']:
                option(key,0)
            option('clusterGearGroupX',15)
            option('clusterGearGroupY',12)
            option('clusterBottomBarX',-12)
            grab('offset',10)
            for k in ['clusterGearGroupX','clusterGearGroupY','clusterBottomBarX']:
                option(k,0)
            grab('reset',10)
            feed({'NAV':{'guidanceState':'ACTIVE'}})
            grab('bmw-start',1)
            shift(manual,'_3')
            feed({'NAV':{'guidanceState':'INACTIVE'}})
            grab('bmw-end',9)
            feed({'CP':{'projectedGuidanceActive':True}})
            grab('cp-start',1)
            feed({'CP':{'projectedGuidanceActive':False}})
            grab('cp-end',9)
            grab('cp-repeat',9)
            post('drive',{'value':4},1.6)
            grab('comfort',9,0)
            option('cluster',False)
            grab('off',0,0)
            print('PASS independent MAP BENCH with HUD')
        finally:
            for k in ('clusterGearModeX','clusterGearNumberX','clusterDrivelogicY','clusterBottomBarY','clusterGearGroupX','clusterGearGroupY','clusterBottomBarX','clusterIcon','clusterAuto','clusterDetail','cluster','hud'):
                option(k, original.get(k,0 if k.endswith(('X','Y')) else k in ('clusterAuto','clusterIcon')))
    finally:
        if p.poll() is None:
            os.killpg(p.pid,signal.SIGTERM)
            log=p.communicate(timeout=4)[0]
            print('\n'.join(l[:165] for l in log.splitlines() if 'error' in l.lower() or 'typeerror' in l.lower() or 'failed' in l.lower() or 'uncaught' in l.lower())[:410],flush=True)
PY
