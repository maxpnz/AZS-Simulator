#!/usr/bin/env python3
"""Render eight original AZS effects. No input audio or music; needs NumPy, SciPy, ffmpeg."""
import argparse, subprocess, tempfile
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 32000
PI = np.pi
RNG = np.random.default_rng(79521)

def time(s):
    return np.arange(round(SR*s))/SR

def rms(x):
    return np.sqrt(np.mean(np.square(x)))

def nrm(x):
    return x / max(rms(x), 1e-10)

def noise(n, lo, hi, *, loop=False):
    """Band-limited noise. Complex FFT coefficients create exactly periodic loops."""
    if loop:
        f = np.fft.rfftfreq(n, 1/SR)
        z = RNG.normal(size=len(f))+1j*RNG.normal(size=len(f))
        fl = np.maximum(1, f)
        shape = (1 + (lo/fl)**8)**-.5 * (1 + (fl/hi)**8)**-.5
        z *= shape
        z[0] = 0
        return nrm(np.fft.irfft(z, n=n))
    sos=signal.butter(2,[lo,hi],btype='bandpass',fs=SR,output='sos')
    return nrm(signal.sosfilt(sos,RNG.normal(size=n)))

def sine(f, t, phase=0):
    return np.sin(2*PI*f*t+phase)

def edge(t, attack=.018, decay=.085):
    return np.minimum(np.clip(t/attack,0,1),np.clip((len(t)/SR-t)/decay,0,1))**1.5

def ring(t, at, freqs, decay, level=1):
    e=np.maximum(0,t-at)
    strike=np.minimum(1,e/.0012)*np.exp(-e/decay)
    return level*strike*sum(sine(f,e,RNG.uniform(0,2*PI))/(1+0.67*i)
                            for i,f in enumerate(freqs))

def impact(t, at, lo, hi, decay, level=1):
    p=np.maximum(0,t-at)
    return level*noise(len(t),lo,hi)*np.minimum(1,p/.0015)*np.exp(-p/decay)

def stereo(x, pan):
    return np.stack((x*np.sqrt((1-pan)/2), x*np.sqrt((1+pan)/2)),axis=1)

def pass_car(t, center, speed, distance, engine, heavy=False):
    # Source moves along a line. Relative radial velocity bends tire/engine pitch.
    travel=speed*(t-center)
    r=np.sqrt(distance**2+travel**2)
    doppler=343/(343+speed*travel/r)
    ph=np.cumsum(engine*doppler)/SR
    # Combustion orders with slightly rough idle and fluctuating tire tread.
    tones=sum(sine(h,ph,phase)/h**.93 for h,phase in
              zip(range(1,10),[0,1.2,.9,2,5,4,0.2,0.4,1.8]))
    tones*=1+.17*sine(.5,ph)+.055*sine(1.7,t)
    tread=.66*noise(len(t),270,1870)+.20*noise(len(t),1760,5200)
    rumble=noise(len(t),45 if heavy else 65,270)
    gain=(distance/r)**1.37
    snd=(tones*(.76 if heavy else .45)+tread*(.40 if heavy else .68)+rumble*.24)*gain
    return stereo(snd, np.clip(travel/(r+3),-.68,.68))

def road():
    t=time(16)
    n=len(t)
    common=.70*noise(n,55,550,loop=True)+.26*noise(n,220,1600,loop=True)
    quiet=common*(1+.11*sine(.125,t)+.07*sine(.1875,t,2))
    arr=np.stack([quiet+.10*noise(n,300,1400,loop=True) for _ in range(2)],axis=1)
    for center,spd,dist,f,level in [(3.2,19,21,59,.36),(7.7,-23,18,75,.38),(12.3,18,24,46,.42)]:
        smooth=np.maximum(0,np.cos(np.clip((t-center)/3.2,-1,1)*PI/2))**2
        arr+=pass_car(t,center,spd,dist,f)*smooth[:,None]*level
    return arr

def vehicle():
    t=time(2.50)
    return pass_car(t,1.10,12,5.8,66)*edge(t,.23,.47)[:,None]

def nozzle():
    t=time(.34)
    # A handle moves in a hard plastic holster, then the metal latch seats.
    x=impact(t,.014,360,3600,.021,.40)
    x+=ring(t,.021,[584,1031,1932,3277],.030,.44)
    x+=impact(t,.075,410,5100,.010,.46)
    x+=impact(t,.120,170,2100,.013,.76)
    x+=ring(t,.123,[293,904,1467,2851,4420],.028,.60)
    x+=ring(t,.151,[977,3296],.016,.14)
    return x*edge(t,.008,.035)

