import { useSyncExternalStore } from 'react';

// Small helper for DZMZ STREAMZ data kept on this device (localStorage),
// with change notifications so every screen stays in sync.

export const createLocalStore = <T>(key: string, fallback: T) => {
    const eventName = `${key}-change`;
    let cache: T | null = null;

    const get = (): T => {
        if (cache !== null) return cache;
        try {
            const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
            cache = stored === null ? fallback : (typeof fallback === 'object' && !Array.isArray(fallback) && stored && typeof stored === 'object' && !Array.isArray(stored) ? { ...fallback, ...stored } : stored);
        } catch {
            cache = fallback;
        }
        return cache as T;
    };

    const set = (next: T | ((current: T) => T)) => {
        cache = typeof next === 'function' ? (next as (current: T) => T)(get()) : next;
        try {
            localStorage.setItem(key, JSON.stringify(cache));
        } catch {
            // storage full: keep in memory for this session
        }
        window.dispatchEvent(new Event(eventName));
    };

    const subscribe = (callback: () => void) => {
        const onStorage = (event: StorageEvent) => {
            if (event.key === key) {
                cache = null;
                callback();
            }
        };
        window.addEventListener(eventName, callback);
        window.addEventListener('storage', onStorage);
        return () => {
            window.removeEventListener(eventName, callback);
            window.removeEventListener('storage', onStorage);
        };
    };

    const use = () => useSyncExternalStore(subscribe, get, get);

    return { get, set, subscribe, use };
};
