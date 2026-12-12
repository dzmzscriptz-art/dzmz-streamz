import React, { useEffect, useState } from 'react';
import { reportUse, searchPhotos, useUnsplashKey, type Photo } from 'stremio/common/unsplash';
import { setWallpaper } from 'stremio/common/watchParty';
import styles from './Party.less';

const IDEAS = ['cinema', 'neon city', 'night sky', 'cozy', 'ocean', 'mountains', 'space', 'rain window'];

// the host picks the room's wallpaper from Unsplash
const WallpaperPicker = ({ onClose }: { onClose: () => void }) => {
    const key = useUnsplashKey();
    const [query, setQuery] = useState('cinema');
    const [photos, setPhotos] = useState<Photo[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!key) return undefined;
        let alive = true;
        setError(null);
        const timer = window.setTimeout(() => {
            searchPhotos(query, key)
                .then((found) => alive && setPhotos(found))
                .catch((problem) => alive && setError(problem instanceof Error ? problem.message : String(problem)));
        }, 500);
        return () => {
            alive = false;
            window.clearTimeout(timer);
        };
    }, [query, key]);

    const pick = (photo: Photo) => {
        setWallpaper(photo);
        reportUse(photo, key);
        onClose();
    };

    return (
        <div className={styles['wall-modal']} onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
        }}>
            <div className={styles['wall-box']}>
                <div className={styles['wall-head']}>
                    <div className={styles['wall-title']}>Room wallpaper</div>
                    <button type={'button'} className={styles['wall-close']} onClick={onClose}>✕</button>
                </div>
                {
                    !key ?
                        <div className={styles['muted']}>
                            Add your free Unsplash key in <a href={'#/settings'}>Settings</a> (DZMZ extras) to pick wallpapers.
                            Everyone in the party sees the wallpaper without a key.
                        </div>
                        :
                        <>
                            <input
                                className={styles['input']}
                                value={query}
                                autoFocus
                                placeholder={'Search Unsplash photos'}
                                onChange={(event) => setQuery(event.target.value)}
                                onKeyDown={(event) => {
                                    event.stopPropagation();
                                    if (event.key === 'Escape') onClose();
                                }}
                                onKeyUp={(event) => event.stopPropagation()}
                            />
                            <div className={styles['wall-ideas']}>
                                {IDEAS.map((idea) => <button key={idea} type={'button'} onClick={() => setQuery(idea)}>{idea}</button>)}
                            </div>
                            {error ? <div className={styles['error']}>{error}</div> : null}
                            <div className={styles['wall-grid']}>
                                {(photos ?? []).map((photo) => (
                                    <button key={photo.id} type={'button'} className={styles['wall-cell']} title={photo.alt || `Photo by ${photo.by}`} onClick={() => pick(photo)}>
                                        <img src={photo.thumb} alt={photo.alt} loading={'lazy'} />
                                        <span>{photo.by}</span>
                                    </button>
                                ))}
                            </div>
                            <div className={styles['muted']}>Photos from Unsplash.</div>
                        </>
                }
            </div>
        </div>
    );
};

export default WallpaperPicker;
