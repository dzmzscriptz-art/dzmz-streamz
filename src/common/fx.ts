// DZMZ STREAMZ visual effects that work with any theme:
//  - poster hover styles (3D lean, follow-the-mouse tilt, float, holo shine, ...)
//  - mouse trails (glow, sparkles, comet, rainbow)
//  - click effects (ripple, sparks, shockwave, confetti, stars)
//  - custom cursors
// Settings are stored on this device. Everything is turned off while a video plays
// and for people who ask their system for reduced motion.

import { useSyncExternalStore } from 'react';

export type FxSettings = {
    poster: string,
    trail: string,
    click: string,
    cursor: string,
    cursorColor: string,
};

export const FX_DEFAULTS: FxSettings = {
    poster: 'none',
    trail: 'none',
    click: 'none',
    cursor: 'default',
    cursorColor: 'theme',
};

export const POSTER_STYLES = [
    { value: 'none', label: 'Normal' },
    { value: 'lean', label: '3D lean' },
    { value: 'follow', label: '3D follow the mouse' },
    { value: 'float', label: 'Float up' },
    { value: 'zoom', label: 'Zoom in' },
    { value: 'neon', label: 'Neon glow' },
    { value: 'pulse', label: 'Pulsing glow' },
    { value: 'holo', label: 'Holographic shine' },
    { value: 'glitch', label: 'Glitch' },
    { value: 'flip', label: 'Spin flip' },
];

export const TRAIL_STYLES = [
    { value: 'none', label: 'Off' },
    { value: 'glow', label: 'Soft glow' },
    { value: 'sparkles', label: 'Sparkles' },
    { value: 'comet', label: 'Comet tail' },
    { value: 'rainbow', label: 'Rainbow trail' },
    { value: 'smoke', label: 'Neon smoke' },
];

export const CLICK_STYLES = [
    { value: 'none', label: 'Off' },
    { value: 'ripple', label: 'Ripple' },
    { value: 'sparks', label: 'Sparks' },
    { value: 'shockwave', label: 'Shockwave' },
    { value: 'confetti', label: 'Confetti' },
    { value: 'stars', label: 'Star burst' },
];

export const CURSOR_STYLES = [
    { value: 'default', label: 'Normal' },
    { value: 'neon-arrow', label: 'Neon arrow' },
    { value: 'orb', label: 'Glow orb' },
    { value: 'ring', label: 'Ring' },
    { value: 'crosshair', label: 'Crosshair' },
    { value: 'pixel', label: 'Retro pixel arrow' },
    { value: 'diamond', label: 'Diamond' },
    { value: 'bolt', label: 'Lightning bolt' },
];

export const CURSOR_COLORS = [
    { value: 'theme', label: 'Theme color' },
    { value: '#00f0ff', label: 'Cyan' },
    { value: '#ff2bd6', label: 'Hot pink' },
    { value: '#b6ff00', label: 'Toxic green' },
    { value: '#fcee0a', label: 'Electric yellow' },
    { value: '#ff3b3b', label: 'Red' },
    { value: '#b388ff', label: 'Purple' },
    { value: '#ffffff', label: 'White' },
];

const STORAGE_KEY = 'dzmz-fx';
const CHANGE_EVENT = 'dzmz-fx-change';

let cache: FxSettings | null = null;

export const getFx = (): FxSettings => {
    if (cache !== null) return cache;
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
        cache = { ...FX_DEFAULTS, ...(stored && typeof stored === 'object' ? stored : {}) };
    } catch {
        cache = { ...FX_DEFAULTS };
    }
    return cache as FxSettings;
};

export const setFx = (changes: Partial<FxSettings>) => {
    cache = { ...getFx(), ...changes };
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
    } catch {
        // ignore
    }
    applyFx();
    window.dispatchEvent(new Event(CHANGE_EVENT));
};

const subscribe = (callback: () => void) => {
    window.addEventListener(CHANGE_EVENT, callback);
    return () => window.removeEventListener(CHANGE_EVENT, callback);
};

export const useFx = () => useSyncExternalStore(subscribe, getFx, getFx);

// ---------------------------------------------------------------- helpers

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const inPlayer = () => document.querySelector('[class*="player-container-"]') !== null;

const writeStyle = (id: string, css: string) => {
    let style = document.getElementById(id);
    if (!(style instanceof HTMLStyleElement)) {
        style = document.createElement('style');
        style.id = id;
        document.head.appendChild(style);
    }
    style.textContent = css;
};

