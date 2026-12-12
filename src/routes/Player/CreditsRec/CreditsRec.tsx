import React, { useEffect, useState } from 'react';
import { recommendAfter, rememberShown, type Recommendation } from 'stremio/common/creditsRecommend';
import styles from './CreditsRec.less';

// Shown when a movie reaches its end credits: the credits shrink to the top right corner and
// a movie like the one just watched is suggested here.
type Props = {
    movie: { id: string, name: string, genres?: string[], year?: string | null },
    onWatch: (id: string) => void,
    onDismiss: () => void,
};

const CreditsRec = ({ movie, onWatch, onDismiss }: Props) => {
    const [rec, setRec] = useState<Recommendation | null>(null);
    const [state, setState] = useState<'loading' | 'ready' | 'none'>('loading');
    const [skipped, setSkipped] = useState<string[]>([]);

    useEffect(() => {
        let alive = true;
        setState('loading');
        recommendAfter(movie, skipped).then((next) => {
            if (!alive) return;
            setRec(next);
            setState(next ? 'ready' : 'none');
            if (next) rememberShown(next.id);
        }).catch(() => alive && setState('none'));
        return () => {
            alive = false;
        };
    }, [movie.id, skipped]);

    return (
        <div className={styles['credits-rec']} onMouseDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
            {rec?.background ? <div className={styles['backdrop']} style={{ backgroundImage: `url("${rec.background}")` }} /> : null}
            <div className={styles['panel']}>
                <div className={styles['eyebrow']}>Because you watched <b>{movie.name}</b></div>
                {
                    state === 'loading' ?
                        <div className={styles['loading']}>Finding something you'll like...</div>
                        :
                    state === 'none' || !rec ?
                        <div className={styles['loading']}>No suggestion found this time.</div>
                        :
                        <div className={styles['card']}>
                            {rec.poster ? <img className={styles['poster']} src={rec.poster} alt={''} /> : null}
                            <div className={styles['info']}>
                                <div className={styles['title']}>{rec.name}</div>
                                <div className={styles['meta']}>
                                    {[rec.year, rec.runtime, rec.rating ? `★ ${rec.rating}` : null].filter(Boolean).join('  ·  ')}
                                </div>
                                {rec.genres.length > 0 ? <div className={styles['genres']}>{rec.genres.slice(0, 4).join(' · ')}</div> : null}
                                {rec.description ? <div className={styles['description']}>{rec.description}</div> : null}
                            </div>
                        </div>
                }
                <div className={styles['buttons']}>
                    {rec && state === 'ready' ? <button className={styles['primary']} onClick={() => onWatch(rec.id)}>▶ Watch it</button> : null}
                    {state !== 'loading' ? <button onClick={() => setSkipped((list) => (rec ? [...list, rec.id] : list))}>Show another</button> : null}
                    <button onClick={onDismiss}>Back to the credits</button>
                </div>
            </div>
        </div>
    );
};

export default CreditsRec;
