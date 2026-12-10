import React, { useEffect, useMemo, useRef, useState } from 'react';
import { fetchCatalog } from 'stremio/common/cinemeta';
import { useExtras } from 'stremio/common/extras';
import styles from './DzmzExtras.less';

const CACHE_KEY = 'dzmz-wall-posters';
const COLUMNS = 9;

const readCached = (): string[] => {
    try {
        const stored = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
        if (stored && Array.isArray(stored.posters) && Date.now() - stored.at < 24 * 3600 * 1000) return stored.posters;
    } catch {
        // ignore
    }
    return [];
};

// Board background: a tilted 3D wall of posters drifting up and down,
// leaning toward the mouse. Turn on in Settings → Interface → DZMZ extras.
const LiveWall = () => {
    const extras = useExtras();
    const [posters, setPosters] = useState<string[]>(readCached);
    const wallRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!extras.liveWall || posters.length > 0) return;
        Promise.all([fetchCatalog('movie').catch(() => []), fetchCatalog('series').catch(() => [])]).then(([movies, series]) => {
            const list = [...movies, ...series].map((meta) => meta.poster).filter((poster): poster is string => typeof poster === 'string');
            if (list.length > 0) {
                setPosters(list);
                try {
                    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), posters: list }));
                } catch {
                    // ignore
                }
            }
        });
    }, [extras.liveWall, posters.length]);

    useEffect(() => {
        if (!extras.liveWall) return;
        let frame = 0;
        let target = { x: 0, y: 0 };
        let current = { x: 0, y: 0 };
        const onMove = (event: PointerEvent) => {
            target = { x: event.clientX / window.innerWidth - 0.5, y: event.clientY / window.innerHeight - 0.5 };
            if (!frame) frame = requestAnimationFrame(step);
        };
        const step = () => {
            current = { x: current.x + (target.x - current.x) * 0.08, y: current.y + (target.y - current.y) * 0.08 };
            wallRef.current?.style.setProperty('--wall-rx', `${18 - current.y * 10}deg`);
            wallRef.current?.style.setProperty('--wall-ry', `${-14 + current.x * 18}deg`);
            if (Math.abs(target.x - current.x) > 0.001 || Math.abs(target.y - current.y) > 0.001) frame = requestAnimationFrame(step);
            else frame = 0;
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        return () => {
            window.removeEventListener('pointermove', onMove);
            cancelAnimationFrame(frame);
        };
    }, [extras.liveWall]);

    const columns = useMemo(() => {
        if (posters.length === 0) return [];
        return Array.from({ length: COLUMNS }, (_, column) => {
            const list = Array.from({ length: 10 }, (_, row) => posters[(column * 7 + row * 3) % posters.length]);
            return [...list, ...list]; // doubled for a seamless loop
        });
    }, [posters]);

    if (!extras.liveWall || columns.length === 0) return null;

    return (
        <div className={styles['wall']} aria-hidden={'true'}>
            <div ref={wallRef} className={styles['wall-grid']}>
                {columns.map((list, column) => (
                    <div key={column} className={`${styles['wall-column']} ${column % 2 ? styles['down'] : ''}`} style={{ animationDuration: `${70 + (column % 3) * 18}s` }}>
                        {list.map((poster, index) => <img key={index} src={poster} alt={''} loading={'lazy'} draggable={false} />)}
                    </div>
                ))}
            </div>
            <div className={styles['wall-shade']} />
        </div>
    );
};

export default LiveWall;
