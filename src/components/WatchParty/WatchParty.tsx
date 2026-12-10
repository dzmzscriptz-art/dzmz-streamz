import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import {
    REACTIONS,
    markChatVisible,
    onPartyPlayback,
    onPartyReaction,
    onPartySyncRequest,
    requestSync,
    sendChat,
    sendPlayback,
    sendReaction,
    shareNowWatching,
    useParty,
    type Reaction,
} from 'stremio/common/watchParty';
import styles from './WatchParty.less';

// reactions float up across the screen
type Flying = Reaction & { left: number, drift: number, size: number };

export const ReactionRain = ({ className }: { className?: string }) => {
    const [flying, setFlying] = useState<Flying[]>([]);
    useEffect(() => onPartyReaction((reaction) => {
        const item: Flying = { ...reaction, left: 8 + Math.random() * 84, drift: (Math.random() - 0.5) * 160, size: 2.2 + Math.random() * 1.6 };
        setFlying((current) => current.concat(item).slice(-40));
        window.setTimeout(() => setFlying((current) => current.filter((entry) => entry.id !== item.id)), 3200);
    }), []);
    return (
        <div className={classNames(className, styles['reaction-rain'])} aria-hidden={true}>
            {flying.map((item) => (
                <div
                    key={item.id}
                    className={styles['flying']}
                    style={{ left: `${item.left}%`, fontSize: `${item.size}rem`, ['--drift' as string]: `${item.drift}px` } as React.CSSProperties}
                >
                    <span className={styles['emoji']}>{item.emoji}</span>
                    {item.name ? <span className={styles['who']}>{item.name}</span> : null}
                </div>
            ))}
        </div>
    );
};

export const ReactionBar = ({ className }: { className?: string }) => (
    <div className={classNames(className, styles['reaction-bar'])}>
        {REACTIONS.map((emoji) => (
            <button key={emoji} type={'button'} className={styles['reaction-button']} title={`Send ${emoji}`} onClick={() => sendReaction(emoji)}>
                {emoji}
            </button>
        ))}
    </div>
);

const stopKeys = (event: React.KeyboardEvent) => {
    // typing must not trigger player or app shortcuts
    event.stopPropagation();
};

export const PartyChat = ({ className, compact = false }: { className?: string, compact?: boolean }) => {
    const party = useParty();
    const [text, setText] = useState('');
    const listRef = useRef<HTMLDivElement>(null);
    useEffect(() => markChatVisible(), []);
    useEffect(() => {
        const list = listRef.current;
        if (list) list.scrollTop = list.scrollHeight;
    }, [party.messages.length]);
    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        sendChat(text);
        setText('');
    };
    return (
        <div className={classNames(className, styles['chat'], { [styles['compact']]: compact })}>
            <div ref={listRef} className={styles['messages']}>
                {party.messages.length === 0 ? <div className={styles['empty']}>No messages yet. Say hi!</div> : null}
                {party.messages.map((message) => (
                    message.system ?
                        <div key={message.id} className={styles['system']}>{message.text}</div>
                        :
                        <div key={message.id} className={styles['message']}>
                            <span className={styles['name']}>{message.name}</span>
                            <span className={styles['text']}>{message.text}</span>
                        </div>
                ))}
            </div>
            <ReactionBar />
            <form className={styles['composer']} onSubmit={submit}>
                <input
                    className={styles['input']}
                    value={text}
                    placeholder={'Message the party…'}
                    maxLength={500}
                    onChange={(event) => setText(event.target.value)}
                    onKeyDown={stopKeys}
                    onKeyUp={stopKeys}
                />
                <button type={'submit'} className={styles['send']} disabled={text.trim() === ''}>Send</button>
            </form>
        </div>
    );
};

// ---------- the player side ----------

type VideoLike = {
    state: { paused: boolean | null, time: number | null, duration: number | null, buffering?: boolean | null },
    setPaused: (paused: boolean) => void,
    setTime: (time: number) => void,
};

type Watching = { type: string, id: string, videoId: string | null, title: string, poster: string | null } | null;

const SUPPRESS_MS = 1500;
const JUMP_MS = 4000;
const DRIFT_MS = 2000;
const HEARTBEAT_DRIFT_MS = 3500;
const HEARTBEAT_EVERY_MS = 5000;

