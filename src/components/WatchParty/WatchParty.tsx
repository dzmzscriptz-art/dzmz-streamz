import React, { useCallback, useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import {
    REACTIONS,
    markChatVisible,
    onPartyPlayback,
    onPartyReaction,
    onPartySyncRequest,
    requestSync,
    sendChat,
    sendGif,
    sendPlayback,
    sendReaction,
    shareNowWatching,
    useParty,
    canIControl,
    getParty,
    onPartyDenied,
    reportStatus,
    setGate,
    releaseFromStream,
    releaseScore,
    type PartyRelease,
    type Reaction,
} from 'stremio/common/watchParty';
import { createLocalStore } from 'stremio/common/localStore';
import { isGiphyUrl, searchGifs, useGiphyKey, type Gif } from 'stremio/common/giphy';
import { useExtras } from 'stremio/common/extras';
import styles from './WatchParty.less';

// what each person sees during a party, just on their own screen
const viewStore = createLocalStore<{ hideChat: boolean, hideReactions: boolean }>('dzmz-party-view', { hideChat: false, hideReactions: false });
export const usePartyView = viewStore.use;
const setPartyView = (patch: Partial<{ hideChat: boolean, hideReactions: boolean }>) => viewStore.set((current) => ({ ...current, ...patch }));

// "you can't pause/skip" notice
const NO_CONTROL_EVENT = 'dzmz-party-no-control';
const notifyNoControl = () => window.dispatchEvent(new Event(NO_CONTROL_EVENT));

// reactions float up across the screen
type Flying = Reaction & { left: number, drift: number, size: number };

export const ReactionRain = ({ className }: { className?: string }) => {
    const [flying, setFlying] = useState<Flying[]>([]);
    useEffect(() => onPartyReaction((reaction) => {
        const item: Flying = { ...reaction, left: 6 + Math.random() * 80, drift: (Math.random() - 0.5) * 160, size: 9 + Math.random() * 4 };
        setFlying((current) => current.concat(item).slice(-40));
        window.setTimeout(() => setFlying((current) => current.filter((entry) => entry.id !== item.id)), 3200);
    }), []);
    return (
        <div className={classNames(className, styles['reaction-rain'])} aria-hidden={true}>
            {flying.map((item) => (
                <div
                    key={item.id}
                    className={styles['flying']}
                    style={{ left: `${item.left}%`, fontSize: `${item.size}vh`, ['--drift' as string]: `${item.drift}px` } as React.CSSProperties}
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

// GIF picker (GIPHY): trending first, search as you type
const GifPicker = ({ onPick, onClose }: { onPick: (gif: Gif) => void, onClose: () => void }) => {
    const key = useGiphyKey();
    const [query, setQuery] = useState('');
    const [gifs, setGifs] = useState<Gif[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        if (!key) return undefined;
        let alive = true;
        setError(null);
        const timer = window.setTimeout(() => {
            searchGifs(query, key)
                .then((found) => alive && setGifs(found))
                .catch((problem) => alive && setError(problem instanceof Error ? problem.message : String(problem)));
        }, query ? 450 : 0);
        return () => {
            alive = false;
            window.clearTimeout(timer);
        };
    }, [query, key]);
    return (
        <div className={styles['gif-picker']} onMouseDown={(event) => event.stopPropagation()}>
            {
                !key ?
                    <div className={styles['gif-note']}>
                        Add your free GIPHY key in <a href={'#/settings'}>Settings</a> (DZMZ extras) to send GIFs.
                    </div>
                    :
                    <>
                        <input
                            className={styles['input']}
                            value={query}
                            autoFocus
                            placeholder={'Search GIPHY'}
                            onChange={(event) => setQuery(event.target.value)}
                            onKeyDown={(event) => {
                                event.stopPropagation();
                                if (event.key === 'Escape') onClose();
                            }}
                            onKeyUp={stopKeys}
                        />
                        {error ? <div className={styles['gif-note']}>{error}</div> : null}
                        <div className={styles['gif-grid']}>
                            {(gifs ?? []).map((gif) => (
                                <button key={gif.id} type={'button'} className={styles['gif-cell']} title={gif.title} onClick={() => onPick(gif)}>
                                    <img src={gif.preview} alt={gif.title} loading={'lazy'} />
                                </button>
                            ))}
                        </div>
                        <div className={styles['gif-credit']}>Powered by GIPHY</div>
                    </>
            }
        </div>
    );
};

export const PartyChat = ({ className, compact = false }: { className?: string, compact?: boolean }) => {
    const party = useParty();
    const [text, setText] = useState('');
    const [gifOpen, setGifOpen] = useState(false);
    const gifsOn = useExtras().partyGifs !== false;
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
                            {
                                gifsOn && message.gif && isGiphyUrl(message.gif.url) ?
                                    <img
                                        className={styles['chat-gif']}
                                        src={message.gif.url}
                                        alt={'GIF'}
                                        style={{ aspectRatio: `${Math.max(1, message.gif.width)} / ${Math.max(1, message.gif.height)}` }}
                                        onLoad={() => {
                                            const list = listRef.current;
                                            if (list) list.scrollTop = list.scrollHeight;
                                        }}
                                    />
                                    :
                                    <span className={styles['text']}>{message.text}</span>
                            }
                        </div>
                ))}
            </div>
            <ReactionBar />
            {
                gifsOn && gifOpen ?
                    <GifPicker
                        onPick={(gif) => {
                            sendGif(gif);
                            setGifOpen(false);
                        }}
                        onClose={() => setGifOpen(false)}
                    />
                    :
                    null
            }
            <form className={styles['composer']} onSubmit={submit}>
                {gifsOn ? <button type={'button'} className={classNames(styles['send'], styles['gif-button'], { [styles['active']]: gifOpen })} onClick={() => setGifOpen((value) => !value)} title={'Send a GIF'}>GIF</button> : null}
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

type Watching = { type: string, id: string, videoId: string | null, title: string, poster: string | null, release: PartyRelease | null } | null;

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
    const gateDone = useRef(new Set<string>());

    // tell the party what is on
    const releaseLabel = watching?.release ? `${watching.release.infoHash}|${watching.release.filename}|${watching.release.label}` : '';
    useEffect(() => {
        if (connected && watching) shareNowWatching(watching);
    }, [connected, videoKey, watching?.title, releaseLabel]);

    // follow the others
    useEffect(() => {
        if (!connected || !videoKey) return undefined;
        const offPlayback = onPartyPlayback((playback, heartbeat) => {
            if (playback.videoKey !== videoKey) return;
            const gateNow = getParty().gate;
            // the host waiting for me to finish buffering: keep loading, do not pause
            if (playback.paused && gateNow && gateNow.phase === 'lag' && gateNow.waitingIds.includes(getParty().myId ?? '')) return;
            // the host starting playback ends any hold
            if (getParty().role === 'host' && !playback.paused && gateNow) {
                gateDone.current.add(videoKey);
                setGate(null);
            }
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
        const offDenied = onPartyDenied(() => {
            suppressUntil.current = Date.now() + SUPPRESS_MS;
            requestSync(videoKey);
            notifyNoControl();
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
            offDenied();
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
        if (!canIControl()) {
            // no permission: go back to where the party is
            suppressUntil.current = Date.now() + SUPPRESS_MS;
            requestSync(videoKey);
            notifyNoControl();
            return;
        }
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
            if (!canIControl()) {
                suppressUntil.current = Date.now() + SUPPRESS_MS;
                requestSync(videoKey);
                notifyNoControl();
                return;
            }
            sendPlayback({ videoKey, paused: video.state.paused === true, time });
        }
    }, [video.state.time]);

    // the host keeps everyone from drifting apart
    useEffect(() => {
        if (!connected || !videoKey || party.role !== 'host') return undefined;
        const timer = window.setInterval(() => {
            const current = videoRef.current;
            // no "keep playing" pings while everyone is being held
            if (getParty().gate) return;
            if (current.state.paused === false && current.state.time !== null) {
                sendPlayback({ videoKey, paused: false, time: current.state.time }, true);
            }
        }, HEARTBEAT_EVERY_MS);
        return () => window.clearInterval(timer);
    }, [connected, videoKey, party.role]);

    // ---------- ready check & waiting for people who are buffering ----------
    const ready = video.state.time !== null && video.state.duration !== null && video.state.duration > 0;
    const buffering = video.state.buffering === true;
    useEffect(() => {
        if (connected) reportStatus({ videoKey: videoKey || null, ready, buffering });
    }, [connected, videoKey, ready, buffering]);
    useEffect(() => () => reportStatus({ videoKey: null, ready: false, buffering: false }), []);

    const isHost = party.role === 'host';
    const gate = party.gate && party.gate.videoKey === videoKey ? party.gate : null;

    // everyone else: hold still while the host holds
    useEffect(() => {
        if (!connected || isHost || !gate || !ready) return;
        const current = videoRef.current;
        const iAmWaitedFor = gate.phase === 'lag' && gate.waitingIds.includes(party.myId ?? '');
        if ((gate.phase === 'waiting' || (gate.phase === 'lag' && !iAmWaitedFor)) && current.state.paused === false) {
            suppressUntil.current = Date.now() + SUPPRESS_MS;
            current.setPaused(true);
        }
        if (gate.phase === 'waiting' && current.state.time !== null && Math.abs(current.state.time - gate.time) > 2000) {
            suppressUntil.current = Date.now() + SUPPRESS_MS;
            current.setTime(gate.time);
        }
    }, [connected, isHost, gate?.phase, gate?.time, ready, video.state.paused]);

    const countdownTimer = useRef(0);
    const startCountdown = useCallback(() => {
        const current = getParty().gate;
        if (!current || current.phase === 'countdown') return;
        setGate({ ...current, phase: 'countdown', waitingFor: [], waitingIds: [] });
        window.clearTimeout(countdownTimer.current);
        countdownTimer.current = window.setTimeout(() => {
            const latest = getParty().gate;
            if (!latest || latest.phase !== 'countdown') return;
            gateDone.current.add(latest.videoKey);
            setGate(null);
            const player = videoRef.current;
            suppressUntil.current = Date.now() + SUPPRESS_MS;
            player.setPaused(false);
            sendPlayback({ videoKey: latest.videoKey, paused: false, time: player.state.time ?? latest.time });
        }, 3000);
    }, []);
    useEffect(() => () => window.clearTimeout(countdownTimer.current), []);

    // host: hold at the start until everyone's stream has loaded
    useEffect(() => {
        if (!connected || !isHost || !videoKey || !ready || !party.readyCheck) return;
        if (gateDone.current.has(videoKey) || getParty().gate) return;
        const others = party.members.filter((member) => !member.host);
        // only when the video starts with people already in the party (someone joining later just catches up)
        if (others.length === 0) {
            gateDone.current.add(videoKey);
            return;
        }
        const current = videoRef.current;
        const time = current.state.time ?? 0;
        const notReady = others.filter((member) => !(member.videoKey === videoKey && member.ready));
        setGate({ videoKey, phase: 'waiting', time, waitingFor: notReady.map((member) => member.name), waitingIds: notReady.map((member) => member.id) });
        suppressUntil.current = Date.now() + SUPPRESS_MS;
        if (current.state.paused === false) current.setPaused(true);
        sendPlayback({ videoKey, paused: true, time });
    }, [connected, isHost, videoKey, ready, party.readyCheck, party.members.length]);

    // host: keep the list of who we are waiting for current, and start when nobody is left
    useEffect(() => {
        if (!isHost || !gate || gate.phase !== 'waiting') return;
        const notReady = party.members.filter((member) => !member.host && !(member.videoKey === videoKey && member.ready));
        if (notReady.length === 0) {
            startCountdown();
            return;
        }
        const names = notReady.map((member) => member.name);
        if (names.join('|') !== gate.waitingFor.join('|')) {
            setGate({ ...gate, waitingFor: names, waitingIds: notReady.map((member) => member.id) });
        }
    }, [isHost, party.members, gate, videoKey, startCountdown]);

    // host: pressing play during a hold means "start now"
    useEffect(() => {
        if (!isHost || !gate || gate.phase === 'countdown' || video.state.paused !== false || Date.now() < suppressUntil.current) return;
        gateDone.current.add(videoKey);
        setGate(null);
    }, [isHost, video.state.paused]);

    // host: pause everyone while someone is buffering, carry on together when they are back
    const lagSince = useRef(new Map<string, number>());
    useEffect(() => {
        if (!connected || !isHost || !videoKey || !party.waitForLaggers) return undefined;
        const timer = window.setInterval(() => {
            const now = Date.now();
            const current = getParty();
            const laggers = current.members.filter((member) => member.videoKey === videoKey && member.ready && member.buffering);
            const since = lagSince.current;
            laggers.forEach((member) => {
                if (!since.has(member.id)) since.set(member.id, now);
            });
            Array.from(since.keys()).forEach((id) => {
                if (!laggers.some((member) => member.id === id)) since.delete(id);
            });
            const stuck = laggers.filter((member) => now - (since.get(member.id) ?? now) > 1500);
            const hold = current.gate;
            const player = videoRef.current;
            const hostIsStuck = stuck.some((member) => member.host);
            if (!hold && stuck.length > 0 && player.state.time !== null && (player.state.paused === false || hostIsStuck)) {
                // tell everyone first (so the person buffering is not paused), then pause
                setGate({ videoKey, phase: 'lag', time: player.state.time, waitingFor: stuck.map((member) => member.name), waitingIds: stuck.map((member) => member.id) });
                suppressUntil.current = now + SUPPRESS_MS;
                if (!hostIsStuck && player.state.paused === false) player.setPaused(true);
                sendPlayback({ videoKey, paused: true, time: player.state.time });
            } else if (hold && hold.phase === 'lag') {
                if (laggers.length === 0) {
                    setGate(null);
                    suppressUntil.current = now + SUPPRESS_MS;
                    if (player.state.paused) player.setPaused(false);
                    sendPlayback({ videoKey, paused: false, time: player.state.time ?? hold.time });
                } else {
                    const names = laggers.map((member) => member.name);
                    if (names.join('|') !== hold.waitingFor.join('|')) {
                        setGate({ ...hold, waitingFor: names, waitingIds: laggers.map((member) => member.id) });
                    }
                }
            }
        }, 500);
        return () => window.clearInterval(timer);
    }, [connected, isHost, videoKey, party.waitForLaggers]);

    // buttons on the hold screen (host only)
    useEffect(() => {
        if (!isHost) return undefined;
        const onStartNow = () => startCountdown();
        const onStopWaiting = () => {
            const hold = getParty().gate;
            if (!hold) return;
            gateDone.current.add(hold.videoKey);
            setGate(null);
            const player = videoRef.current;
            suppressUntil.current = Date.now() + SUPPRESS_MS;
            if (player.state.paused) player.setPaused(false);
            sendPlayback({ videoKey: hold.videoKey, paused: false, time: player.state.time ?? hold.time });
        };
        window.addEventListener(START_NOW_EVENT, onStartNow);
        window.addEventListener(STOP_WAITING_EVENT, onStopWaiting);
        return () => {
            window.removeEventListener(START_NOW_EVENT, onStartNow);
            window.removeEventListener(STOP_WAITING_EVENT, onStopWaiting);
        };
    }, [isHost, startCountdown]);

    return connected;
};

const START_NOW_EVENT = 'dzmz-party-start-now';
const STOP_WAITING_EVENT = 'dzmz-party-stop-waiting';

// the big "waiting for everyone / 3-2-1 / waiting for Jay" screen
const PartyHold = () => {
    const party = useParty();
    const gate = party.gate;
    const [count, setCount] = useState(3);
    useEffect(() => {
        if (gate?.phase !== 'countdown') return undefined;
        const started = Date.now();
        setCount(3);
        const timer = window.setInterval(() => setCount(Math.max(1, 3 - Math.floor((Date.now() - started) / 1000))), 200);
        return () => window.clearInterval(timer);
    }, [gate?.phase]);
    if (!gate) return null;
    const isHost = party.role === 'host';
    if (gate.phase === 'countdown') {
        return <div className={styles['hold-countdown']} key={count}>{count}</div>;
    }
    const total = party.members.filter((member) => !member.host).length;
    return (
        <div className={styles['hold']}>
            {
                gate.phase === 'waiting' ?
                    <>
                        <div className={styles['hold-title']}>Waiting for everyone to load…</div>
                        <div className={styles['hold-count']}>{Math.max(0, total - gate.waitingFor.length)}/{total} ready</div>
                        {gate.waitingFor.length > 0 ? <div className={styles['hold-names']}>⏳ {gate.waitingFor.join(', ')}</div> : null}
                        <div className={styles['hold-note']}>It starts for everyone together with a 3-2-1.</div>
                        {isHost ? <button type={'button'} className={styles['hold-button']} onClick={() => window.dispatchEvent(new Event(START_NOW_EVENT))}>Start anyway</button> : null}
                    </>
                    :
                    <>
                        <div className={styles['hold-title']}>Waiting for {gate.waitingFor.join(', ') || 'someone'}…</div>
                        <div className={styles['hold-note']}>{gate.waitingIds.includes(party.myId ?? '') ? 'Your stream is catching up - everyone is waiting for you.' : 'Their stream is buffering. Everyone carries on together when it is back.'}</div>
                        {isHost ? <button type={'button'} className={styles['hold-button']} onClick={() => window.dispatchEvent(new Event(STOP_WAITING_EVENT))}>Don't wait</button> : null}
                    </>
            }
        </div>
    );
};

// the party button + chat inside the player
export const PlayerPartyOverlay = ({ className, controlsHidden }: { className?: string, controlsHidden: boolean }) => {
    const party = useParty();
    const view = usePartyView();
    const [open, setOpen] = useState(false);
    const [noControl, setNoControl] = useState(false);
    useEffect(() => {
        let timer = 0;
        const onNoControl = () => {
            setNoControl(true);
            window.clearTimeout(timer);
            timer = window.setTimeout(() => setNoControl(false), 3500);
        };
        window.addEventListener(NO_CONTROL_EVENT, onNoControl);
        return () => {
            window.removeEventListener(NO_CONTROL_EVENT, onNoControl);
            window.clearTimeout(timer);
        };
    }, []);
    if (party.status !== 'connected') return <ReactionRain className={className} />;
    const control = canIControl();
    return (
        <>
            {view.hideReactions ? null : <ReactionRain className={className} />}
            {noControl ? <div className={styles['no-control']}>🔒 The host controls pause and skip in this party</div> : null}
            <PartyHold />
            <div className={classNames(styles['player-party'], { [styles['faded']]: controlsHidden && !open })}>
                {
                    open ?
                        <div className={styles['player-panel']}>
                            <div className={styles['view-toggles']}>
                                <button type={'button'} className={classNames(styles['view-toggle'], { [styles['off']]: view.hideChat })} onClick={() => setPartyView({ hideChat: !view.hideChat })}>
                                    💬 Chat {view.hideChat ? 'off' : 'on'}
                                </button>
                                <button type={'button'} className={classNames(styles['view-toggle'], { [styles['off']]: view.hideReactions })} onClick={() => setPartyView({ hideReactions: !view.hideReactions })}>
                                    🎉 Reactions {view.hideReactions ? 'off' : 'on'}
                                </button>
                                <span className={styles['control-state']}>{control ? '🎮 You can pause & skip' : '🔒 Host controls playback'}</span>
                            </div>
                            {view.hideChat ? <div className={styles['chat-off']}>Chat is off on your screen. Others can still talk.</div> : <PartyChat className={styles['player-chat']} compact={true} />}
                        </div>
                        :
                        null
                }
                <div className={styles['player-party-row']}>
                    {!open && !view.hideReactions ? <ReactionBar className={styles['player-reactions']} /> : null}
                    <button type={'button'} className={styles['party-pill']} onClick={() => setOpen((value) => !value)} title={'Watch party'}>
                        <span className={styles['live-dot']} />
                        Party {party.code} · {party.members.length}
                        {!open && !view.hideChat && party.unread > 0 ? <span className={styles['badge']}>{party.unread}</span> : null}
                    </button>
                </div>
            </div>
        </>
    );
};

// ---------- on the streams list: play the same release as the party ----------

type StreamGroupLike = { name: string, streams: any[] };

const EXACT = 80;
const CLOSE_ENOUGH = 35;

export const PartyStreamPick = ({ groups, loadingCount, type, id, videoId }: { groups: StreamGroupLike[], loadingCount: number, type: string, id: string, videoId: string | null }) => {
    const party = useParty();
    const now = party.nowWatching;
    const sameTitle = party.status === 'connected' && now !== null && now.type === type && now.id === id &&
        (now.videoId ?? now.id) === (videoId ?? id);
    const autoJoin = typeof window !== 'undefined' && /[?&]party=join\b/.test(window.location.hash);
    const started = useRef(false);

    const best = React.useMemo(() => {
        if (!sameTitle || !now?.release) return null;
        let top: { stream: any, addon: string, score: number } | null = null;
        groups.forEach((group) => group.streams.forEach((stream) => {
            const candidate = releaseFromStream(stream);
            if (!candidate || typeof stream?.deepLinks?.player !== 'string') return;
            const score = releaseScore(now.release!, candidate);
            if (top === null || score > top.score) top = { stream, addon: group.name, score };
        }));
        return top as { stream: any, addon: string, score: number } | null;
    }, [sameTitle, now, groups]);

    const play = React.useCallback(() => {
        if (!best) return;
        started.current = true;
        window.location.assign(best.stream.deepLinks.player);
    }, [best]);

    // came from the party's "Now watching" card: start as soon as the same release shows up
    useEffect(() => {
        if (!autoJoin || started.current || !best) return;
        if (best.score >= EXACT || (loadingCount === 0 && best.score >= CLOSE_ENOUGH)) play();
    }, [autoJoin, best, loadingCount, play]);

    if (!sameTitle || !now) return null;
    const exact = best !== null && best.score >= EXACT;
    const close = best !== null && best.score >= CLOSE_ENOUGH;
    const firstLine = (now.release?.filename || now.release?.label.split('\n').slice(-1)[0] || '').slice(0, 140);
    return (
        <div className={styles['stream-pick']}>
            <div className={styles['stream-pick-text']}>
                <div className={styles['stream-pick-title']}><span className={styles['live-dot']} /> Watch party: {now.by} is playing</div>
                {firstLine ? <div className={styles['stream-pick-release']}>{firstLine}</div> : null}
                <div className={styles['stream-pick-status']}>
                    {
                        !now.release ? 'Pick any stream - the party will sync to it.'
                            : exact ? `Same release found in ${best!.addon}${autoJoin ? ' - starting…' : ''}`
                                : loadingCount > 0 ? 'Looking for the same release in your add-ons…'
                                    : close ? `Closest match in ${best!.addon} (not the exact same file - may be a few seconds off)`
                                        : 'Your add-ons don\'t have this release. Pick the closest quality below.'
                    }
                </div>
            </div>
            {
                close ?
                    <button type={'button'} className={styles['stream-pick-button']} onClick={play}>
                        {exact ? 'Play same stream' : 'Play closest match'}
                    </button>
                    :
                    null
            }
        </div>
    );
};
