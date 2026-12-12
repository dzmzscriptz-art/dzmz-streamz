import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import classnames from 'classnames';
import { MetaItem } from 'stremio/components';
import { personCredits, searchPeople, type Credit, type Person } from 'stremio/common/people';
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
const PersonPanel = ({ person, onClose }: { person: Person, onClose: () => void }) => {
    const [credits, setCredits] = useState<Credit[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [kind, setKind] = useState<Kind>('all');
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
    return createPortal(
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
                        <button key={value} type={'button'} className={classnames({ [styles['on']]: kind === value })} onClick={() => setKind(value)}>
                            {value === 'all' ? 'All' : value === 'movie' ? 'Movies' : 'Shows'}
                        </button>
                    ))}
                </div>
                <div className={styles['credits']}>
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
                                            <div key={credit.id} className={styles['cell']} onClick={onClose}>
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
        </div>,
        document.body
    );
};

// "Actors" row at the top of the search results
const People = ({ query }: { query: string }) => {
    const [people, setPeople] = useState<Person[]>([]);
    const [open, setOpen] = useState<Person | null>(null);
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
                                <button key={person.id} type={'button'} className={styles['person']} onClick={() => setOpen(person)} title={person.description ?? person.name}>
                                    <Photo person={person} className={styles['photo']} />
                                    <span className={styles['name']}>{person.name}</span>
                                </button>
                            ))}
                        </div>
                    </>
                    :
                    null
            }
            {open ? <PersonPanel person={open} onClose={() => setOpen(null)} /> : null}
        </div>
    );
};

export default People;
