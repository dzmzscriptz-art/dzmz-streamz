import React, { useEffect, useMemo, useRef, useState } from 'react';
import { fetchCatalog } from 'stremio/common/cinemeta';
import { useExtras, type WallStyle } from 'stremio/common/extras';
import { SceneCanvas, isScene } from './LiveScenes';
import styles from './DzmzExtras.less';

// Live wallpapers behind the Board. Turn on and pick a style in
// Settings -> Interface -> DZMZ extras.

const CACHE_KEY = 'dzmz-wall-titles';
const COLUMNS = 9;

type Title = { id: string, poster: string };

const readCached = (): Title[] => {
    try {
        const stored = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
        if (stored && Array.isArray(stored.titles) && Date.now() - stored.at < 24 * 3600 * 1000) return stored.titles;
    } catch {
        // ignore
    }
    return [];
};

const NEEDS_POSTERS: WallStyle[] = ['wall', 'flat', 'rain'];

const useTitles = (enabled: boolean) => {
    const [titles, setTitles] = useState<Title[]>(readCached);
    useEffect(() => {
        if (!enabled || titles.length > 0) return;
        Promise.all([fetchCatalog('movie').catch(() => []), fetchCatalog('series').catch(() => [])]).then(([movies, series]) => {
            const list: Title[] = [];
            const total = Math.max(movies.length, series.length);
            for (let index = 0; index < total; index++) {
                [movies[index], series[index]].forEach((meta) => {
                    if (meta && typeof meta.poster === 'string' && /^tt\d+$/.test(meta.id)) list.push({ id: meta.id, poster: meta.poster });
                });
            }
            if (list.length > 0) {
                setTitles(list);
                try {
                    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), titles: list }));
                } catch {
                    // ignore
                }
            }
        });
    }, [enabled, titles.length]);
    return titles;
};

// mouse position (-0.5..0.5), smoothed; null when following is off
const useMouseLean = (enabled: boolean, apply: (x: number, y: number) => void) => {
    const applyRef = useRef(apply);
    applyRef.current = apply;
    useEffect(() => {
        if (!enabled) {
            applyRef.current(0, 0);
            return undefined;
        }
        let frame = 0;
        let target = { x: 0, y: 0 };
        let current = { x: 0, y: 0 };
        const step = () => {
            current = { x: current.x + (target.x - current.x) * 0.08, y: current.y + (target.y - current.y) * 0.08 };
            applyRef.current(current.x, current.y);
            if (Math.abs(target.x - current.x) > 0.001 || Math.abs(target.y - current.y) > 0.001) frame = requestAnimationFrame(step);
            else frame = 0;
        };
        const onMove = (event: PointerEvent) => {
            target = { x: event.clientX / window.innerWidth - 0.5, y: event.clientY / window.innerHeight - 0.5 };
            if (!frame) frame = requestAnimationFrame(step);
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        return () => {
            window.removeEventListener('pointermove', onMove);
            cancelAnimationFrame(frame);
            applyRef.current(0, 0);
        };
    }, [enabled]);
};

// ---------- 3D poster wall / flat poster wall ----------

const PosterWall = ({ titles, flat, follow }: { titles: Title[], flat: boolean, follow: boolean }) => {
    const gridRef = useRef<HTMLDivElement>(null);
    useMouseLean(follow, (x, y) => {
        const grid = gridRef.current;
        if (!grid) return;
        if (flat) {
            grid.style.setProperty('--wall-shift-x', `${-x * 40}px`);
            grid.style.setProperty('--wall-shift-y', `${-y * 30}px`);
        } else {
            grid.style.setProperty('--wall-rx', `${18 - y * 10}deg`);
            grid.style.setProperty('--wall-ry', `${-14 + x * 18}deg`);
        }
    });
    const columns = useMemo(() => Array.from({ length: COLUMNS }, (_, column) => {
        const list = Array.from({ length: 10 }, (_, row) => titles[(column * 7 + row * 3) % titles.length].poster);
        return [...list, ...list]; // doubled for a seamless loop
    }), [titles]);
    return (
        <div ref={gridRef} className={`${styles['wall-grid']} ${flat ? styles['flat'] : ''}`}>
            {columns.map((list, column) => (
                <div key={column} className={`${styles['wall-column']} ${column % 2 ? styles['down'] : ''}`} style={{ animationDuration: `${70 + (column % 3) * 18}s` }}>
                    {list.map((poster, index) => <img key={index} src={poster} alt={''} loading={'lazy'} draggable={false} />)}
                </div>
            ))}
        </div>
    );
};

// ---------- posters falling past at different depths ----------

const Rain = ({ titles, follow }: { titles: Title[], follow: boolean }) => {
    const layerRef = useRef<HTMLDivElement>(null);
    useMouseLean(follow, (x, y) => {
        layerRef.current?.style.setProperty('--rain-x', `${x}`);
        layerRef.current?.style.setProperty('--rain-y', `${y}`);
    });
    const drops = useMemo(() => Array.from({ length: 26 }, (_, index) => {
        const depth = (index * 37) % 100 / 100; // 0 = far, 1 = near
        return {
            poster: titles[(index * 5) % titles.length].poster,
            left: (index * 61) % 100,
            depth,
            delay: -((index * 13) % 40),
            duration: 34 - depth * 18,
        };
    }), [titles]);
    return (
        <div ref={layerRef} className={styles['rain']}>
            {drops.map((drop, index) => (
                <img
                    key={index}
                    className={styles['rain-drop']}
                    src={drop.poster}
                    alt={''}
                    draggable={false}
                    style={{
                        left: `${drop.left}%`,
                        width: `${4 + drop.depth * 7}rem`,
                        opacity: 0.25 + drop.depth * 0.55,
                        filter: `blur(${(1 - drop.depth) * 2.5}px)`,
                        animationDelay: `${drop.delay}s`,
                        animationDuration: `${drop.duration}s`,
                        ['--depth' as string]: `${drop.depth}`,
                        zIndex: Math.round(drop.depth * 10),
                    } as React.CSSProperties}
                />
            ))}
        </div>
    );
};

const LiveWall = () => {
    const extras = useExtras();
    const style: WallStyle = (['wall', 'flat', 'rain'] as string[]).includes(extras.wallStyle) || isScene(extras.wallStyle) ? extras.wallStyle : 'wall';
    const titles = useTitles(extras.liveWall && NEEDS_POSTERS.includes(style));
    const follow = extras.wallFollowMouse;

    if (!extras.liveWall) return null;
    if (NEEDS_POSTERS.includes(style) && titles.length === 0) return null;

    return (
        <div className={`${styles['wall']} ${styles[`wall-${style}`] ?? ''} ${isScene(style) ? styles['wall-scene'] : ''}`} aria-hidden={'true'}>
            {style === 'wall' ? <PosterWall titles={titles} flat={false} follow={follow} /> : null}
            {style === 'flat' ? <PosterWall titles={titles} flat={true} follow={follow} /> : null}
            {style === 'rain' ? <Rain titles={titles} follow={follow} /> : null}
            {isScene(style) ? <SceneCanvas scene={style} follow={follow} /> : null}
            <div className={styles['wall-shade']} />
        </div>
    );
};

export default LiveWall;