let colorCache = { accent: '#7b5bf5', action: '#22b365', at: 0 };

const hslToHex = (h: number, sPct: number, lPct: number) => {
    const sat = sPct / 100;
    const light = lPct / 100;
    const k = (n: number) => (n + h / 30) % 12;
    const a = sat * Math.min(light, 1 - light);
    const f = (n: number) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return '#' + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
};

const toHex = (value: string, fallback: string) => {
    const hsl = value.match(/hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?[ ,]+(\d+(?:\.\d+)?)%[ ,]+(\d+(?:\.\d+)?)%/);
    if (hsl) return hslToHex(((Number(hsl[1]) % 360) + 360) % 360, Number(hsl[2]), Number(hsl[3]));
    const match = value.match(/(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)[ ,]+(\d+(?:\.\d+)?)/);
    if (!match) return value.trim().startsWith('#') ? value.trim() : fallback;
    return '#' + match.slice(1, 4).map((n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0')).join('');
};

const themeColors = () => {
    const now = performance.now();
    if (now - colorCache.at > 500) {
        const style = getComputedStyle(document.documentElement);
        colorCache = {
            accent: toHex(style.getPropertyValue('--accent-background-color'), colorCache.accent),
            action: toHex(style.getPropertyValue('--action-background-color'), colorCache.action),
            at: now,
        };
    }
    return colorCache;
};

// ---------------------------------------------------------------- poster styles

const POSTER = '[class*="meta-item-container-"]';
const POSTER_BOX = '[class*="poster-container-"]';
const HOVER = `${POSTER}:is(:hover, :focus-within, .selected)`;

const POSTER_CSS: Record<string, string> = {
    none: '',
    lean: `
${POSTER} ${POSTER_BOX} { transition: transform 240ms cubic-bezier(.2,.8,.2,1); }
${HOVER} ${POSTER_BOX} { transform: perspective(700px) rotateX(7deg) rotateY(-9deg) scale(1.06) translateY(-0.3rem); }
`,
    follow: `
${POSTER} ${POSTER_BOX} { transition: transform 120ms ease-out; transform: perspective(700px) rotateX(var(--dz-rx, 0deg)) rotateY(var(--dz-ry, 0deg)) scale(var(--dz-s, 1)); }
`,
    float: `
${POSTER} ${POSTER_BOX} { transition: transform 260ms cubic-bezier(.2,.8,.2,1), filter 260ms ease; }
${HOVER} ${POSTER_BOX} { transform: translateY(-0.7rem) scale(1.03); filter: drop-shadow(0 0.5rem 0.4rem rgba(0, 0, 0, 0.55)); }
`,
    zoom: `
${POSTER} ${POSTER_BOX} { transition: transform 220ms ease; }
${HOVER} ${POSTER_BOX} { transform: scale(1.07); z-index: 2; }
`,
    neon: `
${HOVER} ${POSTER_BOX} { filter: drop-shadow(0 0 0.35rem var(--accent-background-color)) drop-shadow(0 0 0.7rem var(--action-background-color)); }
`,
    pulse: `
${HOVER} ${POSTER_BOX} { animation: dzfx-pulse 1.5s ease-in-out infinite; }
@keyframes dzfx-pulse {
    0%, 100% { filter: drop-shadow(0 0 0.3rem var(--accent-background-color)); transform: scale(1.02); }
    50% { filter: drop-shadow(0 0 0.75rem var(--action-background-color)) drop-shadow(0 0 0.4rem var(--accent-background-color)); transform: scale(1.05); }
}
`,
    holo: `
${POSTER} ${POSTER_BOX} { position: relative; transition: transform 220ms ease; }
${HOVER} ${POSTER_BOX} { transform: scale(1.04); }
${HOVER} ${POSTER_BOX}::after {
    content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 5;
    background: linear-gradient(115deg, transparent 20%, rgba(255, 0, 230, 0.35) 35%, rgba(0, 255, 213, 0.35) 45%, rgba(255, 238, 0, 0.3) 55%, transparent 70%);
    background-size: 250% 250%; mix-blend-mode: color-dodge;
    animation: dzfx-holo 1.6s linear infinite;
}
@keyframes dzfx-holo { from { background-position: 120% 0; } to { background-position: -120% 0; } }
`,
    glitch: `
${HOVER} ${POSTER_BOX} { animation: dzfx-glitch 1.2s steps(1) infinite; }
@keyframes dzfx-glitch {
    0%, 70%, 100% { transform: none; filter: none; }
    72% { transform: translate(3px, -1px) skewX(-3deg); filter: drop-shadow(-3px 0 0 #ff00c8) drop-shadow(3px 0 0 #00f0ff); }
    76% { transform: translate(-3px, 1px) skewX(2deg); filter: drop-shadow(3px 0 0 #ff00c8) drop-shadow(-3px 0 0 #00f0ff); }
    80% { transform: translate(1px, 0); filter: drop-shadow(-2px 0 0 #00f0ff); }
}
`,
    flip: `
${POSTER} ${POSTER_BOX} { transition: transform 700ms cubic-bezier(.2,.8,.2,1); transform-style: preserve-3d; }
${HOVER} ${POSTER_BOX} { transform: perspective(800px) rotateY(360deg) scale(1.05); }
`,
};

// "follow" tilt: lean the hovered poster toward the mouse
let followTarget: HTMLElement | null = null;
const resetFollow = () => {
    if (followTarget) {
        followTarget.style.removeProperty('--dz-rx');
        followTarget.style.removeProperty('--dz-ry');
        followTarget.style.removeProperty('--dz-s');
        followTarget = null;
    }
};
const onFollowMove = (event: PointerEvent) => {
    if (getFx().poster !== 'follow') return;
    const target = event.target instanceof Element ? event.target.closest(POSTER)?.querySelector<HTMLElement>(POSTER_BOX) ?? null : null;
    if (target !== followTarget) resetFollow();
    if (!target) return;
    followTarget = target;
    const rect = target.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    target.style.setProperty('--dz-rx', `${(-y * 18).toFixed(2)}deg`);
    target.style.setProperty('--dz-ry', `${(x * 22).toFixed(2)}deg`);
    target.style.setProperty('--dz-s', '1.06');
};

// ---------------------------------------------------------------- cursors

const svgUrl = (svg: string) => `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;

const glowFilter = (id: string, color: string) => `<defs><filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="0" stdDeviation="1.4" flood-color="${color}" flood-opacity="0.95"/></filter></defs>`;

// returns [normal cursor, cursor over clickable things]
const cursorImages = (style: string, color: string): [string, string] | null => {
    const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${glowFilter('g', color)}${body}</svg>`;
    switch (style) {
        case 'neon-arrow': {
            const arrow = (fill: string) => svg(`<path filter="url(#g)" d="M4 3 L4 24 L10 18.5 L14 27 L17.5 25.5 L13.6 17 L21.5 17 Z" fill="${fill}" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>`);
            return [`${svgUrl(arrow('#0b0b14'))} 4 3`, `${svgUrl(arrow(color))} 4 3`];
        }
        case 'orb': {
            const orb = (r: number) => svg(`<circle cx="16" cy="16" r="${r}" fill="${color}" filter="url(#g)"/><circle cx="16" cy="16" r="${Math.max(1.5, r - 3)}" fill="#ffffff" opacity="0.85"/>`);
            return [`${svgUrl(orb(5))} 16 16`, `${svgUrl(orb(7.5))} 16 16`];
        }
        case 'ring': {
            const ring = (r: number, dot: boolean) => svg(`<circle cx="16" cy="16" r="${r}" fill="none" stroke="${color}" stroke-width="2.2" filter="url(#g)"/>${dot ? `<circle cx="16" cy="16" r="2" fill="${color}"/>` : ''}`);
            return [`${svgUrl(ring(8, true))} 16 16`, `${svgUrl(ring(11, true))} 16 16`];
        }
        case 'crosshair': {
            const cross = (gap: number) => svg(`<g stroke="${color}" stroke-width="2" stroke-linecap="round" filter="url(#g)"><line x1="16" y1="3" x2="16" y2="${16 - gap}"/><line x1="16" y1="${16 + gap}" x2="16" y2="29"/><line x1="3" y1="16" x2="${16 - gap}" y2="16"/><line x1="${16 + gap}" y1="16" x2="29" y2="16"/></g><circle cx="16" cy="16" r="1.6" fill="${color}"/>`);
            return [`${svgUrl(cross(4))} 16 16`, `${svgUrl(cross(7))} 16 16`];
        }
        case 'pixel': {
            const rows = ['1', '11', '1c1', '1cc1', '1ccc1', '1cccc1', '1ccccc1', '1cccccc1', '1ccccccc1', '1cccc11111', '1cc1cc1', '1c1 1cc1', '11  1cc1', '1    1cc1', '     1cc1', '      11'];
            const pixels = (fill: string) => rows.map((row, y) => row.split('').map((cell, x) => cell === ' ' ? '' : `<rect x="${x * 2}" y="${y * 2}" width="2" height="2" fill="${cell === '1' ? color : fill}"/>`).join('')).join('');
            return [`${svgUrl(svg(pixels('#0b0b14')))} 0 0`, `${svgUrl(svg(pixels('#ffffff')))} 0 0`];
        }
        case 'diamond': {
            const diamond = (s: number, fill: string) => svg(`<path d="M16 ${16 - s} L${16 + s} 16 L16 ${16 + s} L${16 - s} 16 Z" fill="${fill}" stroke="${color}" stroke-width="2" filter="url(#g)"/>`);
            return [`${svgUrl(diamond(7, 'none'))} 16 16`, `${svgUrl(diamond(9, color))} 16 16`];
        }
        case 'bolt': {
            const bolt = (fill: string) => svg(`<path d="M18 2 L6 18 L14 18 L11 30 L25 12 L16.5 12 L20 2 Z" fill="${fill}" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" filter="url(#g)"/>`);
            return [`${svgUrl(bolt('#0b0b14'))} 18 2`, `${svgUrl(bolt(color))} 18 2`];
        }
        default:
            return null;
    }
};

let lastCursorKey = '';
const applyCursor = () => {
    const fx = getFx();
    const color = fx.cursorColor === 'theme' ? themeColors().accent : fx.cursorColor;
    const key = `${fx.cursor}|${color}`;
    if (key === lastCursorKey) return;
    lastCursorKey = key;
    const images = cursorImages(fx.cursor, color);
    if (images === null) {
        writeStyle('dzmz-cursor', '');
        return;
    }
    const [normal, pointer] = images;
    writeStyle('dzmz-cursor', `
html, body, body * { cursor: ${normal}, auto !important; }
a, a *, button, button *, [role="button"], [role="button"] *, [role="tab"], [role="switch"], [role="menuitem"], select, label,
[class*="button"], [class*="button"] *, [class*="meta-item-container-"], [class*="meta-item-container-"] * { cursor: ${pointer}, pointer !important; }
input[type="text"], input[type="search"], input[type="email"], input[type="password"], input:not([type]), textarea { cursor: text !important; }
${'[class*="player-container-"]'}, ${'[class*="player-container-"]'} * { cursor: auto !important; }
`);
};

// ---------------------------------------------------------------- canvas: trails + clicks

type Particle = {
    x: number, y: number, vx: number, vy: number,
    life: number, maxLife: number, size: number,
    color: string, kind: 'dot' | 'ring' | 'rect' | 'star' | 'smoke',
    gravity: number, spin?: number, angle?: number, width?: number,
};

let canvas: HTMLCanvasElement | null = null;
let context: CanvasRenderingContext2D | null = null;
let particles: Particle[] = [];
let points: { x: number, y: number, t: number }[] = [];
let mouse = { x: -100, y: -100, sx: -100, sy: -100, moved: 0 };
let running = false;
let hue = 0;

const ensureCanvas = () => {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.id = 'dzmz-fx-canvas';
    Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '100000' });
    document.body.appendChild(canvas);
    context = canvas.getContext('2d');
    resize();
};

