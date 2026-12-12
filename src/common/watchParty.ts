// DZMZ STREAMZ watch party.
// Everyone connects to the host's player directly (WebRTC). The free public PeerJS
// service only introduces the players to each other. Only play/pause/time, chat and
// reactions are shared: every person streams from their own add-ons, so nobody's
// stream links or debrid keys ever leave their PC.

import { isWallpaper, type Wallpaper } from './unsplash';
import { useSyncExternalStore } from 'react';
import { getUsername, setUsername, useUsername } from './username';

const ID_PREFIX = 'dzmz-streamz-party-';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_MESSAGES = 150;

export type PartyMember = {
    id: string,
    name: string,
    host: boolean,
    canControl: boolean,
    // what their player is doing: which video, loaded yet, buffering now
    videoKey?: string | null,
    ready?: boolean,
    buffering?: boolean,
};
// the host holding everyone: before starting (ready check), counting down, or waiting for someone buffering
export type PartyGate = { videoKey: string, phase: 'waiting' | 'countdown' | 'lag', time: number, waitingFor: string[], waitingIds: string[] };
export type PlayerStatus = { videoKey: string | null, ready: boolean, buffering: boolean };
export type PartyMessage = { id: string, name: string, text: string, at: number, system?: boolean, gif?: { url: string, width: number, height: number } };
// which release is playing - never the link itself, so nobody's debrid account is shared
export type PartyRelease = {
    label: string,
    filename: string | null,
    videoSize: number | null,
    infoHash: string | null,
    fileIdx: number | null,
    bingeGroup: string | null,
};
export type NowWatching = { type: string, id: string, videoId: string | null, title: string, poster: string | null, release: PartyRelease | null, by: string };
export type Playback = { videoKey: string, paused: boolean, time: number, by: string };
export type Reaction = { id: string, emoji: string, name: string };

export type PartyState = {
    status: 'idle' | 'connecting' | 'connected' | 'error',
    role: 'host' | 'guest' | null,
    code: string | null,
    error: string | null,
    members: PartyMember[],
    messages: PartyMessage[],
    nowWatching: NowWatching | null,
    unread: number,
    // this PC's id in the party, and whether everyone may pause/skip (host's choice)
    myId: string | null,
    everyoneControls: boolean,
    gate: PartyGate | null,
    readyCheck: boolean,
    waitForLaggers: boolean,
    // the room's wallpaper (an Unsplash photo the host picked)
    wallpaper: Wallpaper | null,
};

type Wire =
    | { t: 'hello', name: string }
    | { t: 'members', members: PartyMember[], everyone?: boolean, readyCheck?: boolean, waitForLaggers?: boolean }
    | { t: 'status', status: PlayerStatus }
    | { t: 'gate', gate: PartyGate | null }
    | { t: 'denied' }
    | { t: 'chat', message: PartyMessage }
    | { t: 'react', reaction: Reaction }
    | { t: 'watch', now: NowWatching }
    | { t: 'play', playback: Playback, heartbeat?: boolean }
    | { t: 'sync-req', videoKey: string }
    | { t: 'wallpaper', wallpaper: Wallpaper | null };

const INITIAL: PartyState = { status: 'idle', role: null, code: null, error: null, members: [], messages: [], nowWatching: null, unread: 0, myId: null, everyoneControls: false, gate: null, readyCheck: true, waitForLaggers: false, wallpaper: null };

let state: PartyState = INITIAL;
const listeners = new Set<() => void>();
const setState = (patch: Partial<PartyState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};
export const getParty = () => state;
export const subscribeParty = subscribe;
export const useParty = () => useSyncExternalStore(subscribe, getParty, getParty);

// the name others see: your DZMZ username (Settings -> Profile)
export const usePartyName = useUsername;
export const setPartyName = setUsername;

// player and screen effects listen here
const playbackListeners = new Set<(playback: Playback, heartbeat: boolean) => void>();
const reactionListeners = new Set<(reaction: Reaction) => void>();
const syncRequestListeners = new Set<(videoKey: string) => void>();
export const onPartyPlayback = (listener: (playback: Playback, heartbeat: boolean) => void) => {
    playbackListeners.add(listener);
    return () => {
        playbackListeners.delete(listener);
    };
};
export const onPartyReaction = (listener: (reaction: Reaction) => void) => {
    reactionListeners.add(listener);
    return () => {
        reactionListeners.delete(listener);
    };
};
export const onPartySyncRequest = (listener: (videoKey: string) => void) => {
    syncRequestListeners.add(listener);
    return () => {
        syncRequestListeners.delete(listener);
    };
};

