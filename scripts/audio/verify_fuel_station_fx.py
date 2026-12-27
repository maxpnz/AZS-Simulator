#!/usr/bin/env python3
"""Check all original FX decode, durations, headroom, DC and loop seam."""
import numpy as np
from pathlib import Path
import subprocess
import sys

pdir = Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).parent/'audio'
expected = {'road':(16,2),'vehicle':(2.5,2),'nozzle':(.34,1),'pump':(4,1),
            'finish':(.47,1),'tanker':(3.65,1),'unload':(5,2),'register':(.55,1)}
total=0
for name,(duration,channels) in expected.items():
    p=pdir/(name+'.ogg')
    n=int(subprocess.check_output(['ffprobe','-v','error','-select_streams','a:0',
              '-show_entries','stream=channels','-of','csv=p=0',str(p)]))
    b=subprocess.check_output(['ffmpeg','-v','error','-i',str(p),'-f','f32le','-'])
    x=np.frombuffer(b,dtype='<f4').reshape(-1,n)
    pk=np.max(np.abs(x))
    rms=np.sqrt(np.mean(x*x))
    dc=max(abs(x.mean(axis=0)))
    jump=np.max(abs(x[-1]-x[0]))
    diff=np.percentile(np.max(abs(np.diff(x,axis=0)),axis=1),99)
    print(f'{p.name:14} {len(x)/32000:7.3f}s {n}ch {p.stat().st_size:7d} B peak={20*np.log10(pk):5.1f} dBFS rms={20*np.log10(rms):5.1f} dBFS DC={dc:.2g} wrap={jump:.5f} p99Step={diff:.5f}')
    assert abs(len(x)/32000-duration)<.010 and channels==n,(name,len(x),n)
    assert pk<.95 and dc<.01 and rms>.01,(name,pk,dc,rms)
    if name in ('road','pump','unload'):
        assert jump<=diff, (name,jump,diff)
    else:
        assert max(abs(x[0]).max(),abs(x[-1]).max())<.005,name
    total+=p.stat().st_size
assert total<400_000,total
print(f'PASS: 8/8, {total} bytes')