const resize = () => {
    if (!canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * ratio);
    canvas.height = Math.floor(window.innerHeight * ratio);
    context?.setTransform(ratio, 0, 0, ratio, 0, 0);
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);

const spawnTrail = (x: number, y: number, dx: number, dy: number) => {
    const fx = getFx();
    const { accent, action } = themeColors();
    const speed = Math.min(40, Math.hypot(dx, dy));
    if (fx.trail === 'sparkles') {
        for (let i = 0; i < Math.ceil(speed / 8) + 1; i++) {
            particles.push({ x: x + rand(-4, 4), y: y + rand(-4, 4), vx: rand(-0.6, 0.6), vy: rand(-0.6, 0.6), life: 0, maxLife: rand(25, 45), size: rand(1.5, 3.5), color: Math.random() < 0.5 ? accent : action, kind: 'star', gravity: 0.02, angle: rand(0, Math.PI) });
        }
    } else if (fx.trail === 'rainbow') {
        for (let i = 0; i < Math.ceil(speed / 6) + 1; i++) {
            hue = (hue + 7) % 360;
            particles.push({ x, y, vx: rand(-0.4, 0.4), vy: rand(-0.4, 0.4), life: 0, maxLife: 40, size: rand(3, 6), color: `hsl(${hue} 100% 60%)`, kind: 'dot', gravity: 0 });
        }
    } else if (fx.trail === 'smoke') {
        particles.push({ x, y, vx: rand(-0.3, 0.3) - dx * 0.02, vy: rand(-0.8, -0.2), life: 0, maxLife: 60, size: rand(6, 12), color: Math.random() < 0.6 ? accent : action, kind: 'smoke', gravity: -0.005 });
    }
};

