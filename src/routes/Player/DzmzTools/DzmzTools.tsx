import React, { useCallback, useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { useExtras } from 'stremio/common/extras';
import { fetchCast, searchPerson, type CastMember } from 'stremio/common/cinemeta';
import useToast from 'stremio/common/Toast/useToast';
// @ts-ignore - small bundled GIF encoder (MIT), see src/vendor/gifenc.js
import { GIFEncoder, applyPalette, quantize } from 'stremio/vendor/gifenc';
import styles from './DzmzTools.less';

type VideoLike = {
    state: { paused: boolean | null, time: number | null, duration: number | null },
    setPaused: (paused: boolean) => void,
    setTime: (time: number) => void,
};


const GIF_WIDTH = 480;
const GIF_SECONDS = 5;
const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const formatTime = (ms: number | null) => {
    if (ms === null || !Number.isFinite(ms)) return '';
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const two = (value: number) => String(value).padStart(2, '0');
    return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
};

// ---------- grabbing a frame ----------

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('frame did not load'));
    image.src = src;
});

export type StreamRef = { url?: string | null, infoHash?: string | null, fileIdx?: number | null } | null;

const imageToCanvas = (image: HTMLImageElement, maxWidth?: number) => {
    const scale = maxWidth && image.naturalWidth > maxWidth ? maxWidth / image.naturalWidth : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
};

