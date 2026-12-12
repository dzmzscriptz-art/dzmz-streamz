// Finds a poster when a title has none, or its poster will not load. Free sources, no keys:
//   1. Stremio's poster service (by IMDb id)
//   2. TVmaze (shows, by IMDb id - an exact match)
//   3. Wikipedia: the poster on the title's own page, found through Wikidata's IMDb id
//   4. AniList (anime add-ons: anilist:, mal: and kitsu: ids)
// plus, when you added them in Settings, your own TMDB key (tried right after Stremio's)
// and OMDb key (tried last).
// Results are saved on this PC (found: 30 days, not found: 3 days) so each title is looked up once.

import { getOmdbKey, getTmdbKey, tmdbRequest } from './posterKeys';

type Saved = { url: string | null, at: number };
const SAVE_KEY = 'dzmz-poster-fallback';
const FOUND_MS = 30 * 86400000;
const MISSING_MS = 3 * 86400000;

let saved: Record<string, Saved> | null = null;
const load = () => {
    if (saved) return saved;
    try {
        saved = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {};
    } catch {
        saved = {};
    }
    return saved!;
};
let saveTimer: number | null = null;
const remember = (key: string, url: string | null) => {
    load()[key] = { url, at: Date.now() };
    if (saveTimer !== null) return;
    saveTimer = window.setTimeout(() => {
        saveTimer = null;
        try {
            const all = load();
            const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at).slice(0, 3000);
            const kept: Record<string, Saved> = {};
            keys.forEach((k) => {
                kept[k] = all[k];
            });
            saved = kept;
            localStorage.setItem(SAVE_KEY, JSON.stringify(kept));
        } catch {
            // storage full: just don't keep it
        }
    }, 1500);
};

// a few lookups at a time, so a page full of missing posters doesn't flood anyone
const MAX_RUNNING = 3;
let running = 0;
const waiting: (() => void)[] = [];
const slot = async () => {
    if (running >= MAX_RUNNING) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
};
const release = () => {
    running--;
    const next = waiting.shift();
    if (next) next();
};

const getJson = async (url: string, init?: RequestInit) => {
    const response = await fetch(url, init);
    if (!response.ok) return null;
    return response.json();
};

// checks that an image really loads before using it
const loads = (url: string) => new Promise<boolean>((resolve) => {
    const image = new window.Image();
    const timer = window.setTimeout(() => resolve(false), 8000);
    image.onload = () => {
        window.clearTimeout(timer);
        resolve(image.naturalWidth > 1);
    };
    image.onerror = () => {
        window.clearTimeout(timer);
        resolve(false);
    };
    image.src = url;
});

const fromMetahub = async (imdb: string) => {
    const url = `https://images.metahub.space/poster/medium/${imdb}/img`;
    return (await loads(url)) ? url : null;
};

const fromTmdb = async (imdb: string, type: string) => {
    const response = await tmdbRequest(`/find/${encodeURIComponent(imdb)}?external_source=imdb_id`);
    if (!response.ok) return null;
    const json = await response.json();
    const results = type === 'series' ? [...(json?.tv_results ?? []), ...(json?.movie_results ?? [])] : [...(json?.movie_results ?? []), ...(json?.tv_results ?? [])];
    const path = results.find((item: any) => typeof item?.poster_path === 'string')?.poster_path;
    return path ? `https://image.tmdb.org/t/p/w500${path}` : null;
};

const fromOmdb = async (imdb: string) => {
    const json = await getJson(`https://www.omdbapi.com/?i=${encodeURIComponent(imdb)}&apikey=${encodeURIComponent(getOmdbKey())}`);
    const url = json?.Poster;
    return typeof url === 'string' && /^https:\/\//.test(url) ? url : null;
};

// a key was just added: titles that found nothing before get another look
export const forgetMissingPosters = () => {
    const all = load();
    Object.keys(all).forEach((key) => {
        if (!all[key].url) delete all[key];
    });
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(all));
    } catch {
        // ignore
    }
};

const fromTvmaze = async (imdb: string) => {
    const show = await getJson(`https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdb)}`);
    const url = show?.image?.original || show?.image?.medium;
    return typeof url === 'string' && /^https:\/\//.test(url) ? url : null;
};

