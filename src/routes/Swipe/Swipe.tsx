import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import Icon from '@stremio/stremio-icons/react';
import { useNavigate } from 'react-router';
import { MainNavBars } from 'stremio/components';
import { CINEMETA_GENRES, fetchCatalog, fetchMetaExtra, type MetaExtra, type MetaPreview } from 'stremio/common/cinemeta';
import { getSwipes, markSeen, undoSwipe, useSwipes } from 'stremio/common/swipes';
import { countAction } from 'stremio/common/stats';
import styles from './Swipe.less';

type TypeFilter = 'both' | 'movie' | 'series';
const SWIPE_DISTANCE = 120;

const Swipe = () => {
    const navigate = useNavigate();
    const swipes = useSwipes();
    const [typeFilter, setTypeFilter] = useState<TypeFilter>('both');
    const [genre, setGenre] = useState<string | null>(null);
    const [queue, setQueue] = useState<MetaPreview[]>([]);
    const [loading, setLoading] = useState(false);
    const [exhausted, setExhausted] = useState(false);
    const [drag, setDrag] = useState<{ x: number, y: number } | null>(null);
    const [leaving, setLeaving] = useState<{ id: string, direction: 1 | -1 } | null>(null);
    const [history, setHistory] = useState<MetaPreview[]>([]);
    const skipRef = useRef<Record<string, number>>({ movie: 0, series: 0 });
    const startRef = useRef<{ x: number, y: number } | null>(null);
    const generation = useRef(0);

    // new filters: start a fresh deck
    useEffect(() => {
        generation.current++;
        skipRef.current = { movie: 0, series: 0 };
        setQueue([]);
        setExhausted(false);
    }, [typeFilter, genre]);

    const loadMore = useCallback(async () => {
        if (loading || exhausted) return;
        const myGeneration = generation.current;
        setLoading(true);
        try {
            const types: ('movie' | 'series')[] = typeFilter === 'both' ? ['movie', 'series'] : [typeFilter];
            let found: MetaPreview[] = [];
            // keep paging until we find cards the user hasn't seen yet
            for (let attempt = 0; attempt < 6 && found.length < 8; attempt++) {
                const pages = await Promise.all(types.map(async (type) => {
                    const skip = skipRef.current[type];
                    const metas = await fetchCatalog(type, { genre, skip }).catch(() => []);
                    skipRef.current[type] = skip + Math.max(metas.length, 1);
                    return metas;
                }));
                if (pages.every((page) => page.length === 0)) {
                    if (myGeneration === generation.current) setExhausted(true);
                    break;
                }
                const seen = new Set(getSwipes().seen);
                const mixed: MetaPreview[] = [];
                for (let i = 0; i < Math.max(...pages.map((page) => page.length)); i++) {
                    pages.forEach((page) => page[i] && mixed.push(page[i]));
                }
                found = found.concat(mixed.filter((meta) => !seen.has(meta.id) && meta.poster));
            }
            if (myGeneration === generation.current) {
                setQueue((current) => {
                    const ids = new Set(current.map((meta) => meta.id));
                    return current.concat(found.filter((meta) => !ids.has(meta.id)));
                });
            }
        } finally {
            setLoading(false);
        }
    }, [loading, exhausted, typeFilter, genre]);

    useEffect(() => {
        if (queue.length < 5) loadMore();
    }, [queue.length, loadMore]);

    const top = queue[0] ?? null;

    // trailer + full details for the card on top
    const [extra, setExtra] = useState<{ id: string, data: MetaExtra | null } | null>(null);
    const [trailerReady, setTrailerReady] = useState(false);
    const [muted, setMuted] = useState(true);
    useEffect(() => {
        setTrailerReady(false);
        if (!top) return;
        let cancelled = false;
        fetchMetaExtra(top.type, top.id).then((data) => {
            if (!cancelled) setExtra({ id: top.id, data });
        });
        // small delay so fast swiping doesn't start a video every time
        const timeout = setTimeout(() => !cancelled && setTrailerReady(true), 700);
        // prefetch the next cards' details
        queue.slice(1, 3).forEach((meta) => fetchMetaExtra(meta.type, meta.id));
        return () => {
            cancelled = true;
            clearTimeout(timeout);
        };
    }, [top?.id]);
    const topExtra = extra !== null && top !== null && extra.id === top.id ? extra.data : null;

    const commit = useCallback((liked: boolean) => {
        if (!top || leaving) return;
        setLeaving({ id: top.id, direction: liked ? 1 : -1 });
        setDrag(null);
        markSeen(top, liked);
        countAction('swipes');
        if (liked) countAction('likes');
        setHistory((current) => [top, ...current].slice(0, 20));
        setTimeout(() => {
            setQueue((current) => current.filter((meta) => meta.id !== top.id));
            setLeaving(null);
        }, 320);
    }, [top, leaving]);

    const undo = useCallback(() => {
        const [last, ...rest] = history;
        if (!last) return;
        undoSwipe(last.id);
        setHistory(rest);
        setQueue((current) => [last, ...current.filter((meta) => meta.id !== last.id)]);
    }, [history]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
            if (event.key === 'ArrowRight') commit(true);
            else if (event.key === 'ArrowLeft') commit(false);
            else if (event.key === 'Backspace' || (event.key === 'z' && (event.ctrlKey || event.metaKey))) undo();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [commit, undo]);

    const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if ((event.target as HTMLElement).closest('button')) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        startRef.current = { x: event.clientX, y: event.clientY };
        setDrag({ x: 0, y: 0 });
    };
    const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        if (!startRef.current) return;
        setDrag({ x: event.clientX - startRef.current.x, y: event.clientY - startRef.current.y });
    };
    const onPointerUp = () => {
        if (!startRef.current) return;
        startRef.current = null;
        if (drag && Math.abs(drag.x) > SWIPE_DISTANCE) commit(drag.x > 0);
        else setDrag(null);
    };

    const stack = useMemo(() => queue.slice(0, 3), [queue]);

    return (
        <MainNavBars className={styles['swipe-container']} route={'swipe'}>
            <div className={styles['swipe-content']}>
                <div className={styles['toolbar']}>
                    <div className={styles['segmented']}>
                        {(['both', 'movie', 'series'] as TypeFilter[]).map((type) => (
                            <button key={type} type={'button'} className={classNames({ [styles['active']]: typeFilter === type })} onClick={() => setTypeFilter(type)}>
                                {type === 'both' ? 'Everything' : type === 'movie' ? 'Movies' : 'Shows'}
                            </button>
                        ))}
                    </div>
                    <select className={styles['genre']} value={genre ?? ''} onChange={(event) => setGenre(event.target.value || null)} aria-label={'Genre'}>
                        <option value={''}>All genres</option>
                        {CINEMETA_GENRES.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                    <a className={styles['liked-link']} href={'#/swipes'}>
                        <Icon className={styles['liked-icon']} name={'thumbs-up'} />
                        Your Swipes <span>{swipes.liked.length}</span>
                    </a>
                </div>

                <div className={styles['deck']}>
                    {
                        stack.length === 0 ?
                            <div className={styles['empty']}>
                                {loading ? 'Shuffling the deck…' : exhausted ? 'You swiped through everything here! Try another genre.' : 'Loading…'}
                            </div>
                            :
                            stack.slice().reverse().map((meta) => {
                                const depth = stack.indexOf(meta);
                                const isTop = depth === 0;
                                const isLeaving = leaving?.id === meta.id;
                                const x = isLeaving ? leaving.direction * 900 : isTop && drag ? drag.x : 0;
                                const y = isTop && drag ? drag.y * 0.3 : 0;
                                const rotate = x / 18;
                                const like = Math.max(0, Math.min(1, x / SWIPE_DISTANCE));
                                const nope = Math.max(0, Math.min(1, -x / SWIPE_DISTANCE));
                                return (
                                    <div
                                        key={meta.id}
                                        className={classNames(styles['card'], { [styles['top']]: isTop, [styles['animating']]: !drag || isLeaving })}
                                        style={{
                                            transform: isTop || isLeaving ?
                                                `translate(${x}px, ${y}px) rotate(${rotate}deg)`
                                                :
                                                `translateY(${depth * 14}px) scale(${1 - depth * 0.05})`,
                                            zIndex: 10 - depth,
                                        }}
                                        onPointerDown={isTop ? onPointerDown : undefined}
                                        onPointerMove={isTop ? onPointerMove : undefined}
                                        onPointerUp={isTop ? onPointerUp : undefined}
                                        onPointerCancel={isTop ? onPointerUp : undefined}
                                    >
                                        <div className={styles['media']}>
                                            {
                                                isTop && topExtra?.trailer && trailerReady && !isLeaving ?
                                                    <iframe
                                                        key={`${meta.id}-${muted}`}
                                                        className={styles['trailer']}
                                                        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(topExtra.trailer)}?autoplay=1&mute=${muted ? 1 : 0}&controls=0&loop=1&playlist=${encodeURIComponent(topExtra.trailer)}&modestbranding=1&playsinline=1&rel=0&iv_load_policy=3&disablekb=1`}
                                                        title={`${meta.name} trailer`}
                                                        allow={'autoplay; encrypted-media; picture-in-picture'}
                                                        referrerPolicy={'strict-origin-when-cross-origin'}
                                                    />
                                                    :
                                                    <img className={styles['backdrop']} src={(isTop && topExtra?.background) || meta.poster || ''} alt={''} draggable={false} />
                                            }
                                            {
                                                isTop && topExtra?.trailer ?
                                                    <button type={'button'} className={styles['sound']} onClick={() => setMuted(!muted)} title={muted ? 'Turn trailer sound on' : 'Mute trailer'}>
                                                        {muted ? '🔇' : '🔊'}
                                                    </button>
                                                    :
                                                    null
                                            }
                                            {isTop && topExtra && !topExtra.trailer ? <span className={styles['no-trailer']}>No trailer</span> : null}
                                        </div>
                                        <div className={classNames(styles['stamp'], styles['stamp-nope'])} style={{ opacity: nope }}>NOPE</div>
                                        <div className={classNames(styles['stamp'], styles['stamp-like'])} style={{ opacity: like }}>LIKE</div>
                                        <div className={styles['edge-like']} style={{ opacity: like }} />
                                        <div className={styles['edge-nope']} style={{ opacity: nope }} />
                                        <div className={styles['info']}>
                                            <div className={styles['head']}>
                                                {meta.poster ? <img className={styles['poster']} src={meta.poster} alt={''} draggable={false} /> : null}
                                                <div className={styles['head-text']}>
                                                    <div className={styles['name']}>{meta.name}</div>
                                                    <div className={styles['meta-row']}>
                                                        <span className={styles['type']}>{meta.type === 'series' ? 'Show' : 'Movie'}</span>
                                                        {meta.releaseInfo ? <span>{meta.releaseInfo}</span> : null}
                                                        {isTop && topExtra?.runtime ? <span>{topExtra.runtime}</span> : null}
                                                        {meta.imdbRating ? <span className={styles['rating']}>★ {meta.imdbRating}</span> : null}
                                                    </div>
                                                    {meta.genres.length > 0 ? <div className={styles['genres']}>{meta.genres.slice(0, 4).map((g) => <span key={g}>{g}</span>)}</div> : null}
                                                </div>
                                            </div>
                                            <div className={styles['description']}>{(isTop && topExtra?.description) || meta.description || 'No description available.'}</div>
                                            {
                                                isTop && topExtra && (topExtra.director.length > 0 || topExtra.cast.length > 0) ?
                                                    <div className={styles['people']}>
                                                        {topExtra.director.length > 0 ? <div><b>Director</b> {topExtra.director.join(', ')}</div> : null}
                                                        {topExtra.cast.length > 0 ? <div><b>Cast</b> {topExtra.cast.join(', ')}</div> : null}
                                                    </div>
                                                    :
                                                    null
                                            }
                                        </div>
                                    </div>
                                );
                            })
                    }
                </div>

                <div className={styles['actions']}>
                    <button type={'button'} className={classNames(styles['round'], styles['small'])} title={'Undo (Backspace)'} disabled={history.length === 0} onClick={undo}>
                        <Icon className={styles['icon']} name={'replay'} />
                    </button>
                    <button type={'button'} className={classNames(styles['round'], styles['nope'])} title={'Skip (←)'} disabled={!top} onClick={() => commit(false)}>
                        <Icon className={styles['icon']} name={'close'} />
                    </button>
                    <button type={'button'} className={classNames(styles['round'], styles['like'])} title={'Like (→)'} disabled={!top} onClick={() => commit(true)}>
                        <Icon className={styles['icon']} name={'heart'} />
                    </button>
                    <button type={'button'} className={classNames(styles['round'], styles['small'])} title={'Details'} disabled={!top}
                        onClick={() => top && navigate(`/metadetails/${encodeURIComponent(top.type)}/${encodeURIComponent(top.id)}`)}>
                        <Icon className={styles['icon']} name={'details'} />
                    </button>
                </div>
                <div className={styles['hint']}>
                    <span className={styles['hint-nope']}>← Swipe left to skip</span>
                    <span className={styles['hint-like']}>Swipe right to like →</span>
                </div>
            </div>
        </MainNavBars>
    );
};

export default Swipe;
