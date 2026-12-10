import { createThemeManager, Platform } from '@stremio/themes';

// Extended theme manager.
// Keeps every theme shipped in @stremio/themes, adds extra built-in themes,
// and a "Custom" theme whose colors are picked by the user in Settings.
// The selected theme id is still stored in profile.settings.interfaceTheme;
// the custom colors are kept in localStorage (core does not know about them).

type Variables = Record<string, string>;

type ThemeDefinition = {
    manifest: { id: string; name: string; scheme: string };
    variables: Variables;
};

export type CustomThemeColors = {
    backgroundPrimary: string;
    backgroundSecondary: string;
    foreground: string;
    accent: string;
    action: string;
};

const STYLESHEET_ID = 'theme';
const CUSTOM_THEME_ID = 'custom';
const CUSTOM_STORAGE_KEY = 'stremio-custom-theme-colors';
const CUSTOM_EFFECTS_KEY = 'stremio-custom-theme-effects';

const base = createThemeManager(Platform.DESKTOP);

// ---- color helpers ----

type RGB = { r: number; g: number; b: number };

const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)));

const parseHex = (hex: string): RGB => {
    let value = hex.trim().replace('#', '');
    if (value.length === 3 || value.length === 4) {
        value = value.split('').map((c) => c + c).join('');
    }
    const n = parseInt(value.slice(0, 6), 16);
    if (Number.isNaN(n)) return { r: 0, g: 0, b: 0 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

const rgb = ({ r, g, b }: RGB) => `rgb(${clamp(r)}, ${clamp(g)}, ${clamp(b)})`;
const rgba = ({ r, g, b }: RGB, a: number) => `rgba(${clamp(r)}, ${clamp(g)}, ${clamp(b)}, ${a})`;
const mix = (a: RGB, b: RGB, amount: number): RGB => ({
    r: a.r + (b.r - a.r) * amount,
    g: a.g + (b.g - a.g) * amount,
    b: a.b + (b.b - a.b) * amount,
});

const luminance = ({ r, g, b }: RGB) => {
    const channel = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

const readableOn = (background: RGB) => luminance(background) > 0.45 ? 'rgb(14, 14, 18)' : 'rgb(249, 249, 249)';

const WHITE: RGB = { r: 255, g: 255, b: 255 };
const BLACK: RGB = { r: 0, g: 0, b: 0 };

// Builds a complete variable set from a handful of key colors.
const buildVariables = (colors: CustomThemeColors): { scheme: string; variables: Variables } => {
    const bg1 = parseHex(colors.backgroundPrimary);
    const bg2 = parseHex(colors.backgroundSecondary);
    const fg = parseHex(colors.foreground);
    const accent = parseHex(colors.accent);
    const action = parseHex(colors.action);
    const light = luminance(bg1) > 0.4;
    const contrastBase = light ? BLACK : WHITE;

    return {
        scheme: light ? 'light' : 'dark',
        variables: {
            'background-color-primary': rgb(bg1),
            'background-color-secondary': rgb(bg2),
            'foreground-color-primary': rgb(fg),
            'foreground-color-secondary': rgb(mix(fg, bg1, 0.3)),
            'surface-background-color': rgba(contrastBase, light ? 0.06 : 0.08),
            'overlay-background-color': rgba(light ? WHITE : BLACK, 0.5),
            'modal-background-color': rgb(mix(bg1, bg2, 0.35)),
            'modal-backdrop-color': rgba(bg1, 0.6),
            'drop-shadow-color': light ? rgba(BLACK, 0.15) : rgb(mix(bg1, bg2, 0.5)),
            'accent-background-color': rgb(accent),
            'accent-foreground-color': readableOn(accent),
            'action-background-color': rgb(action),
            'action-foreground-color': readableOn(action),
            'notice-color': 'rgb(246, 199, 0)',
            'filters-color': rgb(mix(accent, bg1, 0.35)),
            'success-color': 'rgb(34, 179, 101)',
            'warning-color': 'rgb(220, 151, 24)',
            'danger-color': 'rgb(220, 38, 38)',
        },
    };
};

const preset = (id: string, name: string, colors: CustomThemeColors): ThemeDefinition => {
    const { scheme, variables } = buildVariables(colors);
    return { manifest: { id, name, scheme }, variables };
};

// ---- extra built-in themes ----

export type Effect = 'neon' | 'scanlines' | 'synthwave' | 'matrix' | 'glitch' | 'rainbow' | 'aurora' | 'tilt' | 'pulse' | 'embers';

type ExtraTheme = ThemeDefinition & { effects?: Effect[] };

const withEffects = (theme: ThemeDefinition, effects: Effect[]): ExtraTheme => ({ ...theme, effects });

const EXTRA_THEMES: ExtraTheme[] = [
    // ---- the crazy ones ----
    withEffects(preset('inferno', '🔥 INFERNO', { backgroundPrimary: '#0a0200', backgroundSecondary: '#3d0a00', foreground: '#fff4e6', accent: '#ff5a00', action: '#ffd000' }), ['neon', 'embers', 'tilt', 'pulse', 'scanlines']),

    // ---- neon / special effects ----
    withEffects(preset('synthwave', '⚡ Synthwave \'84', { backgroundPrimary: '#120424', backgroundSecondary: '#3d0c5c', foreground: '#fff4ff', accent: '#ff7edb', action: '#fede5d' }), ['neon', 'synthwave']),
    withEffects(preset('matrix', '⚡ The Matrix', { backgroundPrimary: '#000400', backgroundSecondary: '#002a0a', foreground: '#c8ffc8', accent: '#00ff41', action: '#00c832' }), ['neon', 'matrix', 'scanlines']),
    withEffects(preset('tron', '⚡ Tron Grid', { backgroundPrimary: '#02070c', backgroundSecondary: '#04293a', foreground: '#e6fbff', accent: '#6fe3ff', action: '#ff9f1c' }), ['neon', 'synthwave']),
    withEffects(preset('vaporwave', '⚡ Vaporwave', { backgroundPrimary: '#1a0b2e', backgroundSecondary: '#2d1b69', foreground: '#fdf0ff', accent: '#ff71ce', action: '#01cdfe' }), ['neon', 'synthwave']),
    withEffects(preset('toxic', '⚡ Toxic', { backgroundPrimary: '#050803', backgroundSecondary: '#1f3300', foreground: '#f3ffe6', accent: '#b6ff00', action: '#39ff14' }), ['neon', 'glitch']),
    withEffects(preset('ice-neon', 'DZMZ STREAMZ', { backgroundPrimary: '#030812', backgroundSecondary: '#0b2a4a', foreground: '#eef8ff', accent: '#5fe3ee', action: '#b388ff' }), ['neon']),

    // ---- dark ----
    preset('crimson', 'Crimson', { backgroundPrimary: '#0f0708', backgroundSecondary: '#3a0d14', foreground: '#f7f3f3', accent: '#e11d48', action: '#f43f5e' }),
    preset('blood-moon', 'Blood Moon', { backgroundPrimary: '#0a0000', backgroundSecondary: '#4a0000', foreground: '#fff0f0', accent: '#ff1a1a', action: '#ff7043' }),
    preset('emerald', 'Emerald', { backgroundPrimary: '#04100b', backgroundSecondary: '#0c3326', foreground: '#f2faf6', accent: '#10b981', action: '#22c55e' }),
    preset('forest', 'Forest', { backgroundPrimary: '#060d08', backgroundSecondary: '#183a20', foreground: '#f0f7ee', accent: '#6abf69', action: '#a3d977' }),
    preset('sunset', 'Sunset', { backgroundPrimary: '#140a06', backgroundSecondary: '#4a1d0c', foreground: '#fff6ef', accent: '#f97316', action: '#fb923c' }),
    preset('lava', 'Lava', { backgroundPrimary: '#0d0502', backgroundSecondary: '#4a1500', foreground: '#fff3e8', accent: '#ff4500', action: '#ffb000' }),
    preset('rose', 'Rose', { backgroundPrimary: '#12080f', backgroundSecondary: '#3d1233', foreground: '#fdf2f8', accent: '#ec4899', action: '#a855f7' }),
    preset('gold', 'Midnight Gold', { backgroundPrimary: '#0a0a0c', backgroundSecondary: '#2a2410', foreground: '#faf7ee', accent: '#eab308', action: '#ca8a04' }),
    preset('royal', 'Royal', { backgroundPrimary: '#0b0820', backgroundSecondary: '#2a1b5e', foreground: '#f5f0ff', accent: '#ffd23f', action: '#8a5cff' }),
    preset('arctic', 'Arctic', { backgroundPrimary: '#06121a', backgroundSecondary: '#0f3448', foreground: '#effaff', accent: '#38bdf8', action: '#06b6d4' }),
    preset('deep-ocean', 'Deep Ocean', { backgroundPrimary: '#020b14', backgroundSecondary: '#002f4b', foreground: '#eaf8ff', accent: '#00b4d8', action: '#48cae4' }),
    preset('coffee', 'Coffee', { backgroundPrimary: '#120c08', backgroundSecondary: '#3b2618', foreground: '#fbf3ea', accent: '#d4a373', action: '#e9c46a' }),
    preset('dracula', 'Dracula', { backgroundPrimary: '#1e1f29', backgroundSecondary: '#373a52', foreground: '#f8f8f2', accent: '#bd93f9', action: '#50fa7b' }),
    preset('tokyo-night', 'Tokyo Night', { backgroundPrimary: '#1a1b26', backgroundSecondary: '#2f334d', foreground: '#c0caf5', accent: '#7aa2f7', action: '#9ece6a' }),
    preset('catppuccin', 'Catppuccin', { backgroundPrimary: '#1e1e2e', backgroundSecondary: '#313244', foreground: '#cdd6f4', accent: '#cba6f7', action: '#a6e3a1' }),
    preset('nord', 'Nord', { backgroundPrimary: '#2e3440', backgroundSecondary: '#434c5e', foreground: '#eceff4', accent: '#88c0d0', action: '#a3be8c' }),
    preset('gruvbox', 'Gruvbox', { backgroundPrimary: '#1d2021', backgroundSecondary: '#3c3836', foreground: '#ebdbb2', accent: '#fe8019', action: '#b8bb26' }),
    preset('mono', 'Monochrome', { backgroundPrimary: '#0a0a0a', backgroundSecondary: '#262626', foreground: '#fafafa', accent: '#d4d4d4', action: '#a3a3a3' }),
    preset('oled', 'Pure Black (OLED)', { backgroundPrimary: '#000000', backgroundSecondary: '#000000', foreground: '#ffffff', accent: '#7b5bf5', action: '#22b365' }),

    // ---- light ----
    preset('snow', 'Snow (Light)', { backgroundPrimary: '#f5f6fa', backgroundSecondary: '#dde3f0', foreground: '#14161f', accent: '#4f46e5', action: '#16a34a' }),
    preset('solarized-light', 'Solarized (Light)', { backgroundPrimary: '#fdf6e3', backgroundSecondary: '#eee8d5', foreground: '#073642', accent: '#268bd2', action: '#859900' }),
    preset('sakura', 'Sakura (Light)', { backgroundPrimary: '#fff5f8', backgroundSecondary: '#ffd6e5', foreground: '#3a1d2b', accent: '#e0457b', action: '#7fb069' }),
];

// ---- effects ----
// Extra global CSS for the special themes. Class names in this app are
// "<name>-<hash>", so attribute selectors on the name prefix are used.
// Overlays are hidden while a video plays.

const NOT_IN_PLAYER = 'html:not(:has([class*="player-container-"]))';

const EFFECT_CSS: Record<Effect, string> = {
    // every theme color slowly cycles through the rainbow
    rainbow: `
@property --dz-hue { syntax: '<number>'; inherits: true; initial-value: 0; }
@keyframes dz-hue-spin { to { --dz-hue: 360; } }
:root {
    animation: dz-hue-spin 14s steps(140) infinite;
    --accent-background-color: hsl(var(--dz-hue) 100% 60%);
    --action-background-color: hsl(calc(var(--dz-hue) + 160) 100% 52%);
    --filters-color: hsl(calc(var(--dz-hue) + 80) 85% 45%);
    --background-color-secondary: hsl(calc(var(--dz-hue) + 30) 75% 13%);
    --modal-background-color: hsl(calc(var(--dz-hue) + 30) 60% 8%);
    --notice-color: hsl(calc(var(--dz-hue) + 60) 100% 60%);
}
@media (prefers-reduced-motion: reduce) { :root { animation: none; } }
`,
    // drifting blurred color clouds over the whole app
    aurora: `
${NOT_IN_PLAYER}::before {
    content: ''; position: fixed; inset: -25%; z-index: 99998; pointer-events: none;
    opacity: 0.2; mix-blend-mode: screen; filter: blur(70px);
    background:
        radial-gradient(38% 34% at 22% 30%, var(--accent-background-color), transparent 70%),
        radial-gradient(34% 40% at 78% 68%, var(--action-background-color), transparent 70%),
        radial-gradient(28% 30% at 58% 18%, var(--filters-color), transparent 70%);
    animation: dz-aurora 16s ease-in-out infinite alternate;
}
@keyframes dz-aurora {
    0% { transform: translate(0, 0) rotate(0deg) scale(1); }
    50% { transform: translate(6%, -5%) rotate(10deg) scale(1.1); }
    100% { transform: translate(-5%, 6%) rotate(-8deg) scale(0.95); }
}
`,
    // rising fire glow from the bottom of the screen
    embers: `
${NOT_IN_PLAYER}::before {
    content: ''; position: fixed; left: -10%; right: -10%; bottom: -10%; height: 55vh; z-index: 99998; pointer-events: none;
    opacity: 0.3; mix-blend-mode: screen; filter: blur(40px);
    background:
        radial-gradient(30% 60% at 20% 100%, var(--accent-background-color), transparent 70%),
        radial-gradient(25% 70% at 55% 100%, var(--action-background-color), transparent 70%),
        radial-gradient(30% 55% at 85% 100%, var(--accent-background-color), transparent 70%);
    animation: dz-flicker 3.2s ease-in-out infinite alternate;
}
@keyframes dz-flicker {
    0% { opacity: 0.22; transform: scaleY(0.95); }
    35% { opacity: 0.34; transform: scaleY(1.05); }
    60% { opacity: 0.26; transform: scaleY(0.98); }
    100% { opacity: 0.36; transform: scaleY(1.08); }
}
`,
    // 3D tilt on hovered posters
    tilt: `
[class*="meta-item-container-"] [class*="poster-container-"] { transition: transform 220ms cubic-bezier(.2,.8,.2,1), box-shadow 220ms ease; }
[class*="meta-item-container-"]:is(:hover, :focus-within, .selected) [class*="poster-container-"] {
    transform: perspective(700px) rotateX(7deg) rotateY(-9deg) scale(1.06) translateY(-0.3rem);
}
`,
    // the selected poster breathes with light
    pulse: `
[class*="meta-item-container-"]:is(:hover, :focus-within, .selected) [class*="poster-container-"] { animation: dz-pulse 1.6s ease-in-out infinite; }
@keyframes dz-pulse {
    0%, 100% { filter: drop-shadow(0 0 0.35rem var(--accent-background-color)); }
    50% { filter: drop-shadow(0 0 1.4rem var(--action-background-color)) drop-shadow(0 0 0.6rem var(--accent-background-color)); }
}
@media (prefers-reduced-motion: reduce) { [class*="poster-container-"] { animation: none !important; } }
`,
    neon: `
[class*="meta-item-container-"]:is(:hover, :focus-within, .selected, .active, .hovered) [class*="poster-container-"] {
    box-shadow: 0 0 0 0.18rem var(--accent-background-color), 0 0 0.55rem 0.1rem var(--accent-background-color), 0 0 0.9rem 0.1rem color-mix(in srgb, var(--action-background-color) 70%, transparent) !important;
}
[class*="nav-tab-button-container-"] { overflow: visible !important; }
[class*="nav-tab-button-container-"].selected [class*="icon-"] { filter: drop-shadow(0 0 0.4rem var(--accent-background-color)); overflow: visible !important; }
[class*="nav-tab-button-container-"].selected [class*="label-"] { text-shadow: 0 0 0.6rem var(--accent-background-color); overflow: visible !important; }
[class*="play-button-container-"], [class*="action-button-container-"]:hover { box-shadow: 0 0 1.4rem var(--action-background-color); }
h1, h2 { text-shadow: 0 0 0.9rem color-mix(in srgb, var(--accent-background-color) 55%, transparent); overflow: visible !important; }
:is(div, header, section):has(> h1, > h2):not([class*="scroll"]):not([class*="content"]) { overflow: visible; }
::selection { background: var(--accent-background-color); color: var(--accent-foreground-color); }
::-webkit-scrollbar-thumb { background-color: var(--accent-background-color) !important; box-shadow: 0 0 0.5rem var(--accent-background-color); }
`,
    scanlines: `
${NOT_IN_PLAYER}::after {
    content: ''; position: fixed; inset: 0; z-index: 99999; pointer-events: none;
    background:
        repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.16) 0px, rgba(0, 0, 0, 0.16) 1px, transparent 1px, transparent 3px),
        radial-gradient(ellipse at center, transparent 55%, rgba(0, 0, 0, 0.45) 100%);
}
`,
    synthwave: `
${NOT_IN_PLAYER}::after {
    content: ''; position: fixed; left: 0; right: 0; bottom: 0; height: 38vh; z-index: 99999; pointer-events: none;
    opacity: 0.28; mix-blend-mode: screen;
    background:
        linear-gradient(to top, color-mix(in srgb, var(--accent-background-color) 70%, transparent), transparent 85%),
        repeating-linear-gradient(90deg, var(--accent-background-color) 0 2px, transparent 2px 80px),
        repeating-linear-gradient(0deg, var(--accent-background-color) 0 2px, transparent 2px 40px);
    -webkit-mask-image: linear-gradient(to top, black, transparent);
    mask-image: linear-gradient(to top, black, transparent);
    transform: perspective(30vh) rotateX(35deg); transform-origin: bottom;
}
`,
    matrix: `
${NOT_IN_PLAYER}::before {
    content: ''; position: fixed; inset: 0; z-index: 99998; pointer-events: none; opacity: 0.07;
    background: repeating-linear-gradient(90deg, var(--accent-background-color) 0 1px, transparent 1px 22px);
    animation: dz-rain 1.4s linear infinite;
}
@keyframes dz-rain { from { background-position: 0 0; } to { background-position: 0 44px; } }
body { font-family: 'Consolas', 'Courier New', monospace, PlusJakartaSans !important; }
`,
    glitch: `
[class*="meta-item-container-"]:is(:hover, .selected) [class*="title-label-"] { animation: dz-glitch 2.4s infinite steps(1); }
@keyframes dz-glitch {
    0%, 90%, 100% { text-shadow: none; transform: none; }
    91% { text-shadow: 2px 0 var(--action-background-color), -2px 0 var(--accent-background-color); transform: translateX(1px); }
    94% { text-shadow: -2px 0 var(--action-background-color), 2px 0 var(--accent-background-color); transform: translateX(-1px); }
}
@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
`,
};

// ---- custom theme storage ----

export const DEFAULT_CUSTOM_COLORS: CustomThemeColors = {
    backgroundPrimary: '#0c0b11',
    backgroundSecondary: '#1a173e',
    foreground: '#f9f9f9',
    accent: '#7b5bf5',
    action: '#22b365',
};

const getCustomColors = (): CustomThemeColors => {
    try {
        const stored = JSON.parse(localStorage.getItem(CUSTOM_STORAGE_KEY) ?? 'null');
        if (stored && typeof stored === 'object') {
            return { ...DEFAULT_CUSTOM_COLORS, ...stored };
        }
    } catch {
        // storage not available or corrupt: fall back to defaults
    }
    return { ...DEFAULT_CUSTOM_COLORS };
};

const customTheme = (): ThemeDefinition => preset(CUSTOM_THEME_ID, 'Custom', getCustomColors());

const getCustomEffects = (): Effect[] => {
    try {
        const stored = JSON.parse(localStorage.getItem(CUSTOM_EFFECTS_KEY) ?? '[]');
        return Array.isArray(stored) ? stored.filter((effect): effect is Effect => typeof effect === 'string' && effect in EFFECT_CSS) : [];
    } catch {
        return [];
    }
};

// ---- manager ----

const toCSS = (variables: Variables) => {
    const properties = Object.entries(variables).map(([key, value]) => `--${key}: ${value};`).join(' ');
    return `:root { ${properties} }`;
};

const writeStylesheet = (variables: Variables, effects: Effect[] = []) => {
    let style = document.getElementById(STYLESHEET_ID);
    if (!(style instanceof HTMLStyleElement)) {
        style = document.createElement('style');
        style.id = STYLESHEET_ID;
        document.head.appendChild(style);
    }
    style.textContent = toCSS(variables) + effects.map((effect) => EFFECT_CSS[effect]).join('\n');
};

const toListEntry = ({ manifest, variables }: ThemeDefinition) => ({
    manifest,
    colors: {
        backgroundPrimary: variables['background-color-primary'],
        backgroundSecondary: variables['background-color-secondary'],
        foreground: variables['foreground-color-primary'],
        surface: variables['surface-background-color'],
        accent: variables['accent-background-color'],
    },
});

let currentId: string = base.default;

// the DZMZ STREAMZ theme sits right under Vulcano, near the top of the list
const SIGNATURE_THEME_ID = 'ice-neon';
const list = () => {
    const builtIn = base.list();
    const extras = EXTRA_THEMES.map(toListEntry);
    const signature = extras.filter(({ manifest }) => manifest.id === SIGNATURE_THEME_ID);
    const rest = extras.filter(({ manifest }) => manifest.id !== SIGNATURE_THEME_ID);
    const vulcano = builtIn.findIndex(({ manifest }) => /vulcano|volcano/i.test(manifest.name) || /vulcano|volcano/i.test(manifest.id));
    const top = vulcano === -1 ?
        [...signature, ...builtIn]
        :
        [...builtIn.slice(0, vulcano + 1), ...signature, ...builtIn.slice(vulcano + 1)];
    return [...top, ...rest, toListEntry(customTheme())];
};

const set = (id: string = base.default) => {
    if (id === CUSTOM_THEME_ID) {
        writeStylesheet(customTheme().variables, getCustomEffects());
    } else {
        const extra = EXTRA_THEMES.find(({ manifest }) => manifest.id === id);
        if (extra) {
            writeStylesheet(extra.variables, extra.effects);
        } else if (base.list().some(({ manifest }) => manifest.id === id)) {
            base.set(id);
        } else {
            // a theme that no longer exists: use the DZMZ STREAMZ theme instead
            set(SIGNATURE_THEME_ID);
            return;
        }
    }
    currentId = id;
    const theme = list().find(({ manifest }) => manifest.id === id);
    document.documentElement.setAttribute('data-color-scheme', theme?.manifest.scheme ?? 'dark');
};

const setCustomColors = (colors: Partial<CustomThemeColors>) => {
    const next = { ...getCustomColors(), ...colors };
    try {
        localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(next));
    } catch {
        // ignore: colors still apply for this session
    }
    if (currentId === CUSTOM_THEME_ID) {
        writeStylesheet(customTheme().variables, getCustomEffects());
    }
    return next;
};

const setCustomEffects = (effects: Effect[]) => {
    try {
        localStorage.setItem(CUSTOM_EFFECTS_KEY, JSON.stringify(effects));
    } catch {
        // ignore
    }
    if (currentId === CUSTOM_THEME_ID) {
        writeStylesheet(customTheme().variables, effects);
    }
    return effects;
};

// Copies a theme's colors into the custom slot, so a preset can be tweaked.
const presetColors = (id: string): CustomThemeColors | null => {
    const theme = [...base.list().map((t) => ({ manifest: t.manifest, variables: {
        'background-color-primary': t.colors.backgroundPrimary,
        'background-color-secondary': t.colors.backgroundSecondary,
        'foreground-color-primary': t.colors.foreground,
        'accent-background-color': t.colors.accent,
        'action-background-color': t.colors.accent,
    } as Variables })), ...EXTRA_THEMES].find(({ manifest }) => manifest.id === id);
    if (!theme) return null;
    const toHex = (value: string | undefined, fallback: string) => {
        const match = value?.match(/(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
        if (!match) return fallback;
        return '#' + match.slice(1, 4).map((n) => clamp(Number(n)).toString(16).padStart(2, '0')).join('');
    };
    const v = theme.variables;
    return {
        backgroundPrimary: toHex(v['background-color-primary'], DEFAULT_CUSTOM_COLORS.backgroundPrimary),
        backgroundSecondary: toHex(v['background-color-secondary'], DEFAULT_CUSTOM_COLORS.backgroundSecondary),
        foreground: toHex(v['foreground-color-primary'], DEFAULT_CUSTOM_COLORS.foreground),
        accent: toHex(v['accent-background-color'], DEFAULT_CUSTOM_COLORS.accent),
        action: toHex(v['action-background-color'], DEFAULT_CUSTOM_COLORS.action),
    };
};

const presetEffects = (id: string): Effect[] => EXTRA_THEMES.find(({ manifest }) => manifest.id === id)?.effects ?? [];

const themes = {
    default: base.default,
    current: () => currentId,
    CUSTOM_THEME_ID,
    list,
    set,
    getCustomColors,
    setCustomColors,
    getCustomEffects,
    setCustomEffects,
    presetColors,
    presetEffects,
};

export default themes;