const fromWikipedia = async (imdb: string) => {
    const found = await getJson(`https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(`haswbstatement:P345=${imdb}`)}&srlimit=1&format=json&origin=*`);
    const qid = found?.query?.search?.[0]?.title;
    if (typeof qid !== 'string' || !/^Q\d+$/.test(qid)) return null;
    const entity = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=sitelinks&sitefilter=enwiki&format=json&origin=*`);
    const title = entity?.entities?.[qid]?.sitelinks?.enwiki?.title;
    if (typeof title !== 'string') return null;
    return pageImage(title);
};

// the main picture of a Wikipedia page (for films and shows, that's the poster)
export const pageImage = async (title: string) => {
    const pages = await getJson(`https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=500&pilicense=any&redirects=1&titles=${encodeURIComponent(title)}&format=json&formatversion=2&origin=*`);
    const url = pages?.query?.pages?.[0]?.thumbnail?.source;
    return typeof url === 'string' && /^https:\/\/upload\.wikimedia\.org\//.test(url) ? url : null;
};

const normalize = (text: string) => text.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
const anilist = async (variables: Record<string, unknown>, filter: string) => {
    const query = `query ($id: Int, $search: String) { Page(perPage: 5) { media(${filter}, type: ANIME) { title { romaji english } coverImage { extraLarge large } } } }`;
    const json = await getJson('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ query, variables }),
    });
    return Array.isArray(json?.data?.Page?.media) ? json.data.Page.media : [];
};
const fromAnilist = async (id: string, name: string | null) => {
    const [prefix, value] = id.split(':');
    let media: any[] = [];
    if (prefix === 'anilist' && /^\d+$/.test(value)) media = await anilist({ id: Number(value) }, 'id: $id');
    else if (prefix === 'mal' && /^\d+$/.test(value)) media = await anilist({ id: Number(value) }, 'idMal: $id');
    else if (name) {
        // by name only when the title matches exactly
        const target = normalize(name);
        media = (await anilist({ search: name }, 'search: $search'))
            .filter((item: any) => [item?.title?.english, item?.title?.romaji].some((title) => typeof title === 'string' && normalize(title) === target));
    }
    const url = media[0]?.coverImage?.extraLarge || media[0]?.coverImage?.large;
    return typeof url === 'string' && /^https:\/\//.test(url) ? url : null;
};

const inFlight = new Map<string, Promise<string | null>>();

// "failed" is the poster address that would not load (so it isn't tried again)
export const findPoster = (id: string, type: string, name: string | null, failed?: string | null): Promise<string | null> => {
    if (typeof id !== 'string' || id.length === 0) return Promise.resolve(null);
    const key = `${type}:${id}`;
    const known = load()[key];
    if (known && Date.now() - known.at < (known.url ? FOUND_MS : MISSING_MS) && known.url !== failed) return Promise.resolve(known.url);
    const pending = inFlight.get(key);
    if (pending) return pending;
    const job = (async () => {
        await slot();
        try {
            const imdb = /^tt\d+$/.test(id.split(':')[0]) ? id.split(':')[0] : null;
            const anime = /^(anilist|mal|kitsu):/.test(id);
            const attempts: (() => Promise<string | null>)[] = [];
            if (imdb) {
                attempts.push(() => fromMetahub(imdb));
                if (getTmdbKey()) attempts.push(() => fromTmdb(imdb, type));
                if (type === 'series') attempts.push(() => fromTvmaze(imdb));
                attempts.push(() => fromWikipedia(imdb));
                if (getOmdbKey()) attempts.push(() => fromOmdb(imdb));
            }
            if (anime) attempts.push(() => fromAnilist(id, name));
            for (const attempt of attempts) {
                try {
                    const url = await attempt();
                    if (url && url !== failed) {
                        remember(key, url);
                        return url;
                    }
                } catch {
                    // that source is down or blocked: try the next one
                }
            }
            remember(key, null);
            return null;
        } finally {
            release();
            inFlight.delete(key);
        }
    })();
    inFlight.set(key, job);
    return job;
};
