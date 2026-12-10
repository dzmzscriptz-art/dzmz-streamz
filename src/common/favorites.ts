import { useCallback, useSyncExternalStore } from 'react';

// Favorites: movies and shows saved with the star button.
// Kept in localStorage on this device (Stremio's account has no favorites list).

export type FavoriteItem = {
    id: string,
    type: string,
    name: string,
    poster: string | null,
    posterShape: string,
    releaseInfo: string | null,
    href: string | null,
    addedAt: number,
};

type MetaLike = {
    id: string,
    type: string,
    name: string,
    poster?: string | null,
    posterShape?: string | null,
    releaseInfo?: string | null,
    deepLinks?: { metaDetailsVideos?: string | null, metaDetailsStreams?: string | null } | null,
};

const STORAGE_KEY = 'dzmz-favorites';
const CHANGE_EVENT = 'dzmz-favorites-change';

let cache: FavoriteItem[] | null = null;

const read = (): FavoriteItem[] => {
    if (cache !== null) return cache;
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
        cache = Array.isArray(stored) ? stored.filter((item) => item && typeof item.id === 'string') : [];
    } catch {
        cache = [];
    }
    return cache;
};

const write = (items: FavoriteItem[]) => {
    cache = items;
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
        // storage full or unavailable: keep in memory for this session
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const getFavorites = () => read();

export const isFavorite = (id: string) => read().some((item) => item.id === id);

export const toFavorite = (meta: MetaLike): FavoriteItem => ({
    id: meta.id,
    type: meta.type,
    name: meta.name,
    poster: meta.poster ?? null,
    posterShape: meta.posterShape ?? 'poster',
    releaseInfo: meta.releaseInfo ?? null,
    href: meta.deepLinks?.metaDetailsVideos ?? meta.deepLinks?.metaDetailsStreams ?? null,
    addedAt: Date.now(),
});

export const addFavorite = (meta: MetaLike) => {
    if (isFavorite(meta.id)) return;
    write([toFavorite(meta), ...read()]);
};

export const removeFavorite = (id: string) => {
    write(read().filter((item) => item.id !== id));
};

export const toggleFavorite = (meta: MetaLike) => {
    if (isFavorite(meta.id)) removeFavorite(meta.id); else addFavorite(meta);
};

const subscribe = (callback: () => void) => {
    const onStorage = (event: StorageEvent) => {
        if (event.key === STORAGE_KEY) {
            cache = null;
            callback();
        }
    };
    window.addEventListener(CHANGE_EVENT, callback);
    window.addEventListener('storage', onStorage);
    return () => {
        window.removeEventListener(CHANGE_EVENT, callback);
        window.removeEventListener('storage', onStorage);
    };
};

export const useFavorites = () => useSyncExternalStore(subscribe, read, read);

export const useFavoriteToggle = (meta: MetaLike | null | undefined) => {
    const favorites = useFavorites();
    const on = meta ? favorites.some((item) => item.id === meta.id) : false;
    const toggle = useCallback(() => {
        if (meta) toggleFavorite(meta);
    }, [meta]);
    return { on, toggle };
};
