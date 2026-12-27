"""Integration test for the isolated fixture only."""
import sys, ctypes as ct, time
import win32gui, win32api, win32con, win32process

if sys.argv[1] in ('enter','keys'):
    hwnd=win32gui.GetForegroundWindow()
    if 'PocketView-Shortcut-Fixture' not in win32gui.GetWindowText(hwnd) or not win32gui.GetClassName(hwnd).startswith('Chrome_WidgetWin_'):
        raise SystemExit('Test window is not focused')
    print('Using the Edge command shortcut in the test window')
    keys=[win32con.VK_MENU,win32con.VK_SHIFT,ord('V')] if sys.argv[1]=='enter' else [win32con.VK_CONTROL,win32con.VK_MENU,ord('H')]
    if any(win32api.GetAsyncKeyState(k)&0x8000 for k in keys):
        raise SystemExit('Keyboard already in use')
    try:
        for k in keys:
            win32api.keybd_event(k,0,0,0)
    finally:
        for k in keys[::-1]:
            win32api.keybd_event(k,0,win32con.KEYEVENTF_KEYUP,0)
else:
    # Deliver WM_HOTKEY only to our own test host without affecting any other application.
    handle=win32gui.FindWindowEx(-3,0,None,'PocketView bridge')
    if not handle:
        raise SystemExit('No PocketView bridge')
    _,pid=win32process.GetWindowThreadProcessId(handle)
    process=win32api.OpenProcess(0x1000,False,pid)
    import os
    buf=ct.create_unicode_buffer(4096)
    size=ct.c_ulong(len(buf))
    ok=ct.windll.kernel32.QueryFullProcessImageNameW(ct.c_void_p(int(process)),0,buf,ct.byref(size))
    if not ok or not os.path.samefile(buf.value,'dist/PocketView-0.4.2.exe'):
        raise SystemExit('Not the test executable')
    win32gui.PostMessage(handle,0x312,1,3 | ord('H')<<16)
    print('Sent WM_HOTKEY to PocketView')
