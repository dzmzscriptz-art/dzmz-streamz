import React, { useEffect, useMemo, useState } from 'react';
import classnames from 'classnames';
import { MetaItem } from 'stremio/components';
import { useSearchParams } from 'react-router-dom';
import { getPerson, personCredits, searchPeople, type Credit, type Person } from 'stremio/common/people';
import styles from './People.less';

type Kind = 'all' | 'movie' | 'series';

// a round photo; the first letter of the name when there is no photo (or it won't load)
const Photo = ({ person, className }: { person: Person, className: string }) => {
    const [broken, setBroken] = useState(false);
    return (
        <span className={className}>
            {person.photo && !broken ? <img src={person.photo} alt={''} loading={'lazy'} onError={() => setBroken(true)} /> : <span>{person.name.slice(0, 1)}</span>}
        </span>
    );
};

// everything one actor is in
const PersonPanel = ({ person, kind, onKind, onClose }: { person: Person, kind: Kind, onKind: (kind: Kind) => void, onClose: () => void }) => {
    const [credits, setCredits] = useState<Credit[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    // the list scrolls back to where it was when you come back to this actor
    const scrollKey = `dzmz-person-scroll-${person.id}`;
    const listRef = React.useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
        if (!credits || !listRef.current) return;
        try {
            listRef.current.scrollTop = Number(sessionStorage.getItem(scrollKey) || 0);
        } catch {
            // ignore
        }
    }, [credits, scrollKey]);
    const rememberScroll = () => {
        try {
            if (listRef.current) sessionStorage.setItem(scrollKey, String(listRef.current.scrollTop));
        } catch {
            // ignore
        }
    };
    useEffect(() => {
        let alive = true;
        personCredits(person.id)
            .then((found) => alive && setCredits(found))
            .catch((problem) => alive && setError(problem instanceof Error ? problem.message : String(problem)));
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            alive = false;
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [person.id]);
    const shown = useMemo(() => (credits ?? []).filter((credit) => kind === 'all' || credit.type === kind), [credits, kind]);
    const movies = (credits ?? []).filter((credit) => credit.type === 'movie').length;
    const shows = (credits ?? []).length - movies;
    // drawn inside the search page (not on top of the whole app), so a movie or show you open
    // covers it like any other page, and Back shows it again
    return (
        <div className={styles['person-overlay']} onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
        }}>
            <div className={styles['person-panel']}>
                <div className={styles['person-head']}>
                    <Photo person={person} className={styles['person-photo']} />
                    <div className={styles['person-info']}>
                        <div className={styles['person-name']}>{person.name}</div>
                        {person.description ? <div className={styles['person-description']}>{person.description}</div> : null}
                        {credits ? <div className={styles['person-count']}>{movies} movie{movies === 1 ? '' : 's'} · {shows} show{shows === 1 ? '' : 's'}</div> : null}
                    </div>
                    <button type={'button'} className={styles['close']} onClick={onClose} aria-label={'Close'}>✕</button>
                </div>
                <div className={styles['tabs']}>
                    {(['all', 'movie', 'series'] as Kind[]).map((value) => (
                        <button key={value} type={'button'} className={classnames({ [styles['on']]: kind === value })} onClick={() => onKind(value)}>
                            {value === 'all' ? 'All' : value === 'movie' ? 'Movies' : 'Shows'}
                        </button>
                    ))}
                </div>
                <div ref={listRef} className={styles['credits']} onScroll={rememberScroll}>
                    {
                        error ?
                            <div className={styles['note']}>Couldn't load their movies and shows right now ({error}).</div>
                            :
                            credits === null ?
                                <div className={styles['note']}>Loading their movies and shows…</div>
                                :
                                shown.length === 0 ?
                                    <div className={styles['note']}>Nothing here.</div>
                                    :
                                    <div className={styles['grid']}>
                                        {shown.map((credit) => (
                                            <div key={credit.id} className={styles['cell']}>
                                                <MetaItem
                                                    type={credit.type}
                                                    name={credit.year ? `${credit.name} (${credit.year})` : credit.name}
                                                    poster={credit.poster}
                                                    posterShape={'poster'}
                                                    href={`#/metadetails/${credit.type}/${credit.id}`}
                                                />
                                            </div>
                                        ))}
                                    </div>
                    }
                </div>
                <div className={styles['footer']}>From Wikidata</div>
            </div>
        </div>
    );
};

// "Actors" row at the top of the search results
const People = ({ query }: { query: string }) => {
    const [people, setPeople] = useState<Person[]>([]);
    const [open, setOpen] = useState<Person | null>(null);
    const [params, setParams] = useSearchParams();
    const openId = params.get('person');
    const tab = params.get('ptab');
    const kind: Kind = tab === 'movie' || tab === 'series' ? tab : 'all';
    const setAddress = (changes: Record<string, string | null>) => {
        const next = new URLSearchParams(params);
        Object.entries(changes).forEach(([key, value]) => {
            if (value === null) next.delete(key);
            else next.set(key, value);
        });
        setParams(next, { replace: true });
    };
    // the actor in the address (also after coming back from one of their titles)
    useEffect(() => {
        if (!openId) {
            setOpen(null);
            return undefined;
        }
        if (open?.id === openId) return undefined;
        let alive = true;
        getPerson(openId).then((person) => alive && setOpen(person)).catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [openId]);
    useEffect(() => {
        let alive = true;
        setPeople([]);
        searchPeople(query).then((found) => alive && setPeople(found)).catch(() => alive && setPeople([]));
        return () => {
            alive = false;
        };
    }, [query]);
    if (people.length === 0 && !open) return null;
    return (
        <div className={styles['people']}>
            {
                people.length > 0 ?
                    <>
                        <div className={styles['row-title']}>Actors</div>
                        <div className={styles['row']}>
                            {people.map((person) => (
                                <button key={person.id} type={'button'} className={styles['person']} onClick={() => {
                                    setOpen(person);
                                    setAddress({ person: person.id, ptab: null });
                                }} title={person.description ?? person.name}>
                                    <Photo person={person} className={styles['photo']} />
                                    <span className={styles['name']}>{person.name}</span>
                                </button>
                            ))}
                        </div>
                    </>
                    :
                    null
            }
            {
                open && openId === open.id ?
                    <PersonPanel
                        person={open}
                        kind={kind}
                        onKind={(value) => setAddress({ ptab: value === 'all' ? null : value })}
                        onClose={() => {
                            setOpen(null);
                            setAddress({ person: null, ptab: null });
                        }}
                    />
                    :
                    null
            }
        </div>
    );
};

export default People;
