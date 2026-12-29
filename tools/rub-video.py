# Makes the "rub to see the edit" clip: raw phone footage on the left, the finished edit on the right, lined up frame by frame.
# python rub-video.py finished.mp4 raw.mov start seconds offset work-folder out-base
import sys,subprocess as sp,numpy as np,cv2; from concurrent.futures import ThreadPoolExecutor
fin,raw,t0,sec,off,wd,out=sys.argv[1:]; t0,sec,off=map(float,(t0,sec,off)); W,H,FPS=576,1024,30; n=int(sec*FPS)
def read(f,ss,vf,w=W,h=H):
    p=sp.run(['ffmpeg','-v','error','-ss',str(ss),'-i',f,'-frames:v',str(n),'-vf',f'fps={FPS},{vf}','-f','rawvideo','-pix_fmt','bgr24','-'],capture_output=True); a=np.frombuffer(p.stdout,np.uint8); assert a.size,(p.stderr[-400:]); return a.reshape(-1,h,w,3)
HDR=f'scale={W}:{H}:flags=area,zscale=tin=arib-std-b67:pin=bt2020:min=bt2020nc:rin=tv:t=linear:npl=260,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:param=.35:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p'
with ThreadPoolExecutor(2) as ex: a=ex.submit(read,fin,t0,f'scale={W}:{H}:flags=lanczos'); b=ex.submit(read,raw,t0+off,HDR); F,Q=a.result(),b.result()
n=min(len(F),len(Q)); S=cv2.SIFT_create(2500); cl=cv2.createCLAHE(3,(8,8)); mf=np.zeros((H,W),np.uint8); mf[int(H*.40):]=255; mr=np.zeros((H,W),np.uint8); mr[int(H*.36):]=255
def fit(i):
    g=[cl.apply(cv2.cvtColor(x,cv2.COLOR_BGR2GRAY)) for x in(Q[i],F[i])]; (k0,d0),(k1,d1)=S.detectAndCompute(g[0],mr),S.detectAndCompute(g[1],mf)
    m=[x for x,y in cv2.BFMatcher().knnMatch(d0,d1,k=2) if x.distance<.75*y.distance]; A,ok=cv2.estimateAffinePartial2D(np.float32([k0[x.queryIdx].pt for x in m]),np.float32([k1[x.trainIdx].pt for x in m]),method=cv2.RANSAC,ransacReprojThreshold=2.5)
    return [A[0,0],A[1,0],A[0,2],A[1,2],int(ok.sum()),len(m)]
with ThreadPoolExecutor(8) as ex: P=np.array(list(ex.map(fit,range(n))))
print('inliers min/median',P[:,4].min(),np.median(P[:,4])); T=P[:,:4].copy()
for c in range(4):
    x=np.pad(T[:,c],4,'edge'); med=np.array([np.median(x[i:i+9]) for i in range(n)]); x=np.pad(np.where(abs(T[:,c]-med)>(.01 if c<2 else 3),med,T[:,c]),3,'edge'); k=np.array([1,4,8,10,8,4,1.]); T[:,c]=np.convolve(x,k/k.sum(),'valid')
print('scale',T[:,0].min().round(3),T[:,0].max().round(3),'shift',T[0,2:].round(1),T[-1,2:].round(1),'jitter px',np.abs(np.diff(T[:,2:],axis=0)).max(0).round(2))
p=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W*2}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libx264','-preset','slow','-crf','26','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-g','30','-movflags','+faststart','-map_metadata','-1',out+'.mp4'],stdin=sp.PIPE)
for i in range(n):
    s,r,x,y=T[i]; w=cv2.warpAffine(Q[i],np.float32([[s,-r,x],[r,s,y]]),(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE); fr=np.hstack([w,F[i]]); p.stdin.write(fr.tobytes())
    if i in(0,n//2,n-1): cv2.imwrite(f'{wd}/f{i}.png',fr)
    if i==n*2//3: cv2.imwrite(f'{wd}/still.png',F[i]); cv2.imwrite(f'{wd}/stillraw.png',w)
p.stdin.close(); p.wait()