// keeps this player in step with the party: shares play/pause/seek and follows everyone else's
export const usePartyPlayerSync = (video: VideoLike, watching: Watching) => {
    const party = useParty();
    const connected = party.status === 'connected';
    const videoKey = watching ? `${watching.type}:${watching.id}:${watching.videoId ?? ''}` : '';
    const videoRef = useRef(video);
    videoRef.current = video;
    const suppressUntil = useRef(0);
    const last = useRef<{ time: number | null, at: number, paused: boolean | null }>({ time: null, at: 0, paused: null });
    const askedFor = useRef('');

    // tell the party what is on
    useEffect(() => {
        if (connected && watching) shareNowWatching(watching);
    }, [connected, videoKey, watching?.title]);

    // follow the others
    useEffect(() => {
        if (!connected || !videoKey) return undefined;
        const offPlayback = onPartyPlayback((playback, heartbeat) => {
            if (playback.videoKey !== videoKey) return;
            const current = videoRef.current;
            if (current.state.paused === null || current.state.time === null) return;
            suppressUntil.current = Date.now() + SUPPRESS_MS;
            if (current.state.paused !== playback.paused) current.setPaused(playback.paused);
            const drift = Math.abs(current.state.time - playback.time);
            if (drift > (heartbeat ? HEARTBEAT_DRIFT_MS : DRIFT_MS)) {
                const end = current.state.duration;
                current.setTime(end !== null && end > 0 ? Math.min(playback.time, end - 1000) : playback.time);
            }
        });
        const offRequest = onPartySyncRequest((key) => {
            const current = videoRef.current;
            if (key !== videoKey || current.state.paused === null || current.state.time === null) return;
            // whoever is furthest along answers; the host always does
            if (party.role === 'host' || !current.state.paused) {
                sendPlayback({ videoKey, paused: current.state.paused, time: current.state.time }, true);
            }
        });
        return () => {
            offPlayback();
            offRequest();
        };
    }, [connected, videoKey, party.role]);

    // once the video is ready, catch up with the party
    useEffect(() => {
        if (!connected || !videoKey || video.state.time === null || askedFor.current === videoKey) return;
        askedFor.current = videoKey;
        suppressUntil.current = Date.now() + SUPPRESS_MS;
        requestSync(videoKey);
    }, [connected, videoKey, video.state.time !== null]);

    // share play / pause
    useEffect(() => {
        const paused = video.state.paused;
        const previous = last.current.paused;
        last.current.paused = paused;
        if (!connected || !videoKey || paused === null || previous === null || paused === previous) return;
        if (Date.now() < suppressUntil.current || video.state.time === null) return;
        sendPlayback({ videoKey, paused, time: video.state.time });
    }, [video.state.paused]);

    // share jumps (seeking)
    useEffect(() => {
        const time = video.state.time;
        const now = Date.now();
        const previous = last.current;
        last.current = { ...previous, time, at: now };
        if (!connected || !videoKey || time === null || previous.time === null) return;
        // a stall (buffering, slow updates) is not a seek
        if (video.state.buffering || now - previous.at > 2500) return;
        const expected = previous.time + (video.state.paused ? 0 : now - previous.at);
        if (Math.abs(time - expected) > JUMP_MS && now >= suppressUntil.current) {
            sendPlayback({ videoKey, paused: video.state.paused === true, time });
        }
    }, [video.state.time]);

    // the host keeps everyone from drifting apart
    useEffect(() => {
        if (!connected || !videoKey || party.role !== 'host') return undefined;
        const timer = window.setInterval(() => {
            const current = videoRef.current;
            if (current.state.paused === false && current.state.time !== null) {
                sendPlayback({ videoKey, paused: false, time: current.state.time }, true);
            }
        }, HEARTBEAT_EVERY_MS);
        return () => window.clearInterval(timer);
    }, [connected, videoKey, party.role]);

    return connected;
};

// the party button + chat inside the player
export const PlayerPartyOverlay = ({ className, controlsHidden }: { className?: string, controlsHidden: boolean }) => {
    const party = useParty();
    const [open, setOpen] = useState(false);
    if (party.status !== 'connected') return <ReactionRain className={className} />;
    return (
        <>
            <ReactionRain className={className} />
            <div className={classNames(styles['player-party'], { [styles['faded']]: controlsHidden && !open })}>
                {open ? <PartyChat className={styles['player-chat']} compact={true} /> : null}
                <div className={styles['player-party-row']}>
                    {!open ? <ReactionBar className={styles['player-reactions']} /> : null}
                    <button type={'button'} className={styles['party-pill']} onClick={() => setOpen((value) => !value)} title={'Watch party chat'}>
                        <span className={styles['live-dot']} />
                        Party {party.code} · {party.members.length}
                        {!open && party.unread > 0 ? <span className={styles['badge']}>{party.unread}</span> : null}
                    </button>
                </div>
            </div>
        </>
    );
};