const burst = (x: number, y: number) => {
    const fx = getFx();
    const { accent, action } = themeColors();
    switch (fx.click) {
        case 'ripple':
            particles.push({ x, y, vx: 0, vy: 0, life: 0, maxLife: 32, size: 4, color: accent, kind: 'ring', gravity: 0, width: 3 });
            particles.push({ x, y, vx: 0, vy: 0, life: -6, maxLife: 32, size: 2, color: action, kind: 'ring', gravity: 0, width: 2 });
            break;
        case 'sparks':
            for (let i = 0; i < 22; i++) {
                const angle = rand(0, Math.PI * 2);
                const speed = rand(2, 6.5);
                particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1, life: 0, maxLife: rand(25, 40), size: rand(1.5, 3), color: Math.random() < 0.5 ? accent : action, kind: 'dot', gravity: 0.18 });
            }
            break;
        case 'shockwave':
            particles.push({ x, y, vx: 0, vy: 0, life: 0, maxLife: 26, size: 2, color: '#ffffff', kind: 'ring', gravity: 0, width: 5 });
            particles.push({ x, y, vx: 0, vy: 0, life: -3, maxLife: 34, size: 2, color: accent, kind: 'ring', gravity: 0, width: 3 });
            particles.push({ x, y, vx: 0, vy: 0, life: -8, maxLife: 40, size: 2, color: action, kind: 'ring', gravity: 0, width: 2 });
            break;
        case 'confetti':
            for (let i = 0; i < 30; i++) {
                const angle = rand(-Math.PI, 0);
                const speed = rand(3, 8);
                particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0, maxLife: rand(50, 80), size: rand(4, 8), color: `hsl(${Math.floor(rand(0, 360))} 95% 60%)`, kind: 'rect', gravity: 0.22, spin: rand(-0.3, 0.3), angle: rand(0, Math.PI) });
            }
            break;
        case 'stars':
            for (let i = 0; i < 12; i++) {
                const angle = (i / 12) * Math.PI * 2;
                particles.push({ x, y, vx: Math.cos(angle) * 4.2, vy: Math.sin(angle) * 4.2, life: 0, maxLife: 36, size: rand(3.5, 5.5), color: i % 2 ? accent : action, kind: 'star', gravity: 0.05, spin: 0.15, angle: 0 });
            }
            break;
        default:
            break;
    }
    start();
};

