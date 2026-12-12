import React, { useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { searchGifs, useGiphyKey, type Gif } from 'stremio/common/giphy';
import styles from './GifPicker.less';

// quick searches shown above the results (like Discord's categories)
const CATEGORIES = ['Trending', 'LOL', 'OMG', 'Yes', 'No', 'Clap', 'Popcorn', 'Scared', 'Cry', 'Dance', 'Mind blown', 'Bored', 'Hype', 'Wait what'];

const stop = (event: React.KeyboardEvent) => event.stopPropagation();

// Discord-style GIF picker: floating panel, search, categories, two-column masonry, endless scroll
const GifPicker = ({ onPick, onClose }: { onPick: (gif: Gif) => void, onClose: () => void }) => {
    const key = useGiphyKey();
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('Trending');
    const [gifs, setGifs] = useState<Gif[]>([]);
    const [loading, setLoading] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const askFor = query.trim() || (category === 'Trending' ? '' : category);
    const requestId = useRef(0);

    // close on a click outside or Escape
    useEffect(() => {
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as HTMLElement;
            if (panelRef.current?.contains(target) || target.closest?.('[data-gif-toggle]')) return;
            onClose();
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [onClose]);

    const load = (fresh: boolean) => {
        if (!key || loading && !fresh) return;
        const id = ++requestId.current;
        setLoading(true);
        setError(null);
        const offset = fresh ? 0 : gifs.length;
        searchGifs(askFor, key, offset)
            .then((found) => {
                if (id !== requestId.current) return;
                setGifs((current) => {
                    const base = fresh ? [] : current;
                    const seen = new Set(base.map((gif) => gif.id));
                    return [...base, ...found.filter((gif) => !seen.has(gif.id))];
                });
                setDone(found.length === 0);
                setLoading(false);
            })
            .catch((problem) => {
                if (id !== requestId.current) return;
                setError(problem instanceof Error ? problem.message : String(problem));
                setLoading(false);
            });
    };

    useEffect(() => {
        if (!key) return undefined;
        setDone(false);
        if (listRef.current) listRef.current.scrollTop = 0;
        const timer = window.setTimeout(() => load(true), query.trim() ? 350 : 0);
        return () => window.clearTimeout(timer);
    }, [askFor, key]);

    // two columns, each GIF goes to the shorter one (keeps their real shape, like Discord)
    const columns = useMemo(() => {
        const result: Gif[][] = [[], []];
        const heights = [0, 0];
        gifs.forEach((gif) => {
            const column = heights[0] <= heights[1] ? 0 : 1;
            result[column].push(gif);
            heights[column] += gif.height / Math.max(1, gif.width) + 0.04;
        });
        return result;
    }, [gifs]);

    const onScroll = () => {
        const list = listRef.current;
        if (list && !loading && !done && list.scrollTop + list.clientHeight > list.scrollHeight - 300) load(false);
    };

    return (
        <div ref={panelRef} className={styles['gif-panel']} onMouseDown={(event) => event.stopPropagation()}>
            {
                !key ?
                    <div className={styles['note']}>
                        Add your free GIPHY key in <a href={'#/settings'}>Settings</a> (DZMZ extras) to send GIFs.
                    </div>
                    :
                    <>
                        <div className={styles['search']}>
                            <input
                                value={query}
                                autoFocus
                                placeholder={'Search GIPHY'}
                                onChange={(event) => setQuery(event.target.value)}
                                onKeyDown={(event) => {
                                    stop(event);
                                    if (event.key === 'Enter') event.preventDefault();
                                    if (event.key === 'Escape') onClose();
                                }}
                                onKeyUp={stop}
                            />
                            {query ? <button type={'button'} className={styles['clear']} onClick={() => setQuery('')} title={'Clear'}>✕</button> : <span className={styles['glass']}>⌕</span>}
                        </div>
                        {
                            query.trim() ?
                                null
                                :
                                <div className={styles['categories']}>
                                    {CATEGORIES.map((name) => (
                                        <button key={name} type={'button'} className={classNames({ [styles['active']]: category === name })} onClick={() => setCategory(name)}>
                                            {name === 'Trending' ? '🔥 Trending' : name}
                                        </button>
                                    ))}
                                </div>
                        }
                        <div ref={listRef} className={styles['results']} onScroll={onScroll}>
                            {error ? <div className={styles['note']}>{error}</div> : null}
                            <div className={styles['masonry']}>
                                {columns.map((column, index) => (
                                    <div key={index} className={styles['column']}>
                                        {column.map((gif) => (
                                            <button
                                                key={gif.id}
                                                type={'button'}
                                                className={styles['tile']}
                                                title={gif.title}
                                                style={{ aspectRatio: `${Math.max(1, gif.width)} / ${Math.max(1, gif.height)}` }}
                                                onClick={() => onPick(gif)}
                                            >
                                                <img src={gif.preview} alt={gif.title} loading={'lazy'} decoding={'async'} />
                                            </button>
                                        ))}
                                    </div>
                                ))}
                            </div>
                            {loading ? <div className={styles['note']}>Loading…</div> : null}
                            {!loading && !error && gifs.length === 0 ? <div className={styles['note']}>No GIFs found.</div> : null}
                        </div>
                        <div className={styles['credit']}>Powered by GIPHY</div>
                    </>
            }
        </div>
    );
};

export default GifPicker;
