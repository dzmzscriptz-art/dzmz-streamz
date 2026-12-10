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
    // written just before the window fades in, so the page starts its intro right then
    public static string ShownFile = null;

    static void SignalShown()
    {
        if (string.IsNullOrEmpty(ShownFile)) return;
        try { System.IO.File.WriteAllText(ShownFile, DateTime.Now.ToString("o")); } catch { }
    }

    public static int Show(int[] processIds, string title)
    {
        int shown = 0;
        foreach (IntPtr hwnd in MainWindows(processIds, title))
        {
            if (!IsWindowVisible(hwnd) && !IsIconic(hwnd))
            {
                // show it fully see-through, let the page draw, then fade it in.
                // (a hidden/cloaked window is not drawn by the web view at all, so revealing
                // one showed an empty box for a moment; a see-through window does get drawn)
                int on = 1, off = 0;
                DwmSetWindowAttribute(hwnd, 3, ref on, 4);   // DWMWA_TRANSITIONS_FORCEDISABLED: no Windows animation
                int exStyle = GetWindowLong(hwnd, -20);      // GWL_EXSTYLE
                SetWindowLong(hwnd, -20, exStyle | 0x80000); // WS_EX_LAYERED
                if (SetLayeredWindowAttributes(hwnd, 0, 0, 2)) // LWA_ALPHA, fully see-through
                {
                    ShowWindow(hwnd, IsZoomed(hwnd) ? 3 : 5);
                    System.Threading.Thread.Sleep(750);
                    // the intro starts now (the page checks every 40 ms), so the window fades in
                    // on the first frames of the logo animation instead of a plain dark screen
                    SignalShown();
                    System.Threading.Thread.Sleep(150);
                    for (int a = 32; a < 255; a += 32)
                    {
                        SetLayeredWindowAttributes(hwnd, 0, (byte)a, 2);
                        System.Threading.Thread.Sleep(16);
                    }
                    SetLayeredWindowAttributes(hwnd, 0, 255, 2);
                }
                else
                {
                    // older way if see-through is refused
                    SetWindowLong(hwnd, -20, exStyle);
                    DwmSetWindowAttribute(hwnd, 13, ref on, 4);  // DWMWA_CLOAK
                    ShowWindow(hwnd, IsZoomed(hwnd) ? 3 : 5);
                    System.Threading.Thread.Sleep(700);
                    SignalShown();
                    System.Threading.Thread.Sleep(100);
                    DwmSetWindowAttribute(hwnd, 13, ref off, 4); // reveal
                }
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
