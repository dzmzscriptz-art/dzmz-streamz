import { createLocalStore } from './localStore';

// Extra places to find movies and shows: TMDB (free API key), Trakt (free client ID) and
// TVMaze (no key). Added and removed in Settings > Title sources; each one adds lists to
// Discover > List. Every title is matched by its IMDb id (that is what Stremio and the
// stream add-ons use), so the same title from two places only shows once.

// one thing you pasted: a key from a site the app knows (TMDB, Trakt) or any API link
export type Source = {
    id: string,
    kind: 'tmdb' | 'trakt' | 'link' | 'data',
    value: string,
    name: string,
    // big pasted data / files are kept on this PC by the app server: value is "server:<id>"
    size?: number,
};

const store = createLocalStore<Source[]>('dzmz-title-sources-v2', []);
// keys saved by the first version of this screen
(() => {
    try {
        if (localStorage.getItem('dzmz-title-sources-v2') !== null) return;
        const old = JSON.parse(localStorage.getItem('dzmz-title-sources') ?? 'null');
        if (!old || typeof old !== 'object') return;
        const moved: Source[] = [];
        if (typeof old.tmdb === 'string' && old.tmdb.trim()) moved.push({ id: 'tmdb-1', kind: 'tmdb', value: old.tmdb.trim(), name: 'TMDB' });
        if (typeof old.trakt === 'string' && old.trakt.trim()) moved.push({ id: 'trakt-1', kind: 'trakt', value: old.trakt.trim(), name: 'Trakt' });
        if (old.tvmaze === true) moved.push({ id: 'link-tvmaze', kind: 'link', value: 'https://api.tvmaze.com/schedule?country=US', name: 'TVMaze: airing today' });
        if (moved.length > 0) localStorage.setItem('dzmz-title-sources-v2', JSON.stringify(moved));
    } catch {
        // nothing to move
    }
})();
export const getSources = store.get;
export const useSources = store.use;
export const removeSource = (id: string) => {
    const source = store.get().find((entry) => entry.id === id);
    if (source && source.value.startsWith('server:')) {
        fetch(`${window.location.origin}/dzmz/sources/delete?id=${encodeURIComponent(source.value.slice(7))}`, { method: 'POST', headers: { 'x-dzmz': '1' } }).catch(() => undefined);
        serverText.delete(source.value);
    }
    store.set((current) => current.filter((entry) => entry.id !== id));
};

