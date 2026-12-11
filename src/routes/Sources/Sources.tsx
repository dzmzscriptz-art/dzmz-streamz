import React, { useCallback, useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import { MainNavBars } from 'stremio/components';
import { usePlatform } from 'stremio/common/Platform';
import { loadSourceItems, useSources, type SourceItem } from 'stremio/common/titleSources';
import styles from './Sources.less';

// Everything from your title sources (Settings > Title sources) on one page: movies and shows
// open their normal page with your streams; videos play here or open in the browser.

type Kind = 'all' | 'movie' | 'series' | 'other';
type Entry = SourceItem & { from: string[] };

const KINDS: { id: Kind, label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'movie', label: 'Movies' },
    { id: 'series', label: 'Shows' },
    { id: 'other', label: 'Videos' },
];
const DIRECT_VIDEO = /\.(mp4|webm|m4v|mov|mkv|m3u8|mpd)(\?|#|$)/i;

const Sources = () => {
    const platform = usePlatform();
    const sources = useSources();
    const [entries, setEntries] = useState<Entry[] | null>(null);
    const [problems, setProblems] = useState<string[]>([]);
    const [kind, setKind] = useState<Kind>('all');
    const [only, setOnly] = useState<string | null>(null);
    const [video, setVideo] = useState<string | null>(null);
    const [videoFailed, setVideoFailed] = useState(false);

    const load = useCallback(() => {
        setEntries(null);
        setProblems([]);
        let alive = true;
        Promise.all(sources.map((source) => loadSourceItems(source)
            .then((items) => ({ source, items, error: null as string | null }))
            .catch((error) => ({ source, items: [] as SourceItem[], error: error instanceof Error ? error.message : String(error) }))))
            .then((results) => {
                if (!alive) return;
                // one card per title, remembering every source it came from
                const byId = new Map<string, Entry>();
                results.forEach(({ source, items }) => items.forEach((item) => {
                    const seen = byId.get(item.id);
                    if (seen) {
                        if (!seen.from.includes(source.id)) seen.from.push(source.id);
                        if (!seen.poster && item.poster) seen.poster = item.poster;
                        return;
                    }
                    byId.set(item.id, { ...item, from: [source.id] });
                }));
                setEntries(Array.from(byId.values()));
                setProblems(results
                    .filter(({ error, items }) => error !== null || items.length === 0)
                    .map(({ source, error }) => {
                        if (error !== null) return `${source.name}: ${error}`;
                        // what the app sees, so the reason can be found
                        if (source.kind === 'data') {
                            const preview = source.value.slice(0, 80).replace(/\s+/g, ' ');
                            return `${source.name}: nothing found in it (the saved data is ${source.value.length} characters and starts with: ${preview})`;
                        }
                        return `${source.name}: nothing found in it`;
                    }));
            });
        return () => {
            alive = false;
        };
    }, [sources]);
    useEffect(() => load(), [load]);
    useEffect(() => setVideoFailed(false), [video]);
    useEffect(() => {
        if (!video) return undefined;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setVideo(null);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [video]);

    const inSource = useMemo(() => (entries ?? []).filter((entry) => only === null || entry.from.includes(only)), [entries, only]);
    const counts = useMemo(() => ({
        all: inSource.length,
        movie: inSource.filter((entry) => entry.type === 'movie').length,
        series: inSource.filter((entry) => entry.type === 'series').length,
        other: inSource.filter((entry) => entry.type === 'other').length,
    }), [inSource]);
    const matching = useMemo(() => inSource.filter((entry) => kind === 'all' || entry.type === kind), [inSource, kind]);
    // big sources: a few hundred cards at a time, so the page stays fast
    const [limit, setLimit] = useState(300);
    useEffect(() => setLimit(300), [kind, only, entries]);
    const shown = useMemo(() => matching.slice(0, limit), [matching, limit]);

    const open = (entry: Entry) => {
        if (entry.type !== 'other') {
            window.location.hash = `#/metadetails/${encodeURIComponent(entry.type)}/${encodeURIComponent(entry.id)}`;
            return;
        }
        if (!entry.link) return;
        if (DIRECT_VIDEO.test(entry.link)) setVideo(entry.link);
        else platform.openExternal(entry.link);
    };

    return (
        <MainNavBars className={styles['sources-container']} route={'sources'}>
            <div className={styles['sources-content']}>
                <div className={styles['header']}>
                    <h1 className={styles['title']}>Sources</h1>
                    <div className={styles['subtitle']}>
                        Everything from your title sources. Add or remove them in <a href={'#/settings'}>Settings &gt; Title sources</a>.
                        {' '}<button className={styles['link-button']} onClick={load}>Refresh</button>
                    </div>
                </div>
                {
                    sources.length > 1 ?
                        <div className={styles['filters']}>
                            <button className={classNames(styles['chip'], { [styles['active']]: only === null })} onClick={() => setOnly(null)}>All sources</button>
                            {sources.map((source) => (
                                <button key={source.id} className={classNames(styles['chip'], { [styles['active']]: only === source.id })} onClick={() => setOnly(source.id)}>{source.name}</button>
                            ))}
                        </div>
                        :
                        null
                }
                <div className={styles['filters']}>
                    {KINDS.map(({ id, label }) => (
                        <button key={id} className={classNames(styles['chip'], { [styles['active']]: kind === id })} onClick={() => setKind(id)}>
                            {label} <span className={styles['count']}>{counts[id]}</span>
                        </button>
                    ))}
                </div>
                {
                    problems.length > 0 ?
                        <div className={styles['problems']}>{problems.map((problem) => <div key={problem}>{problem}</div>)}</div>
                        :
                        null
                }
                {
                    sources.length === 0 ?
                        <div className={styles['empty']}>No sources yet. Paste an API key, link or JSON file in <a href={'#/settings'}>Settings &gt; Title sources</a>.</div>
                        :
                    entries === null ?
                        <div className={styles['empty']}>Loading your sources...</div>
                        :
                    matching.length === 0 ?
                        <div className={styles['empty']}>Nothing here{kind !== 'all' ? ' - try All' : ''}.</div>
                        :
                        <div className={styles['grid']}>
                            {shown.map((entry) => (
                                <div key={entry.id} className={classNames(styles['card'], { [styles['wide']]: entry.type === 'other' })} title={entry.name ?? ''} onClick={() => open(entry)}>
                                    <div className={styles['thumb']}>
                                        {
                                            entry.poster ?
                                                <img src={entry.poster} alt={''} loading={'lazy'} referrerPolicy={'no-referrer'} />
                                                :
                                            entry.link && DIRECT_VIDEO.test(entry.link) && !/\.(m3u8|mpd)(\?|#|$)/i.test(entry.link) ?
                                                // no picture: a frame from the video itself
                                                <video className={styles['frame']} src={`${entry.link}#t=2`} preload={'metadata'} muted playsInline />
                                                :
                                                <div className={styles['no-image']}>{entry.name}</div>
                                        }
                                        <span className={styles['badge']}>{entry.type === 'movie' ? 'MOVIE' : entry.type === 'series' ? 'SHOW' : DIRECT_VIDEO.test(entry.link ?? '') ? '▶ VIDEO' : 'LINK'}</span>
                                    </div>
                                    <div className={styles['name']}>{entry.name ?? entry.id}</div>
                                    <div className={styles['meta']}>{[entry.year, entry.rating ? `★ ${entry.rating}` : null].filter(Boolean).join(' · ')}</div>
                                </div>
                            ))}
                            {
                                matching.length > shown.length ?
                                    <button className={styles['more']} onClick={() => setLimit((value) => value + 300)}>
                                        Show more ({matching.length - shown.length} left)
                                    </button>
                                    :
                                    null
                            }
                        </div>
                }
            </div>
            {
                video ?
                    <div className={styles['player']} onClick={(event) => {
                        if (event.target === event.currentTarget) setVideo(null);
                    }}>
                        <video src={video} controls autoPlay onError={() => setVideoFailed(true)} />
                        {videoFailed ? <div className={styles['player-note']}>This video can't play inside the app - use "Open in browser".</div> : null}
                        <div className={styles['player-actions']}>
                            <button onClick={() => platform.openExternal(video)}>Open in browser</button>
                            <button onClick={() => setVideo(null)}>Close</button>
                        </div>
                    </div>
                    :
                    null
            }
        </MainNavBars>
    );
};

export default Sources;