const drawStar = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number) => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
        const radius = i % 2 === 0 ? r : r * 0.4;
        const a = angle + (i * Math.PI) / 4;
        ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
    }
    ctx.closePath();
    ctx.fill();
};

const frame = () => {
    if (!canvas || !context) {
        running = false;
        return;
    }
    const ctx = context;
    const fx = getFx();
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    if (inPlayer()) {
        particles = [];
        points = [];
        running = false;
        return;
    }

    const { accent, action } = themeColors();
    ctx.globalCompositeOperation = 'lighter';

    // smooth follower for glow / comet
    mouse.sx += (mouse.x - mouse.sx) * 0.25;
    mouse.sy += (mouse.y - mouse.sy) * 0.25;
    mouse.moved = Math.max(0, mouse.moved - 1);

    if (fx.trail === 'glow' && mouse.x >= 0) {
        const gradient = ctx.createRadialGradient(mouse.sx, mouse.sy, 0, mouse.sx, mouse.sy, 70);
        gradient.addColorStop(0, `${accent}66`);
        gradient.addColorStop(0.4, `${action}22`);
        gradient.addColorStop(1, 'transparent');
        ctx.fillStyle = gradient;
        ctx.fillRect(mouse.sx - 70, mouse.sy - 70, 140, 140);
    }

    if (fx.trail === 'comet') {
        const now = performance.now();
        points = points.filter((point) => now - point.t < 260);
        for (let i = 1; i < points.length; i++) {
            const t = i / points.length;
            ctx.strokeStyle = i > points.length / 2 ? accent : action;
            ctx.globalAlpha = t;
            ctx.lineWidth = 1 + t * 7;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(points[i - 1].x, points[i - 1].y);
            ctx.lineTo(points[i].x, points[i].y);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    particles = particles.filter((p) => p.life < p.maxLife);
    for (const p of particles) {
        p.life++;
        if (p.life < 0) continue;
        p.vy += p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.97;
        if (p.spin) p.angle = (p.angle ?? 0) + p.spin;
        const progress = p.life / p.maxLife;
        const alpha = 1 - progress;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        switch (p.kind) {
            case 'dot':
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * (1 - progress * 0.5), 0, Math.PI * 2);
                ctx.fill();
                break;
            case 'smoke': {
                const radius = p.size * (1 + progress * 2.5);
                const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
                gradient.addColorStop(0, p.color);
                gradient.addColorStop(1, 'transparent');
                ctx.globalAlpha = Math.max(0, alpha * 0.35);
                ctx.fillStyle = gradient;
                ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
                break;
            }
            case 'ring':
                ctx.lineWidth = (p.width ?? 2) * (1 - progress * 0.7);
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size + progress * 55, 0, Math.PI * 2);
                ctx.stroke();
                break;
            case 'rect':
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.angle ?? 0);
                ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
                ctx.restore();
                break;
            case 'star':
                drawStar(ctx, p.x, p.y, p.size, p.angle ?? 0);
                break;
        }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    const trailIdle = fx.trail === 'none' || (mouse.moved === 0 && Math.hypot(mouse.x - mouse.sx, mouse.y - mouse.sy) < 0.5 && fx.trail !== 'glow');
    if (particles.length === 0 && points.length <= 1 && trailIdle && fx.trail !== 'glow') {
        running = false;
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        return;
    }
    if (fx.trail === 'glow' && mouse.moved === 0 && particles.length === 0 && Math.hypot(mouse.x - mouse.sx, mouse.y - mouse.sy) < 0.5) {
        // keep the glow drawn but stop animating until the mouse moves again
        running = false;
        return;
    }
    requestAnimationFrame(frame);
};