// chat is "read" while the Party tab or the player chat is open
let chatVisible = 0;
export const markChatVisible = () => {
    chatVisible += 1;
    if (state.unread > 0) setState({ unread: 0 });
    return () => {
        chatVisible = Math.max(0, chatVisible - 1);
    };
};

let peer: any = null;
let hostConnection: any = null;
const guests = new Map<string, { connection: any, name: string }>();

const uid = () => Math.random().toString(36).slice(2, 10);
const myName = () => getUsername();
const makeCode = () => Array.from({ length: 5 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
export const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

const addMessage = (message: PartyMessage) => {
    const messages = state.messages.concat(message).slice(-MAX_MESSAGES);
    setState({ messages, unread: chatVisible > 0 || message.system ? state.unread : state.unread + 1 });
};
const systemMessage = (text: string) => addMessage({ id: uid(), name: '', text, at: Date.now(), system: true });

// who may pause / play / skip for everyone: the host always, others when the host allows it
let everyoneControls = false;
const allowedControllers = new Set<string>();
const guestCanControl = (id: string) => everyoneControls || allowedControllers.has(id);

// the host's two options
let readyCheck = true;
let waitForLaggers = false;
// every player's status, as the host knows it ('host' = the host's own)
const statuses = new Map<string, PlayerStatus>();

const withStatus = (id: string) => {
    const status = statuses.get(id);
    return { videoKey: status?.videoKey ?? null, ready: status?.ready === true, buffering: status?.buffering === true };
};

const memberList = (): PartyMember[] => [
    { id: 'host', name: myName(), host: true, canControl: true, ...withStatus('host') },
    ...Array.from(guests.entries()).map(([id, guest]) => ({ id, name: guest.name, host: false, canControl: guestCanControl(id), ...withStatus(id) })),
];

const shareMembers = () => {
    const members = memberList();
    setState({ members, everyoneControls, readyCheck, waitForLaggers });
    broadcast({ t: 'members', members, everyone: everyoneControls, readyCheck, waitForLaggers });
};

const sendTo = (connection: any, message: Wire) => {
    try {
        if (connection && connection.open) connection.send(message);
    } catch {
        // connection closing
    }
};
const broadcast = (message: Wire, except?: string) => {
    guests.forEach((guest, id) => {
        if (id !== except) sendTo(guest.connection, message);
    });
};

// what a message does on this PC
const apply = (message: Wire) => {
    switch (message.t) {
        case 'members':
            setState({
                members: message.members,
                everyoneControls: message.everyone === true,
                readyCheck: message.readyCheck !== false,
                waitForLaggers: message.waitForLaggers === true,
            });
            break;
        case 'gate':
            setState({ gate: message.gate ?? null });
            break;
        case 'wallpaper':
            setState({ wallpaper: isWallpaper(message.wallpaper) ? message.wallpaper : null });
            break;
        case 'denied':
            deniedListeners.forEach((listener) => listener());
            break;
        case 'chat':
            addMessage(message.message);
            break;
        case 'react':
            reactionListeners.forEach((listener) => listener(message.reaction));
            break;
        case 'watch':
            setState({ nowWatching: message.now });
            systemMessage(`${message.now.by} is watching ${message.now.title}`);
            break;
        case 'play':
            playbackListeners.forEach((listener) => listener(message.playback, message.heartbeat === true));
            break;
        case 'sync-req':
            syncRequestListeners.forEach((listener) => listener(message.videoKey));
            break;
        default:
            break;
    }
};

// anything this PC does goes to everyone: the host sends to all guests, a guest sends to the host who passes it on
const send = (message: Wire) => {
    if (state.role === 'host') broadcast(message);
    else if (state.role === 'guest') sendTo(hostConnection, message);
};

// PeerJS (MIT) ships with the app in assets/vendor and is loaded the first time a party starts
let peerLibrary: Promise<any> | null = null;
export const loadPeer = (): Promise<any> => {
    const existing = (window as any).peerjs?.Peer;
    if (existing) return Promise.resolve(existing);
    if (!peerLibrary) {
        peerLibrary = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = new URL('vendor/peerjs.min.js', window.location.href.split('#')[0]).toString();
            script.async = true;
            script.onload = () => {
                const Peer = (window as any).peerjs?.Peer;
                if (Peer) resolve(Peer);
                else reject(new Error('The watch party add-on did not load.'));
            };
            script.onerror = () => {
                peerLibrary = null;
                reject(new Error('The watch party add-on did not load.'));
            };
            document.head.appendChild(script);
        });
    }
    return peerLibrary;
};

