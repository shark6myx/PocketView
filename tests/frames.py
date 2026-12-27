"""Check a burst of local fixture frames for extraneous bright pixels during a rotation."""
import ctypes as ct,time,sys
import win32gui as win, win32ui as ui,win32api as api,win32con as con
from PIL import Image
import numpy as np
u=ct.windll.user32
u.SetProcessDPIAware()
found=[]
def fixture(h,_):
    if win.IsWindowVisible(h) and win.GetWindowText(h).startswith("PocketView-Phone-Fixture") and win.GetClassName(h)=="Chrome_WidgetWin_1":
        found.append(h)
win.EnumWindows(fixture,None)
assert len(found)==1
h=found[0]
l,t,r,b=win.GetWindowRect(h)
area=api.GetMonitorInfo(api.MonitorFromWindow(h,2))['Work']
side=round((910 if sys.argv[1]=="drag" else 680)*u.GetDpiForWindow(h)/96)
x=area[0] if l+r<area[0]+area[2] else area[2]-side
y=max(0,(t+b)//2-side//2+40)
# Put a solid, non-activating backdrop immediately underneath this test popup only.
wc=win.WNDCLASS()
wc.lpszClassName='PV-Test-Backdrop'
brush=win.CreateSolidBrush(api.RGB(23,32,55))
wc.hbrBackground=brush
wc.lpfnWndProc=win.DefWindowProc
wc.hInstance=api.GetModuleHandle(None)
win.RegisterClass(wc)
bg=win.CreateWindowEx(con.WS_EX_TOOLWINDOW|con.WS_EX_NOACTIVATE|con.WS_EX_TOPMOST,wc.lpszClassName,'',
                      con.WS_POPUP,x,y,side,side,0,0,wc.hInstance,None)
win.SetWindowPos(bg,h,x,y,side,side,con.SWP_NOACTIVATE|con.SWP_SHOWWINDOW)
win.UpdateWindow(bg)
bgdc=win.GetDC(bg)
win.FillRect(bgdc,(0,0,side,side),brush)
win.ReleaseDC(bg,bgdc)
time.sleep(.09)
for xx,yy in ((x+4,y+4),(x+4,y+side-5),(x+side-10,y+side-8)):
    top=win.GetAncestor(win.WindowFromPoint((xx,yy)),2)
    assert top in (bg,h), ('Fixture backdrop required',xx,yy,win.GetClassName(top),win.GetWindowRect(top))
dc=win.GetDC(0)
src=ui.CreateDCFromHandle(dc)
dest=src.CreateCompatibleDC()
bitmap=ui.CreateBitmap()
bitmap.CreateCompatibleBitmap(src,side,side)
dest.SelectObject(bitmap)
frames=[]
try:
    print('READY',flush=True)
    start=time.perf_counter()
    while time.perf_counter()-start<.7 and len(frames)<135:
        dest.BitBlt((0,0),(side,side),src,(x,y),con.SRCCOPY|0x40000000)
        frames.append((int((time.perf_counter()-start)*1000),bitmap.GetBitmapBits(True)))
        time.sleep(.002)
finally:
    win.DestroyWindow(bg)
    win.DeleteObject(bitmap.GetHandle())
    dest.DeleteDC()
    win.ReleaseDC(0,dc)
out=[]
for i,(ms,data) in enumerate(frames):
    a=np.frombuffer(data,dtype=np.uint8).reshape(side,side,4)
    # Both test backgrounds and the generated solid video have a low red channel.
    bad=(a[:,:,2]>180)
    # Corners of the controlled test fixture may show a mouse pointer, ignore tiny clusters.
    count=int(bad.sum())
    fg=(a[:,:,2]<17)
    ys,xs=np.where(fg)
    box=(int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())) if len(xs) else ()
    area=int(((a[:,:,1]>88)&fg).sum())
    coverage=area/max(1,int(fg.sum()))
    out.append((i,ms,count,box,area,round(coverage*100,2)))
print('Samples',len(frames),'frames with unexpected bright pixels',sum(r[2]>100 for r in out),'peak',max(r[2] for r in out))
print('Brightest',sorted(out,key=lambda row:-row[2])[:3])
print('Window motion',[(r[1],r[3]) for r in out[::max(1,len(out)//12)]])
print('Min visible video area',min(r[4] for r in out),'last frame',out[-1])
print('Lowest coverage',min(out,key=lambda r:r[5]),'below 90%',sum(r[5]<90 for r in out))
if '--preview' in sys.argv:
    picked=list(range(0,len(frames),max(1,len(frames)//15)))[:15]
    picked+= [min(out,key=lambda row:row[5])[0]]
    sheet=Image.new('RGB',(1160,1160),'#172037')
    for j,i in enumerate(picked):
        frame=Image.frombytes('RGB',(side,side),frames[i][1],'raw','BGRX')
        frame.thumbnail((288,288))
        sheet.paste(frame,(j%4*290,j//4*290))
    sheet.save('build/frames-'+sys.argv[1]+'.png')
if '--verify' in sys.argv:
    assert not any(r[2]>100 for r in out), 'Visible flash'
    assert len(set(r[3] for r in out))>5, 'Too few intermediate shapes'
    assert min(r[5] for r in out)>90, 'Background, black bars or missing video'
    assert min(r[4] for r in out)>.78*out[0][4], 'Partial frame'