const post = async (path: string, body: unknown) => {
    const response = await fetch(`${window.location.origin}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dzmz': '1' },
        body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok) throw new Error(json?.error || `answered ${response.status}`);
    return json;
};

const loadShot = async (name: string, maxWidth?: number) => {
    const response = await fetch(`${window.location.origin}/dzmz/shots/file?name=${name}&delete=1`);
    if (!response.ok) throw new Error('The picture did not come out');
    const url = URL.createObjectURL(await response.blob());
    try {
        return imageToCanvas(await loadImage(url), maxWidth);
    } finally {
        URL.revokeObjectURL(url);
    }
};

// frames come straight from the stream (ffmpeg, which ships with Stremio 5), so the movie keeps playing
const grabFromStream = async (stream: StreamRef, at: number, mode: 'frame' | 'gif') => {
    if (!stream || (!stream.url && !stream.infoHash)) throw new Error('This stream cannot be captured');
    const result = await post('/dzmz/vault/grab', {
        url: stream.url ?? null,
        infoHash: stream.infoHash ?? null,
        fileIdx: typeof stream.fileIdx === 'number' ? stream.fileIdx : null,
        at,
        mode,
        seconds: GIF_SECONDS,
    });
    const names: string[] = Array.isArray(result?.names) ? result.names : [];
    if (names.length === 0) throw new Error('The picture did not come out');
    return names;
};

// in a browser the picture can be read straight from the <video> element
const grabFromElement = (maxWidth?: number): HTMLCanvasElement | null => {
    const element = document.querySelector('video');
    if (!element || element.videoWidth === 0) return null;
    try {
        const scale = maxWidth && element.videoWidth > maxWidth ? maxWidth / element.videoWidth : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(element.videoWidth * scale);
        canvas.height = Math.round(element.videoHeight * scale);
        const context = canvas.getContext('2d')!;
        context.drawImage(element, 0, 0, canvas.width, canvas.height);
        context.getImageData(0, 0, 1, 1);
        return canvas;
    } catch {
        return null;
    }
};

export const addToVault = (name: string, data: string) => post('/dzmz/vault/add', { name, data }).then((result) => {
    window.dispatchEvent(new Event('dzmz-vault-changed'));
    return result;
});

// title + time in the corner, DZMZ STREAMZ in the other
const stamp = (canvas: HTMLCanvasElement, title: string, time: string) => {
    const context = canvas.getContext('2d')!;
    const size = Math.max(12, Math.round(canvas.width / 48));
    context.save();
    context.font = `800 ${size}px sans-serif`;
    context.textBaseline = 'bottom';
    context.shadowColor = 'rgba(0, 0, 0, 0.85)';
    context.shadowBlur = size * 0.5;
    context.fillStyle = '#ffffff';
    const text = [title, time].filter(Boolean).join('  ·  ');
    context.fillText(text, size, canvas.height - size * 0.8);
    context.font = `900 ${Math.round(size * 0.75)}px sans-serif`;
    context.textAlign = 'right';
    context.textBaseline = 'top';
    context.fillStyle = 'rgba(125, 249, 255, 0.95)';
    context.fillText('DZMZ STREAMZ', canvas.width - size, size * 0.7);
    context.restore();
};

const toGif = (frames: { canvas: HTMLCanvasElement, delay: number }[]) => {
    const gif = GIFEncoder();
    frames.forEach(({ canvas, delay }) => {
        const { data, width, height } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        const palette = quantize(data, 256);
        const index = applyPalette(data, palette);
        gif.writeFrame(index, width, height, { palette, delay });
    });
    gif.finish();
    return new Blob([gif.bytes()], { type: 'image/gif' });
};

const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
});


// ---------- screenshot / GIF buttons ----------

const CaptureTool = ({ video, stream, title, hidden }: { video: VideoLike, stream: StreamRef, title: string, hidden: boolean }) => {
    const toast = useToast();
    const [busy, setBusy] = useState<string | null>(null);
    const videoRef = useRef(video);
    videoRef.current = video;

    const saved = useCallback((kind: string) => {
        toast.show({ type: 'success', title: `${kind} saved to your Vault`, timeout: 3000 });
    }, [toast]);

    const screenshot = useCallback(async () => {
        if (busy) return;
        const at = videoRef.current.state.time;
        if (at === null) return;
        setBusy('Taking screenshot…');
        try {
            let canvas = grabFromElement();
            if (!canvas) {
                const [name] = await grabFromStream(stream, at, 'frame');
                canvas = await loadShot(name);
            }
            stamp(canvas, title, formatTime(at));
            await addToVault(`${title || 'Screenshot'} ${formatTime(at).replace(/:/g, '.')}`, canvas.toDataURL('image/jpeg', 0.92));
            saved('📸 Screenshot');
        } catch (error) {
            toast.show({ type: 'error', title: error instanceof Error ? error.message : 'Screenshot failed', timeout: 5000 });
        } finally {
            setBusy(null);
        }
    }, [busy, stream, title, toast, saved]);

    const makeGif = useCallback(async () => {
        if (busy) return;
        const at = videoRef.current.state.time;
        if (at === null) return;
        try {
            setBusy('Grabbing the last 5 seconds…');
            const names = await grabFromStream(stream, at, 'gif');
            setBusy('Making GIF…');
            const frames: { canvas: HTMLCanvasElement, delay: number }[] = [];
            for (const name of names) {
                frames.push({ canvas: await loadShot(name, GIF_WIDTH), delay: 100 });
            }
            const timeText = formatTime(Math.max(0, at - GIF_SECONDS * 1000));
            frames.forEach(({ canvas }) => stamp(canvas, title, timeText));
            await sleep(20);
            const blob = toGif(frames);
            await addToVault(`${title || 'GIF'} ${timeText.replace(/:/g, '.')}`, await blobToDataUrl(blob));
            saved('🎞 GIF');
        } catch (error) {
            toast.show({ type: 'error', title: error instanceof Error ? error.message : 'GIF failed', timeout: 5000 });
        } finally {
            setBusy(null);
        }
    }, [busy, stream, title, toast, saved]);

    return (
        <div className={classNames(styles['capture-bar'], { [styles['faded']]: hidden && !busy })}>
            {
                busy ?
                    <div className={styles['capture-busy']}><span className={styles['rec-dot']} />{busy}</div>
                    :
                    <>
                        <button type={'button'} className={styles['capture-button']} title={'Screenshot (saved to your Vault)'} onClick={screenshot}>📸</button>
                        <button type={'button'} className={styles['capture-button']} title={'GIF of the last 5 seconds (saved to your Vault)'} onClick={makeGif}>GIF</button>
                    </>
            }
        </div>
    );
};

// ---------- "Who's that actor?" while paused ----------

const PauseCast = ({ type, id, title, paused }: { type: string, id: string, title: string, paused: boolean }) => {
    const [show, setShow] = useState(false);
    const [cast, setCast] = useState<CastMember[] | null>(null);
    const [person, setPerson] = useState<CastMember | null>(null);
    const [credits, setCredits] = useState<{ id: string, type: string, name: string, poster: string | null }[] | null>(null);
    // minimized to a small button (remembered, so it stays out of the way on later pauses)
    const [minimized, setMinimized] = useState(() => {
        try {
            return localStorage.getItem('dzmz-cast-minimized') === '1';
        } catch {
            return false;
        }
    });
    const minimize = (value: boolean) => {
        setMinimized(value);
        try {
            localStorage.setItem('dzmz-cast-minimized', value ? '1' : '0');
        } catch {
            // only a preference
        }
    };

    // only after a short pause, so a quick pause/play does not flash it
    useEffect(() => {
        if (!paused) {
            setShow(false);
            setPerson(null);
            return undefined;
        }
        const timer = window.setTimeout(() => setShow(true), 1200);
        return () => window.clearTimeout(timer);
    }, [paused]);
    useEffect(() => {
        if (!show || cast !== null) return;
        fetchCast(type, id).then(setCast);
    }, [show, type, id, cast]);
    useEffect(() => {
        setCast(null);
    }, [type, id]);
    useEffect(() => {
        if (!person) {
            setCredits(null);
            return;
        }
        let cancelled = false;
        setCredits(null);
        searchPerson(person.name).then((list) => {
            if (!cancelled) setCredits(list.filter((item) => item.id !== id).map((item) => ({ id: item.id, type: item.type, name: item.name, poster: item.poster ?? null })));
        });
        return () => {
            cancelled = true;
        };
    }, [person, id]);

    if (!show) return null;
    if (minimized) {
        return (
            <button type={'button'} className={styles['cast-pill']} onClick={() => minimize(false)} onMouseMove={(event) => event.stopPropagation()} title={'Show the cast'}>
                👥 Cast
            </button>
        );
    }
    return (
        <div className={styles['cast-panel']} onMouseMove={(event) => event.stopPropagation()}>
            <button type={'button'} className={styles['cast-minimize']} onClick={() => minimize(true)} title={'Minimize'}>–</button>
            {
                person ?
                    <>
                        <button type={'button'} className={styles['cast-back']} onClick={() => setPerson(null)}>‹ Cast</button>
                        <div className={styles['cast-heading']}>{person.name} is also in</div>
                        {
                            credits === null ?
                                <div className={styles['cast-muted']}>Looking…</div>
                                : credits.length === 0 ?
                                    <div className={styles['cast-muted']}>Nothing else found.</div>
                                    :
                                    <div className={styles['credit-grid']}>
                                        {credits.map((item) => (
                                            <a key={`${item.type}:${item.id}`} className={styles['credit']} href={`#/metadetails/${encodeURIComponent(item.type)}/${encodeURIComponent(item.id)}`} title={item.name}>
                                                {item.poster ? <img src={item.poster} alt={''} loading={'lazy'} /> : <div className={styles['credit-blank']} />}
                                                <span>{item.name}</span>
                                            </a>
                                        ))}
                                    </div>
                        }
                    </>
                    :
                    <>
                        <div className={styles['cast-heading']}>Who's that? · {title}</div>
                        {
                            cast === null ?
                                <div className={styles['cast-muted']}>Loading cast…</div>
                                : cast.length === 0 ?
                                    <div className={styles['cast-muted']}>No cast info for this one.</div>
                                    :
                                    <div className={styles['cast-list']}>
                                        {cast.map((member) => (
                                            <button key={member.name} type={'button'} className={styles['cast-member']} onClick={() => setPerson(member)}>
                                                <span className={styles['cast-photo']}>
                                                    {member.photo ? <img src={member.photo} alt={''} loading={'lazy'} /> : member.name.slice(0, 1)}
                                                </span>
                                                <span className={styles['cast-text']}>
                                                    <span className={styles['cast-name']}>{member.name}</span>
                                                    {member.character ? <span className={styles['cast-role']}>{member.character}</span> : null}
                                                </span>
                                                <span className={styles['cast-arrow']}>›</span>
                                            </button>
                                        ))}
                                    </div>
                        }
                    </>
            }
        </div>
    );
};

type Props = {
    video: VideoLike,
    stream: StreamRef,
    title: string,
    metaType: string | null,
    metaId: string | null,
    controlsHidden: boolean,
};

const DzmzTools = ({ video, stream, title, metaType, metaId, controlsHidden }: Props) => {
    const extras = useExtras();
    return (
        <>
            {extras.captureTool ? <CaptureTool video={video} stream={stream} title={title} hidden={controlsHidden} /> : null}
            {
                extras.pauseCast && metaType && metaId && /^tt\d+$/.test(metaId) ?
                    <PauseCast type={metaType} id={metaId} title={title} paused={video.state.paused === true} />
                    :
                    null
            }
        </>
    );
};

export default DzmzTools;
