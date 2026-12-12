import { createLocalStore } from './localStore';

// GIPHY search for the Watch Party chat. The key is your own free GIPHY key (Settings); it
// stays on this PC. Friends can see the GIFs you send without a key of their own.

const keyStore = createLocalStore<string>('dzmz-giphy-key', '');
export const useGiphyKey = keyStore.use;
export const getGiphyKey = keyStore.get;
export const setGiphyKey = (key: string) => keyStore.set(key.trim());

export type Gif = { id: string, url: string, preview: string, width: number, height: number, title: string, still?: string };

// only GIPHY's own image addresses are shown from chat messages
export const isGiphyUrl = (url: unknown): url is string => {
    if (typeof url !== 'string') return false;
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' && /(^|\.)giphy\.com$/i.test(parsed.hostname);
    } catch {
        return false;
    }
};

const toGif = (entry: any): Gif | null => {
    const full = entry?.images?.fixed_width ?? entry?.images?.downsized;
    if (!full?.url || !isGiphyUrl(full.url)) return null;
    // the picker shows the 200px-wide version (webp when there is one: sharper and lighter)
    const preview = isGiphyUrl(full.webp) ? full.webp : full.url;
    const still = entry?.images?.fixed_width_still?.url;
    return {
        id: String(entry.id),
        url: full.url,
        preview,
        still: isGiphyUrl(still) ? still : undefined,
        width: Number(full.width) || 200,
        height: Number(full.height) || 150,
        title: typeof entry.title === 'string' ? entry.title : '',
    };
};

const ask = async (path: string, key: string, offset = 0): Promise<Gif[]> => {
    const response = await fetch(`https://api.giphy.com/v1/gifs/${path}${path.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(key)}&limit=30&offset=${offset}&rating=pg-13&bundle=messaging_non_clips`);
    if (response.status === 401 || response.status === 403) throw new Error('GIPHY did not accept the key - check it in Settings');
    if (response.status === 429) throw new Error('GIPHY limit reached (100 searches an hour) - try again later');
    if (!response.ok) throw new Error(`GIPHY answered ${response.status}`);
    const body = await response.json();
    return (Array.isArray(body?.data) ? body.data : []).map(toGif).filter((gif: Gif | null): gif is Gif => gif !== null);
};

export const searchGifs = (query: string, key = getGiphyKey(), offset = 0) => (query.trim() ? ask(`search?q=${encodeURIComponent(query.trim())}`, key, offset) : ask('trending', key, offset));

// a quick check when the key is saved
export const testGiphyKey = (key: string) => ask('trending', key).then(() => true as const, (error) => (error instanceof Error ? error.message : String(error)));
