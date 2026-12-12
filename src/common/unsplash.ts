import { createLocalStore } from './localStore';

// Unsplash photos as Watch Party room wallpapers. The key is your own free Unsplash key
// (Settings); it stays on this PC. Everyone in the party sees the wallpaper without a key.

const keyStore = createLocalStore<string>('dzmz-unsplash-key', '');
export const useUnsplashKey = keyStore.use;
export const getUnsplashKey = keyStore.get;
export const setUnsplashKey = (key: string) => keyStore.set(key.trim());

export type Wallpaper = { url: string, thumb: string, by: string, byUrl: string, photoUrl: string };
type Photo = Wallpaper & { id: string, downloadLocation: string | null, alt: string };

// Unsplash asks for links back to the photographer and Unsplash, marked as coming from this app
const UTM = 'utm_source=dzmz_streamz&utm_medium=referral';
const withUtm = (url: string) => `${url}${url.includes('?') ? '&' : '?'}${UTM}`;

// only Unsplash's own image and profile addresses are shown from party messages
const isHost = (url: unknown, hosts: RegExp) => {
    if (typeof url !== 'string') return false;
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' && hosts.test(parsed.hostname);
    } catch {
        return false;
    }
};
export const isWallpaper = (value: any): value is Wallpaper => Boolean(value) && typeof value === 'object' &&
    isHost(value.url, /^(images|plus)\.unsplash\.com$/i) && isHost(value.thumb, /^(images|plus)\.unsplash\.com$/i) &&
    isHost(value.byUrl, /^unsplash\.com$/i) && isHost(value.photoUrl, /^unsplash\.com$/i) && typeof value.by === 'string';

const toPhoto = (entry: any): Photo | null => {
    const raw = entry?.urls?.raw;
    if (typeof raw !== 'string') return null;
    const photo: Photo = {
        id: String(entry.id),
        url: `${raw}${raw.includes('?') ? '&' : '?'}w=1920&q=80&fm=jpg&fit=crop`,
        thumb: entry.urls.small ?? entry.urls.thumb ?? raw,
        by: String(entry.user?.name ?? 'Unsplash photographer').slice(0, 60),
        byUrl: withUtm(entry.user?.links?.html ?? 'https://unsplash.com'),
        photoUrl: withUtm(entry.links?.html ?? 'https://unsplash.com'),
        downloadLocation: typeof entry.links?.download_location === 'string' ? entry.links.download_location : null,
        alt: String(entry.alt_description ?? entry.description ?? ''),
    };
    return isWallpaper(photo) ? photo : null;
};

const ask = async (path: string, key: string) => {
    const response = await fetch(`https://api.unsplash.com${path}`, { headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' } });
    if (response.status === 401 || response.status === 403) {
        const text = await response.text().catch(() => '');
        throw new Error(/rate limit/i.test(text) ? 'Unsplash limit reached (50 searches an hour) - try again later' : 'Unsplash did not accept the key - check it in Settings');
    }
    if (!response.ok) throw new Error(`Unsplash answered ${response.status}`);
    return response.json();
};

export const searchPhotos = async (query: string, key = getUnsplashKey()): Promise<Photo[]> => {
    const body = query.trim() ?
        await ask(`/search/photos?query=${encodeURIComponent(query.trim())}&per_page=24&orientation=landscape&content_filter=high`, key)
        :
        await ask('/photos?per_page=24&order_by=popular', key);
    const list = Array.isArray(body) ? body : Array.isArray(body?.results) ? body.results : [];
    return list.map(toPhoto).filter((photo: Photo | null): photo is Photo => photo !== null);
};

// Unsplash asks apps to report when a photo is used
export const reportUse = (photo: { downloadLocation: string | null }, key = getUnsplashKey()) => {
    if (!photo.downloadLocation || !key) return;
    fetch(photo.downloadLocation, { headers: { Authorization: `Client-ID ${key}` } }).catch(() => undefined);
};

export const testUnsplashKey = (key: string) => ask('/photos?per_page=1', key).then(() => true as const, (error) => (error instanceof Error ? error.message : String(error)));

export type { Photo };
