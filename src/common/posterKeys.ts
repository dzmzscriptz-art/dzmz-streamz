import { createLocalStore } from './localStore';

// Optional keys for extra poster sources (Settings). Each person's own, kept on their PC only.

const tmdbStore = createLocalStore<string>('dzmz-tmdb-key', '');
const omdbStore = createLocalStore<string>('dzmz-omdb-key', '');
export const useTmdbKey = tmdbStore.use;
export const useOmdbKey = omdbStore.use;
export const getTmdbKey = () => tmdbStore.get();
export const getOmdbKey = () => omdbStore.get();
export const setTmdbKey = (key: string) => tmdbStore.set(key.trim());
export const setOmdbKey = (key: string) => omdbStore.set(key.trim());

// TMDB takes the short "API Key" or the long "Read Access Token"
export const tmdbRequest = (path: string, key = getTmdbKey()) => {
    const bearer = key.startsWith('eyJ');
    const url = `https://api.themoviedb.org/3${path}${bearer ? '' : `${path.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(key)}`}`;
    return fetch(url, bearer ? { headers: { Authorization: `Bearer ${key}` } } : undefined);
};

export const testTmdbKey = async (key: string): Promise<true | string> => {
    try {
        const response = await tmdbRequest('/configuration', key.trim());
        if (response.ok) return true;
        if (response.status === 401) return 'TMDB did not accept this key';
        return `TMDB answered ${response.status}`;
    } catch {
        return 'could not reach TMDB';
    }
};

export const testOmdbKey = async (key: string): Promise<true | string> => {
    try {
        const response = await fetch(`https://www.omdbapi.com/?i=tt0111161&apikey=${encodeURIComponent(key.trim())}`);
        const json = await response.json().catch(() => null);
        if (json && json.Response === 'True') return true;
        if (json && typeof json.Error === 'string') return /activated/i.test(json.Error) ? 'not activated yet - open the link in the email OMDb sent you' : json.Error;
        return `OMDb answered ${response.status}`;
    } catch {
        return 'could not reach OMDb';
    }
};
