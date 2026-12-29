# Builds the engine start sound from nothing (no recording): starter motor, the catch, a rev, then idle. python engine-sound.py out.wav
import sys,numpy as np,wave
sr=44100; D=6.4; n=int(sr*D); t=np.arange(n)/sr; rng=np.random.default_rng(7)
def bp(x,f,q):
    w=2*np.pi*f/sr; a=np.sin(w)/2/q; b0,b2=a,-a; a0,a1,a2=1+a,-2*np.cos(w),1-a; y=np.zeros_like(x); x1=x2=y1=y2=0.
    for i,v in enumerate(x): o=(b0*v+b2*x2-a1*y1-a2*y2)/a0; x2,x1=x1,v; y2,y1=y1,o; y[i]=o
    return y
def low(x,f):
    a=1-np.exp(-2*np.pi*f/sr); y=np.empty_like(x); s=0.
    for i,v in enumerate(x): s+=a*(v-s); y[i]=s
    return y
C=.92   # the moment it catches
rpm=np.interp(t,[0,.06,C-.02,C+.10,C+.34,C+.62,C+1.2,C+1.9,D],[0,205,230,900,2150,2020,1130,800,760])*(1+.008*np.interp(t,np.arange(0,D+.2,.09),rng.normal(size=len(np.arange(0,D+.2,.09)))))
ph=np.cumsum(rpm/60*2)/sr                      # four cylinders: two bangs a turn
k=np.floor(ph).astype(int); fr=ph-k; cyl=np.array([1,.86,.95,.80])[k%4]*(1+.10*rng.normal(size=k.max()+2))[k]
age=fr/np.maximum(rpm/30,.5); fire=np.clip((t-C)/.12,0,1)
bang=cyl*np.exp(-age/.0055)*np.sin(2*np.pi*62*age+.4)*fire; crack=cyl*np.exp(-age/.0022)*rng.normal(size=n)*fire
load=np.interp(rpm,[600,2200],[.55,1.])
ex=bang*1.6+crack*.34; body=ex*.55+bp(ex,78,2.2)*1.5+bp(ex,146,2.6)*1.0+bp(ex,292,2.2)*.95+bp(ex,520,2)*.75+bp(ex,860,1.8)*.55+bp(ex,1250,2)*.26; body=low(low(body,2400),3400)*load
# phone speakers play almost nothing under 300 Hz: push the engine hard and keep the growl that makes above it
nb=body/np.abs(body).max(); hard=np.tanh(nb*9)+.5*np.tanh(ex/np.abs(ex).max()*14); growl=hard-low(hard,260); growl=growl-low(growl,260); growl=low(low(growl,2300),3200); growl*=load*(.75+.25*np.clip((t-C)/.1,0,1))*fire
body=nb-low(nb,38); body=body/np.abs(body).max()*.62+growl/np.abs(growl).max()*.75
tick=bp(cyl*np.exp(-((fr+.5)%1/np.maximum(rpm/30,.5))/.0009)*rng.normal(size=n)*fire,2900,3)*.10
air=bp(rng.normal(size=n),900,.8)*.045*np.interp(rpm,[700,2200],[.25,1.])*fire
cr=np.interp(t,[0,.03,C,C+.09],[0,1,1,0]); wob=.62+.38*np.cos(2*np.pi*ph)                     # it slows a little at every compression
wh=np.cumsum(560*(.93+.07*wob))/sr; gr=1+.35*low(rng.normal(size=n),40)*12; star=cr*wob*gr*(.13*np.sign(np.sin(2*np.pi*wh))+.10*np.sin(2*np.pi*wh*1.006)+.16*np.sin(4*np.pi*wh+.5)+.10*np.sin(2*np.pi*wh*3.01)); star=low(star,2600)+bp(rng.normal(size=n)*cr*wob,1500,.9)*.62+bp(rng.normal(size=n)*cr*wob,640,1)*.55+cr*bp(np.maximum(0,np.cos(2*np.pi*ph))**6*rng.normal(size=n),190,1.4)*1.1
clack=np.exp(-t/.010)*rng.normal(size=n)*.4
x=body/np.abs(body).max()*.95+tick+air+star*.42+low(clack,3000); x=np.tanh(x*1.35)
d=[(.013,.22),(.029,.15),(.047,.10),(.083,.05)]; y=x.copy()
for s,g in d: m=int(s*sr); y[m:]+=low(x,1800)[:-m]*g
y*=np.interp(t,[0,.004,D-2.6,D],[0,1,1,0])**1.3; y=y/np.abs(y).max()*.86
w=wave.open(sys.argv[1],'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((y*32767).astype('<i2').tobytes()); w.close()
