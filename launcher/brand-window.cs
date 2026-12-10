using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

// Renames the Stremio window to DZMZ STREAMZ and gives it the DZMZ icon,
// including the taskbar button. Icon handles must stay alive, so the
// launcher keeps running (hidden) while the window is open.
public static class DzmzWindow
{
    delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SetWindowText(IntPtr hwnd, string text);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadImage(IntPtr hinst, string name, uint type, int cx, int cy, uint load);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int command);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hwnd);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("gdi32.dll")] static extern IntPtr CreateSolidBrush(uint color);
    [DllImport("user32.dll", EntryPoint = "SetClassLongPtrW")] static extern IntPtr SetClassLongPtr64(IntPtr hwnd, int index, IntPtr value);
    [DllImport("user32.dll", EntryPoint = "SetClassLongW")] static extern uint SetClassLong32(IntPtr hwnd, int index, uint value);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongW")] static extern int SetWindowLong(IntPtr hwnd, int index, int value);
    [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint key, byte alpha, uint flags);
    [DllImport("user32.dll")] static extern bool InvalidateRect(IntPtr hwnd, IntPtr rect, bool erase);
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore store);

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
        [PreserveSig] int SetValue(ref PropertyKey key, ref PropVariant value);
        [PreserveSig] int Commit();
    }

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    struct PropertyKey
    {
        public Guid FormatId;
        public uint PropertyId;
        public PropertyKey(Guid id, uint pid) { FormatId = id; PropertyId = pid; }
    }

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    struct PropVariant
    {
        [FieldOffset(0)] public ushort Type;
        [FieldOffset(8)] public IntPtr Pointer;
    }

    const uint WM_SETICON = 0x0080;
    const uint IMAGE_ICON = 1;
    const uint LR_LOADFROMFILE = 0x10;
    const uint GW_OWNER = 4;
    static readonly Guid AppUserModelKeys = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");

    static IntPtr bigIcon = IntPtr.Zero;
    static IntPtr smallIcon = IntPtr.Zero;
    static readonly HashSet<IntPtr> done = new HashSet<IntPtr>();

    static void SetString(IPropertyStore store, uint pid, string value)
    {
        PropertyKey key = new PropertyKey(AppUserModelKeys, pid);
        PropVariant variant = new PropVariant();
        variant.Type = 31; // VT_LPWSTR
        variant.Pointer = Marshal.StringToCoTaskMemUni(value);
        try { store.SetValue(ref key, ref variant); }
        finally { Marshal.FreeCoTaskMem(variant.Pointer); }
    }

    // Returns how many windows were updated.
    const string originalTitle = "Stremio";

    // Finds the main window (renamed or not, hidden or not).
    static List<IntPtr> MainWindows(int[] processIds, string title)
    {
        HashSet<uint> pids = new HashSet<uint>();
        foreach (int id in processIds) pids.Add((uint)id);
        List<IntPtr> found = new List<IntPtr>();
        EnumWindows(delegate (IntPtr hwnd, IntPtr lParam)
        {
            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);
            if (!pids.Contains(pid) || GetWindow(hwnd, GW_OWNER) != IntPtr.Zero) return true;
            StringBuilder current = new StringBuilder(256);
            GetWindowText(hwnd, current, current.Capacity);
            string text = current.ToString();
            if (text == title || text == originalTitle) found.Add(hwnd);
            return true;
        }, IntPtr.Zero);
        return found;
    }

    // True once the main window is on screen.
    public static bool IsShown(int[] processIds, string title)
    {
        foreach (IntPtr hwnd in MainWindows(processIds, title))
        {
            if (IsWindowVisible(hwnd)) return true;
        }
        return false;
    }

    // Puts the main window on screen and in front.
    [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);

    // Where the window will appear, as "x,y,width,height" (the loading screen covers exactly
    // that spot while the window opens underneath it). Null if there is no window yet.
    public static string CoverRect(int[] processIds, string title)
    {
        foreach (IntPtr hwnd in MainWindows(processIds, title))
        {
            RECT r;
            if (IsZoomed(hwnd))
            {
                MONITORINFO info = new MONITORINFO();
                info.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
                if (!GetMonitorInfo(MonitorFromWindow(hwnd, 2), ref info)) continue; // MONITOR_DEFAULTTONEAREST
                r = info.rcWork;
            }
            else if (!GetWindowRect(hwnd, out r)) continue;
            if (r.Right - r.Left < 100 || r.Bottom - r.Top < 100) continue;
            return r.Left + "," + r.Top + "," + (r.Right - r.Left) + "," + (r.Bottom - r.Top);
        }
        return null;
    }

    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc callback, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr hwnd);

    static string ClassOf(IntPtr hwnd)
    {
        StringBuilder name = new StringBuilder(128);
        GetClassName(hwnd, name, name.Capacity);
        return name.ToString();
    }

    // Stremio's own splash screen is a picture control ("Static") on its window: hide it, so
    // its logo is never seen (our DZMZ box sits on the window instead). Returns how many.
    // Only once the page's own drawing area (Chrome_WidgetWin, dark) exists: before that the
    // window under Stremio's logo is still white. Returns -1 while it is not there yet.
    public static int HideSplash(int[] processIds, string title)
    {
        int hidden = 0;
        foreach (IntPtr main in MainWindows(processIds, title))
        {
            bool pageThere = false;
            EnumChildWindows(main, delegate (IntPtr child, IntPtr lParam)
            {
                if (IsWindowVisible(child) && ClassOf(child).StartsWith("Chrome_WidgetWin", StringComparison.OrdinalIgnoreCase)) pageThere = true;
                return true;
            }, IntPtr.Zero);
            if (!pageThere) return -1;
            IntPtr parent = main;
            EnumChildWindows(main, delegate (IntPtr child, IntPtr lParam)
            {
                if (GetParent(child) == parent && IsWindowVisible(child) && ClassOf(child).Equals("Static", StringComparison.OrdinalIgnoreCase))
                {
                    ShowWindow(child, 0); // SW_HIDE
                    hidden++;
                }
                return true;
            }, IntPtr.Zero);
        }
        return hidden;
    }

    // Invisible ("cloaked") or visible again. While cloaked the window is on screen as far as
    // Stremio and the page know (so it loads and draws), Windows just doesn't show it.
    // Returns how many windows it set.
    public static int Cloak(int[] processIds, string title, bool hide)
    {
        int count = 0;
        foreach (IntPtr hwnd in MainWindows(processIds, title))
        {
            int on = 1, value = hide ? 1 : 0;
            DwmSetWindowAttribute(hwnd, 3, ref on, 4);     // DWMWA_TRANSITIONS_FORCEDISABLED: no fade animation
            DwmSetWindowAttribute(hwnd, 13, ref value, 4); // DWMWA_CLOAK
            if (!hide)
            {
                BringWindowToTop(hwnd);
                SetForegroundWindow(hwnd);
            }
            count++;
        }
        return count;
    }

    // Out of sight while it loads: the window sits off the screen (Windows lets one program move
    // another's window, unlike hiding/cloaking it), then comes back to where it belongs.
    static Dictionary<IntPtr, RECT> homes = new Dictionary<IntPtr, RECT>();
    const int Away = -32000;

    // 1 = off screen now, 0 = could not, -2 = maximized (left alone)
    static int MoveAwayOne(IntPtr hwnd)
    {
        lock (homes)
        {
            if (IsZoomed(hwnd)) return -2;
            RECT r;
            if (!GetWindowRect(hwnd, out r)) return 0;
            if (r.Left <= Away + 100) return 1;
            homes[hwnd] = r;   // where Stremio put it: it goes back exactly there
            int on = 1;
            DwmSetWindowAttribute(hwnd, 3, ref on, 4); // no Windows open animation (if allowed)
            return SetWindowPos(hwnd, IntPtr.Zero, Away, Away, 0, 0, 0x0001 | 0x0004 | 0x0010) ? 1 : 0; // NOSIZE|NOZORDER|NOACTIVATE
        }
    }

    // returns how many windows are now off screen; -2 if the window is maximized (left alone)
    public static int MoveAway(int[] processIds, string title)
    {
        int away = 0;
        foreach (IntPtr hwnd in MainWindows(processIds, title))
        {
            int result = MoveAwayOne(hwnd);
            if (result == -2) return -2;
            away += result;
        }
        return away;
    }

    // A fast watcher (checks about every millisecond) started together with Stremio: it moves the
    // window off screen the moment it exists, before Windows shows it. The launcher's own loop is
    // too slow for that (it sometimes saw the window only after it was already on screen).
    [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);
    [DllImport("winmm.dll")] static extern uint timeEndPeriod(uint ms);
    static volatile bool watching = false;
    static System.Threading.Thread watcher = null;
    public static string WatchLog = "window not seen";

    public static void StartWatch(int processId, string title)
    {
        watching = true;
        int[] ids = new int[] { processId };
        DateTime started = DateTime.Now;
        watcher = new System.Threading.Thread(delegate ()
        {
            timeBeginPeriod(1);
            bool seen = false;
            try
            {
                while (watching && (DateTime.Now - started).TotalSeconds < 30)
                {
                    foreach (IntPtr hwnd in MainWindows(ids, title))
                    {
                        bool visible = IsWindowVisible(hwnd);
                        int result = MoveAwayOne(hwnd);
                        if (!seen)
                        {
                            seen = true;
                            WatchLog = "window caught " + (visible ? "ALREADY VISIBLE" : "before it was shown") + " after " + (int)(DateTime.Now - started).TotalMilliseconds + " ms, moved away: " + result;
                        }
                    }
                    System.Threading.Thread.Sleep(1);
                }
            }
            catch (Exception e) { WatchLog += " (watcher error: " + e.Message + ")"; }
            finally { timeEndPeriod(1); }
        });
        watcher.IsBackground = true;
        watcher.Start();
    }

    public static void StopWatch()
    {
        watching = false;
        if (watcher != null) watcher.Join(500);
    }

    public static int MoveBack(int[] processIds, string title)
    {
        StopWatch();
        int back = 0;
        foreach (IntPtr hwnd in MainWindows(processIds, title))
        {
            RECT home;
            bool had;
            lock (homes) { had = homes.TryGetValue(hwnd, out home); }
            if (had)
            {
                SetWindowPos(hwnd, IntPtr.Zero, home.Left, home.Top, 0, 0, 0x0001 | 0x0004); // NOSIZE|NOZORDER
                lock (homes) { homes.Remove(hwnd); }
                back++;
            }
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
        }
        return back;
    }

    // what is on the window, for the log ("Static 1, Chrome_WidgetWin_0 1, ...")
    public static string ChildClasses(int[] processIds, string title)
    {
        Dictionary<string, int> counts = new Dictionary<string, int>();
        foreach (IntPtr main in MainWindows(processIds, title))
        {
            IntPtr parent = main;
            EnumChildWindows(main, delegate (IntPtr child, IntPtr lParam)
            {
                string key = (GetParent(child) == parent ? "" : "  ") + ClassOf(child) + (IsWindowVisible(child) ? "" : "(hidden)");
                counts[key] = counts.ContainsKey(key) ? counts[key] + 1 : 1;
                return true;
            }, IntPtr.Zero);
        }
        List<string> parts = new List<string>();
        foreach (KeyValuePair<string, int> pair in counts) parts.Add(pair.Key + " " + pair.Value);
        return string.Join(", ", parts.ToArray());
    }

    // Shows the window normally. The launcher covers its spot with the loading screen first,
    // so its first frames (before the page has drawn) are never seen.
    public static int Show(int[] processIds, string title)
    {
        int shown = 0;
        foreach (IntPtr hwnd in MainWindows(processIds, title))
        {
            if (!IsWindowVisible(hwnd) && !IsIconic(hwnd))
            {
                int on = 1;
                DwmSetWindowAttribute(hwnd, 3, ref on, 4);   // DWMWA_TRANSITIONS_FORCEDISABLED: no Windows animation
                ShowWindow(hwnd, IsZoomed(hwnd) ? 3 : 5);
            }
            else
            {
                ShowWindow(hwnd, IsIconic(hwnd) ? 9 : 5); // SW_RESTORE : SW_SHOW
            }
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
            shown++;
        }
        return shown;
    }

    public static int Apply(int[] processIds, string title, string iconPath, string appId, string relaunchCommand)
    {
        if (bigIcon == IntPtr.Zero)
        {
            bigIcon = LoadImage(IntPtr.Zero, iconPath, IMAGE_ICON, Math.Max(48, GetSystemMetrics(11) * 2), Math.Max(48, GetSystemMetrics(12) * 2), LR_LOADFROMFILE);
            smallIcon = LoadImage(IntPtr.Zero, iconPath, IMAGE_ICON, GetSystemMetrics(49), GetSystemMetrics(50), LR_LOADFROMFILE);
        }

        HashSet<uint> pids = new HashSet<uint>();
        foreach (int id in processIds) pids.Add((uint)id);
        int updated = 0;

        EnumWindows(delegate (IntPtr hwnd, IntPtr lParam)
        {
            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);
            if (!pids.Contains(pid) || GetWindow(hwnd, GW_OWNER) != IntPtr.Zero) return true;

            // only the main window (it may still be hidden while starting up)
            StringBuilder current = new StringBuilder(256);
            GetWindowText(hwnd, current, current.Capacity);
            string text = current.ToString();
            if (text != originalTitle && text != title) return true;
            if (text != title) SetWindowText(hwnd, title);

            if (!done.Contains(hwnd))
            {
                // paint the window's own background dark (not Windows' light grey), so nothing
                // light shows before the page has drawn; dark title bar too
                try
                {
                    IntPtr brush = CreateSolidBrush(0x00140A0A); // 0x00BBGGRR = #0a0a14
                    if (IntPtr.Size == 8) SetClassLongPtr64(hwnd, -10, brush); // GCLP_HBRBACKGROUND
                    else SetClassLong32(hwnd, -10, (uint)brush.ToInt32());
                    int on = 1;
                    DwmSetWindowAttribute(hwnd, 20, ref on, 4); // DWMWA_USE_IMMERSIVE_DARK_MODE
                    DwmSetWindowAttribute(hwnd, 3, ref on, 4);  // DWMWA_TRANSITIONS_FORCEDISABLED
                    int border = 0x00140A0A;                     // dark window border, not the white line
                    DwmSetWindowAttribute(hwnd, 34, ref border, 4); // DWMWA_BORDER_COLOR (Windows 11)
                    InvalidateRect(hwnd, IntPtr.Zero, true);
                }
                catch { }
                if (bigIcon != IntPtr.Zero) SendMessage(hwnd, WM_SETICON, (IntPtr)1, bigIcon);
                if (smallIcon != IntPtr.Zero) SendMessage(hwnd, WM_SETICON, (IntPtr)0, smallIcon);
                try
                {
                    Guid iid = typeof(IPropertyStore).GUID;
                    IPropertyStore store;
                    if (SHGetPropertyStoreForWindow(hwnd, ref iid, out store) == 0 && store != null)
                    {
                        SetString(store, 2, relaunchCommand);  // RelaunchCommand
                        SetString(store, 3, iconPath);         // RelaunchIconResource
                        SetString(store, 4, title);            // RelaunchDisplayNameResource
                        SetString(store, 5, appId);            // AppUserModel.ID (own taskbar group)
                        Marshal.ReleaseComObject(store);
                    }
                }
                catch { }
                done.Add(hwnd);
                updated++;
            }
            return true;
        }, IntPtr.Zero);

        return updated;
    }
}
