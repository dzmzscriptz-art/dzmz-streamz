// DZMZ STREAMZ friends.
// Each app has a permanent friend code. While the app is open it stays reachable through
// the same free PeerJS service the watch party uses, so friends can see each other online,
// send party invites and look at each other's favorites. Nothing is stored online: the
// friend list, requests and settings live on this PC, and favorites are only sent - to
// friends, and only if you allow it - while both apps are open.

import { useSyncExternalStore } from 'react';
import { createLocalStore } from './localStore';
import { getFavorites } from './favorites';
import { getRating } from './ratings';
import { getCustomAvatar } from './customAvatar';
import { getExtras } from './extras';
import { getFx, type FxSettings } from './fx';
import themes from '../themes';
import { getUsername, subscribeUsername } from './username';
import { getParty, joinParty, loadPeer, subscribeParty } from './watchParty';
import { getWeather, getWeatherSettings } from './weather';

const PEER_PREFIX = 'dzmz-streamz-user-';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const RETRY_MS = 45000;
const MAX_AVATAR_CHARS = 90000;
const MAX_SHOT_CHARS = 7 * 1024 * 1024;
export const RECOMMEND_ACK_EVENT = 'dzmz-recommend-ack';

export type Friend = { id: string, name: string, avatar: string | null, addedAt: number };
export type FriendRequest = { id: string, name: string, avatar?: string | null, at: number };
export type CodeLookup = { status: 'found', name: string, avatar: string | null } | { status: 'offline' } | { status: 'error', message: string };
export type SharedFavorite = { id: string, type: string, name: string, poster: string | null, releaseInfo: string | null, rating: number | null };
export type FriendFavorites = { status: 'loading' | 'ready' | 'hidden' | 'offline', items: SharedFavorite[], at: number };
export type Presence = { online: boolean, party: string | null, watching: string | null };
export type SharedTitle = { id: string, type: string, name: string, poster: string | null };
// a friend's look: theme, effects and live wallpaper
export type SharedLook = {
    themeId: string,
    themeName: string,
    colors: Record<string, string> | null,
    effects: string[] | null,
    fx: FxSettings,
    wall: { liveWall: boolean, wallStyle: string, wallFollowMouse: boolean },
};
export type FriendLook = { status: 'loading' | 'ready' | 'hidden' | 'offline', look: SharedLook | null };
export type SharedShot = { mime: 'image/jpeg' | 'image/png' | 'image/gif', data: string, title: string };
export type FriendNotice =
    | { kind: 'invite', id: string, from: string, fromName: string, code: string }
    | { kind: 'recommend', id: string, from: string, fromName: string, item: SharedTitle }
    | { kind: 'shot', id: string, from: string, fromName: string, shot: SharedShot }
    | { kind: 'request', id: string, from: string, fromName: string }
    | { kind: 'accepted', id: string, from: string, fromName: string };

type Settings = { shareFavorites: boolean, shareRatings: boolean, shareLook: boolean };

type Wire =
    | { t: 'hi', id: string, name: string, avatar: string | null, party: string | null, watching: string | null }
    | { t: 'status', party: string | null, watching: string | null, name: string }
    | { t: 'friend-req' }
    | { t: 'friend-accept' }
    | { t: 'friend-decline' }
    | { t: 'friend-remove' }
    | { t: 'invite', code: string }
    | { t: 'fav-req' }
    | { t: 'favs', items: SharedFavorite[] }
    | { t: 'favs-hidden' }
    | { t: 'recommend', item: SharedTitle }
    | { t: 'recommend-ack', ok: boolean }
    | { t: 'shot', shot: SharedShot }
    | { t: 'look-req' }
    | { t: 'look', look: SharedLook }
    | { t: 'look-hidden' }
    | { t: 'weather-req' }
    | { t: 'weather', weather: SharedWeather }
    | { t: 'weather-hidden' };

