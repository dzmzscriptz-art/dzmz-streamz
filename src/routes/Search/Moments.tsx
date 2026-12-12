import React, { useEffect, useState } from 'react';
import {
    formatTime, indexedCount, indexingCount, indexTitles, onIndexChange, searchMoments, setMomentStart,
    type Moment, type TitleToIndex,
} from 'stremio/common/moments';
import styles from './Moments.less';

type Props = { query: string, catalogs: any[] };

// marks the words that were searched for
const Highlight = ({ text, query }: { text: string, query: string }) => {
    const words = query.trim().split(/\s+/).filter((word) => word.length > 1).map((word) => word.replace(/[^\w']/g, '')).filter(Boolean);
    if (words.length === 0) return <>{text}</>;
    const pattern = new RegExp(`(${words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
    return <>{text.split(pattern).map((part, index) => (index % 2 === 1 ? <mark key={index}>{part}</mark> : <React.Fragment key={index}>{part}</React.Fragment>))}</>;
};

// "Said in movies & shows": lines that match the search, with the time they are said
const Moments = ({ query, catalogs }: Props) => {
    const [moments, setMoments] = useState<Moment[] | null>(null);
    const [indexed, setIndexed] = useState(0);
    const [pending, setPending] = useState(0);
    const [shown, setShown] = useState(12);

    // the titles in the results get indexed first
    useEffect(() => {
        const titles: TitleToIndex[] = [];
        (Array.isArray(catalogs) ? catalogs : []).forEach((catalog) => {
            if (catalog?.content?.type !== 'Ready') return;
            const items: any[] = Array.isArray(catalog.content.content) ? catalog.content.content : [];
            items.slice(0, 8).forEach((item) => titles.push({ id: item.id, type: item.type, name: item.name, poster: typeof item.poster === 'string' ? item.poster : null }));
        });
        if (titles.length > 0) indexTitles(titles, true);
    }, [catalogs]);

    useEffect(() => {
        setShown(12);
        let alive = true;
        let timer: number | null = null;
        const refresh = () => {
            searchMoments(query).then((found) => alive && setMoments(found)).catch(() => alive && setMoments([]));
            indexedCount().then((count) => alive && setIndexed(count)).catch(() => undefined);
            setPending(indexingCount());
        };
        refresh();
        // re-search while new titles are being indexed (at most every 1.5 s)
        const stop = onIndexChange(() => {
            if (timer !== null) return;
            timer = window.setTimeout(() => {
                timer = null;
                refresh();
            }, 1500);
        });
        return () => {
            alive = false;
            stop();
            if (timer !== null) window.clearTimeout(timer);
        };
    }, [query]);

    if (query.trim().replace(/[^a-z0-9]/gi, '').length < 3) return null;

    const open = (moment: Moment) => {
        setMomentStart(moment.videoId, moment.time);
        window.location.hash = `#/metadetails/${moment.type}/${encodeURIComponent(moment.id)}/${encodeURIComponent(moment.videoId)}`;
    };

    return (
        <div className={styles['moments']}>
            <div className={styles['header']}>
                <div className={styles['title']}>💬 Said in movies &amp; shows</div>
                <div className={styles['status']}>
                    {indexed} title{indexed === 1 ? '' : 's'} searched{pending > 0 ? ` · adding ${pending} more…` : ''}
                </div>
            </div>
            {
                moments === null ?
                    <div className={styles['note']}>Searching…</div>
                    :
                    moments.length === 0 ?
                        <div className={styles['note']}>
                            {pending > 0 ? `Nobody says "${query}" in the titles searched so far. Still adding titles…` : `Nobody says "${query}" in the titles searched so far.`}
                        </div>
                        :
                        <div className={styles['list']}>
                            {moments.slice(0, shown).map((moment) => (
                                <button key={moment.videoId} type={'button'} className={styles['moment']} onClick={() => open(moment)} title={`Play from ${formatTime(moment.time)}`}>
                                    <span className={styles['poster']}>
                                        {moment.poster ? <img src={moment.poster} alt={''} loading={'lazy'} /> : null}
                                    </span>
                                    <span className={styles['details']}>
                                        <span className={styles['name']}>
                                            {moment.name}
                                            {moment.episode ? <span className={styles['episode']}>{moment.episode}</span> : null}
                                        </span>
                                        <span className={styles['quote']}>“<Highlight text={moment.text} query={query} />”</span>
                                        {moment.count > 1 ? <span className={styles['more']}>said {moment.count} times</span> : null}
                                    </span>
                                    <span className={styles['time']}>▶ {formatTime(moment.time)}</span>
                                </button>
                            ))}
                            {
                                moments.length > shown ?
                                    <button type={'button'} className={styles['show-more']} onClick={() => setShown((value) => value + 24)}>
                                        Show more ({moments.length - shown})
                                    </button>
                                    :
                                    null
                            }
                        </div>
            }
            <div className={styles['footer']}>Searches subtitles from OpenSubtitles. More titles are added over time.</div>
        </div>
    );
};

export default Moments;
