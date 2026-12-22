# 產生 assets/audio/sfx 的程序化音效。在專案根目錄執行：python tools/gen-sfx.py
# preview.wav 是試聽混音，輸出到 .cache/，不進版控。
import numpy as np, wave
from scipy.signal import butter,sosfilt
from pathlib import Path
S=44100
rng=np.random.default_rng(38)
root=Path('assets/audio/sfx')
root.mkdir(parents=True,exist_ok=True)
preview=Path('.cache/sfx-preview.wav')
preview.parent.mkdir(exist_ok=True)
def clock(d):return np.arange(round(S*d))/S
def noise(t,a,b):
 x=sosfilt(butter(3,[a,b],fs=S,btype='bandpass',output='sos'),rng.normal(size=len(t)))
 return x/x.std()
def sin(f,t):return np.sin(2*np.pi*f*t)
def fade(t,a=.01,b=.05):return np.minimum(1,t/a)*np.minimum(1,(t[-1]-t)/b)
sounds={}
def save(name,x,loop=False,path=None):
 if loop:
  n=4410
  f=np.linspace(0,1,n)
  x[-n:]=x[-n:]*(1-f)+x[:n]*f
  x=x[n:]
 x=x/np.max(abs(x))*.77
 sounds[name]=x
 with wave.open(str(path or root/(name+'.wav')),'wb') as w:
  w.setparams((1,2,S,0,'NONE','NONE'));w.writeframes((x*32767).astype('<i2').tobytes())
t=clock(4.1)
for name,f in [('engine_idle',41),('engine_running',87)]:
 p=np.cumsum(f*(1+.017*sin(4,t)+.013*sin(1,t)))/S
 x=sum(sin(k,p)*a for k,a in enumerate([0,.7,1,.38,.25,.22,.09,.07,.1,.05]))
 save(name,np.tanh(.75*x*(.85+.15*sin(.5,p)))+.14*noise(t,120,710)+.045*noise(t,900,2400),True)
save('wind_speed',noise(t,85,520)+.19*noise(t,610,3500),True)
save('slipstream',(.73+.22*sin(7,t))*(noise(t,150,460)+.3*noise(t,850,2500))+.45*sin(330,t)+.24*sin(495,t),True)
save('tire_skid',noise(t,980,3800)+1.3*np.sin(6600*t+3*sin(7,t)+1.5*sin(13,t))+.42*sin(1760,t),True)
t=clock(1.35)
save('overtake_whoosh',fade(t)*np.exp(-12*(t-.59)**2)*(noise(t,120,940)+.25*noise(t,1100,4800)+1.2*np.sin(2*np.pi*(342*t-85*t*t))))
save('turbo_boost',fade(t)*(.6*noise(t,350,4300)*np.exp(-4*abs(t-.45))+np.sin(2*np.pi*(200*t+560*t*t))*np.exp(-6*abs(t-.36))+1.4*sin(103,t)*np.exp(-6*abs(t-.52))))
for k,name in enumerate(['collision_light','collision_heavy']):
 save(name,fade(t,.002)*((noise(t,150,3300)+2*sin(147-k*63,t))*np.exp(-(27-16*k)*t)+noise(t,2200,7900)*np.exp(-65*t)+.52*sin(550,t)*np.exp(-21*t)))
for name,notes,d in [('countdown',[660],.2),('race_start',[1320],.52),('lap_complete',[660,988],.14),('final_lap',[660,880,1320],.16),('finish',[523,659,784,1047,1319,1568],.15),('ui_click',[932],.075)]:
 t=clock(d*len(notes)+d*.7)
 x=t*0
 for i,f in enumerate(notes):
  u=np.maximum(0,t-i*d)
  x+=(sin(f,u)+.24*sin(2*f,u)+.15*sin(.5*f,u))*np.minimum(1,u/.005)*np.exp(-3*u/d)
 save(name,x*fade(t,.002,.025))
mix=clock(14)*0
def add(name,start,vol,d=None):
 x=sounds[name]
 if d:x=np.resize(x,round(S*d))*fade(clock(d),.28,.42)
 i=round(S*start);mix[i:i+len(x)]+=vol*x
add('engine_idle',0,.33,3.5)
for i in range(3):add('countdown',.2+i,.28)
add('race_start',3.2,.32);add('engine_running',3.1,.35,9.2);add('wind_speed',3.8,.18,8.6)
add('slipstream',5,.28,2.7);add('turbo_boost',7,.44);add('overtake_whoosh',8,.65);add('tire_skid',9.7,.22,1.1);add('collision_light',10.6,.38);add('finish',12.1,.41)
sounds_only=dict(sounds)
save('preview',mix,path=preview)
for name in sounds_only:
 with wave.open(str(root/(name+'.wav'))) as w:assert w.getnframes()==len(sounds[name]) and w.getframerate()==S
print(len(sounds_only))
