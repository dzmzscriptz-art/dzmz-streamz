"""Turns Stremio's open-source desktop program (stremio-shell-ng, GPL v3) into DZMZ STREAMZ.

Run on a fresh copy of the upstream source (the commit in UPSTREAM.txt):
    python shell/patch.py <path to stremio-shell-ng>

What changes:
  - name, icon, splash logo, window/tray/player titles: DZMZ STREAMZ
  - opens the DZMZ STREAMZ page (https://localhost:8080/) instead of web.stremio.com
  - no Stremio torrent server, no Stremio auto-updater, no Discord "Stremio" status
  - links open straight in your browser (no "It seems you are leaving Stremio" page)
  - its own data folder: %LOCALAPPDATA%\\DZMZ STREAMZ\\WebView2
Every change must apply exactly, or the build stops (so an upstream change can't slip by).
"""
import pathlib
import re
import shutil
import sys

ROOT = pathlib.Path(sys.argv[1]).resolve()
HERE = pathlib.Path(__file__).resolve().parent


def edit(path, old, new, count=1, regex=False):
    file = ROOT / path
    text = file.read_text(encoding='utf-8')
    found = len(re.findall(old, text)) if regex else text.count(old)
    if found != count:
        sys.exit(f'patch failed: {path}: expected {count} match(es) of {old!r}, found {found}')
    text = re.sub(old, new, text) if regex else text.replace(old, new)
    file.write_text(text, encoding='utf-8')
    print(f'patched {path}')


# --- name and addresses
edit('src/stremio_app/constants.rs', 'pub const APP_NAME: &str = "Stremio";', 'pub const APP_NAME: &str = "DZMZ STREAMZ";')
edit('src/stremio_app/constants.rs', 'pub const IPC_PATH: &str = "//./pipe/com.stremio5.";', 'pub const IPC_PATH: &str = "//./pipe/com.dzmzstreamz.";')
edit('src/stremio_app/constants.rs', 'pub const WEB_ENDPOINT: &str = "https://web.stremio.com/";', 'pub const WEB_ENDPOINT: &str = "https://localhost:8080/";')

# --- links open straight in the browser (no "leaving Stremio" page)
edit('src/stremio_app/constants.rs',
     'let is_whitelisted = url.host().is_some_and(|host| {',
     'let is_whitelisted = true || url.host().is_some_and(|host| {')

# --- no Stremio torrent server: load the page directly
edit('src/main.rs',
     'if opt.development { "true" } else { "false" },',
     '"true", // DZMZ STREAMZ: no Stremio torrent server (streams are web links)')

# --- no Stremio auto-updater (the DZMZ launcher keeps this program up to date)
edit('src/stremio_app/app.rs', 'if msg == "check_for_update" {', 'if msg == "__dzmz_no_stremio_updater__" {')

# --- no Discord "Playing Stremio" status (connecting always answers "off")
edit('src/stremio_app/discord.rs',
     '    pub fn connect(&self) -> Result<(), String> {\n        self.send(DiscordCommand::Connect)\n    }',
     '    pub fn connect(&self) -> Result<(), String> {\n'
     '        if false {\n'
     '            return self.send(DiscordCommand::Connect);\n'
     '        }\n'
     '        Err("Discord status is off in DZMZ STREAMZ".to_string())\n'
     '    }')

# --- titles and messages
edit('src/stremio_app/app.rs', '"Cannot load Stremio Web UI"', '"Cannot load DZMZ STREAMZ"')
edit('src/stremio_app/app.rs', 'title: "Stremio",', 'title: APP_NAME,')
edit('src/stremio_app/app.rs', 'title: "Stremio server",', 'title: APP_NAME,')
edit('src/stremio_app/app.rs', r'"Stremio couldn\'t install the update\.[^"]*"', '"DZMZ STREAMZ couldn\'t install the update."', regex=True)
edit('src/stremio_app/app.rs', "Stremio's local streaming server is unavailable.", 'The local streaming server is unavailable.')
edit('src/stremio_app/systray.rs', 'tip: Some("Stremio")', 'tip: Some("DZMZ STREAMZ")')
edit('src/stremio_app/stremio_player/player.rs', 'set_property!("title", "Stremio");', 'set_property!("title", "DZMZ STREAMZ");')
edit('src/stremio_app/stremio_player/player.rs', 'set_property!("audio-client-name", "Stremio");', 'set_property!("audio-client-name", "DZMZ STREAMZ");')

# --- its own folders (window position, player settings), not Stremio's
edit('src/stremio_app/window_settings.rs', '.join("Stremio")', '.join("DZMZ STREAMZ")')
edit('src/stremio_app/mpv_config.rs', '.join("Stremio")', '.join("DZMZ STREAMZ")')
edit('src/stremio_app/external_player.rs', '.join("Stremio");', '.join("DZMZ STREAMZ");')

# --- its own data folder (login, settings, favorites...); the launcher copies Stremio's once
edit('src/stremio_app/stremio_wevbiew/wevbiew.rs',
     '        let result = webview2::EnvironmentBuilder::new()\n',
     '        // DZMZ STREAMZ: its own data folder (the launcher copies Stremio\'s here once)\n'
     '        let dzmz_data = std::env::var("LOCALAPPDATA")\n'
     '            .map(|base| std::path::PathBuf::from(base).join("DZMZ STREAMZ").join("WebView2"))\n'
     '            .unwrap_or_else(|_| std::path::PathBuf::from("DZMZ STREAMZ WebView2"));\n'
     '        let result = webview2::EnvironmentBuilder::new()\n'
     '            .with_user_data_folder(&dzmz_data)\n')

# --- splash background: DZMZ dark instead of Stremio purple
edit('src/stremio_app/splash.rs', 'const BG_COLOR: [u8; 3] = [27, 17, 38];', 'const BG_COLOR: [u8; 3] = [14, 13, 26];')

# --- program file details, name of the .exe
edit('build.rs', 'res.set("FileDescription", "Freedom to Stream");',
     'res.set("FileDescription", "DZMZ STREAMZ");\n    res.set("ProductName", "DZMZ STREAMZ");')
edit('build.rs', 'let copyright = format!("Copyright © {} Smart Code OOD", now.year());',
     'let copyright = format!("DZMZ STREAMZ - based on Stremio, Copyright © {} Smart Code OOD (GPL v3)", now.year());')
edit('Cargo.toml', 'name = "stremio-shell-ng"', 'name = "dzmz-streamz"')

# --- icon and splash logo
shutil.copyfile(HERE / 'assets' / 'dzmz.ico', ROOT / 'images' / 'stremio.ico')
shutil.copyfile(HERE / 'assets' / 'dzmz-splash.png', ROOT / 'images' / 'stremio.png')
print('copied DZMZ icon and splash logo')
print('done')
