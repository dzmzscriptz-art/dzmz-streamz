import React, { useCallback, useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { useExtras } from 'stremio/common/extras';
import { fetchCast, searchPerson, type CastMember } from 'stremio/common/cinemeta';
import { ImageViewer, downloadName } from 'stremio/components/Friends';
import { isFriendOnline, sendShotToFriend, useFriends } from 'stremio/common/friends';
import { getParty } from 'stremio/common/watchParty';
import useToast from 'stremio/common/Toast/useToast';
// @ts-ignore - small bundled GIF encoder (MIT), see src/vendor/gifenc.js
import { GIFEncoder, applyPalette, quantize } from 'stremio/vendor/gifenc';
import styles from './DzmzTools.less';

type VideoLike = {
    state: { paused: boolean | null, time: number | null, duration: number | null },
    setPaused: (paused: boolean) => void,
    setTime: (time: number) => void,
};

type ShellLike = { active: boolean, send: (method: string, ...args: any[]) => void };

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

let shotsDir: { dir: string, sep: string } | null = null;

// one frame of the video, as big as it comes (or scaled to maxWidth)
const grabFrame = async (shell: ShellLike, maxWidth?: number): Promise<HTMLCanvasElement> => {
    const draw = (source: CanvasImageSource, width: number, height: number) => {
        const scale = maxWidth && width > maxWidth ? maxWidth / width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
        return canvas;
    };
    // in a browser the picture is in a <video> element
    const element = document.querySelector('video');
    if (element && element.videoWidth > 0) {
        try {
            const canvas = draw(element, element.videoWidth, element.videoHeight);
            canvas.getContext('2d')!.getImageData(0, 0, 1, 1); // throws if the picture is locked
            return canvas;
        } catch {
            // fall through to the desktop player
        }
    }
    // in the desktop app the desktop player (mpv) saves the frame, and the app server hands it back
    if (!shell.active) throw new Error('Screenshots need the DZMZ STREAMZ desktop app.');
    if (!shotsDir) {
        const response = await fetch(`${window.location.origin}/dzmz/shots/dir`);
        if (!response.ok) throw new Error('The screenshot folder is not available. Restart DZMZ STREAMZ.');
        shotsDir = await response.json();
    }
    const name = `f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    shell.send('mpv-command', ['screenshot-to-file', `${shotsDir!.dir}${shotsDir!.sep}${name}`, 'video']);
    for (let attempt = 0; attempt < 40; attempt++) {
        await sleep(attempt === 0 ? 60 : 100);
        const response = await fetch(`${window.location.origin}/dzmz/shots/file?name=${name}`).catch(() => null);
        if (!response || !response.ok) continue;
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        try {
            const image = await loadImage(url);
            fetch(`${window.location.origin}/dzmz/shots/file?name=${name}&delete=1`).catch(() => undefined);
            return draw(image, image.naturalWidth, image.naturalHeight);
        } catch {
            // still being written: try again
        } finally {
            URL.revokeObjectURL(url);
        }
    }
    throw new Error('The player did not save the frame.');
};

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

type Result = { src: string, mime: 'image/jpeg' | 'image/gif', canvas: HTMLCanvasElement | null };

// ---------- screenshot / GIF buttons ----------

const CaptureTool = ({ video, shell, title, hidden }: { video: VideoLike, shell: ShellLike, title: string, hidden: boolean }) => {
    const toast = useToast();
    const friends = useFriends();
    const [busy, setBusy] = useState<string | null>(null);
    const [result, setResult] = useState<Result | null>(null);
    const [sendOpen, setSendOpen] = useState(false);
    const videoRef = useRef(video);
    videoRef.current = video;

    const screenshot = useCallback(async () => {
        if (busy) return;
        setBusy('Taking screenshot…');
        try {
            const canvas = await grabFrame(shell);
            stamp(canvas, title, formatTime(videoRef.current.state.time));
            setResult({ src: canvas.toDataURL('image/jpeg', 0.9), mime: 'image/jpeg', canvas });
        } catch (error) {
            toast.show({ type: 'error', title: error instanceof Error ? error.message : 'Screenshot failed', timeout: 4000 });
        } finally {
            setBusy(null);
        }
    }, [busy, shell, title, toast]);

    const makeGif = useCallback(async () => {
        if (busy) return;
        const current = videoRef.current;
        if (current.state.time === null) return;
        // the last 5 seconds: jump back, record while it plays (in a watch party: the next 5 seconds instead)
        const inParty = getParty().status === 'connected';
        const end = current.state.time;
        try {
            if (!inParty) {
                setBusy('Rewinding 5 seconds…');
                current.setTime(Math.max(0, end - GIF_SECONDS * 1000));
                await sleep(900);
            }
            if (videoRef.current.state.paused) videoRef.current.setPaused(false);
            const frames: { canvas: HTMLCanvasElement, delay: number }[] = [];
            const started = Date.now();
            let last = started;
            while (Date.now() - started < GIF_SECONDS * 1000 && frames.length < 60) {
                setBusy(`Recording GIF… ${Math.max(1, Math.ceil(GIF_SECONDS - (Date.now() - started) / 1000))}s`);
                const canvas = await grabFrame(shell, GIF_WIDTH);
                const now = Date.now();
                if (frames.length > 0) frames[frames.length - 1].delay = Math.max(40, now - last);
                frames.push({ canvas, delay: 120 });
                last = now;
                const wait = 110 - (Date.now() - now);
                if (wait > 0) await sleep(wait);
            }
            if (frames.length < 2) throw new Error('Not enough frames for a GIF.');
            setBusy('Making GIF…');
            await sleep(30);
            const timeText = formatTime(inParty ? end : end - GIF_SECONDS * 1000);
            frames.forEach(({ canvas }) => stamp(canvas, title, timeText));
            const blob = toGif(frames);
            setResult({ src: await blobToDataUrl(blob), mime: 'image/gif', canvas: null });
        } catch (error) {
            toast.show({ type: 'error', title: error instanceof Error ? error.message : 'GIF failed', timeout: 4000 });
        } finally {
            setBusy(null);
        }
    }, [busy, shell, title, toast]);

    const copy = useCallback(() => {
        if (!result?.canvas) return;
        result.canvas.toBlob((blob) => {
            if (!blob || typeof ClipboardItem === 'undefined') {
                toast.show({ type: 'error', title: 'Copying pictures is not supported here', timeout: 3000 });
                return;
            }
            navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
                .then(() => toast.show({ type: 'success', title: 'Copied - paste it anywhere', timeout: 2500 }))
                .catch(() => toast.show({ type: 'error', title: 'Could not copy', timeout: 3000 }));
        }, 'image/png');
    }, [result, toast]);

    const send = useCallback((id: string, name: string) => {
        if (!result) return;
        const outcome = sendShotToFriend(id, { mime: result.mime, data: result.src, title });
        toast.show(outcome === 'sent' ?
            { type: 'success', title: `Sent to ${name}`, timeout: 2500 }
            : outcome === 'too-big' ?
                { type: 'error', title: 'Too big to send - save it instead', timeout: 3500 }
                :
                { type: 'info', title: `${name} is offline`, timeout: 3000 });
        setSendOpen(false);
    }, [result, title, toast]);

    return (
        <>
            <div className={classNames(styles['capture-bar'], { [styles['faded']]: hidden && !busy })}>
                {
                    busy ?
                        <div className={styles['capture-busy']}><span className={styles['rec-dot']} />{busy}</div>
                        :
                        <>
                            <button type={'button'} className={styles['capture-button']} title={'Screenshot'} onClick={screenshot}>📸</button>
                            <button type={'button'} className={styles['capture-button']} title={'GIF of the last 5 seconds'} onClick={makeGif}>GIF</button>
                        </>
                }
            </div>
            {
                result ?
                    <ImageViewer
                        src={result.src}
                        title={result.mime === 'image/gif' ? 'Your GIF' : 'Your screenshot'}
                        filename={downloadName(title, result.mime)}
                        onClose={() => {
                            setResult(null);
                            setSendOpen(false);
                        }}
                    >
                        {result.canvas ? <button type={'button'} className={styles['ghost']} onClick={copy}>Copy</button> : null}
                        {
                            friends.length > 0 ?
                                <div className={styles['send-wrap']}>
                                    <button type={'button'} className={styles['ghost']} onClick={() => setSendOpen((value) => !value)}>Send to a friend ▾</button>
                                    {
                                        sendOpen ?
                                            <div className={styles['send-menu']}>
                                                {friends.map((friend) => (
                                                    <button key={friend.id} type={'button'} className={styles['send-item']} disabled={!isFriendOnline(friend.id)} onClick={() => send(friend.id, friend.name)}>
                                                        {friend.name}{isFriendOnline(friend.id) ? '' : ' (offline)'}
                                                    </button>
                                                ))}
                                            </div>
                                            :
                                            null
                                    }
                                </div>
                                :
                                null
                        }
                    </ImageViewer>
                    :
                    null
            }
        </>
    );
};

// ---------- "Who's that actor?" while paused ----------

const PauseCast = ({ type, id, title, paused }: { type: string, id: string, title: string, paused: boolean }) => {
    const [show, setShow] = useState(false);
    const [cast, setCast] = useState<CastMember[] | null>(null);
    const [person, setPerson] = useState<CastMember | null>(null);
    const [credits, setCredits] = useState<{ id: string, type: string, name: string, poster: string | null }[] | null>(null);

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
    return (
        <div className={styles['cast-panel']} onMouseMove={(event) => event.stopPropagation()}>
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
    shell: ShellLike,
    title: string,
    metaType: string | null,
    metaId: string | null,
    controlsHidden: boolean,
};

const DzmzTools = ({ video, shell, title, metaType, metaId, controlsHidden }: Props) => {
    const extras = useExtras();
    return (
        <>
            {extras.captureTool ? <CaptureTool video={video} shell={shell} title={title} hidden={controlsHidden} /> : null}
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
