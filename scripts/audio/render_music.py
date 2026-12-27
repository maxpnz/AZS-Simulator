#!/usr/bin/env python3
"""Original music loop for AZS Simulator: After Hours (0.9.3). No samples."""
from pathlib import Path
import math
import subprocess
import sys
import numpy as np

RATE=32000
BEAT=60/76
FRAMES=round(64*BEAT*RATE)
RNG=np.random.default_rng(6093)
MIX=np.zeros((FRAMES,2),dtype=np.float64)
TAU=math.tau

def place(at,x,pan=0.):
    idx=(round(at*BEAT*RATE)+np.arange(len(x)))%FRAMES
    l,r=np.cos((pan+1)*math.pi/4),np.sin((pan+1)*math.pi/4)
    np.add.at(MIX[:,0],idx,x*l)
    np.add.at(MIX[:,1],idx,x*r)

def note(midi,beats,kind):
    t=np.arange(round(beats*BEAT*RATE))/RATE
    f=440*2**((midi-69)/12)
    ph=TAU*f*t
    if kind=='keys':
        # Dampened electric reeds/tines, two very slightly detuned voices.
        x=(np.sin(ph+.16*np.exp(-4*t)*np.sin(2.003*ph))
            +.17*np.sin(ph*.998+.7)+.095*np.exp(-5*t)*np.sin(ph*3.007+.5)
            +.07*np.exp(-8*t)*np.sin(ph*5.003+.1))
        x*=(1-np.exp(-160*t))*np.exp(-.93*t)
    elif kind=='lead':
        x=(np.sin(ph)+.25*np.sin(2*ph+.2)*np.exp(-2*t)+.06*np.sin(3*ph)*np.exp(-7*t))
        x*=(1-np.exp(-85*t))*np.exp(-1.85*t)
    else:
        x=(np.sin(ph)+.23*np.sin(2*ph)*np.exp(-1.3*t)+.09*np.sin(3*ph)*np.exp(-3.2*t))
        x*=(1-np.exp(-84*t))*np.exp(-1.6*t)
    fade=max(1,min(len(x)//3,round(RATE*(.17 if kind=='keys' else .085))))
    x[-fade:]*=np.linspace(1.,0.,fade)
    return x

def pulse(kind):
    t=np.arange(round(RATE*(.31 if kind=='brush' else .2)))/RATE
    n=RNG.normal(0.,1.,len(t))
    hp=np.r_[0.,np.diff(n)]
    if kind=='brush':
        env=(1-np.exp(-40*t))*np.exp(-13*t)
        smooth=np.convolve(hp,np.ones(4)/4,mode='same')
        x=smooth*env
    elif kind=='hat':
        x=.32*hp*np.exp(-46*t)*(1-np.exp(-240*t))
    else:
        x=np.sin(TAU*(45*t+28*(1-np.exp(-25*t))/25))*np.exp(-22*t)*(1-np.exp(-300*t))
    x[-200:]*=np.linspace(1,0,200)
    return x

# Written for the game: an understated 16-bar night-shift vignette.
# Chords intentionally leave room for the foreground pump and truck cues.
chords=[
 [53,57,60,64,69],[55,58,62,65,69],[52,55,59,62,67],[50,53,57,60,64],
 [51,55,58,62,65],[53,57,60,64,67],[55,58,62,65,72],[57,60,64,67,71],
 [50,53,57,60,65],[48,52,55,59,62],[46,50,53,57,60],[55,59,62,65,69],
 [53,57,60,64,69],[52,56,59,62,65],[50,53,57,60,64],[48,52,55,58,62]]
roots=[41,43,40,38,39,41,43,45,38,36,34,43,41,40,38,36]
melodies={
 0:[(.69,72,1.14),(2.64,74,.68),(3.25,69,.65)],
 2:[(.42,67,.95),(1.72,71,.52),(2.36,74,1.10)],
 3:[(1.34,72,.72),(2.54,69,.91)],
 5:[(.52,65,.56),(1.64,69,.59),(2.49,76,1.26)],
 7:[(.80,74,.72),(2.04,71,1.15)],
 8:[(.54,77,.61),(1.66,74,.70),(3.16,72,.72)],
 10:[(.74,69,.68),(2.92,67,.89)],
 11:[(.65,71,.67),(2.23,74,.68),(3.35,77,.59)],
 12:[(.29,76,.93),(2.55,72,.86)],
 14:[(.59,69,.68),(1.89,65,.67),(3.10,64,.55)],
 15:[(1.16,67,.76),(2.78,72,.97)]}
for bar,voicing in enumerate(chords):
    start=4*bar
    for hit,amp,length in [(0.01,.054,3.8),(2.47 if bar%2==0 else 2.71,.031,2.1)]:
        for i,midi in enumerate(voicing):
            val=np.clip(.71+.23*RNG.random(),0.,1.)
            place(start+hit+i*.035,note(midi,length,'keys')*amp*val,(-.35+i*.15))
    for hit,midi,length,amp in [(0,roots[bar],1.46,.14),(1.69,roots[bar]+7,.63,.079),
                                (2.54,roots[bar]+12,.92,.097),(3.61,roots[(bar+1)%16]+(1 if bar%2 else -1),.31,.047)]:
        place(start+hit,note(midi,length,'bass')*amp)
    for hit,midi,length in melodies.get(bar,[]):
        place(start+hit,note(midi,length,'lead')*(.060+.018*RNG.random()),.23)
    for hit in [0.,2.56]:
        place(start+hit,pulse('kick')*(.062 if hit==0 else .035),-.06)
    for hit in [1.01,3.02]:
        place(start+hit,pulse('brush')*.057,-.12)
    for hit in [0.54,1.55,2.54,3.55]:
        place(start+hit,pulse('hat')*(.024+.012*RNG.random()),.34)

# Echo taps wrap with the music; the loop does not drop the tail at its seam.
dry=MIX.copy()
for delay, gain in [(.120,.074),(.191,.054),(.279,.034),(.418,.016)]:
    MIX+=np.roll(dry[:,::-1],round(RATE*delay),axis=0)*gain
MIX-=MIX.mean(axis=0)
MIX*=10**(-5/20)/max(np.abs(MIX).max(),1e-8)
output=Path(sys.argv[1] if len(sys.argv)>1 else 'public/audio/music.ogg')
output.parent.mkdir(parents=True,exist_ok=True)
subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','f32le','-ar',str(RATE),'-ac','2',
   '-i','pipe:0','-c:a','libvorbis','-q:a','3','-metadata','title=After Hours',
   '-metadata','comment=Original score for AZS Simulator; no third-party recordings or samples',str(output)],
   input=MIX.astype('<f4').tobytes(),check=True)
print(f'{output} — {FRAMES/RATE:.3f} s, peak {20*np.log10(abs(MIX).max()):.1f} dBFS, RMS {20*np.log10(np.sqrt(np.mean(MIX**2))):.1f} dBFS')
