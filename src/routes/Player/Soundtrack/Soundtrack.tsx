import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { usePlatform } from 'stremio/common/Platform';
import { findSoundtrack, type Soundtrack as SoundtrackData } from 'stremio/common/soundtrack';
import styles from './Soundtrack.less';

// "♪ Soundtrack" while paused: the movie's / show's official soundtrack with 30-second previews.
type Props = {
    name: string | null,
    year: string | null,
    season: number | null,
    paused: boolean,
    controlsHidden: boolean,
};

const time = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const Soundtrack = ({ name, year, season, paused, controlsHidden }: Props) => {
    const platform = usePlatform();
    const [open, setOpen] = useState(false);
    const [data, setData] = useState<SoundtrackData | null | undefined>(undefined);
    const [playing, setPlaying] = useState<number | null>(null);
    const audio = useRef<HTMLAudioElement | null>(null);

    useEffect(() => {
        setData(undefined);
        setOpen(false);
    }, [name, season]);
    useEffect(() => {
        if (!open || data !== undefined || !name) return;
        let alive = true;
        findSoundtrack({ name, year, season }).then((found) => alive && setData(found));
        return () => {
            alive = false;
        };
    }, [open, data, name, year, season]);
    // the movie plays again: stop the preview and close
    useEffect(() => {
        if (!paused) {
            setOpen(false);
            audio.current?.pause();
            setPlaying(null);
        }
    }, [paused]);
    useEffect(() => () => audio.current?.pause(), []);

    const play = (index: number) => {
        const track = data?.tracks[index];
        if (!track?.preview) return;
        if (!audio.current) audio.current = new Audio();
        if (playing === index) {
            audio.current.pause();
            setPlaying(null);
            return;
        }
        audio.current.src = track.preview;
        audio.current.volume = 0.8;
        audio.current.onended = () => setPlaying(null);
        audio.current.play().catch(() => setPlaying(null));
        setPlaying(index);
    };
    const search = (where: 'spotify' | 'youtube') => {
        const query = encodeURIComponent(`${name ?? ''}${season ? ` season ${season}` : ''} soundtrack`);
        platform.openExternal(where === 'spotify' ? `https://open.spotify.com/search/${query}` : `https://music.youtube.com/search?q=${query}`);
    };

    if (!name || (!paused && !open)) return null;
    return (
        <>
            {
                !open && !controlsHidden ?
                    <button className={styles['soundtrack-pill']} onClick={() => setOpen(true)} title={'Songs from this title'}>♪ Soundtrack</button>
                    :
                    null
            }
            {
                open ?
                    <div className={styles['soundtrack-panel']} onMouseDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
                        <div className={styles['head']}>
                            <div className={styles['heading']}>♪ Soundtrack</div>
                            <button className={styles['close']} onClick={() => setOpen(false)} title={'Close'}>✕</button>
                        </div>
                        {
                            data === undefined ?
                                <div className={styles['note']}>Looking for the soundtrack...</div>
                                :
                            data === null ?
                                <div className={styles['note']}>No official soundtrack album found for {name}. Try searching:</div>
                                :
                                <>
                                    <div className={styles['album']}>
                                        {data.cover ? <img src={data.cover} alt={''} /> : null}
                                        <div>
                                            <div className={styles['album-title']}>{data.title}</div>
                                            <div className={styles['album-meta']}>{[data.artist, data.year, `${data.tracks.length} songs`].filter(Boolean).join(' · ')}</div>
                                        </div>
                                    </div>
                                    <div className={styles['tracks']}>
                                        {data.tracks.map((track, index) => (
                                            <div key={`${index}-${track.title}`} className={classNames(styles['track'], { [styles['playing']]: playing === index })}>
                                                <button className={styles['play']} disabled={!track.preview} onClick={() => play(index)} title={track.preview ? 'Play a 30-second preview' : 'No preview'}>
                                                    {playing === index ? '❚❚' : '▶'}
                                                </button>
                                                <div className={styles['track-info']}>
                                                    <div className={styles['track-title']}>{track.title}</div>
                                                    <div className={styles['track-artist']}>{track.artist}</div>
                                                </div>
                                                <div className={styles['track-time']}>{track.duration ? time(track.duration) : ''}</div>
                                            </div>
                                        ))}
                                    </div>
                                </>
                        }
                        <div className={styles['links']}>
                            {data?.link ? <button onClick={() => platform.openExternal(data.link as string)}>Open on Deezer</button> : null}
                            <button onClick={() => search('spotify')}>Spotify</button>
                            <button onClick={() => search('youtube')}>YouTube Music</button>
                        </div>
                    </div>
                    :
                    null
            }
        </>
    );
};

export default Soundtrack;