const friendlyError = (error: any) => {
    const type = error?.type;
    if (type === 'peer-unavailable') return 'No party with that code. Check the code and try again.';
    if (type === 'unavailable-id') return 'That party code is taken - try again.';
    if (type === 'network' || type === 'server-error' || type === 'socket-error') return 'Could not reach the party service. Check your internet and try again.';
    if (type === 'browser-incompatible') return 'Watch party is not supported here.';
    return error?.message || 'Something went wrong with the party.';
};

const reset = () => {
    guests.forEach((guest) => {
        try {
            guest.connection.close();
        } catch {
            // already closed
        }
    });
    guests.clear();
    try {
        hostConnection?.close();
    } catch {
        // already closed
    }
    hostConnection = null;
    try {
        peer?.destroy();
    } catch {
        // already gone
    }
    peer = null;
};

export const leaveParty = () => {
    everyoneControls = false;
    allowedControllers.clear();
    statuses.clear();
    lastStatusKey = '';
    reset();
    setState(INITIAL);
};

export const createParty = async () => {
    if (state.status === 'connecting' || state.status === 'connected') return;
    reset();
    everyoneControls = false;
    allowedControllers.clear();
    statuses.clear();
    lastStatusKey = '';
    const code = makeCode();
    setState({ ...INITIAL, status: 'connecting', role: 'host', code });
    try {
        const Peer = await loadPeer();
        peer = new Peer(`${ID_PREFIX}${code}`, { debug: 0 });
    } catch (error) {
        setState({ status: 'error', error: friendlyError(error) });
        return;
    }
    peer.on('open', () => {
        setState({ status: 'connected', members: memberList(), myId: 'host', everyoneControls });
        systemMessage(`Party ${code} started. Share the code with your friends.`);
    });
    peer.on('connection', (connection: any) => {
        const id = connection.peer;
        connection.on('data', (raw: unknown) => {
            const message = raw as Wire;
            if (!message || typeof message !== 'object') return;
            if (message.t === 'hello') {
                guests.set(id, { connection, name: String(message.name || 'Guest').slice(0, 24) });
                shareMembers();
                if (state.nowWatching) sendTo(connection, { t: 'watch', now: state.nowWatching });
                if (state.gate) sendTo(connection, { t: 'gate', gate: state.gate });
                if (state.wallpaper) sendTo(connection, { t: 'wallpaper', wallpaper: state.wallpaper });
                state.messages.slice(-30).filter((entry) => !entry.system).forEach((entry) => sendTo(connection, { t: 'chat', message: entry }));
                const join: PartyMessage = { id: uid(), name: '', text: `${guests.get(id)!.name} joined`, at: Date.now(), system: true };
                addMessage(join);
                broadcast({ t: 'chat', message: join }, id);
                return;
            }
            // only the host sets these
            if (message.t === 'members' || message.t === 'denied' || message.t === 'gate' || message.t === 'wallpaper') return;
            if (message.t === 'status') {
                const status = message.status;
                if (status && typeof status === 'object') {
                    statuses.set(id, { videoKey: typeof status.videoKey === 'string' ? status.videoKey : null, ready: status.ready === true, buffering: status.buffering === true });
                    shareMembers();
                }
                return;
            }
            // pausing / skipping for everyone needs the host's permission
            if (message.t === 'play' && !guestCanControl(id)) {
                sendTo(connection, { t: 'denied' });
                return;
            }
            apply(message);
            broadcast(message, id);
        });
        const gone = () => {
            const guest = guests.get(id);
            if (!guest) return;
            guests.delete(id);
            allowedControllers.delete(id);
            statuses.delete(id);
            shareMembers();
            const left: PartyMessage = { id: uid(), name: '', text: `${guest.name} left`, at: Date.now(), system: true };
            addMessage(left);
            broadcast({ t: 'chat', message: left });
        };
        connection.on('close', gone);
        connection.on('error', gone);
    });
    peer.on('error', (error: any) => {
        // once the party is running, people already in it stay connected
        if (state.status === 'connected') return;
        reset();
        setState({ status: 'error', error: friendlyError(error) });
    });
};

