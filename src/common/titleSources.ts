import { createLocalStore } from './localStore';

// Extra places to find movies and shows: TMDB (free API key), Trakt (free client ID) and
// TVMaze (no key). Added and removed in Settings > Title sources; each one adds lists to
// Discover > List. Every title is matched by its IMDb id (that is what Stremio and the
// stream add-ons use), so the same title from two places only shows once.

export type SourceSettings = {
    tmdb: string,
    trakt: string,
    tvmaze: boolean,
};

const store = createLocalStore<SourceSettings>('dzmz-title-sources', { tmdb: '', trakt: '', tvmaze: false });
export const getSources = store.get;
export const useSources = store.use;
export const setSources = (patch: Partial<SourceSettings>) => store.set((current) => ({ ...current, ...patch }));

export type SourceItem = {
    id: string,
    type: string,
    name: string | null,
    poster: string | null,
    year: string | null,
    rating: string | null,
    genres: string[],
};

type ListDef = { id: string, label: string, types: string[] };

const TMDB_LISTS: ListDef[] = [
    { id: 'trending', label: 'Trending this week', types: ['movie', 'series'] },
    { id: 'popular', label: 'Popular', types: ['movie', 'series'] },
    { id: 'top', label: 'Top rated', types: ['movie', 'series'] },
    { id: 'now', label: 'In cinemas / on the air', types: ['movie', 'series'] },
    { id: 'upcoming', label: 'Coming soon', types: ['movie'] },
    { id: 'today', label: 'Airing today', types: ['series'] },
];
const TRAKT_LISTS: ListDef[] = [
    { id: 'trending', label: 'Trending now', types: ['movie', 'series'] },
    { id: 'popular', label: 'Popular', types: ['movie', 'series'] },
    { id: 'watched', label: 'Most watched this week', types: ['movie', 'series'] },
    { id: 'anticipated', label: 'Most anticipated', types: ['movie', 'series'] },
    { id: 'boxoffice', label: 'Box office', types: ['movie'] },
];
const TVMAZE_LISTS: ListDef[] = [
    { id: 'today', label: 'Airing today (TV)', types: ['series'] },
    { id: 'web', label: 'New on streaming today', types: ['series'] },
];

const kindOf = (type: string) => (type === 'series' ? 'series' : 'movie');

// the lists to offer in Discover for this kind of title
export const sourceListOptions = (settings: SourceSettings, type: string): { value: string, label: string }[] => {
    const kind = kindOf(type);
    const options: { value: string, label: string }[] = [];
    const add = (source: string, name: string, lists: ListDef[]) => lists
        .filter((list) => list.types.includes(kind))
        .forEach((list) => options.push({ value: `src:${source}:${list.id}`, label: `${name}: ${list.label}` }));
    if (settings.tmdb.trim()) add('tmdb', 'TMDB', TMDB_LISTS);
    if (settings.trakt.trim()) add('trakt', 'Trakt', TRAKT_LISTS);
    if (settings.tvmaze) add('tvmaze', 'TVMaze', TVMAZE_LISTS);
    if (options.length > 1) options.unshift({ value: 'src:all', label: 'All my sources (no duplicates)' });
    return options;
};

// ---------------------------------------------------------------- helpers

const getJson = async (url: string, headers: Record<string, string> = {}) => {
    const response = await fetch(url, { headers });
    if (response.status === 401 || response.status === 403) throw new Error('the key was not accepted - check it in Settings > Title sources');
    if (!response.ok) throw new Error(`answered ${response.status}`);
    return response.json();
};

const runLimited = async <T>(jobs: (() => Promise<T>)[], limit: number): Promise<T[]> => {
    const results: T[] = new Array(jobs.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, async () => {
        while (next < jobs.length) {
            const index = next++;
            results[index] = await jobs[index]();
        }
    }));
    return results;
};

const yearOf = (date: unknown) => (typeof date === 'string' && /^\d{4}/.test(date) ? date.slice(0, 4) : null);

// ---------------------------------------------------------------- TMDB

const TMDB_GENRES: Record<number, string[]> = {
    28: ['Action'], 12: ['Adventure'], 16: ['Animation'], 35: ['Comedy'], 80: ['Crime'], 99: ['Documentary'],
    18: ['Drama'], 10751: ['Family'], 14: ['Fantasy'], 36: ['History'], 27: ['Horror'], 10402: ['Music'],
    9648: ['Mystery'], 10749: ['Romance'], 878: ['Sci-Fi'], 53: ['Thriller'], 10752: ['War'], 37: ['Western'],
    10759: ['Action', 'Adventure'], 10762: ['Family'], 10763: ['News'], 10764: ['Reality-TV'],
    10765: ['Sci-Fi', 'Fantasy'], 10766: ['Drama'], 10767: ['Talk-Show'], 10768: ['War'],
};