// a friend's weather, if they share it (Settings > Weather)
export type SharedWeather = { temp: number, unit: 'F' | 'C', code: number, isDay: boolean, place: string };
export type FriendWeather = { status: 'loading' | 'ready' | 'hidden', weather: SharedWeather | null, at: number };

const makeId = () => Array.from({ length: 8 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');

// ---------- saved on this PC ----------

const idStore = createLocalStore<string>('dzmz-friend-id', '');
const friendsStore = createLocalStore<Friend[]>('dzmz-friends', []);
const incomingStore = createLocalStore<FriendRequest[]>('dzmz-friend-requests-in', []);
const outgoingStore = createLocalStore<FriendRequest[]>('dzmz-friend-requests-out', []);
const settingsStore = createLocalStore<Settings>('dzmz-friend-settings', { shareFavorites: false, shareRatings: false, shareLook: false });

export const getMyId = () => {
    let id = idStore.get();
    if (!/^[A-Z0-9]{8}$/.test(id)) {
        id = makeId();
        idStore.set(id);
    }
    return id;
};
export const formatCode = (id: string) => `${id.slice(0, 4)}-${id.slice(4)}`;
export const parseCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

export const useFriends = friendsStore.use;
export const useIncomingRequests = incomingStore.use;
export const useOutgoingRequests = outgoingStore.use;
export const useFriendSettings = settingsStore.use;
export const setShareFavorites = (shareFavorites: boolean) => settingsStore.set((current) => ({ ...current, shareFavorites }));
export const setShareRatings = (shareRatings: boolean) => settingsStore.set((current) => ({ ...current, shareRatings }));
export const setShareLook = (shareLook: boolean) => settingsStore.set((current) => ({ ...current, shareLook }));

const myName = () => getUsername();
const isFriend = (id: string) => friendsStore.get().some((friend) => friend.id === id);

// ---------- live state (this session only) ----------

type Live = {
    status: 'off' | 'starting' | 'online' | 'error',
    error: string | null,
    presence: Record<string, Presence>,
    favorites: Record<string, FriendFavorites>,
    looks: Record<string, FriendLook>,
    weather: Record<string, FriendWeather>,
    notices: FriendNotice[],
};
let live: Live = { status: 'off', error: null, presence: {}, favorites: {}, looks: {}, weather: {}, notices: [] };
const liveListeners = new Set<() => void>();
const setLive = (patch: Partial<Live>) => {
    live = { ...live, ...patch };
    liveListeners.forEach((listener) => listener());
};
const subscribeLive = (listener: () => void) => {
    liveListeners.add(listener);
    return () => {
        liveListeners.delete(listener);
    };
};
const getLive = () => live;
export const useFriendsLive = () => useSyncExternalStore(subscribeLive, getLive, getLive);

const setPresence = (id: string, patch: Partial<Presence>) => {
    const current = live.presence[id] ?? { online: false, party: null, watching: null };
    setLive({ presence: { ...live.presence, [id]: { ...current, ...patch } } });
};
const pushNotice = (notice: FriendNotice) => {
    const notices = live.notices.filter((entry) => !(entry.kind === notice.kind && entry.from === notice.from && notice.kind !== 'recommend')).concat(notice).slice(-6);
    setLive({ notices });
};
export const dismissNotice = (id: string) => setLive({ notices: live.notices.filter((notice) => notice.id !== id) });

// ---------- connections ----------

let peer: any = null;
let retryTimer: number | null = null;
const connections = new Map<string, any>();
const uid = () => Math.random().toString(36).slice(2, 10);

const myStatus = () => {
    const party = getParty();
    return {
        party: party.status === 'connected' && party.role === 'host' ? party.code : (party.status === 'connected' ? party.code : null),
        watching: party.status === 'connected' && party.nowWatching ? party.nowWatching.title : null,
    };
};

const myAvatar = () => {
    const avatar = getCustomAvatar();
    return avatar && avatar.length <= MAX_AVATAR_CHARS ? avatar : null;
};

const sendRaw = (connection: any, message: Wire) => {
    try {
        if (connection && connection.open) {
            connection.send(message);
            return true;
        }
    } catch {
        // closing
    }
    return false;
};

// people we are looking up by code (to show their name and picture before adding)
const lookups = new Map<string, ((result: CodeLookup) => void)[]>();

// messages waiting for a friend to come online (requests, accepts)
const pending = new Map<string, Wire[]>();
const sendTo = (id: string, message: Wire) => {
    if (!sendRaw(connections.get(id), message)) {
        pending.set(id, (pending.get(id) ?? []).concat(message));
        connectTo(id);
    }
};

const hello = (): Wire => ({ t: 'hi', id: getMyId(), name: myName(), avatar: myAvatar(), ...myStatus() });

const handle = (id: string, message: Wire) => {
    switch (message.t) {
        case 'hi': {
            const waiting = lookups.get(id) ?? [];
            lookups.delete(id);
            waiting.forEach((resolve) => resolve({ status: 'found', name: message.name || 'Friend', avatar: message.avatar ?? null }));
            if (isFriend(id)) {
                friendsStore.set((list) => list.map((friend) => (friend.id === id ? { ...friend, name: message.name || friend.name, avatar: message.avatar ?? friend.avatar } : friend)));
                setPresence(id, { online: true, party: message.party, watching: message.watching });
            }
            outgoingStore.set((list) => list.map((request) => (request.id === id ? { ...request, name: message.name || request.name, avatar: message.avatar ?? request.avatar ?? null } : request)));
            incomingStore.set((list) => list.map((request) => (request.id === id ? { ...request, name: message.name || request.name, avatar: message.avatar ?? request.avatar ?? null } : request)));
            break;
        }
        case 'status':
            if (isFriend(id)) {
                setPresence(id, { online: true, party: message.party, watching: message.watching });
                if (message.name) friendsStore.set((list) => list.map((friend) => (friend.id === id ? { ...friend, name: message.name } : friend)));
            }
            break;
        case 'friend-req': {
            const name = connections.get(id)?.dzmzName ?? 'Someone';
            const avatar: string | null = connections.get(id)?.dzmzAvatar ?? null;
            if (isFriend(id)) {
                sendTo(id, { t: 'friend-accept' });
                break;
            }
            // we both asked: that's a yes
            if (outgoingStore.get().some((request) => request.id === id)) {
                becomeFriends(id, name);
                sendTo(id, { t: 'friend-accept' });
                break;
            }
            incomingStore.set((list) => list.filter((request) => request.id !== id).concat({ id, name, avatar, at: Date.now() }));
            pushNotice({ kind: 'request', id: uid(), from: id, fromName: name });
            break;
        }
        case 'friend-accept': {
            const request = outgoingStore.get().find((entry) => entry.id === id);
            if (request || isFriend(id)) {
                const name = connections.get(id)?.dzmzName ?? request?.name ?? 'Friend';
                if (!isFriend(id)) pushNotice({ kind: 'accepted', id: uid(), from: id, fromName: name });
                becomeFriends(id, name);
            }
            break;
        }
        case 'friend-decline':
            outgoingStore.set((list) => list.filter((request) => request.id !== id));
            break;
        case 'friend-remove':
            friendsStore.set((list) => list.filter((friend) => friend.id !== id));
            setPresence(id, { online: false, party: null, watching: null });
            break;
        case 'invite': {
            if (!isFriend(id) || typeof message.code !== 'string') break;
            const friend = friendsStore.get().find((entry) => entry.id === id);
            pushNotice({ kind: 'invite', id: uid(), from: id, fromName: friend?.name ?? 'A friend', code: message.code });
            break;
        }
        case 'fav-req':
            if (!isFriend(id)) break;
        {
            // two separate switches: favorites, ratings - either one, both or neither
            const { shareFavorites, shareRatings } = { shareFavorites: false, shareRatings: false, ...settingsStore.get() };
            if (!shareFavorites && !shareRatings) {
                sendTo(id, { t: 'favs-hidden' });
                break;
            }
            const list = getFavorites().filter((item) => shareFavorites || getRating(item.id) !== null);
            sendTo(id, {
                t: 'favs',
                items: list.slice(0, 500).map((item) => ({
                    id: item.id,
                    type: item.type,
                    name: item.name,
                    poster: item.poster,
                    releaseInfo: item.releaseInfo,
                    rating: shareRatings ? getRating(item.id) : null,
                })),
            });
            break;
        }
        case 'favs':
            if (isFriend(id) && Array.isArray(message.items)) {
                setLive({ favorites: { ...live.favorites, [id]: { status: 'ready', items: message.items, at: Date.now() } } });
            }
            break;
        case 'recommend': {
            if (!isFriend(id) || !message.item || typeof message.item.id !== 'string') break;
            const allowed = getExtras().recommendFriends;
            sendTo(id, { t: 'recommend-ack', ok: allowed });
            if (!allowed) break;
            const friend = friendsStore.get().find((entry) => entry.id === id);
            const item: SharedTitle = {
                id: String(message.item.id).slice(0, 80),
                type: String(message.item.type || 'movie').slice(0, 20),
                name: String(message.item.name || 'Something').slice(0, 120),
                poster: typeof message.item.poster === 'string' && /^https?:/.test(message.item.poster) ? message.item.poster : null,
            };
            pushNotice({ kind: 'recommend', id: uid(), from: id, fromName: friend?.name ?? 'A friend', item });
            break;
        }
        case 'recommend-ack': {
            const friend = friendsStore.get().find((entry) => entry.id === id);
            window.dispatchEvent(new CustomEvent(RECOMMEND_ACK_EVENT, { detail: { name: friend?.name ?? 'Your friend', ok: message.ok === true } }));
            break;
        }
        case 'shot': {
            if (!isFriend(id) || !message.shot || typeof message.shot.data !== 'string') break;
            if (!/^data:image\/(jpeg|png|gif);base64,/.test(message.shot.data) || message.shot.data.length > MAX_SHOT_CHARS) break;
            const friend = friendsStore.get().find((entry) => entry.id === id);
            pushNotice({ kind: 'shot', id: uid(), from: id, fromName: friend?.name ?? 'A friend', shot: { mime: message.shot.mime, data: message.shot.data, title: String(message.shot.title || '').slice(0, 120) } });
            break;
        }
        case 'look-req':
            if (!isFriend(id)) break;
            if (settingsStore.get().shareLook !== true) {
                sendTo(id, { t: 'look-hidden' });
                break;
            }
            sendTo(id, { t: 'look', look: myLook() });
            break;
        case 'look':
            if (isFriend(id) && message.look && typeof message.look.themeId === 'string') {
                setLive({ looks: { ...live.looks, [id]: { status: 'ready', look: message.look } } });
            }
            break;
        case 'look-hidden':
            if (isFriend(id)) setLive({ looks: { ...live.looks, [id]: { status: 'hidden', look: null } } });
            break;
        case 'weather-req': {
            if (!isFriend(id)) break;
            const settings = getWeatherSettings();
            if (!settings.enabled || !settings.share || !settings.place) {
                sendTo(id, { t: 'weather-hidden' });
                break;
            }
            const place = settings.place.name === 'My location' ? '' : settings.place.name.split(',')[0];
            getWeather(settings.place)
                .then((weather) => sendTo(id, { t: 'weather', weather: { temp: weather.temp, unit: weather.unit, code: weather.code, isDay: weather.isDay, place } }))
                .catch(() => sendTo(id, { t: 'weather-hidden' }));
            break;
        }
        case 'weather': {
            const weather = message.weather;
            if (!isFriend(id) || !weather || !Number.isFinite(weather.temp) || !Number.isFinite(weather.code)) break;
            setLive({
                weather: {
                    ...live.weather,
                    [id]: {
                        status: 'ready',
                        at: Date.now(),
                        weather: { temp: Math.round(weather.temp), unit: weather.unit === 'C' ? 'C' : 'F', code: weather.code, isDay: weather.isDay === true, place: String(weather.place ?? '').slice(0, 40) },
                    },
                },
            });
            break;
        }
        case 'weather-hidden':
            if (isFriend(id)) setLive({ weather: { ...live.weather, [id]: { status: 'hidden', weather: null, at: Date.now() } } });
            break;
        case 'favs-hidden':
            if (isFriend(id)) setLive({ favorites: { ...live.favorites, [id]: { status: 'hidden', items: [], at: Date.now() } } });
            break;
        default:
            break;
    }
};

const attach = (connection: any) => {
    const id: string = String(connection.peer || '').replace(PEER_PREFIX, '');
    if (!/^[A-Z0-9]{8}$/.test(id) || id === getMyId()) {
        connection.close?.();
        return;
    }
    connection.on('open', () => {
        const previous = connections.get(id);
        if (previous && previous !== connection && previous.open) {
            // keep one connection per friend
            try {
                previous.close();
            } catch {
                // ignore
            }
        }
        connections.set(id, connection);
        sendRaw(connection, hello());
        const queued = pending.get(id) ?? [];
        pending.delete(id);
        queued.forEach((message) => sendRaw(connection, message));
    });
    connection.on('data', (raw: unknown) => {
        const message = raw as Wire;
        if (!message || typeof message !== 'object' || typeof (message as any).t !== 'string') return;
        if (message.t === 'hi' && typeof message.name === 'string') {
            connection.dzmzName = message.name.slice(0, 24);
            connection.dzmzAvatar = typeof message.avatar === 'string' && message.avatar.length <= MAX_AVATAR_CHARS ? message.avatar : null;
        }
        handle(id, message);
    });
    const closed = () => {
        if (connections.get(id) === connection) {
            connections.delete(id);
            if (isFriend(id)) setPresence(id, { online: false, party: null, watching: null });
        }
    };
    connection.on('close', closed);
    connection.on('error', closed);
};

const connecting = new Set<string>();
const connectTo = (id: string) => {
    if (!peer || peer.destroyed || !peer.open || connecting.has(id)) return;
    const existing = connections.get(id);
    if (existing && existing.open) return;
    connecting.add(id);
    window.setTimeout(() => connecting.delete(id), 15000);
    try {
        attach(peer.connect(`${PEER_PREFIX}${id}`, { reliable: true }));
    } catch {
        connecting.delete(id);
    }
};

const reachEveryone = () => {
    friendsStore.get().forEach((friend) => connectTo(friend.id));
    outgoingStore.get().forEach((request) => connectTo(request.id));
    pending.forEach((_, id) => connectTo(id));
};

const becomeFriends = (id: string, name: string) => {
    if (!isFriend(id)) {
        const avatar: string | null = connections.get(id)?.dzmzAvatar ??
            incomingStore.get().find((request) => request.id === id)?.avatar ??
            outgoingStore.get().find((request) => request.id === id)?.avatar ?? null;
        friendsStore.set((list) => list.concat({ id, name: name || 'Friend', avatar, addedAt: Date.now() }));
    }
    outgoingStore.set((list) => list.filter((request) => request.id !== id));
    incomingStore.set((list) => list.filter((request) => request.id !== id));
    const connection = connections.get(id);
    if (connection && connection.open) {
        sendRaw(connection, hello());
        setPresence(id, { online: true });
    } else {
        connectTo(id);
    }
};

export const startFriends = async () => {
    if (peer || live.status === 'starting') return;
    setLive({ status: 'starting', error: null });
    let Peer: any;
    try {
        Peer = await loadPeer();
    } catch (error) {
        setLive({ status: 'error', error: error instanceof Error ? error.message : 'Friends could not start.' });
        return;
    }
    peer = new Peer(`${PEER_PREFIX}${getMyId()}`, { debug: 0 });
    peer.on('open', () => {
        setLive({ status: 'online', error: null });
        reachEveryone();
    });
    peer.on('connection', (connection: any) => attach(connection));
    peer.on('disconnected', () => {
        // lost the introduction service; reconnect quietly
        window.setTimeout(() => {
            try {
                if (peer && !peer.destroyed) peer.reconnect();
            } catch {
                // ignore
            }
        }, 5000);
    });
    peer.on('error', (error: any) => {
        if (error?.type === 'peer-unavailable') return; // that friend is offline
        if (error?.type === 'unavailable-id') {
            // this friend code is already online (DZMZ STREAMZ open twice?) - try again later
            try {
                peer.destroy();
            } catch {
                // ignore
            }
            peer = null;
            setLive({ status: 'error', error: 'Friends are already connected in another DZMZ STREAMZ window.' });
            window.setTimeout(() => {
                startFriends();
            }, 30000);
            return;
        }
        if (live.status !== 'online') setLive({ status: 'error', error: 'Could not reach the friends service. Retrying…' });
    });
    if (retryTimer === null) {
        retryTimer = window.setInterval(() => {
            if (!peer) return;
            if (peer.disconnected && !peer.destroyed) {
                try {
                    peer.reconnect();
                } catch {
                    // ignore
                }
            }
            reachEveryone();
        }, RETRY_MS);
    }
    // tell friends when a party starts or ends, or the username changes
    let lastStatus = '';
    const announce = () => {
        const status = myStatus();
        const key = `${status.party}|${status.watching}|${myName()}`;
        if (key === lastStatus) return;
        lastStatus = key;
        connections.forEach((connection, id) => {
            if (isFriend(id)) sendRaw(connection, { t: 'status', name: myName(), ...status });
        });
    };
    subscribeParty(announce);
    subscribeUsername(announce);
};

// ---------- actions ----------

// who is behind a friend code? (needs them to have DZMZ STREAMZ open)
export const lookupFriendCode = (rawCode: string): Promise<CodeLookup> => {
    const id = parseCode(rawCode);
    if (id.length !== 8) return Promise.resolve({ status: 'error', message: 'A friend code has 8 letters and numbers, like ABCD-1234.' });
    if (id === getMyId()) return Promise.resolve({ status: 'error', message: "That's your own code." });
    const open = connections.get(id);
    if (open && open.open && open.dzmzName) {
        return Promise.resolve({ status: 'found', name: open.dzmzName, avatar: open.dzmzAvatar ?? null });
    }
    if (!peer || !peer.open) return Promise.resolve({ status: 'error', message: 'Friends are still connecting. Try again in a moment.' });
    return new Promise((resolve) => {
        let done = false;
        const finish = (result: CodeLookup) => {
            if (done) return;
            done = true;
            resolve(result);
        };
        lookups.set(id, (lookups.get(id) ?? []).concat(finish));
        connectTo(id);
        window.setTimeout(() => {
            lookups.set(id, (lookups.get(id) ?? []).filter((entry) => entry !== finish));
            finish({ status: 'offline' });
        }, 9000);
    });
};

export const addFriend = (rawCode: string): string | null => {
    const id = parseCode(rawCode);
    if (id.length !== 8) return 'A friend code has 8 letters and numbers, like ABCD-1234.';
    if (id === getMyId()) return "That's your own code.";
    if (isFriend(id)) return 'You are already friends.';
    if (incomingStore.get().some((request) => request.id === id)) {
        acceptRequest(id);
        return null;
    }
    if (!outgoingStore.get().some((request) => request.id === id)) {
        const known = connections.get(id);
        outgoingStore.set((list) => list.concat({ id, name: known?.dzmzName ?? '', avatar: known?.dzmzAvatar ?? null, at: Date.now() }));
    }
    sendTo(id, { t: 'friend-req' });
    return null;
};

export const acceptRequest = (id: string) => {
    const request = incomingStore.get().find((entry) => entry.id === id);
    becomeFriends(id, request?.name ?? 'Friend');
    sendTo(id, { t: 'friend-accept' });
    setLive({ notices: live.notices.filter((notice) => !(notice.kind === 'request' && notice.from === id)) });
};

export const declineRequest = (id: string) => {
    incomingStore.set((list) => list.filter((request) => request.id !== id));
    sendRaw(connections.get(id), { t: 'friend-decline' });
    setLive({ notices: live.notices.filter((notice) => !(notice.kind === 'request' && notice.from === id)) });
};

export const cancelRequest = (id: string) => {
    outgoingStore.set((list) => list.filter((request) => request.id !== id));
    pending.delete(id);
};

export const removeFriend = (id: string) => {
    sendRaw(connections.get(id), { t: 'friend-remove' });
    friendsStore.set((list) => list.filter((friend) => friend.id !== id));
    const { [id]: _gone, ...presence } = live.presence;
    setLive({ presence });
};

export const inviteFriend = (id: string): boolean => {
    const party = getParty();
    if (party.status !== 'connected' || !party.code) return false;
    return sendRaw(connections.get(id), { t: 'invite', code: party.code });
};

export const requestFavorites = (id: string) => {
    const connection = connections.get(id);
    if (!connection || !connection.open) {
        setLive({ favorites: { ...live.favorites, [id]: { status: 'offline', items: live.favorites[id]?.items ?? [], at: live.favorites[id]?.at ?? 0 } } });
        connectTo(id);
        return;
    }
    setLive({ favorites: { ...live.favorites, [id]: { status: 'loading', items: live.favorites[id]?.items ?? [], at: live.favorites[id]?.at ?? 0 } } });
    sendRaw(connection, { t: 'fav-req' });
};

// 'sent' = delivered now; 'queued' = they are offline, it goes when they open DZMZ STREAMZ
export const recommendToFriend = (id: string, item: SharedTitle): 'sent' | 'queued' => {
    const message: Wire = { t: 'recommend', item };
    if (sendRaw(connections.get(id), message)) return 'sent';
    sendTo(id, message);
    return 'queued';
};

export const sendShotToFriend = (id: string, shot: SharedShot): 'sent' | 'offline' | 'too-big' => {
    if (shot.data.length > MAX_SHOT_CHARS) return 'too-big';
    return sendRaw(connections.get(id), { t: 'shot', shot }) ? 'sent' : 'offline';
};

export const isFriendOnline = (id: string) => Boolean(connections.get(id)?.open);

// what this PC looks like right now
export const myLook = (): SharedLook => {
    const themeId = themes.current();
    const entry = themes.list().find(({ manifest }: any) => manifest.id === themeId);
    const extras = getExtras();
    const custom = themeId === themes.CUSTOM_THEME_ID;
    return {
        themeId,
        themeName: entry?.manifest?.name ?? themeId,
        colors: custom ? { ...themes.getCustomColors() } : null,
        effects: custom ? [...themes.getCustomEffects()] : null,
        fx: { ...getFx() },
        wall: { liveWall: extras.liveWall, wallStyle: extras.wallStyle, wallFollowMouse: extras.wallFollowMouse },
    };
};

export const requestLook = (id: string) => {
    const connection = connections.get(id);
    if (!connection || !connection.open) {
        setLive({ looks: { ...live.looks, [id]: { status: 'offline', look: live.looks[id]?.look ?? null } } });
        connectTo(id);
        return;
    }
    setLive({ looks: { ...live.looks, [id]: { status: 'loading', look: live.looks[id]?.look ?? null } } });
    sendRaw(connection, { t: 'look-req' });
};

// asks an online friend for their weather (they answer only if they share it)
export const requestWeather = (id: string) => {
    const connection = connections.get(id);
    if (!connection || !connection.open) return;
    setLive({ weather: { ...live.weather, [id]: { status: 'loading', weather: live.weather[id]?.weather ?? null, at: Date.now() } } });
    sendRaw(connection, { t: 'weather-req' });
};

export const joinFriendParty = (code: string) => {
    joinParty(code);
    window.location.hash = '#/party';
};