export type SourceItem = {
    id: string,
    type: string,
    name: string | null,
    poster: string | null,
    year: string | null,
    rating: string | null,
    genres: string[],
    // items without an IMDb id (videos, clips, ...): what opens when clicked
    link?: string,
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

const kindOf = (type: string) => (type === 'series' ? 'series' : 'movie');

// the lists to offer in Discover for this kind of title
export const sourceListOptions = (sources: Source[], type: string): { value: string, label: string }[] => {
    const kind = kindOf(type);
    const options: { value: string, label: string }[] = [];
    sources.forEach((source) => {
        if (source.kind === 'link' || source.kind === 'data') {
            options.push({ value: `src:${source.id}:link`, label: source.name });
            return;
        }
        (source.kind === 'tmdb' ? TMDB_LISTS : TRAKT_LISTS)
            .filter((list) => list.types.includes(kind))
            .forEach((list) => options.push({ value: `src:${source.id}:${list.id}`, label: `${source.name}: ${list.label}` }));
    });
    if (sources.length > 1) options.unshift({ value: 'src:all', label: 'All my sources (no duplicates)' });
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

// one TMDB id -> IMDb id; retried when TMDB says "slow down" (429). null = could not ask.
const lookupImdb = async (key: string, tv: boolean, id: number): Promise<string> => {
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const ids = await tmdbFetch(key, `/${tv ? 'tv' : 'movie'}/${id}/external_ids`);
            return ids && typeof ids.imdb_id === 'string' ? ids.imdb_id : '';
        } catch (error) {
            if (attempt === 2 || !(error instanceof Error && /429/.test(error.message))) throw error;
            await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
        }
    }
    return '';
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
    let lookupError = '';
    await runLimited(results.map((entry: any) => async () => {
        const mapKey = `${tv ? 'tv' : 'movie'}:${entry.id}`;
        if (map[mapKey]) return;
        const imdb = await lookupImdb(key, tv, entry.id).catch((error) => {
            lookupError = error instanceof Error ? error.message : String(error);
            return null;
        });
        if (imdb !== null) map[mapKey] = imdb; // a real answer ('' = TMDB has no IMDb id for it)
    }), 4);
    saveImdbMap();
    if (results.length > 0 && !results.some((entry: any) => map[`${tv ? 'tv' : 'movie'}:${entry.id}`])) {
        throw new Error(`TMDB sent ${results.length} titles but their IMDb ids could not be looked up${lookupError ? ` (${lookupError})` : ''}`);
    }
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

// ---------------------------------------------------------------- any API link

// any XML -> the same kind of objects JSON gives (attributes and child tags become fields;
// "video:title" becomes "title"), so the same finder reads it
const xmlElementToObject = (element: Element): any => {
    const children = Array.from(element.children);
    const text = element.textContent?.trim() ?? '';
    if (children.length === 0 && element.attributes.length === 0) return text;
    const result: any = {};
    Array.from(element.attributes).forEach((attr) => {
        result[attr.localName || attr.name] = attr.value;
    });
    children.forEach((child) => {
        const key = (child.localName || child.nodeName).replace(/^.*:/, '');
        const value = xmlElementToObject(child);
        if (result[key] === undefined) result[key] = value;
        else if (Array.isArray(result[key])) result[key].push(value);
        else result[key] = [result[key], value];
    });
    if (children.length === 0 && text) result.text = text;
    return result;
};

// website XML often has bare "&" or HTML-only characters (&nbsp; ...) a strict reader refuses
const HTML_ENTITIES: Record<string, string> = { nbsp: '160', copy: '169', reg: '174', trade: '8482', hellip: '8230', mdash: '8212', ndash: '8211', lsquo: '8216', rsquo: '8217', ldquo: '8220', rdquo: '8221', eacute: '233', egrave: '232', aacute: '225', agrave: '224', ouml: '246', uuml: '252', auml: '228', ccedil: '231', ntilde: '241', bull: '8226', middot: '183', laquo: '171', raquo: '187', times: '215' };
const parseXml = (text: string): Document => {
    const parser = new DOMParser();
    const strict = parser.parseFromString(text, 'application/xml');
    if (!strict.querySelector('parsererror')) return strict;
    const cleaned = text
        .replace(/&([a-z]+);/gi, (whole, name) => (HTML_ENTITIES[name.toLowerCase()] ? `&#${HTML_ENTITIES[name.toLowerCase()]};` : /^(amp|lt|gt|quot|apos)$/i.test(name) ? whole : `&amp;${name};`))
        .replace(/&(?!(#\d+|#x[0-9a-f]+|[a-z]+);)/gi, '&amp;');
    const fixed = parser.parseFromString(cleaned, 'application/xml');
    if (!fixed.querySelector('parsererror')) return fixed;
    // last try: the lenient web-page reader
    return parser.parseFromString(text, 'text/html');
};

// RSS / Atom feeds: their entries turned into plain objects (title, link, picture, date);
// any other XML: the whole document as objects
const xmlToItems = (text: string) => {
    const doc = parseXml(text);
    const entries = Array.from(doc.querySelectorAll('item, entry'));
    if (entries.length === 0) {
        const root = doc.documentElement;
        if (!root) throw new Error('could not read this XML');
        return { [(root.localName || 'root').replace(/^.*:/, '')]: xmlElementToObject(root) };
    }
    const textOf = (element: Element, selector: string) => element.getElementsByTagName(selector)[0]?.textContent?.trim() || undefined;
    const attrOf = (element: Element, tag: string, attr: string) => (element.getElementsByTagName(tag)[0]?.getAttribute(attr) || undefined);
    return entries.map((entry) => {
        const imdb = (entry.textContent || '').match(/tt\d{7,9}/)?.[0];
        const enclosure = entry.getElementsByTagName('enclosure')[0];
        const enclosureUrl = enclosure?.getAttribute('url') || undefined;
        const enclosureType = enclosure?.getAttribute('type') || '';
        const description = textOf(entry, 'description') || textOf(entry, 'summary') || textOf(entry, 'content') || '';
        const imageInText = description.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
        return {
            title: textOf(entry, 'title'),
            url: textOf(entry, 'link') || attrOf(entry, 'link', 'href') || (enclosureType.startsWith('video') ? enclosureUrl : undefined),
            thumbnail: attrOf(entry, 'media:thumbnail', 'url') || attrOf(entry, 'media:content', 'url') || attrOf(entry, 'itunes:image', 'href') || (enclosureType.startsWith('image') ? enclosureUrl : undefined) || imageInText,
            date: textOf(entry, 'pubDate') || textOf(entry, 'published') || textOf(entry, 'updated'),
            ...(imdb ? { imdb } : {}),
        };
    });
};
// pasted or file data: JSON, or an RSS/Atom/XML feed
const parseText = (text: string) => {
    const trimmed = text.trim().replace(/^\uFEFF/, '');
    if (trimmed.startsWith('<')) return xmlToItems(trimmed);
    try {
        return JSON.parse(trimmed);
    } catch {
        throw new Error('this is not valid JSON or a feed');
    }
};
const parseBody = async (response: Response) => {
    const text = await response.text();
    const trimmed = text.trim();
    if (trimmed.startsWith('<')) return xmlToItems(trimmed);
    try {
        return JSON.parse(trimmed);
    } catch {
        throw new Error('the link did not return JSON or a feed');
    }
};

// some sites block apps from reading them directly: then the app's own server fetches it
const fetchAnyJson = async (url: string) => {
    try {
        const response = await fetch(url);
        if (response.ok) return await parseBody(response);
        if (response.status === 401 || response.status === 403) throw new Error(`the site refused it (${response.status}) - check the key in the link`);
        throw new Error(`the site answered ${response.status}`);
    } catch (error) {
        if (error instanceof Error && /refused|answered|did not return/.test(error.message)) throw error;
        const response = await fetch(`${window.location.origin}/dzmz/proxy?url=${encodeURIComponent(url)}`, { headers: { 'x-dzmz': '1' } });
        if (!response.ok) throw new Error(`the site answered ${response.status}`);
        return parseBody(response);
    }
};

const IMAGE_BASE_TMDB = 'https://image.tmdb.org/t/p/w342';
const firstString = (...values: unknown[]) => values.find((value) => typeof value === 'string' && value.trim().length > 0) as string | undefined;
const typeFrom = (value: unknown, fallback: string) => {
    const text = typeof value === 'string' ? value.toLowerCase() : '';
    if (/series|show|tv|episode/.test(text)) return 'series';
    if (/movie|film|feature/.test(text)) return 'movie';
    return fallback;
};

// finds every movie/show in any JSON: an object with an IMDb id, plus whatever title, poster,
// year, rating and genres sit next to it (works for Stremio catalogs, TVMaze, OMDb, Trakt, ...)
const titlesInJson = (root: unknown, fallbackType: string): SourceItem[] => {
    const found: SourceItem[] = [];
    const walk = (node: any, depth: number) => {
        if (!node || typeof node !== 'object' || depth > 30) return;
        if (Array.isArray(node)) {
            node.forEach((child) => walk(child, depth + 1));
            return;
        }
        const imdb = [node.imdb_id, node.imdbID, node.imdbId, node.imdb, node.ids?.imdb, node.externals?.imdb, node.external_ids?.imdb_id, node.id]
            .find((value) => typeof value === 'string' && /^tt\d{5,10}$/.test(value));
        if (imdb) {
            const posterPath = firstString(node.poster_path);
            const imagesPoster = Array.isArray(node.images?.poster) ? node.images.poster[0] : undefined;
            const poster = firstString(node.poster, node.Poster, node.image?.original, node.image?.medium, typeof node.image === 'string' ? node.image : undefined, node.posterUrl, node.poster_url, node.cover, imagesPoster && (String(imagesPoster).startsWith('http') ? imagesPoster : `https://${imagesPoster}`))
                ?? (posterPath ? `${IMAGE_BASE_TMDB}${posterPath}` : undefined);
            const yearText = firstString(node.year != null ? String(node.year) : undefined, node.Year, node.releaseInfo, node.release_date, node.first_air_date, node.premiered, node.released);
            const ratingValue = node.imdbRating ?? node.rating?.average ?? node.vote_average ?? (typeof node.rating === 'number' ? node.rating : undefined);
            const genreSource = node.genres ?? node.genre ?? node.Genre;
            found.push({
                id: imdb,
                type: typeFrom(node.type ?? node.Type ?? node.media_type ?? node.titleType, fallbackType),
                name: firstString(node.name, node.title, node.Title, node.original_title, node.original_name) ?? null,
                poster: poster && poster !== 'N/A' ? poster : null,
                year: yearText && /\d{4}/.test(yearText) ? (yearText.match(/\d{4}/) as RegExpMatchArray)[0] : null,
                rating: ratingValue != null && !Number.isNaN(Number(ratingValue)) && Number(ratingValue) > 0 ? Number(ratingValue).toFixed(1) : null,
                genres: (typeof genreSource === 'string' ? genreSource.split(',') : Array.isArray(genreSource) ? genreSource : [])
                    .map((genre: unknown) => (typeof genre === 'string' ? genre : (genre as any)?.name))
                    .filter((genre: unknown): genre is string => typeof genre === 'string')
                    .map((genre: string) => genre.trim()),
            });
        }
        Object.values(node).forEach((child) => walk(child, depth + 1));
    };
    walk(root, 0);
    return found;
};

// everything else in the JSON that looks like a video/item: a title plus a picture or a link
// (no IMDb id, so Stremio cannot find streams for it - clicking opens its own link)
const pick = (node: any, keys: string[]) => {
    for (const key of keys) {
        const value = key.split('.').reduce((obj, part) => (obj == null ? undefined : (/^\d+$/.test(part) ? obj[Number(part)] : obj[part])), node);
        if (typeof value === 'string' && value.trim()) return value.trim();
        if (value && typeof value === 'object' && typeof value.src === 'string') return value.src;
        if (value && typeof value === 'object' && typeof value.url === 'string') return value.url;
    }
    return undefined;
};
const OTHER_TITLE = ['title', 'name', 'Title', 'headline', 'caption'];
const OTHER_IMAGE = ['thumb', 'thumbnail', 'thumbnail_loc', 'thumbnail_url', 'thumbnailUrl', 'image.url', 'img', 'default_thumb', 'image', 'image_url', 'imageUrl', 'poster', 'cover', 'picture', 'preview', 'screenshot', 'thumbs.0', 'thumbnails.0', 'images.0'];
const OTHER_LINK = ['video', 'video_url', 'videoUrl', 'content_loc', 'player_loc', 'url', 'link', 'loc', 'webpage_url', 'video_url', 'videoUrl', 'embed', 'embed_url', 'embedUrl', 'file', 'stream', 'hls', 'm3u8', 'mp4', 'src', 'href', 'permalink'];
// a direct video file anywhere in the item (also inside "sources", "files", "formats", ...)
const VIDEO_FILE = /\.(mp4|webm|m4v|mov|mkv|m3u8|mpd)(\?|#|$)/i;
const findVideoFile = (node: any, depth = 0): string | undefined => {
    if (!node || typeof node !== 'object' || depth > 3) return undefined;
    for (const value of Object.values(node)) {
        if (typeof value === 'string' && VIDEO_FILE.test(value) && !/^data:/i.test(value)) return value;
    }
    for (const value of Object.values(node)) {
        if (value && typeof value === 'object') {
            const found = findVideoFile(value, depth + 1);
            if (found) return found;
        }
    }
    return undefined;
};
const isHttp = (value: string | undefined) => typeof value === 'string' && /^(https?:)?\/\//i.test(value);
const absolute = (value: string, base: string) => {
    try {
        return new URL(value, base).toString();
    } catch {
        return value;
    }
};
const hashOf = (text: string) => {
    let hash = 0;
    for (let index = 0; index < text.length; index++) hash = (Math.imul(31, hash) + text.charCodeAt(index)) | 0;
    return (hash >>> 0).toString(36);
};
// Internet Archive (archive.org/metadata/...): files are listed by name only. Each video once,
// in the format a browser plays (mp4 > webm > ogv), with archive.org's own thumbnail.
const archiveItems = (body: any): SourceItem[] | null => {
    const identifier = body?.metadata?.identifier;
    if (typeof identifier !== 'string' || !Array.isArray(body?.files)) return null;
    const base = `https://archive.org/download/${encodeURIComponent(identifier)}/`;
    const fileUrl = (name: string) => base + name.split('/').map(encodeURIComponent).join('/');
    const playable = (file: any) => /\.(mp4|m4v|webm|ogv)$/i.test(file?.name ?? '');
    const rank = (name: string) => (/\.(mp4|m4v)$/i.test(name) ? 0 : /\.webm$/i.test(name) ? 1 : 2);
    const files: any[] = body.files.filter((file: any) => file && typeof file.name === 'string');
    const best = new Map<string, any>();
    files.filter(playable).forEach((file) => {
        const key = typeof file.original === 'string' ? file.original : file.name;
        const seen = best.get(key);
        if (!seen || rank(file.name) < rank(seen.name)) best.set(key, file);
    });
    const year = typeof body.metadata.date === 'string' ? (body.metadata.date.match(/\d{4}/)?.[0] ?? null) : (typeof body.metadata.publicdate === 'string' ? body.metadata.publicdate.slice(0, 4) : null);
    const tile = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;
    return Array.from(best.entries()).map(([key, file]) => {
        const thumb = files.find((other) => other.format === 'Thumbnail' && other.original === key);
        return {
            id: `dzsrc:${hashOf(fileUrl(file.name))}`,
            type: 'other',
            name: typeof file.title === 'string' && file.title.trim() ? file.title.trim() : file.name.replace(/\.[^.]+$/, ''),
            poster: thumb ? fileUrl(thumb.name) : tile,
            year,
            rating: null,
            genres: [],
            link: fileUrl(file.name),
        };
    });
};

const othersInJson = (root: unknown, base: string): SourceItem[] => {
    const archive = archiveItems(root);
    if (archive !== null) return archive;
    const found: SourceItem[] = [];
    const walk = (node: any, depth: number) => {
        if (!node || typeof node !== 'object' || depth > 30) return;
        if (Array.isArray(node)) {
            node.forEach((child) => walk(child, depth + 1));
            return;
        }
        const hasImdb = [node.imdb_id, node.imdbID, node.imdb, node.ids?.imdb, node.externals?.imdb, node.id].some((value) => typeof value === 'string' && /^tt\d{5,10}$/.test(value));
        const title = pick(node, OTHER_TITLE);
        const image = pick(node, OTHER_IMAGE);
        // the video file itself if there is one, otherwise the page
        const link = findVideoFile(node) ?? pick(node, OTHER_LINK);
        const linkOk = isHttp(link) || (typeof link === 'string' && link.startsWith('/'));
        if (!hasImdb && title && title.length < 200 && (isHttp(image) || linkOk)) {
            const linkUrl = linkOk ? absolute(link as string, base) : undefined;
            const imageUrl = isHttp(image) ? absolute(image as string, base) : null;
            found.push({
                id: `dzsrc:${hashOf(`${linkUrl ?? ''}|${imageUrl ?? ''}|${title}`)}`,
                type: 'other',
                name: title,
                poster: imageUrl,
                year: (() => {
                    const date = firstString(node.year != null ? String(node.year) : undefined, node.date, node.published, node.publish_date, node.upload_date, node.created_at, node.added);
                    const match = date ? date.match(/(19|20)\d{2}/) : null;
                    return match ? match[0] : null;
                })(),
                rating: null,
                genres: (Array.isArray(node.tags) ? node.tags : Array.isArray(node.categories) ? node.categories : [])
                    .map((tag: any) => (typeof tag === 'string' ? tag : tag?.name ?? tag?.tag))
                    .filter((tag: unknown): tag is string => typeof tag === 'string')
                    .slice(0, 8),
                link: linkUrl ?? imageUrl ?? undefined,
            });
            return; // its children belong to this item
        }
        Object.values(node).forEach((child) => walk(child, depth + 1));
    };
    walk(root, 0);
    return found;
};

// TMDB links (e.g. a /discover/movie?api_key=... link) list TMDB ids: look up their IMDb ids
const tmdbKeyFromLink = (url: URL, value: string) => url.searchParams.get('api_key') ?? (value.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/)?.[0] ?? null);

// the videos/items without IMDb ids found in each link the last time it was read
const othersByLink = new Map<string, SourceItem[]>();

const loadLink = async (value: string, type: string): Promise<SourceItem[]> => {
    let url = new URL(value);
    // an archive.org page (archive.org/details/<id>): read its file list instead
    const archivePage = /(^|\.)archive\.org$/i.test(url.hostname) ? url.pathname.match(/^\/(details|download)\/([^/]+)/) : null;
    if (archivePage) url = new URL(`https://archive.org/metadata/${archivePage[2]}`);
    const body = await fetchAnyJson(url.toString());
    othersByLink.set(value, othersInJson(body, url.toString()));
    const direct = titlesInJson(body, kindOf(type));
    if (direct.length > 0 || !/themoviedb\.org$/.test(url.hostname)) return direct;
    const key = tmdbKeyFromLink(url, value);
    const results: any[] = Array.isArray(body?.results) ? body.results : [];
    if (!key || results.length === 0) return [];
    const map = readImdbMap();
    await runLimited(results.map((entry) => async () => {
        const tv = entry.media_type === 'tv' || (!entry.title && entry.name);
        const mapKey = `${tv ? 'tv' : 'movie'}:${entry.id}`;
        if (map[mapKey]) return;
        const imdb = await lookupImdb(key, tv, entry.id).catch(() => null);
        if (imdb !== null) map[mapKey] = imdb;
    }), 4);
    saveImdbMap();
    return results
        .map((entry): SourceItem | null => {
            const tv = entry.media_type === 'tv' || (!entry.title && entry.name);
            const imdb = map[`${tv ? 'tv' : 'movie'}:${entry.id}`];
            if (!imdb) return null;
            return {
                id: imdb,
                type: tv ? 'series' : 'movie',
                name: entry.title || entry.name || null,
                poster: entry.poster_path ? `${IMAGE_BASE_TMDB}${entry.poster_path}` : null,
                year: yearOf(entry.release_date || entry.first_air_date),
                rating: typeof entry.vote_average === 'number' && entry.vote_average > 0 ? entry.vote_average.toFixed(1) : null,
                genres: Array.from(new Set((Array.isArray(entry.genre_ids) ? entry.genre_ids : []).flatMap((id: number) => TMDB_GENRES[id] ?? []))),
            };
        })
        .filter((item): item is SourceItem => item !== null);
};

// ---------------------------------------------------------------- loading a list

// one entry per title; a copy that has the poster/year/rating/genres the first one lacks fills them in
const dedupe = (items: SourceItem[]) => {
    const byId = new Map<string, SourceItem>();
    items.forEach((item) => {
        const first = byId.get(item.id);
        if (!first) {
            byId.set(item.id, { ...item });
            return;
        }
        if (!first.poster && item.poster) first.poster = item.poster;
        if (!first.name && item.name) first.name = item.name;
        if (!first.year && item.year) first.year = item.year;
        if (!first.rating && item.rating) first.rating = item.rating;
        if (first.genres.length === 0 && item.genres.length > 0) first.genres = item.genres;
    });
    return Array.from(byId.values()); // not [...]: the app builds to old JavaScript, where that comes out empty
};

// still no poster: ask TMDB by IMDb id (when a TMDB key is added), remembered on this device;
// anything left gets Stremio's own poster for that IMDb id (what the rest of the app shows)
const POSTER_CACHE_KEY = 'dzmz-tmdb-posters';
const stremioPoster = (items: SourceItem[]) => {
    items.forEach((item) => {
        if (!item.poster && /^tt\d+$/.test(item.id)) item.poster = `https://images.metahub.space/poster/medium/${item.id}/img`;
    });
    return items;
};
const fillPostersFromTmdb = async (items: SourceItem[]) => {
    const tmdb = getSources().find((source) => source.kind === 'tmdb');
    const missing = items.filter((item) => !item.poster && /^tt\d+$/.test(item.id)).slice(0, 60);
    if (!tmdb || missing.length === 0) return stremioPoster(items);
    let cache: Record<string, string> = {};
    try {
        cache = JSON.parse(localStorage.getItem(POSTER_CACHE_KEY) ?? '{}') || {};
    } catch {
        cache = {};
    }
    await runLimited(missing.map((item) => async () => {
        if (cache[item.id] === undefined) {
            const found = await tmdbFetch(tmdb.value, `/find/${item.id}?external_source=imdb_id`).catch(() => null);
            const hit = found && [...(found.movie_results ?? []), ...(found.tv_results ?? [])].find((entry: any) => entry && entry.poster_path);
            cache[item.id] = hit ? `${IMAGE_BASE_TMDB}${hit.poster_path}` : '';
        }
        if (cache[item.id]) item.poster = cache[item.id];
    }), 8);
    try {
        const keys = Object.keys(cache);
        if (keys.length > 5000) keys.slice(0, keys.length - 5000).forEach((key) => delete cache[key]);
        localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify(cache));
    } catch {
        // only a speed-up
    }
    return stremioPoster(items);
};

// pasted text / a file: read straight from what was saved (big ones from the app server)
const serverText = new Map<string, string>();
const dataText = async (source: Source) => {
    if (!source.value.startsWith('server:')) return source.value;
    const cached = serverText.get(source.value);
    if (cached !== undefined) return cached;
    const response = await fetch(`${window.location.origin}/dzmz/sources/file?id=${encodeURIComponent(source.value.slice(7))}`);
    if (!response.ok) throw new Error(response.status === 404 ? 'the saved file is gone - remove it and add it again' : 'the app server did not answer');
    const text = await response.text();
    serverText.set(source.value, text);
    return text;
};
const readData = async (source: Source) => {
    const body = parseText(await dataText(source));
    othersByLink.set(source.value, othersInJson(body, 'https://localhost/'));
    return titlesInJson(body, 'movie');
};

const loadOne = (source: Source, list: string, type: string): Promise<SourceItem[]> => {
    if (source.kind === 'tmdb') return loadTmdb(source.value, list, type);
    if (source.kind === 'data') {
        return readData(source).then((items) => {
            const kind = kindOf(type);
            const matching = items.filter((item) => item.type === kind);
            return matching.length > 0 ? matching : items.map((item) => ({ ...item, type: kind }));
        });
    }
    if (source.kind === 'trakt') return loadTrakt(source.value, list, type);
    // a link: keep the movies on the Movies page and the shows on the Series page
    return loadLink(source.value, type).then((items) => {
        const kind = kindOf(type);
        const matching = items.filter((item) => item.type === kind);
        return matching.length > 0 ? matching : items.map((item) => ({ ...item, type: kind }));
    });
};

// id: "<source id>:<list>" or "all"
export const loadSourceList = async (id: string, type: string): Promise<{ items: SourceItem[], source: string }> => {
    const sources = getSources();
    if (id === 'everything') {
        // "My sources": every movie, show and video from all your sources together
        const problems: string[] = [];
        const why = (source: Source) => (error: unknown) => {
            problems.push(`${source.name}: ${error instanceof Error ? error.message : String(error)}`);
            return [] as SourceItem[];
        };
        const lists = await Promise.all(sources.map(async (source) => {
            if (source.kind === 'link' || source.kind === 'data') {
                const titles = await (source.kind === 'data' ? readData(source) : loadLink(source.value, type)).catch(why(source));
                const all = [...titles, ...(othersByLink.get(source.value) ?? [])];
                if (all.length === 0 && !problems.some((problem) => problem.startsWith(`${source.name}:`))) problems.push(`${source.name}: no movies, shows or videos found in it`);
                return all;
            }
            const [movies, shows] = await Promise.all([
                loadOne(source, 'trending', 'movie').catch(why(source)),
                loadOne(source, 'trending', 'series').catch(why(source)),
            ]);
            if (movies.length + shows.length === 0 && !problems.some((problem) => problem.startsWith(`${source.name}:`))) {
                problems.push(`${source.name}: answered, but with no titles that have IMDb ids`);
            }
            return [...movies, ...shows];
        }));
        const mixed: SourceItem[] = [];
        for (let index = 0; lists.some((list) => index < list.length); index++) {
            lists.forEach((list) => {
                if (index < list.length) mixed.push(list[index]);
            });
        }
        const items = await fillPostersFromTmdb(dedupe(mixed));
        if (items.length === 0) {
            throw new Error(sources.length === 0 ? 'Add a source in Settings > Title sources first.' : `Nothing came back from your sources - ${problems.join(' | ') || 'no reason given'}`);
        }
        return { items, source: 'your sources' };
    }
    if (id === 'all') {
        // a couple of lists from every source, mixed in turns, no duplicates
        const picks: [Source, string][] = sources.flatMap((source): [Source, string][] => (source.kind === 'link' || source.kind === 'data' ? [[source, 'link']] : [[source, 'trending'], [source, 'popular']]));
        const lists = await Promise.all(picks.map(([source, list]) => loadOne(source, list, type).catch(() => [] as SourceItem[])));
        const mixed: SourceItem[] = [];
        for (let index = 0; lists.some((list) => index < list.length); index++) {
            lists.forEach((list) => {
                if (index < list.length) mixed.push(list[index]);
            });
        }
        const items = await fillPostersFromTmdb(dedupe(mixed));
        if (items.length === 0) throw new Error('none of your title sources answered');
        return { items, source: 'your title sources' };
    }
    const cut = id.lastIndexOf(':');
    const source = sources.find((entry) => entry.id === id.slice(0, cut));
    if (!source) throw new Error('this source was removed - pick another list');
    const items = await fillPostersFromTmdb(dedupe(await loadOne(source, id.slice(cut + 1), type)));
    if (items.length === 0) throw new Error(`${source.name} had no movies or shows for this page`);
    return { items, source: source.name };
};

// ---------------------------------------------------------------- adding something you pasted

const testTmdb = (key: string) => tmdbFetch(key, '/configuration').then(() => true, () => false);
const testTrakt = (key: string) => getJson('https://api.trakt.tv/movies/trending?limit=1', { 'Content-Type': 'application/json', 'trakt-api-version': '2', 'trakt-api-key': key }).then(() => true, () => false);

// works out what was pasted, checks it works, and adds it. Returns a message for the screen.
export const addSource = async (pasted: string, chosenName: string): Promise<{ ok: boolean, message: string }> => {
    const value = pasted.trim();
    if (!value) return { ok: false, message: 'Paste a key or a link first.' };
    const sources = getSources();
    if (sources.some((source) => source.value === value)) return { ok: false, message: 'That one is already added.' };
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const add = (source: Source, message: string) => {
        store.set((current) => [...current, source]);
        return { ok: true, message };
    };
    // pasted JSON / feed text, or the contents of a file
    if (/^[\[{<]/.test(value.replace(/^\uFEFF/, ''))) {
        try {
            const body = parseText(value);
            const items = dedupe(titlesInJson(body, 'movie'));
            const others = othersInJson(body, 'https://localhost/');
            if (items.length === 0 && others.length === 0) return { ok: false, message: 'Read it, but found no movies, shows or videos in it.' };
            const name = chosenName.trim() || 'My data';
            const found = [items.length > 0 ? `${items.length} movies/shows` : null, others.length > 0 ? `${others.length} videos/other items` : null].filter(Boolean).join(' and ');
            // over 1 MB: too big for the app's own storage - the app server keeps it as a file on this PC
            if (value.length > 1024 * 1024) {
                const response = await fetch(`${window.location.origin}/dzmz/sources/save?id=${id}`, { method: 'POST', headers: { 'x-dzmz': '1', 'content-type': 'text/plain; charset=utf-8' }, body: value }).catch(() => null);
                const answer = response ? await response.json().catch(() => null) : null;
                if (!response || !response.ok) return { ok: false, message: `Could not keep it: ${answer?.error ?? 'the app server did not answer'}.` };
                serverText.set(`server:${id}`, value);
                return add({ id, kind: 'data', value: `server:${id}`, name, size: value.length }, `Added "${name}" - ${found} found. See them in the Sources tab.`);
            }
            return add({ id, kind: 'data', value, name, size: value.length }, `Added "${name}" - ${found} found. See them in the Sources tab.`);
        } catch (error) {
            return { ok: false, message: `Could not read it: ${error instanceof Error ? error.message : String(error)}` };
        }
    }
    if (/^https?:\/\//i.test(value)) {
        let url: URL;
        try {
            url = new URL(value);
        } catch {
            return { ok: false, message: 'That link does not look right.' };
        }
        try {
            const items = dedupe(await loadLink(value, 'movie'));
            const others = othersByLink.get(value) ?? [];
            if (items.length === 0 && others.length === 0) return { ok: false, message: 'The link worked, but no movies, shows or videos were found in it.' };
            const name = chosenName.trim() || url.hostname.replace(/^(www|api)\./, '');
            const found = [items.length > 0 ? `${items.length} movies/shows` : null, others.length > 0 ? `${others.length} videos/other items` : null].filter(Boolean).join(' and ');
            return add({ id, kind: 'link', value, name }, `Added "${name}" - ${found} found. See them in the Sources tab.`);
        } catch (error) {
            return { ok: false, message: `Could not read the link: ${error instanceof Error ? error.message : String(error)}` };
        }
    }
    if (/\s/.test(value)) return { ok: false, message: 'Keys have no spaces - check what you pasted.' };
    if (await testTmdb(value)) return add({ id, kind: 'tmdb', value, name: chosenName.trim() || 'TMDB' }, 'Recognised as a TMDB key and added. See them in the Sources tab.');
    if (await testTrakt(value)) return add({ id, kind: 'trakt', value, name: chosenName.trim() || 'Trakt' }, 'Recognised as a Trakt key and added. See them in the Sources tab.');
    return { ok: false, message: 'This key was not recognised (TMDB and Trakt keys work on their own). For other sites, paste the full API link that returns movies or shows.' };
};

// ---------------------------------------------------------------- the Sources tab

// everything one source has: movies, shows and videos (TMDB/Trakt: trending + popular of both)
export const loadSourceItems = async (source: Source): Promise<SourceItem[]> => {
    if (source.kind === 'data') {
        const titles = await readData(source);
        return fillPostersFromTmdb(dedupe([...titles, ...(othersByLink.get(source.value) ?? [])]));
    }
    if (source.kind === 'link') {
        const titles = await loadLink(source.value, 'movie');
        return fillPostersFromTmdb(dedupe([...titles, ...(othersByLink.get(source.value) ?? [])]));
    }
    let lastError: unknown = null;
    const lists = await Promise.all(([['trending', 'movie'], ['popular', 'movie'], ['trending', 'series'], ['popular', 'series']] as const)
        .map(([list, type]) => loadOne(source, list, type).catch((error) => {
            lastError = error;
            return [] as SourceItem[];
        })));
    const all = dedupe(lists.flat());
    if (all.length === 0 && lastError) throw lastError;
    return fillPostersFromTmdb(all);
};