// a v3 key goes in the address, a v4 "read access token" (eyJ...) in a header
const tmdbFetch = (key: string, path: string) => {
    const bearer = key.startsWith('eyJ');
    const url = `https://api.themoviedb.org/3${path}${path.includes('?') ? '&' : '?'}language=en-US${bearer ? '' : `&api_key=${encodeURIComponent(key)}`}`;
    return getJson(url, bearer ? { Authorization: `Bearer ${key}` } : {});
};

// TMDB ids -> IMDb ids, remembered on this device
const IMDB_MAP_KEY = 'dzmz-tmdb-imdb';
let imdbMap: Record<string, string> | null = null;
const readImdbMap = () => {
    if (imdbMap === null) {
        try {
            imdbMap = JSON.parse(localStorage.getItem(IMDB_MAP_KEY) ?? '{}') || {};
        } catch {
            imdbMap = {};
        }
    }
    return imdbMap as Record<string, string>;
};
const saveImdbMap = () => {
    const map = readImdbMap();
    const keys = Object.keys(map);
    if (keys.length > 8000) keys.slice(0, keys.length - 8000).forEach((key) => delete map[key]);
    try {
        localStorage.setItem(IMDB_MAP_KEY, JSON.stringify(map));
    } catch {
        // storage full: fine, it is only a speed-up
    }
};

const TMDB_PATHS: Record<string, Record<string, string>> = {
    movie: { trending: '/trending/movie/week', popular: '/movie/popular', top: '/movie/top_rated', now: '/movie/now_playing', upcoming: '/movie/upcoming' },
    series: { trending: '/trending/tv/week', popular: '/tv/popular', top: '/tv/top_rated', now: '/tv/on_the_air', today: '/tv/airing_today' },
};

const loadTmdb = async (key: string, list: string, type: string): Promise<SourceItem[]> => {
    const kind = kindOf(type);
    const path = TMDB_PATHS[kind][list];
    if (!path) return [];
    const pages = await runLimited([1, 2, 3].map((page) => () => tmdbFetch(key, `${path}?page=${page}`).catch((error) => {
        if (page === 1) throw error;
        return null;
    })), 3);
    const results = pages.flatMap((page: any) => (page && Array.isArray(page.results) ? page.results : []));
    const map = readImdbMap();
    const tv = kind === 'series';
    await runLimited(results.map((entry: any) => async () => {
        const mapKey = `${tv ? 'tv' : 'movie'}:${entry.id}`;
        if (map[mapKey] !== undefined) return;
        const ids = await tmdbFetch(key, `/${tv ? 'tv' : 'movie'}/${entry.id}/external_ids`).catch(() => null);
        map[mapKey] = ids && typeof ids.imdb_id === 'string' ? ids.imdb_id : '';
    }), 8);
    saveImdbMap();
    return results
        .map((entry: any): SourceItem | null => {
            const imdb = map[`${tv ? 'tv' : 'movie'}:${entry.id}`];
            if (!imdb || !/^tt\d+$/.test(imdb)) return null;
            return {
                id: imdb,
                type: kind,
                name: entry.title || entry.name || null,
                poster: entry.poster_path ? `https://image.tmdb.org/t/p/w342${entry.poster_path}` : null,
                year: yearOf(entry.release_date || entry.first_air_date),
                rating: typeof entry.vote_average === 'number' && entry.vote_average > 0 ? entry.vote_average.toFixed(1) : null,
                genres: Array.from(new Set((Array.isArray(entry.genre_ids) ? entry.genre_ids : []).flatMap((id: number) => TMDB_GENRES[id] ?? []))),
            };
        })
        .filter((item: SourceItem | null): item is SourceItem => item !== null);
};

// ---------------------------------------------------------------- Trakt

const TRAKT_GENRES: Record<string, string> = {
    'science-fiction': 'Sci-Fi', 'reality': 'Reality-TV', 'talk-show': 'Talk-Show', 'game-show': 'Game-Show',
    'superhero': 'Action', 'musical': 'Musical', 'music': 'Music', 'news': 'News', 'short': 'Short',
};
const traktGenre = (slug: string) => TRAKT_GENRES[slug] ?? slug.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('-');

