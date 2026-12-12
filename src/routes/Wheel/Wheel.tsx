import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import Icon from '@stremio/stremio-icons/react';
import { useNavigate } from 'react-router';
import { MainNavBars } from 'stremio/components';
import { searchAll, type MetaPreview } from 'stremio/common/cinemeta';
import { addToWheel, clearWheel, removeFromWheel, useWheel, type WheelItem } from 'stremio/common/wheel';
import { useCore } from 'stremio/core';
import { useModelState, withCoreSuspender } from 'stremio/common';
import { countAction } from 'stremio/common/stats';
import { playChime, playTick } from 'stremio/common/sfx';
import styles from './Wheel.less';

const COLORS = ['#ff2bd6', '#00e5ff', '#fcee0a', '#7c4dff', '#39ff88', '#ff6b1a', '#00b4d8', '#ff3b5c', '#b6ff00', '#ffb000'];
const TWO_PI = Math.PI * 2;
const SPIN_MS = 5600;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

const truncate = (ctx: CanvasRenderingContext2D, text: string, max: number) => {
    if (ctx.measureText(text).width <= max) return text;
    let result = text;
    while (result.length > 1 && ctx.measureText(`${result}…`).width > max) result = result.slice(0, -1);
    return `${result}…`;
};

const Wheel = () => {
    const navigate = useNavigate();
    const items = useWheel();
    const core = useCore();
    const [libraryType, setLibraryType] = useState<'all' | 'movie' | 'series'>('all');
    // your Library (movies and shows you added), newest first
    const libraryAction = useMemo(() => ({
        action: 'Load',
        args: { model: 'LibraryWithFilters', args: { request: { type: libraryType === 'all' ? null : libraryType, sort: 'lastwatched' } } },
    }), [libraryType]);
    const library: any = useModelState({ model: 'library', action: libraryAction });
    const loadMoreLibrary = useCallback(() => {
        core.transport.dispatch({ action: 'LibraryWithFilters', args: { action: 'LoadNextPage' } }, 'library');
    }, []);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const rotationRef = useRef(0);
    const [spinning, setSpinning] = useState(false);
    const [winner, setWinner] = useState<WheelItem | null>(null);
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<MetaPreview[]>([]);
    const [searching, setSearching] = useState(false);

    const draw = useCallback(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const size = canvas.clientWidth;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        if (canvas.width !== Math.floor(size * ratio)) {
            canvas.width = Math.floor(size * ratio);
            canvas.height = Math.floor(size * ratio);
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, size, size);
        const center = size / 2;
        // leave room around the wheel so its glow isn't cut off
        const radius = center - 36;
        const count = Math.max(items.length, 1);
        const segment = TWO_PI / count;
        const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent-background-color').trim() || '#7b5bf5';

        // glow ring
        ctx.save();
        ctx.shadowColor = accent;
        ctx.shadowBlur = 25;
        ctx.beginPath();
        ctx.arc(center, center, radius, 0, TWO_PI);
        ctx.fillStyle = '#0b0b14';
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(center, center);
        ctx.rotate(rotationRef.current);
        if (items.length === 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.06)';
            ctx.beginPath();
            ctx.arc(0, 0, radius, 0, TWO_PI);
            ctx.fill();
        }
        items.forEach((item, index) => {
            const start = index * segment;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, radius, start, start + segment);
            ctx.closePath();
            const color = COLORS[index % COLORS.length];
            const gradient = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius);
            gradient.addColorStop(0, `${color}55`);
            gradient.addColorStop(1, color);
            ctx.fillStyle = gradient;
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.45)';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.save();
            ctx.rotate(start + segment / 2);
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            const fontSize = Math.max(11, Math.min(18, 220 / count + 8));
            ctx.font = `800 ${fontSize}px PlusJakartaSans, sans-serif`;
            ctx.fillStyle = '#0b0b14';
            ctx.fillText(truncate(ctx, item.name, radius * 0.68), radius - 16, 0);
            ctx.restore();
        });
        ctx.restore();

        // hub
        ctx.beginPath();
        ctx.arc(center, center, radius * 0.16, 0, TWO_PI);
        ctx.fillStyle = '#0b0b14';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = accent;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.round(radius * 0.09)}px Orbitron, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('DZ', center, center + 1);
    }, [items]);

    useEffect(() => {
        draw();
        window.addEventListener('resize', draw);
        return () => window.removeEventListener('resize', draw);
    }, [draw]);

    const spin = useCallback(() => {
        if (spinning || items.length < 2) return;
        setWinner(null);
        setSpinning(true);
        countAction('spins');
        const count = items.length;
        const segment = TWO_PI / count;
        const startRotation = rotationRef.current;
        const target = startRotation + TWO_PI * (5 + Math.floor(Math.random() * 3)) + Math.random() * TWO_PI;
        const started = performance.now();
        let lastSegment = Math.floor(startRotation / segment);
        const frame = (now: number) => {
            const progress = Math.min(1, (now - started) / SPIN_MS);
            rotationRef.current = startRotation + (target - startRotation) * easeOut(progress);
            const currentSegment = Math.floor(rotationRef.current / segment);
            if (currentSegment !== lastSegment) {
                lastSegment = currentSegment;
                playTick();
            }
            draw();
            if (progress < 1) {
                requestAnimationFrame(frame);
                return;
            }
            // the pointer sits at the top (-90°)
            const local = (((-Math.PI / 2 - rotationRef.current) % TWO_PI) + TWO_PI) % TWO_PI;
            const index = Math.floor(local / segment) % count;
            setWinner(items[index]);
            setSpinning(false);
            playChime();
        };
        requestAnimationFrame(frame);
    }, [spinning, items, draw]);

    const search = useCallback(async (event?: React.FormEvent) => {
        event?.preventDefault();
        const text = query.trim();
        if (text.length < 2) return;
        setSearching(true);
        try {
            setResults((await searchAll(text)).slice(0, 18));
        } finally {
            setSearching(false);
        }
    }, [query]);

    const onWheel = useMemo(() => new Set(items.map(({ id }) => id)), [items]);
    const quickAdd = useMemo<WheelItem[]>(() => {
        const seen = new Set<string>();
        const catalog: any[] = Array.isArray(library?.catalog) ? library.catalog : [];
        return catalog
            .filter((item) => item && typeof item._id === 'string' && typeof item.name === 'string' && (item.type === 'movie' || item.type === 'series'))
            .map((item) => ({ id: item._id, type: item.type, name: item.name, poster: typeof item.poster === 'string' && item.poster ? item.poster : null }))
            .filter((item) => !seen.has(item.id) && Boolean(seen.add(item.id)));
    }, [library]);
    const libraryCount = quickAdd.length;
    const canLoadMore = Boolean(library?.selectable?.nextPage);
    // puts up to 10 random titles from your Library on the wheel
    const fillFromLibrary = () => {
        const pool = quickAdd.filter((item) => !onWheel.has(item.id));
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        pool.slice(0, 10).forEach((item) => addToWheel(item));
    };

    const toggle = (item: WheelItem) => onWheel.has(item.id) ? removeFromWheel(item.id) : addToWheel(item);

    return (
        <MainNavBars className={styles['wheel-container']} route={'wheel'}>
            <div className={styles['wheel-content']}>
                <div className={styles['wheel-side']}>
                    <h1 className={styles['title']}>🎡 Movie Wheel</h1>
                    <div className={styles['wheel-frame']}>
                        <div className={styles['pointer']} />
                        <canvas ref={canvasRef} className={styles['canvas']} onClick={spin} />
                    </div>
                    <button type={'button'} className={styles['spin']} disabled={spinning || items.length < 2} onClick={spin}>
                        {spinning ? 'Spinning…' : items.length < 2 ? 'Add at least 2 to spin' : 'SPIN!'}
                    </button>
                </div>

                <div className={styles['list-side']}>
                    <form className={styles['search']} onSubmit={search}>
                        <Icon className={styles['search-icon']} name={'search'} />
                        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={'Search a movie or show to add…'} aria-label={'Search'} />
                        <button type={'submit'} disabled={searching}>{searching ? '…' : 'Search'}</button>
                    </form>
                    {
                        results.length > 0 ?
                            <div className={styles['section']}>
                                <div className={styles['section-title']}>
                                    Results
                                    <button type={'button'} className={styles['link']} onClick={() => setResults([])}>Close</button>
                                </div>
                                <div className={styles['chips']}>
                                    {results.map((item) => (
                                        <button key={item.id} type={'button'} className={classNames(styles['pick'], { [styles['on']]: onWheel.has(item.id) })} onClick={() => toggle(item)}>
                                            {item.poster ? <img src={item.poster} alt={''} /> : null}
                                            <span>{item.name}{item.releaseInfo ? ` (${item.releaseInfo})` : ''}</span>
                                            <b>{onWheel.has(item.id) ? '✓' : '+'}</b>
                                        </button>
                                    ))}
                                </div>
                            </div>
                            :
                            null
                    }

                    <div className={styles['section']}>
                        <div className={styles['section-title']}>
                            On the wheel ({items.length})
                            {items.length > 0 ? <button type={'button'} className={styles['link']} onClick={clearWheel}>Clear all</button> : null}
                        </div>
                        {
                            items.length === 0 ?
                                <div className={styles['note']}>Nothing yet. Search above, or add from your Library below.</div>
                                :
                                <div className={styles['chips']}>
                                    {items.map((item, index) => (
                                        <div key={item.id} className={styles['entry']} style={{ borderLeftColor: COLORS[index % COLORS.length] }}>
                                            {item.poster ? <img src={item.poster} alt={''} /> : null}
                                            <span>{item.name}</span>
                                            <button type={'button'} title={'Remove'} onClick={() => removeFromWheel(item.id)}>
                                                <Icon className={styles['x']} name={'close'} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                        }
                    </div>

                    <div className={styles['section']}>
                        <div className={styles['section-title']}>
                            Quick add from your Library
                            {libraryCount > 1 ? <button type={'button'} className={styles['link']} onClick={fillFromLibrary}>🎲 Add 10 random</button> : null}
                        </div>
                        <div className={styles['type-tabs']}>
                            {(['all', 'movie', 'series'] as const).map((value) => (
                                <button key={value} type={'button'} className={classNames({ [styles['on']]: libraryType === value })} onClick={() => setLibraryType(value)}>
                                    {value === 'all' ? 'All' : value === 'movie' ? 'Movies' : 'Shows'}
                                </button>
                            ))}
                        </div>
                        {
                            quickAdd.length === 0 ?
                                <div className={styles['note']}>{libraryType === 'all' ? 'Your Library is empty. Add movies and shows to your Library to see them here.' : `No ${libraryType === 'movie' ? 'movies' : 'shows'} in your Library yet.`}</div>
                                :
                                <div className={styles['chips']}>
                                    {quickAdd.map((item) => (
                                        <button key={item.id} type={'button'} className={classNames(styles['pick'], { [styles['on']]: onWheel.has(item.id) })} onClick={() => toggle(item)}>
                                            {item.poster ? <img src={item.poster} alt={''} /> : null}
                                            <span>{item.name}</span>
                                            <b>{onWheel.has(item.id) ? '✓' : '+'}</b>
                                        </button>
                                    ))}
                                </div>
                        }
                        {canLoadMore ? <button type={'button'} className={styles['more']} onClick={loadMoreLibrary}>Show more from your Library</button> : null}
                    </div>
                </div>

                {
                    winner !== null ?
                        <div className={styles['winner-backdrop']} onClick={() => setWinner(null)}>
                            <div className={styles['winner']} onClick={(event) => event.stopPropagation()}>
                                <div className={styles['confetti']} aria-hidden={'true'}>
                                    {Array.from({ length: 24 }, (_, i) => <i key={i} style={{ '--i': i, background: COLORS[i % COLORS.length] } as React.CSSProperties} />)}
                                </div>
                                <div className={styles['winner-label']}>TONIGHT YOU'RE WATCHING</div>
                                {winner.poster ? <img className={styles['winner-poster']} src={winner.poster} alt={''} /> : null}
                                <div className={styles['winner-name']}>{winner.name}</div>
                                <div className={styles['winner-buttons']}>
                                    <button type={'button'} className={styles['primary']} onClick={() => navigate(`/metadetails/${encodeURIComponent(winner.type)}/${encodeURIComponent(winner.id)}`)}>
                                        Let's watch it
                                    </button>
                                    <button type={'button'} onClick={() => {
                                        removeFromWheel(winner.id);
                                        setWinner(null);
                                    }}>Remove from wheel</button>
                                    <button type={'button'} onClick={() => {
                                        setWinner(null);
                                        setTimeout(spin, 50);
                                    }}>Spin again</button>
                                </div>
                            </div>
                        </div>
                        :
                        null
                }
            </div>
        </MainNavBars>
    );
};

// its own loading boundary, so waiting for the Library never blanks the whole app
export default withCoreSuspender(Wheel);