export const joinParty = async (rawCode: string) => {
    const code = normalizeCode(rawCode);
    if (code.length < 4) {
        setState({ ...INITIAL, status: 'error', error: 'Enter the party code.' });
        return;
    }
    if (state.status === 'connecting') return;
    reset();
    lastStatusKey = '';
    setState({ ...INITIAL, status: 'connecting', role: 'guest', code });
    try {
        const Peer = await loadPeer();
        peer = new Peer({ debug: 0 });
    } catch (error) {
        setState({ status: 'error', error: friendlyError(error) });
        return;
    }
    const timeout = window.setTimeout(() => {
        if (state.status === 'connecting') {
            reset();
            setState({ status: 'error', error: 'The party did not answer. Check the code, or ask the host to keep DZMZ STREAMZ open.' });
        }
    }, 20000);
    peer.on('open', (myId: string) => {
        setState({ myId });
        hostConnection = peer.connect(`${ID_PREFIX}${code}`, { reliable: true });
        hostConnection.on('open', () => {
            window.clearTimeout(timeout);
            setState({ status: 'connected' });
            sendTo(hostConnection, { t: 'hello', name: myName() });
        });
        hostConnection.on('data', (raw: unknown) => {
            const message = raw as Wire;
            if (message && typeof message === 'object') apply(message);
        });
        const ended = () => {
            if (state.role !== 'guest' || state.status === 'idle') return;
            reset();
            setState({ ...INITIAL, status: 'error', error: 'The party ended (the host left or the connection dropped).' });
        };
        hostConnection.on('close', ended);
        hostConnection.on('error', ended);
    });
    peer.on('error', (error: any) => {
        if (state.status === 'connected') return;
        window.clearTimeout(timeout);
        reset();
        setState({ status: 'error', error: friendlyError(error) });
    });
};

export const sendChat = (text: string) => {
    const trimmed = text.trim().slice(0, 500);
    if (!trimmed || state.status !== 'connected') return;
    const message: PartyMessage = { id: uid(), name: myName(), text: trimmed, at: Date.now() };
    addMessage(message);
    send({ t: 'chat', message });
};

// the host picks the room's wallpaper (or clears it); everyone in the party sees it
export const setWallpaper = (wallpaper: Wallpaper | null) => {
    if (state.role !== 'host') return;
    const clean = wallpaper && isWallpaper(wallpaper) ? { url: wallpaper.url, thumb: wallpaper.thumb, by: wallpaper.by, byUrl: wallpaper.byUrl, photoUrl: wallpaper.photoUrl } : null;
    setState({ wallpaper: clean });
    broadcast({ t: 'wallpaper', wallpaper: clean });
};

// a GIF in the chat (GIPHY): friends on an older version see "[GIF]"
export const sendGif = (gif: { url: string, width: number, height: number }) => {
    if (state.status !== 'connected' || typeof gif.url !== 'string') return;
    const message: PartyMessage = { id: uid(), name: myName(), text: '[GIF]', at: Date.now(), gif: { url: gif.url, width: Math.round(gif.width), height: Math.round(gif.height) } };
    addMessage(message);
    send({ t: 'chat', message });
};

export const sendReaction = (emoji: string) => {
    if (state.status !== 'connected') return;
    const reaction: Reaction = { id: uid(), emoji, name: myName() };
    reactionListeners.forEach((listener) => listener(reaction));
    send({ t: 'react', reaction });
};

const releaseKey = (release: PartyRelease | null) => (release ? `${release.infoHash}|${release.fileIdx}|${release.filename}|${release.videoSize}|${release.label}` : '');

export const shareNowWatching = (now: Omit<NowWatching, 'by'>) => {
    if (state.status !== 'connected') return;
    const current = state.nowWatching;
    if (current && current.id === now.id && current.videoId === now.videoId) {
        // same title: only whoever started it can switch the release (others joining keep theirs to themselves)
        if (current.by !== myName() || releaseKey(current.release) === releaseKey(now.release)) return;
    }
    const full: NowWatching = { ...now, by: myName() };
    setState({ nowWatching: full });
    send({ t: 'watch', now: full });
};

export const sendPlayback = (playback: Omit<Playback, 'by'>, heartbeat = false) => {
    if (state.status !== 'connected') return;
    send({ t: 'play', playback: { ...playback, by: myName() }, heartbeat });
};

// ---------- playback permissions ----------

const deniedListeners = new Set<() => void>();
export const onPartyDenied = (listener: () => void) => {
    deniedListeners.add(listener);
    return () => {
        deniedListeners.delete(listener);
    };
};

export const canIControl = () => {
    if (state.status !== 'connected') return true;
    if (state.role === 'host') return true;
    return state.everyoneControls || state.members.some((member) => member.id === state.myId && member.canControl);
};

// host only
export const setEveryoneControls = (value: boolean) => {
    if (state.role !== 'host') return;
    everyoneControls = value;
    shareMembers();
    systemMessage(value ? 'Everyone can pause and skip now' : 'Only the host and chosen people can pause and skip');
};