def pump():
    t=time(4)
    n=len(t)
    # A rotary pump's low fundamental, bearing growl and fuel-through-line rush.
    f=sum(w*sine(h,t,p) for h,w,p in [(48,.24,0),(96,.15,.3),(144,.09,1.2),(240,.05,.4),(312,.028,1.5)])
    f*=1+.09*sine(12.5,t)+.045*sine(.75,t)
    l=noise(n,95,540,loop=True)*.23
    fluid=noise(n,350,2400,loop=True)*(.35+.07*sine(1.25,t,.8)+.02*sine(6.5,t))
    return f+l+fluid

def finish():
    t=time(.47)
    # Short rounded machine transducer, followed by relay release rather than a jingle.
    p=np.maximum(0,t-.021)
    envelope=np.clip(p/.006,0,1)*np.clip((.145-p)/.027,0,1)
    beep=(sine(1500,t)+.16*sine(3000,t,.4)+.04*sine(4500,t,2))*.61*envelope
    x=beep+impact(t,.192,230,2600,.014,.48)+ring(t,.194,[518,1277,2131],.022,.19)
    return x*edge(t,.004,.040)

def tanker():
    t=time(3.65)
    # Engine slows toward idle; wheel texture and a brief compressed-air brake hiss.
    freq=27+26/(1+np.exp((t-1.6)*3.1))+.7*sine(1.1,t)
    ph=np.cumsum(freq)/SR
    exhaust=sum(w*sine(h,ph,p) for h,w,p in [(1,.54,0),(2,.28,.8),(3,.23,1.2),
       (4,.21,1.6),(5,.12,2.1),(6,.10,2.3),(9,.054,3.8),(11,.034,1.1)])
    flutter=1+.20*sine(.5,ph)+.10*sine(2.1,t,1.4)
    gravel=noise(len(t),160,1460)*(.23+.10*sine(.45,t))
    low=noise(len(t),39,155)*.22
    approach=.28+.73/(1+np.exp(-(t-1.0)*3))
    hiss=impact(t,2.29,460,4700,.16,.51)
    body=ring(t,2.39,[212,416,701,1883],.066,.18)
    return (approach*(.79*exhaust*flutter+gravel+low)+hiss+body)*edge(t,.29,.45)

def unload():
    t=time(5)
    n=len(t)
    liquid=noise(n,125,1550,loop=True)*(.42+.10*sine(1.6,t,1.3)+.04*sine(4.4,t))
    body=noise(n,53,470,loop=True)*.23
    motor=sum(w*sine(h,t,p) for h,w,p in [(37.2,.28,0),(74.4,.16,.7),(111.6,.074,1.2),(186,.048,2)])
    x=(liquid+body+motor)*(1+.045*sine(.8,t))
    return np.stack((x+.10*noise(n,380,1600,loop=True),x+.10*noise(n,380,1600,loop=True)),axis=1)

def register():
    t=time(.55)
    x=impact(t,.028,540,4300,.017,.24)+ring(t,.029,[603,1190,2190],.026,.22)
    p=np.maximum(0,t-.129)
    e=np.clip(p/.006,0,1)*np.clip((.078-p)/.019,0,1)
    x+=.46*(sine(2250,p)+.11*sine(4500,p))*e
    x+=impact(t,.246,550,3700,.032,.21)+ring(t,.252,[292,454,1197],.032,.38)
    return x*edge(t,.005,.024)

def render(out):
    design={'road':(road,.27), 'vehicle':(vehicle,.52), 'nozzle':(nozzle,.63),
            'pump':(pump,.39), 'finish':(finish,.49), 'tanker':(tanker,.61),
            'unload':(unload,.47), 'register':(register,.49)}
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        path=Path(d)/'pcm.wav'
        for name,(make,peak) in design.items():
            audio=make()
            # Preserve natural transient tails; looping sources already have no DC.
            if name in ('road','pump','unload'):
                # A sub-10 ms periodic bridge prevents the encoder's end taps
                # from turning an ordinary noise step into a click at the seam.
                audio=audio-audio.mean(axis=0)
                count=192
                weight=(1-np.cos(np.linspace(0,PI,count)))/2
                weight[:32]=0
                if audio.ndim==2:
                    weight=weight[:,None]
                audio[:count]*=weight
                audio[-count:]*=weight[::-1]
            audio=audio*peak/np.max(np.abs(audio))
            wavfile.write(path,SR,np.round(audio*32767).astype('<i2'))
            subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(path),
                         '-codec:a','libvorbis','-q:a','4' if audio.ndim==2 else '3',
                         '-map_metadata','-1',str(out/(name+'.ogg'))],check=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('out',nargs='?',type=Path,default=Path(__file__).parent/'audio')
    render(parser.parse_args().out)