const start = () => {
    if (running) return;
    ensureCanvas();
    running = true;
    requestAnimationFrame(frame);
};

const onPointerMove = (event: PointerEvent) => {
    onFollowMove(event);
    const fx = getFx();
    if (fx.trail === 'none' || reducedMotion() || event.pointerType === 'touch') return;
    const dx = event.clientX - mouse.x;
    const dy = event.clientY - mouse.y;
    if (mouse.x < 0) {
        mouse.sx = event.clientX;
        mouse.sy = event.clientY;
    }
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    mouse.moved = 20;
    if (fx.trail === 'comet') points.push({ x: event.clientX, y: event.clientY, t: performance.now() });
    else spawnTrail(event.clientX, event.clientY, dx, dy);
    start();
};

const onPointerDown = (event: PointerEvent) => {
    if (getFx().click === 'none' || reducedMotion() || inPlayer()) return;
    ensureCanvas();
    burst(event.clientX, event.clientY);
};

const onPointerLeave = () => {
    mouse.x = -100;
    mouse.y = -100;
    resetFollow();
};

// ---------------------------------------------------------------- apply

export const applyFx = () => {
    const fx = getFx();
    writeStyle('dzmz-poster-style', reducedMotion() && fx.poster !== 'neon' ? '' : (POSTER_CSS[fx.poster] ?? ''));
    if (fx.poster !== 'follow') resetFollow();
    applyCursor();
    if (fx.trail === 'none' && fx.click === 'none') {
        particles = [];
        points = [];
        context?.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
};

let initialized = false;
export const initFx = () => {
    if (initialized || typeof window === 'undefined') return;
    initialized = true;
    applyFx();
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('resize', resize);
    // the theme can change at any time: refresh cursor colors that follow it
    const themeStyle = () => document.getElementById('theme');
    const observer = new MutationObserver(() => {
        colorCache.at = 0;
        applyCursor();
    });
    const watch = () => {
        const style = themeStyle();
        if (style) observer.observe(style, { childList: true, characterData: true, subtree: true });
    };
    watch();
    setTimeout(watch, 2000);
};
