import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import classNames from 'classnames';
import { useNavigate } from 'react-router';
import { usePlatform } from 'stremio/common/Platform';
import { countdown, loadReleases, releaseLabel, setTmdbKey, testTmdbKey, useTmdbKey, type Release } from 'stremio/common/releases';
import styles from './Releases.less';

type Tab = 'theaters' | 'soon';
type Kind = 'all' | 'movie' | 'series';

// top-bar button: what's in theaters now and what's coming soon
const Releases = () => {
    const navigate = useNavigate();
    const platform = usePlatform();
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState<Tab>('theaters');
    const [kind, setKind] = useState<Kind>('all');
    const [lists, setLists] = useState<{ boxOffice?: Release[], recent?: Release[], soon?: Release[] }>({});
    const [error, setError] = useState<Record<Tab, string | null>>({ theaters: null, soon: null });
    const buttonRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState({ top: 64, right: 16 });
    const key = useTmdbKey();
    const [draftKey, setDraftKey] = useState('');
    const [keyStatus, setKeyStatus] = useState<string | null>(null);
    const saveKey = async () => {
        const value = draftKey.trim();
        if (!value) return;
        setKeyStatus('Checking the key...');
        const result = await testTmdbKey(value);
        if (result === true) {
            setTmdbKey(value);
            setKeyStatus(null);
            setDraftKey('');
        } else {
            setKeyStatus(`Not saved: ${result}`);
        }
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
            if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    const loaded = tab === 'theaters' ? lists.boxOffice !== undefined : lists.soon !== undefined;
    useEffect(() => {
        if (!open || loaded || !key) return undefined;
        let alive = true;
        setError((current) => ({ ...current, [tab]: null }));
        const job = tab === 'theaters' ? loadReleases('theaters') : loadReleases('soon');
        job.then((data) => alive && setLists((current) => ({ ...current, ...data })))
            .catch((problem) => alive && setError((current) => ({ ...current, [tab]: problem instanceof Error ? problem.message : String(problem) })));
        return () => {
            alive = false;
        };
    }, [open, tab, loaded, key]);

    const openTitle = (item: Release) => {
        if (!item.id.startsWith('tt')) {
            // no IMDb page yet: show it on TMDB
            platform.openExternal(item.tmdbUrl);
            return;
        }
        setOpen(false);
        navigate(`/metadetails/${item.type}/${item.id}`);
    };

    const card = (item: Release, extra: 'showtimes' | 'trailer') => {
        const soon = extra === 'trailer' ? countdown(item.released) : null;
        return (
            <div key={item.id} className={styles['card']}>
                <button type={'button'} className={styles['poster']} title={item.name} onClick={() => openTitle(item)}>
                    {item.poster ? <img src={item.poster} alt={''} loading={'lazy'} /> : <span className={styles['no-poster']}>{item.name}</span>}
                    <span className={styles['badge']}>{item.type === 'series' ? 'Show' : 'Movie'}</span>
                    {soon ? <span className={styles['countdown']}>{soon}</span> : null}
                </button>
                <div className={styles['name']} title={item.name}>{item.name}</div>
                <div className={styles['meta']}>
                    {extra === 'trailer' ? releaseLabel(item.released) : item.rating ? `★ ${item.rating}` : releaseLabel(item.released)}
                    {item.genres.length > 0 ? ` · ${item.genres[0]}` : ''}
                </div>
                <button
                    type={'button'}
                    className={styles['link']}
                    onClick={() => platform.openExternal(extra === 'showtimes' ?
                        `https://www.google.com/search?q=${encodeURIComponent(`${item.name} showtimes near me`)}`
                        :
                        `https://www.youtube.com/results?search_query=${encodeURIComponent(`${item.name} official trailer`)}`)}
                >
                    {extra === 'showtimes' ? '🎟 Showtimes' : '▶ Trailer'}
                </button>
            </div>
        );
    };

    const soonList = (lists.soon ?? []).filter((item) => kind === 'all' || item.type === kind);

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
                            {
                                !key ?
                                    <div className={styles['message']}>
                                        This list comes from TMDB (The Movie Database). It needs your own free TMDB key, pasted once.
                                        <ol className={styles['steps']}>
                                            <li>Press <b>Get a free key</b> and sign up (free), then confirm your email.</li>
                                            <li>On the API page click <b>Create</b>, pick <b>Developer</b> and accept the terms.</li>
                                            <li>Fill the short form: any app name, URL <b>http://localhost</b>, "personal app".</li>
                                            <li>Copy the <b>API Key</b> and paste it below.</li>
                                        </ol>
                                        <div className={styles['key-row']}>
                                            <input
                                                type={'password'}
                                                value={draftKey}
                                                placeholder={'Paste your TMDB API Key'}
                                                spellCheck={false}
                                                autoComplete={'off'}
                                                onChange={(event) => setDraftKey(event.target.value)}
                                                onKeyDown={(event) => {
                                                    event.stopPropagation();
                                                    if (event.key === 'Enter') saveKey();
                                                }}
                                            />
                                            <button type={'button'} className={styles['retry']} onClick={() => platform.openExternal('https://www.themoviedb.org/settings/api')}>Get a free key</button>
                                            <button type={'button'} className={styles['retry']} disabled={!draftKey.trim()} onClick={saveKey}>Save</button>
                                        </div>
                                        {keyStatus ? <div className={styles['key-status']}>{keyStatus}</div> : null}
                                        <div className={styles['key-status']}>You can also change or remove it in Settings.</div>
                                    </div>
                                    :
                                error[tab] ?
                                    <div className={styles['message']}>
                                        Couldn't load this list right now ({error[tab]}).
                                        <button type={'button'} className={styles['retry']} onClick={() => {
                                            setError((current) => ({ ...current, [tab]: null }));
                                            setLists((current) => (tab === 'theaters' ? { ...current, boxOffice: undefined, recent: undefined } : { ...current, soon: undefined }));
                                        }}>Try again</button>
                                    </div>
                                    :
                                    !loaded ?
                                        <div className={styles['message']}>Loading…</div>
                                        :
                                        tab === 'theaters' ?
                                            <>
                                                {
                                                    (lists.boxOffice ?? []).length > 0 ?
                                                        <>
                                                            <div className={styles['section']}>Most popular in theaters now</div>
                                                            <div className={styles['grid']}>{(lists.boxOffice ?? []).map((item) => card(item, 'showtimes'))}</div>
                                                        </>
                                                        :
                                                        null
                                                }
                                                {
                                                    (lists.recent ?? []).length > 0 ?
                                                        <>
                                                            <div className={styles['section']}>Also playing</div>
                                                            <div className={styles['grid']}>{(lists.recent ?? []).map((item) => card(item, 'showtimes'))}</div>
                                                        </>
                                                        :
                                                        null
                                                }
                                            </>
                                            :
                                            soonList.length > 0 ?
                                                <div className={styles['grid']}>{soonList.map((item) => card(item, 'trailer'))}</div>
                                                :
                                                <div className={styles['message']}>Nothing here right now.</div>
                            }
                        </div>
                        <div className={styles['footer']}>Lists from TMDB · This product uses the TMDB API but is not endorsed or certified by TMDB.</div>
                    </div>,
                    document.body
                ) : null
            }
        </div>
    );
};

export default Releases;