const loadTrakt = async (clientId: string, list: string, type: string): Promise<SourceItem[]> => {
    const kind = kindOf(type);
    const what = kind === 'series' ? 'shows' : 'movies';
    const path = list === 'watched' ? 'watched/weekly' : list;
    if (list === 'boxoffice' && kind !== 'movie') return [];
    const body = await getJson(`https://api.trakt.tv/${what}/${path}?extended=full&limit=60`, {
        'Content-Type': 'application/json',
        'trakt-api-version': '2',
        'trakt-api-key': clientId,
    });
    return (Array.isArray(body) ? body : [])
        .map((entry: any): SourceItem | null => {
            const title = entry?.movie ?? entry?.show ?? entry;
            const imdb = title?.ids?.imdb;
            if (typeof imdb !== 'string' || !/^tt\d+$/.test(imdb)) return null;
            return {
                id: imdb,
                type: kind,
                name: typeof title.title === 'string' ? title.title : null,
                poster: null, // filled in from Cinemeta
                year: title.year ? String(title.year) : null,
                rating: typeof title.rating === 'number' && title.rating > 0 ? title.rating.toFixed(1) : null,
                genres: Array.isArray(title.genres) ? title.genres.filter((g: unknown) => typeof g === 'string').map(traktGenre) : [],
            };
        })
        .filter((item: SourceItem | null): item is SourceItem => item !== null);
};

// ---------------------------------------------------------------- TVMaze

const loadTvmaze = async (list: string, type: string): Promise<SourceItem[]> => {
    if (kindOf(type) !== 'series') return [];
    const body = await getJson(list === 'web' ? 'https://api.tvmaze.com/schedule/web' : 'https://api.tvmaze.com/schedule?country=US');
    return (Array.isArray(body) ? body : [])
        .map((entry: any): SourceItem | null => {
            const show = entry?.show ?? entry?._embedded?.show;
            const imdb = show?.externals?.imdb;
            if (typeof imdb !== 'string' || !/^tt\d+$/.test(imdb)) return null;
            return {
                id: imdb,
                type: 'series',
                name: typeof show.name === 'string' ? show.name : null,
                poster: show.image?.original || show.image?.medium || null,
                year: yearOf(show.premiered),
                rating: typeof show.rating?.average === 'number' ? show.rating.average.toFixed(1) : null,
                genres: Array.isArray(show.genres) ? show.genres : [],
            };
        })
        .filter((item: SourceItem | null): item is SourceItem => item !== null);
};

// ---------------------------------------------------------------- loading a list

const dedupe = (items: SourceItem[]) => {
    const seen = new Set<string>();
    return items.filter((item) => !seen.has(item.id) && Boolean(seen.add(item.id)));
};

const loadOne = (settings: SourceSettings, source: string, list: string, type: string): Promise<SourceItem[]> => {
    if (source === 'tmdb' && settings.tmdb.trim()) return loadTmdb(settings.tmdb.trim(), list, type);
    if (source === 'trakt' && settings.trakt.trim()) return loadTrakt(settings.trakt.trim(), list, type);
    if (source === 'tvmaze' && settings.tvmaze) return loadTvmaze(list, type);
    return Promise.reject(new Error(`${source} is not added - add it in Settings > Title sources`));
};

// id: "tmdb:trending", "trakt:popular", "tvmaze:today" or "all"
export const loadSourceList = async (id: string, type: string): Promise<{ items: SourceItem[], source: string }> => {
    const settings = getSources();
    if (id === 'all') {
        // trending + popular from every added source, mixed in turns, no duplicates
        const picks: [string, string][] = [];
        if (settings.tmdb.trim()) picks.push(['tmdb', 'trending'], ['tmdb', 'popular']);
        if (settings.trakt.trim()) picks.push(['trakt', 'trending'], ['trakt', 'popular']);
        if (settings.tvmaze && kindOf(type) === 'series') picks.push(['tvmaze', 'today'], ['tvmaze', 'web']);
        const lists = await Promise.all(picks.map(([source, list]) => loadOne(settings, source, list, type).catch(() => [] as SourceItem[])));
        const mixed: SourceItem[] = [];
        for (let index = 0; lists.some((list) => index < list.length); index++) {
            lists.forEach((list) => {
                if (index < list.length) mixed.push(list[index]);
            });
        }
        const items = dedupe(mixed);
        if (items.length === 0) throw new Error('none of your title sources answered');
        return { items, source: 'your title sources' };
    }
    const [source, list] = id.split(':');
    const items = dedupe(await loadOne(settings, source, list, type));
    return { items, source: source === 'tmdb' ? 'TMDB' : source === 'trakt' ? 'Trakt' : 'TVMaze' };
};

// a quick check when a key is saved: true, or the reason it failed
export const testSource = async (source: 'tmdb' | 'trakt', key: string): Promise<true | string> => {
    try {
        if (source === 'tmdb') await tmdbFetch(key, '/configuration');
        else await getJson('https://api.trakt.tv/movies/trending?limit=1', { 'Content-Type': 'application/json', 'trakt-api-version': '2', 'trakt-api-key': key });
        return true;
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
};
