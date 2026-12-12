import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import classNames from 'classnames';
import { useNavigate } from 'react-router';
import { usePlatform } from 'stremio/common/Platform';
import { countdown, loadSoonMovies, loadSoonShows, loadTheaters, openedLabel, releaseLabel, type Release } from 'stremio/common/releases';
import { addReminder, hasReminder, removeReminder, useReminders } from 'stremio/common/releaseReminders';
import styles from './Releases.less';

type Tab = 'theaters' | 'soon';
type Kind = 'all' | 'movie' | 'series';
type Part = 'theaters' | 'movies' | 'shows';
type Lists = Partial<Record<Part, Release[]>>;

// top-bar button: what's in theaters now and what's coming soon (no key needed)
const Releases = () => {
    const navigate = useNavigate();
    const platform = usePlatform();
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState<Tab>('theaters');
    const [kind, setKind] = useState<Kind>('all');
    const [lists, setLists] = useState<Lists>({});
    const [errors, setErrors] = useState<Partial<Record<Part, string>>>({});
    const [attempt, setAttempt] = useState(0);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState({ top: 64, right: 16 });
    const reminders = useReminders();
    // right-click menu on a Coming soon title
    const [menu, setMenu] = useState<{ x: number, y: number, item: Release } | null>(null);
    const [toast, setToast] = useState<string | null>(null);
    useEffect(() => {
        if (!toast) return undefined;
        const timer = window.setTimeout(() => setToast(null), 2200);
        return () => window.clearTimeout(timer);
    }, [toast]);
    useEffect(() => {
        if (!open) setMenu(null);
    }, [open]);
    const toggleReminder = (item: Release) => {
        if (hasReminder(reminders, item.id)) {
            removeReminder(item.id);
            setToast(`Won't notify you about ${item.name}`);
        } else {
            addReminder(item);
            setToast(`🔔 We'll notify you when ${item.name} is out`);
        }
        setMenu(null);
    };

    useLayoutEffect(() => {
        if (!open || !buttonRef.current) return undefined;
        const place = () => {
            const rect = buttonRef.current?.getBoundingClientRect();
            if (rect) setPosition({ top: rect.bottom + 8, right: Math.max(8, window.innerWidth - rect.right - 60) });
        };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [open]);

    useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as Node;
            if ((target as Element).closest?.('[data-release-menu]')) return;
            setMenu(null);
            if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                if (menu) setMenu(null);
                else setOpen(false);
            }
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open, menu]);

    // loads each list when its tab is opened (saved lists refresh by themselves every few hours)
    useEffect(() => {
        if (!open) return undefined;
        let alive = true;
        const parts: [Part, () => Promise<Release[]>][] = tab === 'theaters' ?
            [['theaters', loadTheaters]]
            :
            [['movies', loadSoonMovies], ['shows', loadSoonShows]];
        parts.forEach(([part, load]) => {
            load()
                .then((items) => alive && setLists((current) => ({ ...current, [part]: items })))
                .catch((problem) => alive && setErrors((current) => ({ ...current, [part]: problem instanceof Error ? problem.message : String(problem) })));
        });
        return () => {
            alive = false;
        };
    }, [open, tab, attempt]);

    const openTitle = (item: Release) => {
        setOpen(false);
        if (item.id.startsWith('tt')) navigate(`/metadetails/${item.type}/${item.id}`);
        else navigate(`/search?search=${encodeURIComponent(item.name)}`);
    };

    const card = (item: Release, mode: 'theaters' | 'soon') => {
        const soon = mode === 'soon' ? countdown(item.released) : null;
        const reminded = mode === 'soon' && hasReminder(reminders, item.id);
        return (
            <div
                key={`${item.type}-${item.id}`}
                className={styles['card']}
                onContextMenu={mode === 'soon' ? (event) => {
                    event.preventDefault();
                    setMenu({ x: event.clientX, y: event.clientY, item });
                } : undefined}
            >
                <button type={'button'} className={styles['poster']} title={item.name} onClick={() => openTitle(item)}>
                    {item.poster ? <img src={item.poster} alt={''} loading={'lazy'} /> : <span className={styles['no-poster']}>{item.name}</span>}
                    <span className={styles['badge']}>{item.type === 'series' ? 'Show' : 'Movie'}</span>
                    {soon ? <span className={styles['countdown']}>{soon}</span> : null}
                    {reminded ? <span className={styles['reminded']} title={'You will be notified when it is out'}>🔔</span> : null}
                    {mode === 'theaters' ? <span className={styles['countdown']}>{openedLabel(item.released)}</span> : null}
                </button>
                <div className={styles['name']} title={item.name}>{item.name}</div>
                <div className={styles['meta']} title={item.note}>
                    {mode === 'soon' ? releaseLabel(item.released) : item.rating ? `★ ${item.rating}` : releaseLabel(item.released)}
                    {item.note ? ` · ${item.note}` : item.genres.length > 0 ? ` · ${item.genres[0]}` : ''}
                </div>
                <button
                    type={'button'}
                    className={styles['link']}
                    onClick={() => platform.openExternal(mode === 'theaters' ?
                        `https://www.google.com/search?q=${encodeURIComponent(`${item.name} showtimes near me`)}`
                        :
                        `https://www.youtube.com/results?search_query=${encodeURIComponent(`${item.name} official trailer`)}`)}
                >
                    {mode === 'theaters' ? '🎟 Showtimes' : '▶ Trailer'}
                </button>
            </div>
        );
    };

    const retry = (parts: Part[]) => {
        setErrors((current) => {
            const next = { ...current };
            parts.forEach((part) => delete next[part]);
            return next;
        });
        setAttempt((value) => value + 1);
    };
    const problem = (text: string, parts: Part[]) => (
        <div className={styles['message']}>
            {text}
            <button type={'button'} className={styles['retry']} onClick={() => retry(parts)}>Try again</button>
        </div>
    );

    const renderTheaters = () => {
        if (errors.theaters && !lists.theaters) return problem(`Couldn't load what's in theaters right now (${errors.theaters}).`, ['theaters']);
        if (!lists.theaters) return <div className={styles['message']}>Loading what's in theaters…</div>;
        const fresh = lists.theaters.filter((item) => /new this week|out today/.test(openedLabel(item.released)));
        const rest = lists.theaters.filter((item) => !fresh.includes(item));
        return (
            <>
                {fresh.length > 0 ? <><div className={styles['section']}>New in theaters this week</div><div className={styles['grid']}>{fresh.map((item) => card(item, 'theaters'))}</div></> : null}
                {rest.length > 0 ? <><div className={styles['section']}>Still in theaters (opened in the last 5 weeks)</div><div className={styles['grid']}>{rest.map((item) => card(item, 'theaters'))}</div></> : null}
                {fresh.length + rest.length === 0 ? <div className={styles['message']}>Nothing found right now.</div> : null}
            </>
        );
    };

    const renderSoon = () => {
        const wantMovies = kind !== 'series';
        const wantShows = kind !== 'movie';
        const items = [
            ...(wantMovies ? lists.movies ?? [] : []),
            ...(wantShows ? lists.shows ?? [] : []),
        ].sort((a, b) => (a.released || '9999').localeCompare(b.released || '9999'));
        const waitingMovies = wantMovies && !lists.movies && !errors.movies;
        const waitingShows = wantShows && !lists.shows && !errors.shows;
        const failed = [wantMovies && errors.movies ? `movies: ${errors.movies}` : null, wantShows && errors.shows ? `shows: ${errors.shows}` : null].filter(Boolean);
        return (
            <>
                {waitingMovies || waitingShows ?
                    <div className={styles['loading-line']}>
                        Loading {[waitingMovies ? 'movies' : null, waitingShows ? 'new shows and seasons (takes a moment the first time)' : null].filter(Boolean).join(' and ')}…
                    </div>
                    : null}
                {failed.length > 0 ? problem(`Couldn't load part of this list (${failed.join('; ')}).`, ['movies', 'shows']) : null}
                {items.length > 0 ? <div className={styles['grid']}>{items.map((item) => card(item, 'soon'))}</div> : null}
                {items.length === 0 && !waitingMovies && !waitingShows && failed.length === 0 ? <div className={styles['message']}>Nothing here right now.</div> : null}
            </>
        );
    };

    return (
        <div className={styles['releases']}>
            <button
                ref={buttonRef}
                type={'button'}
                className={classNames(styles['toggle'], { [styles['open']]: open })}
                title={'In theaters & coming soon'}
                tabIndex={-1}
                onClick={() => setOpen((current) => !current)}
            >
                <svg className={styles['toggle-icon']} viewBox={'0 0 24 24'} aria-hidden={true}>
                    <path fill={'currentColor'} d={'M4 4h2l1.5 3h3L9 4h2l1.5 3h3L14 4h2l1.5 3h3L19 4h1a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm-.2 5v9h16.4V9H3.8Z'} />
                </svg>
            </button>
            {
                open ? createPortal(
                    <div ref={panelRef} className={styles['panel']} style={{ top: position.top, right: position.right }}>
                        <div className={styles['header']}>
                            <div className={styles['tabs']}>
                                <button type={'button'} className={classNames({ [styles['active']]: tab === 'theaters' })} onClick={() => setTab('theaters')}>🍿 In theaters</button>
                                <button type={'button'} className={classNames({ [styles['active']]: tab === 'soon' })} onClick={() => setTab('soon')}>📅 Coming soon</button>
                            </div>
                            {
                                tab === 'soon' ?
                                    <div className={styles['kinds']}>
                                        {(['all', 'movie', 'series'] as Kind[]).map((value) => (
                                            <button key={value} type={'button'} className={classNames({ [styles['active']]: kind === value })} onClick={() => setKind(value)}>
                                                {value === 'all' ? 'All' : value === 'movie' ? 'Movies' : 'Shows'}
                                            </button>
                                        ))}
                                    </div>
                                    :
                                    null
                            }
                        </div>
                        <div className={styles['body']}>
                            {tab === 'theaters' ? renderTheaters() : renderSoon()}
                        </div>
                        {tab === 'soon' ? <div className={styles['tip']}>Tip: right-click a title to get notified in your 🔔 bell when it's out.</div> : null}
                        {toast ? <div className={styles['toast']}>{toast}</div> : null}
                        <div className={styles['footer']}>
                            {tab === 'theaters' ? 'US theater releases from Wikipedia' : 'Movies from Wikipedia, shows from TVmaze'} · updates by itself
                        </div>
                    </div>,
                    document.body
                ) : null
            }
            {
                open && menu ? createPortal(
                    <div
                        data-release-menu={true}
                        className={styles['menu']}
                        style={{ left: Math.min(menu.x, window.innerWidth - 260), top: Math.min(menu.y, window.innerHeight - 110) }}
                        onContextMenu={(event) => event.preventDefault()}
                    >
                        <div className={styles['menu-title']} title={menu.item.name}>{menu.item.name}</div>
                        <button type={'button'} onClick={() => toggleReminder(menu.item)}>
                            {hasReminder(reminders, menu.item.id) ? '🔕 Stop notifying me' : "🔔 Notify me when it's out"}
                        </button>
                        <button type={'button'} onClick={() => {
                            setMenu(null);
                            openTitle(menu.item);
                        }}>
                            Open details
                        </button>
                    </div>,
                    document.body
                ) : null
            }
        </div>
    );
};

export default Releases;