export const setMemberControl = (id: string, value: boolean) => {
    if (state.role !== 'host' || !guests.has(id)) return;
    if (value) allowedControllers.add(id);
    else allowedControllers.delete(id);
    shareMembers();
};

// ---------- ready check / waiting for people who are buffering ----------

let lastStatusKey = '';
// every player tells the host what it is doing (the host keeps its own)
export const reportStatus = (status: PlayerStatus) => {
    if (state.status !== 'connected') return;
    const key = `${status.videoKey}|${status.ready}|${status.buffering}`;
    if (key === lastStatusKey) return;
    lastStatusKey = key;
    if (state.role === 'host') {
        statuses.set('host', status);
        shareMembers();
    } else {
        sendTo(hostConnection, { t: 'status', status });
    }
};

// host only
export const setGate = (gate: PartyGate | null) => {
    if (state.role !== 'host') return;
    setState({ gate });
    broadcast({ t: 'gate', gate });
};

export const setReadyCheck = (value: boolean) => {
    if (state.role !== 'host') return;
    readyCheck = value;
    shareMembers();
};

export const setWaitForLaggers = (value: boolean) => {
    if (state.role !== 'host') return;
    waitForLaggers = value;
    shareMembers();
};

export const requestSync = (videoKey: string) => {
    if (state.status !== 'connected') return;
    send({ t: 'sync-req', videoKey });
};

export const REACTIONS = ['😂', '😱', '🔥', '❤️', '👏', '😭', '💀', '🍿'];

export const nowWatchingHref = (now: NowWatching) =>
    `#/metadetails/${encodeURIComponent(now.type)}/${encodeURIComponent(now.id)}/${encodeURIComponent(now.videoId ?? now.id)}?party=join`;

// ---------- matching the same release in someone else's add-ons ----------

const RESOLUTIONS = ['2160p', '4k', '1440p', '1080p', '720p', '576p', '480p'];
const words = (text: string) => new Set(text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((word) => word.length > 1));
const resolutionOf = (text: string) => {
    const lower = text.toLowerCase();
    const found = RESOLUTIONS.find((resolution) => lower.includes(resolution));
    return found === '4k' ? '2160p' : found ?? null;
};
const cleanFilename = (name: string | null | undefined) => (typeof name === 'string' ? name.toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').replace(/[^a-z0-9]+/g, '') : '');

export const releaseFromStream = (stream: any): PartyRelease | null => {
    if (!stream || typeof stream !== 'object') return null;
    const hints = stream.behaviorHints ?? {};
    return {
        label: [stream.name, stream.title, stream.description].filter((part) => typeof part === 'string' && part.length > 0).join('\n').slice(0, 600),
        filename: typeof hints.filename === 'string' ? hints.filename : null,
        videoSize: typeof hints.videoSize === 'number' ? hints.videoSize : null,
        infoHash: typeof stream.infoHash === 'string' ? stream.infoHash.toLowerCase() : null,
        fileIdx: typeof stream.fileIdx === 'number' ? stream.fileIdx : null,
        bingeGroup: typeof hints.bingeGroup === 'string' ? hints.bingeGroup : null,
    };
};

// 100 = certainly the same file, 80+ = same release, lower = only similar
export const releaseScore = (wanted: PartyRelease, candidate: PartyRelease): number => {
    if (wanted.infoHash && candidate.infoHash && wanted.infoHash === candidate.infoHash &&
        (wanted.fileIdx === null || candidate.fileIdx === null || wanted.fileIdx === candidate.fileIdx)) return 100;
    if (wanted.videoSize && candidate.videoSize && wanted.videoSize === candidate.videoSize) return 95;
    const wantedFile = cleanFilename(wanted.filename);
    if (wantedFile && wantedFile === cleanFilename(candidate.filename)) return 90;
    if (wantedFile && candidate.label.toLowerCase().replace(/[^a-z0-9]+/g, '').includes(wantedFile)) return 85;
    // similar text: shared words in the release names, plus the same resolution
    const a = words(`${wanted.filename ?? ''} ${wanted.label}`);
    const b = words(`${candidate.filename ?? ''} ${candidate.label}`);
    let shared = 0;
    a.forEach((word) => {
        if (b.has(word)) shared += 1;
    });
    const overlap = a.size + b.size === 0 ? 0 : (2 * shared) / (a.size + b.size);
    const sameResolution = resolutionOf(`${wanted.filename ?? ''} ${wanted.label}`) !== null &&
        resolutionOf(`${wanted.filename ?? ''} ${wanted.label}`) === resolutionOf(`${candidate.filename ?? ''} ${candidate.label}`);
    return Math.round(overlap * 60) + (sameResolution ? 15 : 0);
};
