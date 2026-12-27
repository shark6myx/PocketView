"""Native UI checks confined to the isolated test fixture and the built PocketView host."""
import os, sys, ctypes as ct, time, json
from ctypes import wintypes as wt
import win32gui as win, win32con as con, win32api as api, win32process as proc
from PIL import ImageGrab
u=ct.windll.user32
u.SetProcessDPIAware()
arg=sys.argv[1]
def fixture(h,_):
    if win.IsWindowVisible(h) and win.GetWindowText(h).startswith("PocketView-Phone-Fixture") and win.GetClassName(h)=="Chrome_WidgetWin_1":
        found.append(h)
def check_ball(h):
    _,pid=proc.GetWindowThreadProcessId(h)
    handle=api.OpenProcess(0x1000,False,pid)
    buf=ct.create_unicode_buffer(4096)
    n=ct.c_ulong(len(buf))
    return ct.windll.kernel32.QueryFullProcessImageNameW(ct.c_void_p(int(handle)),0,buf,ct.byref(n)) and os.path.samefile('dist/PocketView-0.4.1.exe',buf.value)
def child(h,_):
    if win.IsWindowVisible(h) and win.GetClassName(h)=="Chrome_RenderWidgetHostHWND":
        children.append(win.GetWindowRect(h))
found=[]
win.EnumWindows(fixture,None)
balls=[]
def test_ball(h,_):
    if win.IsWindowVisible(h) and win.GetWindowText(h)=="随看 · 暂停悬浮球" and check_ball(h):
        balls.append(h)
win.EnumWindows(test_ball,None)
ball=balls[0] if len(balls)==1 else 0
def inspect():
    outer=win.GetWindowRect(h)
    r=wt.RECT()
    shape=u.GetWindowRgnBox(h,ct.byref(r))
    clip=[outer[0]+r.left,outer[1]+r.top,outer[0]+r.right,outer[1]+r.bottom]
    children.clear()
    win.EnumChildWindows(h,child,None)
    area=api.GetMonitorInfo(api.MonitorFromWindow(h,2))['Work']
    return dict(shape=shape,outer=outer,clip=clip,view=children[0] if children else None,area=area,ball=win.GetWindowRect(ball) if ball and win.IsWindowVisible(ball) else None,iconic=bool(win.IsIconic(h)))
children=[]
def belongs(x,y,target):
    return win.GetAncestor(win.WindowFromPoint((x,y)),2)==target
def drag(target,point,delta):
    pos=api.GetCursorPos()
    x,y=point
    if not belongs(x,y,target):
        top=win.WindowFromPoint((x,y))
        raise AssertionError(('obscured',point,win.GetClassName(top),win.GetWindowRect(top),win.GetWindowRect(target),win.GetWindowLong(target,-20)))
    assert not (api.GetAsyncKeyState(con.VK_LBUTTON)&0x8000)
    api.SetCursorPos((x,y))
    time.sleep(.08)
    assert belongs(x,y,target)
    api.mouse_event(con.MOUSEEVENTF_LEFTDOWN,0,0)
    try:
        time.sleep(.095)
        for i in range(1,13) if delta!=(0,0) else ():
            api.SetCursorPos((int(x+delta[0]*i/12),int(y+delta[1]*i/12)))
            time.sleep(.023)
    finally:
        api.mouse_event(con.MOUSEEVENTF_LEFTUP,0,0)
        time.sleep(.25)
        api.SetCursorPos(pos)
if arg=='clickLiveBall':
    assert ball and (win.GetWindowLong(ball,-20)&8)
    l,t,r,b=win.GetWindowRect(ball)
    drag(ball,((l+r)//2,(t+b)//2),(0,0))
    print("Clicked test host ball")
    sys.exit(0)
assert len(found)==1,found
h=found[0]
before=inspect()
if arg=='pixels':
    l,t,r,b=before['clip']
    assert before['shape']==3 and not before['iconic']
    assert all(belongs(x,y,h) for x,y in [((l+r)//2,t+18),((l+r)//2,b-18),(l+18,(t+b)//2),(r-18,(t+b)//2)])
    # Save only the composited local fixture, including its physical crop. A solid
    # backdrop keeps other applications out of the rounded corners of the sample.
    shot=sys.argv[2] if len(sys.argv)>2 else None
    bg=None
    try:
        if shot:
            assert shot in ('portrait041','clean041','landscape041','comments041')
            wc=win.WNDCLASS()
            wc.lpszClassName='PV-Sample-Backdrop'
            wc.hbrBackground=win.CreateSolidBrush(api.RGB(239,243,247))
            wc.lpfnWndProc=win.DefWindowProc
            wc.hInstance=api.GetModuleHandle(None)
            win.RegisterClass(wc)
            bg=win.CreateWindowEx(con.WS_EX_TOOLWINDOW|con.WS_EX_NOACTIVATE|con.WS_EX_TOPMOST,
                wc.lpszClassName,'',con.WS_POPUP,l,t,r-l,b-t,0,0,wc.hInstance,None)
            win.SetWindowPos(bg,h,l,t,r-l,b-t,con.SWP_NOACTIVATE|con.SWP_SHOWWINDOW)
            win.UpdateWindow(bg)
            time.sleep(.08)
            assert all(belongs(x,y,bg) for x,y in [(l,t),(r-1,t),(l,b-1),(r-1,b-1)])
        image=ImageGrab.grab(bbox=(l,t,r,b),all_screens=True,include_layered_windows=True)
        if shot:
            image.save('build/'+shot+'.png')
    finally:
        if bg: win.DestroyWindow(bg)
    w,hgt=image.size
    borders=[[image.getpixel((x,y)) for x in range(50,w-50)] for y in (0,hgt-1)]
    borders+=[[image.getpixel((x,y)) for y in range(50,hgt-50)] for x in (0,w-1)]
    before['maxRGB']=[max(max(px[:3]) for px in line) for line in borders]
    # Check the whole straight section, rather than sampling one column at the centre.
    pixels=image.load()
    def thickness(n,point):
        widths=[next((i for i in range(16) if pixels[point(t,i)]!=(8,11,16)),16) for t in range(50,n-50)]
        return [min(widths),max(widths)]
    before['rim']=[thickness(w,lambda t,i:(t,i)),thickness(w,lambda t,i:(t,hgt-i-1)),
                   thickness(hgt,lambda t,i:(i,t)),thickness(hgt,lambda t,i:(w-i-1,t))]
    print(json.dumps(before))
    sys.exit(0)
if arg.startswith('move') or arg=='resize':
    l,t,r,b=before['clip']
    x1,y1,x2,y2=before['area']
    if arg=='resize':
        drag(h,(r-4,(t+b)//2),(88,0))
    else:
        offset={'moveLT':(x1+12-l,y1+17-t),'moveRB':(x2-14-r,y2-16-b),'moveMid':(x1+280-l,y1+260-t)}
        drag(h,((r+l)//2,(t+b)//2),offset[arg])
elif arg in ['dragball','clickball']:
    l,t,r,b=before['ball']
    center=((l+r)//2,(t+b)//2)
    if arg=='dragball': drag(ball,center,(before['area'][0]+19-l,132))
    else: drag(ball,center,(0,0))
elif arg in ['photo','photoBall']:
    if arg=='photo':
        box=before['outer']
        assert not before['iconic']
    else:
        box=before['ball']
    ImageGrab.grab(bbox=box,all_screens=True,include_layered_windows=True).save('build/'+arg+'.png')
time.sleep(.16)
print(json.dumps(inspect()))
