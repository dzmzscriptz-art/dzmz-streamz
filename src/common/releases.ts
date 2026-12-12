import { createLocalStore } from './localStore';

// "In theaters" / "Coming soon" lists, from TMDB (The Movie Database).
// The key is your own free TMDB key (Settings); it stays on this PC.

const keyStore = createLocalStore<string>('dzmz-tmdb-key', '');
export const useTmdbKey = keyStore.use;
export const getTmdbKey = keyStore.get;
export const setTmdbKey = (key: string) => keyStore.set(key.trim());

export type Release = {
    id: string, // IMDb id (tt…) when TMDB knows it, else "tmdb:movie:123"
    tmdbUrl: string,
    type: 'movie' | 'series',
    name: string,
    poster: string | null,
    rating: string | null,
    genres: string[],
    released: string | null,
};
export type TheatersData = { boxOffice: Release[], recent: Release[] };
export type SoonData = { soon: Release[] };

const GENRES: Record<number, string> = {
    28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama',
    10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance',
    878: 'Sci-Fi', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western', 10759: 'Action', 10762: 'Kids',
    10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi', 10766: 'Soap', 10767: 'Talk', 10768: 'War',
};

const region = () => {
    const match = /-([A-Z]{2})\b/.exec(navigator.language || '');
    return match ? match[1] : 'US';
};
const day = (offset: number) => {
    const date = new Date(Date.now() + offset * 86400000);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

// v3 "API Key" or the long "API Read Access Token" both work
const ask = async (path: string, params: Record<string, string> = {}, key = getTmdbKey()) => {
    if (!key) throw new Error('no TMDB key');
    const query = new URLSearchParams({ language: 'en-US', ...params });
    const bearer = key.startsWith('eyJ');
    if (!bearer) query.set('api_key', key);
    const response = await fetch(`https://api.themoviedb.org/3${path}?${query.toString()}`, bearer ? { headers: { Authorization: `Bearer ${key}` } } : undefined);
    if (response.status === 401) throw new Error('TMDB did not accept the key - check it in Settings');
    if (response.status === 429) throw new Error('TMDB is busy - try again in a minute');
    if (!response.ok) throw new Error(`TMDB answered ${response.status}`);
    return response.json();
};
export const testTmdbKey = (key: string) => ask('/configuration', {}, key.trim()).then(() => true as const, (error) => (error instanceof Error ? error.message : String(error)));

const pages = async (path: string, params: Record<string, string>, count: number) => {
    const all: any[] = [];
    for (let page = 1; page <= count; page++) {
        const json = await ask(path, { ...params, page: String(page) });
        all.push(...(Array.isArray(json?.results) ? json.results : []));
        if (!json || page >= (json.total_pages ?? 1)) break;
    }
    return all;
};

const toRelease = (raw: any, type: 'movie' | 'series'): Release | null => {
    if (!raw || typeof raw.id !== 'number') return null;
    const name = type === 'movie' ? raw.title : raw.name;
    if (typeof name !== 'string' || !name) return null;
    const date = type === 'movie' ? raw.release_date : raw.first_air_date;
    return {
        id: `tmdb:${type}:${raw.id}`,
        tmdbUrl: `https://www.themoviedb.org/${type === 'movie' ? 'movie' : 'tv'}/${raw.id}`,
        type,
        name,
        poster: typeof raw.poster_path === 'string' ? `https://image.tmdb.org/t/p/w342${raw.poster_path}` : null,
        rating: typeof raw.vote_average === 'number' && raw.vote_count >= 20 ? raw.vote_average.toFixed(1) : null,
        genres: (Array.isArray(raw.genre_ids) ? raw.genre_ids : []).map((id: number) => GENRES[id]).filter(Boolean).slice(0, 3),
        released: typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    };
};

// the app's pages use IMDb ids, so look them up (a few at a time)
const imdbIds = new Map<string, string | null>();
const addImdbIds = async (items: Release[]) => {
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const item = items[next++];
            const [, type, tmdbId] = item.id.split(':');
            const cacheKey = `${type}:${tmdbId}`;
            if (!imdbIds.has(cacheKey)) {
                try {
                    const json = await ask(`/${type === 'movie' ? 'movie' : 'tv'}/${tmdbId}/external_ids`);
                    imdbIds.set(cacheKey, typeof json?.imdb_id === 'string' && /^tt\d+$/.test(json.imdb_id) ? json.imdb_id : null);
                } catch {
                    imdbIds.set(cacheKey, null);
                }
            }
            const imdb = imdbIds.get(cacheKey);
            if (imdb) item.id = imdb;
        }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    return items;
};

const unique = (items: (Release | null)[]) => {
    const seen = new Set<string>();
    return items.filter((item): item is Release => item !== null && !seen.has(item.id) && Boolean(seen.add(item.id)));
};

const cache: Record<string, { at: number, data: any }> = {};

export function loadReleases(kind: 'theaters'): Promise<TheatersData>;
export function loadReleases(kind: 'soon'): Promise<SoonData>;
export async function loadReleases(kind: 'theaters' | 'soon'): Promise<any> {
    const known = cache[kind];
    if (known && Date.now() - known.at < 60 * 60 * 1000) return known.data;
    let data: any;
    if (kind === 'theaters') {
        // what's playing in theaters in your country now, most popular first
        const playing = unique((await pages('/movie/now_playing', { region: region() }, 3)).map((raw) => toRelease(raw, 'movie')))
            .filter((item) => item.poster);
        const top = playing.slice(0, 12);
        const rest = playing.slice(12, 60);
        await addImdbIds([...top, ...rest]);
        data = { boxOffice: top, recent: rest };
    } else {
        const tomorrow = day(1);
        const [movies, shows] = await Promise.all([
            pages('/discover/movie', {
                region: region(),
                'release_date.gte': tomorrow,
                'release_date.lte': day(365),
                with_release_type: '2|3',
                sort_by: 'popularity.desc',
            }, 3),
            pages('/discover/tv', {
                'first_air_date.gte': tomorrow,
                'first_air_date.lte': day(365),
                sort_by: 'popularity.desc',
                with_original_language: 'en',
            }, 2),
        ]);
        const soon = unique([
            ...movies.slice(0, 55).map((raw) => toRelease(raw, 'movie')),
            ...shows.slice(0, 30).map((raw) => toRelease(raw, 'series')),
        ]).filter((item) => item.poster && (!item.released || item.released >= tomorrow));
        soon.sort((a, b) => (a.released || '9999').localeCompare(b.released || '9999'));
        await addImdbIds(soon);
        data = { soon };
    }
    cache[kind] = { at: Date.now(), data };
    return data;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Dec 19", "Mar 2027", "2027"
export const releaseLabel = (released: string | null) => {
    if (!released) return 'Date TBA';
    const [year, month, date] = released.split('-').map(Number);
    const thisYear = new Date().getFullYear();
    if (month && date) return `${MONTHS[month - 1]} ${date}${year !== thisYear ? `, ${year}` : ''}`;
    if (month) return `${MONTHS[month - 1]} ${year}`;
    return String(year);
};

// "in 6 days", "tomorrow", "out now"
export const countdown = (released: string | null) => {
    if (!released || released.length !== 10) return null;
    const [year, month, date] = released.split('-').map(Number);
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const days = Math.round((new Date(year, month - 1, date).getTime() - start) / 86400000);
    if (days <= 0) return 'out now';
    if (days === 1) return 'tomorrow';
    if (days < 60) return `in ${days} days`;
    return null;
};
