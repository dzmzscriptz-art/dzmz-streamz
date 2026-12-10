import React, { useEffect, useRef } from 'react';
import styles from './DzmzExtras.less';

// Live backgrounds that are not posters. Each one is drawn on a single canvas,
// in the current theme's colors, and stops drawing while the window is hidden.

export type SceneId = 'neon-grid' | 'rain-glass' | 'cinema' | 'fireflies' | 'lava' | 'matrix' | 'snow' | 'ocean' | 'constellations' | 'smoke';

type RGB = [number, number, number];
type Palette = { accent: RGB, action: RGB, bg: RGB, bg2: RGB, fg: RGB };
type Frame = { ctx: CanvasRenderingContext2D, w: number, h: number, t: number, dt: number, lean: { x: number, y: number }, palette: Palette };
type Scene = { scale?: number, init?: (w: number, h: number) => void, draw: (frame: Frame) => void };

const rgba = ([r, g, b]: RGB, a: number) => `rgba(${r}, ${g}, ${b}, ${a})`;
const mix = (a: RGB, b: RGB, amount: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * amount)) as RGB;
const rand = (min: number, max: number) => min + Math.random() * (max - min);

const readPalette = (): Palette => {
    const style = getComputedStyle(document.documentElement);
    const read = (name: string, fallback: RGB): RGB => {
        const match = style.getPropertyValue(name).match(/(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
        return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : fallback;
    };
    return {
        accent: read('--accent-background-color', [125, 249, 255]),
        action: read('--action-background-color', [179, 136, 255]),
        bg: read('--background-color-primary', [10, 10, 20]),
        bg2: read('--background-color-secondary', [25, 20, 45]),
        fg: read('--foreground-color-primary', [255, 255, 255]),
    };
};

// ---------- 1. synthwave neon grid ----------
const neonGrid = (): Scene => ({
    draw: ({ ctx, w, h, t, lean, palette }) => {
        ctx.clearRect(0, 0, w, h);
        const horizon = h * (0.55 + lean.y * 0.05);
        const sky = ctx.createLinearGradient(0, 0, 0, horizon);
        sky.addColorStop(0, rgba(palette.bg, 0));
        sky.addColorStop(1, rgba(mix(palette.action, palette.bg, 0.4), 0.55));
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, horizon);
        // striped sun
        const cx = w / 2 - lean.x * w * 0.08;
        const radius = Math.min(w, h) * 0.18;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, horizon, radius, Math.PI, 0);
        ctx.clip();
        const sun = ctx.createLinearGradient(0, horizon - radius, 0, horizon);
        sun.addColorStop(0, rgba(palette.accent, 0.9));
        sun.addColorStop(1, rgba(palette.action, 0.9));
        ctx.fillStyle = sun;
        ctx.fillRect(cx - radius, horizon - radius, radius * 2, radius);
        ctx.fillStyle = rgba(palette.bg, 1);
        for (let i = 0; i < 6; i++) {
            const y = horizon - radius * (0.08 + i * 0.13) - ((t * 12) % (radius * 0.13));
            ctx.fillRect(cx - radius, y, radius * 2, 2 + i * 1.2);
        }
        ctx.restore();
        // floor
        const floor = ctx.createLinearGradient(0, horizon, 0, h);
        floor.addColorStop(0, rgba(palette.bg, 0.9));
        floor.addColorStop(1, rgba(mix(palette.bg, palette.action, 0.15), 0.9));
        ctx.fillStyle = floor;
        ctx.fillRect(0, horizon, w, h - horizon);
        ctx.strokeStyle = rgba(palette.accent, 0.7);
        ctx.shadowColor = rgba(palette.accent, 1);
        ctx.shadowBlur = 8;
        ctx.lineWidth = 1.5;
        const vanishX = cx;
        for (let i = -20; i <= 20; i++) {
            ctx.beginPath();
            ctx.moveTo(vanishX, horizon);
            ctx.lineTo(vanishX + i * w * 0.12, h);
            ctx.stroke();
        }
        const offset = (t * 0.35) % 1;
        for (let i = 0; i < 14; i++) {
            const p = (i + offset) / 14;
            const y = horizon + (h - horizon) * p * p;
            ctx.globalAlpha = Math.min(1, p * 2);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
    },
});

// ---------- 2. rain on glass ----------
const rainGlass = (): Scene => {
    let lights: { x: number, y: number, r: number, color: RGB, phase: number }[] = [];
    let drops: { x: number, y: number, r: number, speed: number, trail: number }[] = [];
    let beads: { x: number, y: number, r: number }[] = [];
    return {
        init: (w, h) => {
            const colors: RGB[] = [[255, 190, 90], [255, 120, 150], [120, 200, 255], [255, 255, 220]];
            lights = Array.from({ length: 60 }, () => ({ x: rand(0, w), y: rand(h * 0.3, h), r: rand(15, 55), color: colors[Math.floor(Math.random() * colors.length)], phase: rand(0, 6) }));
            drops = Array.from({ length: 45 }, () => ({ x: rand(0, w), y: rand(-h, h), r: rand(2, 5), speed: rand(30, 120), trail: rand(20, 80) }));
            beads = Array.from({ length: 220 }, () => ({ x: rand(0, w), y: rand(0, h), r: rand(0.8, 2.6) }));
        },
        draw: ({ ctx, w, h, t, dt, lean, palette }) => {
            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = rgba(palette.bg, 0.35);
            ctx.fillRect(0, 0, w, h);
            lights.forEach((light) => {
                const glow = ctx.createRadialGradient(light.x - lean.x * 30, light.y - lean.y * 20, 0, light.x - lean.x * 30, light.y - lean.y * 20, light.r);
                const a = 0.18 + Math.sin(t * 0.8 + light.phase) * 0.05;
                glow.addColorStop(0, rgba(light.color, a));
                glow.addColorStop(1, rgba(light.color, 0));
                ctx.fillStyle = glow;
                ctx.fillRect(light.x - light.r - 40, light.y - light.r - 40, light.r * 2 + 80, light.r * 2 + 80);
            });
            ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
            beads.forEach((bead) => {
                ctx.beginPath();
                ctx.arc(bead.x, bead.y, bead.r, 0, Math.PI * 2);
                ctx.fill();
            });
            drops.forEach((drop) => {
                drop.y += drop.speed * dt * (0.6 + Math.sin(t * 2 + drop.x) * 0.4);
                drop.x += Math.sin(t * 3 + drop.y * 0.05) * 0.2;
                if (drop.y > h + 20) {
                    drop.y = rand(-80, -10);
                    drop.x = rand(0, w);
                }
                const trail = ctx.createLinearGradient(0, drop.y - drop.trail, 0, drop.y);
                trail.addColorStop(0, 'rgba(255, 255, 255, 0)');
                trail.addColorStop(1, 'rgba(255, 255, 255, 0.22)');
                ctx.strokeStyle = trail;
                ctx.lineWidth = drop.r * 0.9;
                ctx.beginPath();
                ctx.moveTo(drop.x, drop.y - drop.trail);
                ctx.lineTo(drop.x, drop.y);
                ctx.stroke();
                ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
                ctx.beginPath();
                ctx.arc(drop.x, drop.y, drop.r, 0, Math.PI * 2);
                ctx.fill();
            });
        },
    };
};

// ---------- 3. cinema projector ----------
const cinema = (): Scene => {
    let dust: { x: number, y: number, r: number, vx: number, vy: number }[] = [];
    return {
        init: (w, h) => {
            dust = Array.from({ length: 140 }, () => ({ x: rand(0, w), y: rand(0, h), r: rand(0.5, 2), vx: rand(-6, 6), vy: rand(-4, 4) }));
        },
        draw: ({ ctx, w, h, t, dt, lean, palette }) => {
            ctx.clearRect(0, 0, w, h);
            const sx = w * (0.5 + lean.x * 0.1);
            const sy = -h * 0.05;
            const flicker = 0.85 + Math.sin(t * 23) * 0.04 + Math.sin(t * 7.3) * 0.05;
            // the beam
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(sx - 20, sy);
            ctx.lineTo(sx + w * 0.42, h);
            ctx.lineTo(sx - w * 0.42, h);
            ctx.closePath();
            const beam = ctx.createLinearGradient(sx, sy, sx, h);
            beam.addColorStop(0, rgba(mix(palette.fg, palette.accent, 0.3), 0.32 * flicker));
            beam.addColorStop(1, rgba(mix(palette.fg, palette.accent, 0.3), 0.03));
            ctx.fillStyle = beam;
            ctx.fill();
            ctx.clip();
            // dust floating in the light
            dust.forEach((speck) => {
                speck.x += speck.vx * dt;
                speck.y += speck.vy * dt;
                if (speck.x < 0) speck.x = w;
                if (speck.x > w) speck.x = 0;
                if (speck.y < 0) speck.y = h;
                if (speck.y > h) speck.y = 0;
                ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + Math.sin(t * 2 + speck.x) * 0.25})`;
                ctx.beginPath();
                ctx.arc(speck.x, speck.y, speck.r, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.restore();
            // film grain
            ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
            for (let i = 0; i < 300; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 1.2, 1.2);
            // an occasional scratch
            if (Math.sin(t * 1.7) > 0.97) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
                ctx.fillRect(rand(0, w), 0, 1, h);
            }
        },
    };
};

// ---------- 4. fireflies ----------
const fireflies = (): Scene => {
    let flies: { x: number, y: number, phase: number, speed: number, size: number, hue: number }[] = [];
    return {
        init: (w, h) => {
            flies = Array.from({ length: 70 }, () => ({ x: rand(0, w), y: rand(0, h), phase: rand(0, 100), speed: rand(8, 22), size: rand(1.5, 3.5), hue: Math.random() }));
        },
        draw: ({ ctx, w, h, t, dt, lean, palette }) => {
            ctx.clearRect(0, 0, w, h);
            flies.forEach((fly) => {
                fly.x += Math.cos(t * 0.3 + fly.phase) * fly.speed * dt;
                fly.y += Math.sin(t * 0.4 + fly.phase * 1.3) * fly.speed * dt;
                if (fly.x < -20) fly.x = w + 20;
                if (fly.x > w + 20) fly.x = -20;
                if (fly.y < -20) fly.y = h + 20;
                if (fly.y > h + 20) fly.y = -20;
                const pulse = Math.max(0, Math.sin(t * 1.5 + fly.phase));
                const x = fly.x - lean.x * 40 * fly.size;
                const y = fly.y - lean.y * 30 * fly.size;
                const color = mix(palette.accent, [255, 240, 150], fly.hue);
                const glow = ctx.createRadialGradient(x, y, 0, x, y, fly.size * 8);
                glow.addColorStop(0, rgba(color, 0.9 * pulse));
                glow.addColorStop(1, rgba(color, 0));
                ctx.fillStyle = glow;
                ctx.fillRect(x - fly.size * 8, y - fly.size * 8, fly.size * 16, fly.size * 16);
            });
        },
    };
};

// ---------- 5. lava lamp ----------
const lava = (): Scene => {
    let blobs: { x: number, y: number, r: number, speed: number, phase: number, color: 0 | 1 }[] = [];
    return {
        scale: 0.25, // drawn small and blurred up: cheap and soft
        init: (w, h) => {
            blobs = Array.from({ length: 9 }, (_, i) => ({ x: rand(0.15, 0.85) * w, y: rand(0, h), r: rand(0.12, 0.22) * Math.min(w, h) * 1.4, speed: rand(0.05, 0.12), phase: rand(0, 6), color: (i % 2) as 0 | 1 }));
        },
        draw: ({ ctx, w, h, t, lean, palette }) => {
            ctx.clearRect(0, 0, w, h);
            ctx.globalCompositeOperation = 'lighter';
            blobs.forEach((blob) => {
                const y = h / 2 + Math.sin(t * blob.speed + blob.phase) * h * 0.55;
                const x = blob.x + Math.sin(t * blob.speed * 0.7 + blob.phase) * w * 0.08 - lean.x * w * 0.05;
                const color = blob.color === 0 ? palette.accent : palette.action;
                const glow = ctx.createRadialGradient(x, y, 0, x, y, blob.r);
                glow.addColorStop(0, rgba(color, 0.55));
                glow.addColorStop(0.6, rgba(color, 0.25));
                glow.addColorStop(1, rgba(color, 0));
                ctx.fillStyle = glow;
                ctx.fillRect(x - blob.r, y - blob.r, blob.r * 2, blob.r * 2);
            });
            ctx.globalCompositeOperation = 'source-over';
        },
    };
};

// ---------- 6. matrix code rain ----------
const matrix = (): Scene => {
    const glyphs = 'アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEFZ#$%&*+=<>';
    const size = 16;
    let columns: { y: number, speed: number, length: number, chars: string[] }[] = [];
    return {
        init: (w) => {
            columns = Array.from({ length: Math.ceil(w / size) }, () => ({
                y: rand(-60, 0),
                speed: rand(6, 16),
                length: Math.floor(rand(8, 26)),
                chars: Array.from({ length: 40 }, () => glyphs[Math.floor(Math.random() * glyphs.length)]),
            }));
        },
        draw: ({ ctx, w, h, dt, palette }) => {
            ctx.clearRect(0, 0, w, h);
            ctx.font = `${size}px monospace`;
            ctx.textBaseline = 'top';
            columns.forEach((column, index) => {
                column.y += column.speed * dt;
                if ((column.y - column.length) * size > h) {
                    column.y = rand(-20, 0);
                    column.speed = rand(6, 16);
                }
                if (Math.random() < 0.05) column.chars[Math.floor(Math.random() * column.chars.length)] = glyphs[Math.floor(Math.random() * glyphs.length)];
                const head = Math.floor(column.y);
                for (let k = 0; k < column.length; k++) {
                    const row = head - k;
                    if (row < 0 || row * size > h) continue;
                    const fade = 1 - k / column.length;
                    ctx.fillStyle = k === 0 ? rgba([235, 255, 245], 0.95) : rgba(palette.accent, fade * 0.75);
                    ctx.fillText(column.chars[row % column.chars.length], index * size, row * size);
                }
            });
        },
    };
};

// ---------- 7. snowfall ----------
const snow = (): Scene => {
    let flakes: { x: number, y: number, r: number, depth: number, drift: number }[] = [];
    return {
        init: (w, h) => {
            flakes = Array.from({ length: 220 }, () => {
                const depth = Math.random();
                return { x: rand(0, w), y: rand(0, h), r: 0.6 + depth * 2.8, depth, drift: rand(0, 6) };
            });
        },
        draw: ({ ctx, w, h, t, dt, lean }) => {
            ctx.clearRect(0, 0, w, h);
            flakes.forEach((flake) => {
                flake.y += (15 + flake.depth * 45) * dt;
                flake.x += (Math.sin(t * 0.6 + flake.drift) * 12 - lean.x * 30 * flake.depth) * dt;
                if (flake.y > h + 5) {
                    flake.y = -5;
                    flake.x = rand(0, w);
                }
                if (flake.x < -5) flake.x = w + 5;
                if (flake.x > w + 5) flake.x = -5;
                ctx.fillStyle = `rgba(255, 255, 255, ${0.3 + flake.depth * 0.6})`;
                ctx.beginPath();
                ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
                ctx.fill();
            });
        },
    };
};

// ---------- 8. ocean waves ----------
const ocean = (): Scene => ({
    draw: ({ ctx, w, h, t, lean, palette }) => {
        ctx.clearRect(0, 0, w, h);
        const layers = 5;
        for (let layer = 0; layer < layers; layer++) {
            const p = layer / (layers - 1);
            const base = h * (0.58 + p * 0.3) + lean.y * 20 * p;
            const amplitude = 10 + p * 22;
            const length = 0.004 - p * 0.0015;
            const speed = 0.4 + p * 0.5;
            const color = mix(mix(palette.action, palette.accent, p), palette.bg, 0.35 - p * 0.2);
            ctx.fillStyle = rgba(color, 0.22 + p * 0.18);
            ctx.beginPath();
            ctx.moveTo(0, h);
            for (let x = 0; x <= w + 10; x += 10) {
                const y = base + Math.sin(x * length + t * speed + layer) * amplitude + Math.sin(x * length * 2.3 - t * speed * 0.7) * amplitude * 0.35 - lean.x * 15 * p;
                ctx.lineTo(x, y);
            }
            ctx.lineTo(w, h);
            ctx.closePath();
            ctx.fill();
        }
    },
});

// ---------- 9. constellations ----------
const constellations = (): Scene => {
    let stars: { x: number, y: number, vx: number, vy: number, r: number, phase: number }[] = [];
    return {
        init: (w, h) => {
            const count = Math.round(Math.min(130, (w * h) / 14000));
            stars = Array.from({ length: count }, () => ({ x: rand(0, w), y: rand(0, h), vx: rand(-6, 6), vy: rand(-6, 6), r: rand(0.8, 2.2), phase: rand(0, 6) }));
        },
        draw: ({ ctx, w, h, t, dt, lean, palette }) => {
            ctx.clearRect(0, 0, w, h);
            const reach = 150;
            stars.forEach((star) => {
                star.x += star.vx * dt;
                star.y += star.vy * dt;
                if (star.x < 0 || star.x > w) star.vx *= -1;
                if (star.y < 0 || star.y > h) star.vy *= -1;
            });
            const ox = -lean.x * 40;
            const oy = -lean.y * 30;
            ctx.lineWidth = 1;
            for (let i = 0; i < stars.length; i++) {
                for (let j = i + 1; j < stars.length; j++) {
                    const dx = stars[i].x - stars[j].x;
                    const dy = stars[i].y - stars[j].y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    if (distance < reach) {
                        ctx.strokeStyle = rgba(palette.accent, (1 - distance / reach) * 0.35);
                        ctx.beginPath();
                        ctx.moveTo(stars[i].x + ox, stars[i].y + oy);
                        ctx.lineTo(stars[j].x + ox, stars[j].y + oy);
                        ctx.stroke();
                    }
                }
            }
            stars.forEach((star) => {
                ctx.fillStyle = `rgba(255, 255, 255, ${0.5 + Math.sin(t * 2 + star.phase) * 0.4})`;
                ctx.beginPath();
                ctx.arc(star.x + ox, star.y + oy, star.r, 0, Math.PI * 2);
                ctx.fill();
            });
        },
    };
};

// ---------- 10. smoke ----------
const smoke = (): Scene => {
    let puffs: { x: number, y: number, r: number, vx: number, vy: number, life: number, max: number, color: 0 | 1 }[] = [];
    const spawn = (w: number, h: number, fresh = false) => ({
        x: rand(0, w),
        y: fresh ? rand(0, h) : h + rand(20, 120),
        r: rand(60, 140),
        vx: rand(-8, 8),
        vy: rand(-22, -10),
        life: fresh ? rand(0, 12) : 0,
        max: rand(14, 24),
        color: (Math.random() < 0.5 ? 0 : 1) as 0 | 1,
    });
    let size = { w: 0, h: 0 };
    return {
        scale: 0.5,
        init: (w, h) => {
            size = { w, h };
            puffs = Array.from({ length: 34 }, () => spawn(w, h, true));
        },
        draw: ({ ctx, w, h, t, dt, lean, palette }) => {
            ctx.clearRect(0, 0, w, h);
            puffs.forEach((puff, index) => {
                puff.life += dt;
                puff.x += (puff.vx + Math.sin(t * 0.3 + index) * 6 - lean.x * 20) * dt;
                puff.y += puff.vy * dt;
                if (puff.life > puff.max || puff.y < -puff.r * 2) puffs[index] = spawn(size.w, size.h);
                const p = puff.life / puff.max;
                const alpha = Math.sin(Math.PI * Math.min(1, p)) * 0.16;
                const radius = puff.r * (1 + p * 1.6);
                const color = puff.color === 0 ? palette.accent : mix(palette.fg, palette.action, 0.5);
                const glow = ctx.createRadialGradient(puff.x, puff.y, 0, puff.x, puff.y, radius);
                glow.addColorStop(0, rgba(color, alpha));
                glow.addColorStop(1, rgba(color, 0));
                ctx.fillStyle = glow;
                ctx.fillRect(puff.x - radius, puff.y - radius, radius * 2, radius * 2);
            });
        },
    };
};

const SCENES: Record<SceneId, () => Scene> = {
    'neon-grid': neonGrid,
    'rain-glass': rainGlass,
    'cinema': cinema,
    'fireflies': fireflies,
    'lava': lava,
    'matrix': matrix,
    'snow': snow,
    'ocean': ocean,
    'constellations': constellations,
    'smoke': smoke,
};

export const isScene = (value: string): value is SceneId => Object.prototype.hasOwnProperty.call(SCENES, value);

export const SceneCanvas = ({ scene, follow }: { scene: SceneId, follow: boolean }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const followRef = useRef(follow);
    followRef.current = follow;

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return undefined;
        const current = SCENES[scene]();
        const scale = current.scale ?? 1;
        let palette = readPalette();
        let w = 0;
        let h = 0;
        const resize = () => {
            w = Math.max(1, Math.round(canvas.clientWidth * scale));
            h = Math.max(1, Math.round(canvas.clientHeight * scale));
            canvas.width = w;
            canvas.height = h;
            current.init?.(w, h);
        };
        resize();
        window.addEventListener('resize', resize);
        // the theme may change while it is running
        const paletteTimer = window.setInterval(() => {
            palette = readPalette();
        }, 2000);
        const target = { x: 0, y: 0 };
        const lean = { x: 0, y: 0 };
        const onMove = (event: PointerEvent) => {
            target.x = event.clientX / window.innerWidth - 0.5;
            target.y = event.clientY / window.innerHeight - 0.5;
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
        let frame = 0;
        let last = performance.now();
        const start = last;
        const loop = (now: number) => {
            frame = requestAnimationFrame(loop);
            if (document.hidden) {
                last = now;
                return;
            }
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            const goal = followRef.current ? target : { x: 0, y: 0 };
            lean.x += (goal.x - lean.x) * 0.05;
            lean.y += (goal.y - lean.y) * 0.05;
            ctx.save();
            current.draw({ ctx, w, h, t: (now - start) / 1000, dt: still ? 0 : dt, lean, palette });
            ctx.restore();
            if (still) cancelAnimationFrame(frame);
        };
        frame = requestAnimationFrame(loop);
        return () => {
            cancelAnimationFrame(frame);
            window.clearInterval(paletteTimer);
            window.removeEventListener('resize', resize);
            window.removeEventListener('pointermove', onMove);
        };
    }, [scene]);

    return <canvas ref={canvasRef} className={`${styles['scene']} ${scene === 'lava' ? styles['soft'] : ''}`} />;
};
