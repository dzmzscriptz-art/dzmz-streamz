import { useCallback, useEffect, useRef, useState } from 'react';
import type { MetaPreview } from 'stremio/common/cinemeta';

// DZMZ fast browsing. Loads titles straight from Cinemeta (or IMDb's charts via
// the app's own server), many requests at once, and applies year + genre
// filters to the result:
//   any        - every title: per-year lists + genre lists, mixed by rank
//   popular    - Cinemeta "Popular"
//   new        - Cinemeta per-year lists (newest first)
//   featured   - Cinemeta "Featured"
//   imdb:<id>  - an IMDb chart (Top 250, Most Popular, Top 1000, ...)

export type FastList = 'any' | 'popular' | 'new' | 'featured' | `imdb:${string}`;

const CINEMETA = 'https://v3-cinemeta.strem.io';
const PAGE_SIZE = 100;
const PARALLEL = 12;
const MAX_YEARS = 110;
// pages each list loads per round
const PAGES_PER_ROUND = 4;
// titles loaded at a time: then it stops until "Load 5,000 more" is pressed
export const BATCH_SIZE = 5000;

type Options = {
    enabled: boolean,
    list: FastList,
    type: string,
    from: number | null,
    to: number | null,
    genre: string | null,
};

type Stream = { key: string, url: (skip: number) => string, skip: number, done: boolean, ids: Set<string> };

const toPreview = (meta: any, type: string): MetaPreview | null => {
    if (!meta || typeof meta.id !== 'string') return null;
    return {
        id: meta.id,
        type: typeof meta.type === 'string' ? meta.type : type,
        name: typeof meta.name === 'string' ? meta.name : meta.id,
        poster: typeof meta.poster === 'string' ? meta.poster : null,
        releaseInfo: typeof meta.releaseInfo === 'string' ? meta.releaseInfo : (meta.year ? String(meta.year) : null),
        imdbRating: typeof meta.imdbRating === 'string' ? meta.imdbRating : (meta.rating ? String(meta.rating) : null),
        description: typeof meta.description === 'string' ? meta.description : null,
        genres: (Array.isArray(meta.genres) ? meta.genres : Array.isArray(meta.genre) ? meta.genre : []).filter((g: unknown) => typeof g === 'string'),
    };
};

// one page; tries again on a hiccup. null = could not load it (try again later), [] = really empty
const fetchPage = async (url: string, type: string): Promise<MetaPreview[] | null> => {
    for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, attempt * 800));
        try {
            const response = await fetch(url);
            if (response.status === 404) return [];
            if (!response.ok) continue;
            const body = await response.json();
            return (Array.isArray(body?.metas) ? body.metas : [])
                .map((meta: any) => toPreview(meta, type))
                .filter((meta: MetaPreview | null): meta is MetaPreview => meta !== null);
        } catch {
            // network hiccup: try again
        }
    }
    return null;
};

const runLimited = async <T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> => {
    const results: T[] = new Array(tasks.length);
    let next = 0;
    const worker = async () => {
        while (next < tasks.length) {
            const index = next++;
            results[index] = await tasks[index]();
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
    return results;
};

const yearOf = (meta: MetaPreview) => {
    const match = meta.releaseInfo?.match(/\d{4}/);
    return match ? Number(match[0]) : null;
};

const catalogUrl = (type: string, id: string, extras: string[]) =>
    `${CINEMETA}/catalog/${encodeURIComponent(type)}/${id}${extras.length > 0 ? `/${extras.join('&')}` : ''}.json`;

// when IMDb itself can't be reached, the lists are rebuilt from Cinemeta (IMDb's data, ranked by rating or popularity)
const CINEMETA_BACKUP: Record<string, [string, string, number]> = {
    'top': ['movie', 'imdbRating', 250],
    'toptv': ['series', 'imdbRating', 250],
    'top-english-movies': ['movie', 'imdbRating', 250],
    'top1000': ['movie', 'imdbRating', 1000],
    'moviemeter': ['movie', 'top', 100],
    'tvmeter': ['series', 'top', 100],
    'boxoffice': ['movie', 'top', 20],
    'mostvoted-movies': ['movie', 'top', 1000],
    'mostvoted-series': ['series', 'top', 1000],
};

const loadImdbList = async (id: string, type: string): Promise<{ items: any[], source: string }> => {
    let reason = '';
    try {
        const response = await fetch(`${window.location.origin}/dzmz/imdb/${encodeURIComponent(id)}`);
        const body = await response.json().catch(() => null);
        if (response.ok && Array.isArray(body) && body.length > 0) {
            return { items: body, source: response.headers.get('x-dzmz-source') || 'IMDb' };
        }
        reason = body?.error || `app server answered ${response.status}`;
    } catch (caught) {
        reason = caught instanceof Error ? caught.message : String(caught);
    }
    // an IMDb genre list: Cinemeta's own genre catalog is the backup
    const genreList = id.match(/^genre-(movie|series)-([A-Za-z-]+)$/);
    const plan: [string, string, number] | undefined = CINEMETA_BACKUP[id] ?? (genreList && genreList[2] !== 'Adult' ? [genreList[1], 'top', 300] : undefined);
    if (!plan) throw new Error(`IMDb: ${reason}`);
    const [backupType, catalog, limit] = plan;
    const genreExtra = genreList ? [`genre=${encodeURIComponent(genreList[2])}`] : [];
    // page by page, each one starting right after the last title received
    const seen = new Set<string>();
    const items: MetaPreview[] = [];
    let skip = 0;
    while (items.length < limit) {
        const page = await fetchPage(catalogUrl(backupType, catalog, [...genreExtra, ...(skip > 0 ? [`skip=${skip}`] : [])]), backupType).catch(() => null);
        if (!page || page.length === 0) break;
        const fresh = page.filter((meta) => !seen.has(meta.id) && Boolean(seen.add(meta.id)));
        if (fresh.length === 0) break;
        items.push(...fresh);
        skip += page.length;
    }
    items.splice(limit);
    if (items.length === 0) throw new Error(`IMDb: ${reason}`);
    return { items: items.map((meta) => ({ ...meta, type: meta.type || type })), source: 'Cinemeta backup' };
};

// genres Cinemeta's catalogs can filter by themselves; any other genre (Adult, Reality-TV,
// Film-Noir, ...) is found by loading the plain lists and keeping the titles tagged with it
const CINEMETA_GENRES = new Set([
    'action', 'adventure', 'animation', 'biography', 'comedy', 'crime', 'documentary', 'drama', 'family',
    'fantasy', 'history', 'horror', 'mystery', 'romance', 'sci-fi', 'sport', 'thriller', 'war', 'western',
]);

const buildStreams = ({ list, type, from, to, genre: wantedGenre }: Options): Stream[] => {
    const tagOnly = Boolean(wantedGenre) && !CINEMETA_GENRES.has(String(wantedGenre).toLowerCase());
    const genre = tagOnly ? null : wantedGenre;
    const genreExtra = genre ? [`genre=${encodeURIComponent(genre)}`] : [];
    const withSkip = (extras: string[], skip: number) => (skip > 0 ? [...extras, `skip=${skip}`] : extras);
    const catalogStream = (id: string, extras: string[]): Stream => ({
        key: `${id}:${extras.join('&')}`,
        url: (skip) => catalogUrl(type, id, withSkip(extras, skip)),
        skip: 0,
        done: false,
        ids: new Set<string>(),
    });
    const yearStreams = () => {
        const maxYear = new Date().getFullYear() + 1;
        const end = Math.min(to ?? maxYear, maxYear);
        const start = Math.max(from ?? (list === 'new' ? end - 1 : 1920), end - MAX_YEARS + 1);
        const streams: Stream[] = [];
        for (let year = end; year >= start; year--) streams.push(catalogStream('year', [`genre=${year}`]));
        return streams;
    };

    switch (list) {
        case 'popular':
            return [catalogStream('top', genreExtra)];
        case 'featured':
            return [catalogStream('imdbRating', genreExtra)];
        case 'new':
            return yearStreams();
        case 'any':
        default: {
            const yearFilter = from !== null || to !== null;
            const streams: Stream[] = [];
            // a year range: every year's own list (genre checked afterwards)
            if (yearFilter) streams.push(...yearStreams());
            // a genre: the genre lists too (years checked afterwards)
            if (genre) streams.push(catalogStream('top', genreExtra), catalogStream('imdbRating', genreExtra));
            // a genre Cinemeta can't filter: popular + featured + every year, checked one by one
            if (tagOnly && !yearFilter) streams.push(catalogStream('top', []), catalogStream('imdbRating', []), ...yearStreams());
            // nothing chosen: popular + featured + the newest years
            else if (!yearFilter && !genre) streams.push(catalogStream('top', []), catalogStream('imdbRating', []), ...yearStreams().slice(0, 3));
            return streams;
        }
    }
};

const useFastCatalog = (options: Options) => {
    const { enabled, list, type, from, to, genre } = options;
    const [items, setItems] = useState<MetaPreview[]>([]);
    const [loading, setLoading] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [source, setSource] = useState<string | null>(null);
    // leftover: titles already fetched that go past the current batch of 5,000 (shown with the next one)
    const state = useRef<{ key: string, streams: Stream[], seen: Set<string>, busy: boolean, leftover: MetaPreview[] }>({ key: '', streams: [], seen: new Set(), busy: false, leftover: [] });
    const key = enabled ? `${list}|${type}|${from}|${to}|${genre}` : '';

    const matches = useCallback((meta: MetaPreview) => {
        const year = yearOf(meta);
        if ((from !== null || to !== null) && year === null) return false;
        if (year !== null && ((from !== null && year < from) || (to !== null && year > to))) return false;
        if (genre && meta.genres.length > 0 && !meta.genres.some((g) => g.toLowerCase() === genre.toLowerCase())) return false;
        return true;
    }, [from, to, genre]);

    // one round: the next page(s) of every open list, mixed rank by rank
    // room: how many more titles fit in this batch (the rest wait in "leftover")
    const loadRound = useCallback(async (roundKey: string, pagesPerStream: number, room: number = Infinity): Promise<number> => {
        const current = state.current;
        if (current.leftover.length > 0) {
            const shown = current.leftover.slice(0, room);
            current.leftover = current.leftover.slice(shown.length);
            setItems((existing) => existing.concat(shown));
            setHasMore(current.leftover.length > 0 || current.streams.some((stream) => !stream.done));
            return shown.length;
        }
        const open = current.streams.filter((stream) => !stream.done);
        if (open.length === 0) return 0;
        // each list gives its next page(s) in order. Stremio's lists don't always send 100 titles
        // a page, so the next page starts right after the last title received, and a list only
        // ends when a page comes back empty (or with nothing new)
        const loadStream = async (stream: Stream) => {
            const pages: { stream: Stream, page: number, metas: MetaPreview[] }[] = [];
            for (let page = 0; page < pagesPerStream && !stream.done; page++) {
                const metas = await fetchPage(stream.url(stream.skip), type).catch(() => null);
                if (metas === null) break; // could not load: asked for again next time
                if (metas.length === 0 || metas.every((meta) => stream.ids.has(meta.id))) {
                    stream.done = true;
                    break;
                }
                metas.forEach((meta) => stream.ids.add(meta.id));
                stream.skip += metas.length;
                pages.push({ stream, page, metas });
            }
            return pages;
        };
        const loaded = await runLimited(open.map((stream) => () => loadStream(stream)), PARALLEL);
        if (state.current.key !== roundKey) return 0;
        const results = loaded.flat();
        const mixed: MetaPreview[] = [];
        const columns = results.sort((a, b) => a.page - b.page).map((result) => result.metas);
        const longest = Math.max(0, ...columns.map((column) => column.length));
        for (let rank = 0; rank < longest; rank++) {
            columns.forEach((column) => {
                const meta = column[rank];
                if (meta && !current.seen.has(meta.id) && matches(meta)) {
                    current.seen.add(meta.id);
                    mixed.push(meta);
                }
            });
        }
        const shown = mixed.slice(0, room);
        current.leftover = mixed.slice(shown.length);
        setItems((existing) => existing.concat(shown));
        setHasMore(current.leftover.length > 0 || current.streams.some((stream) => !stream.done));
        return shown.length;
    }, [type, matches]);

    // loads up to BATCH_SIZE more titles, round after round, then stops. Stops early when every
    // list is done, or after a few rounds in a row brought nothing new.
    const loadBatch = useCallback(async (batchKey: string, isCancelled: () => boolean) => {
        let added = 0;
        let emptyRounds = 0;
        const more = () => state.current.leftover.length > 0 || state.current.streams.some((stream) => !stream.done);
        while (!isCancelled() && state.current.key === batchKey && added < BATCH_SIZE && more()) {
            const found = await loadRound(batchKey, PAGES_PER_ROUND, BATCH_SIZE - added);
            added += found;
            emptyRounds = found > 0 ? 0 : emptyRounds + 1;
            if (emptyRounds >= 3) break;
            await new Promise((resolve) => setTimeout(resolve, 150));
        }
        return added;
    }, [loadRound]);

    const loadMore = useCallback(async () => {
        const current = state.current;
        if (!enabled || current.busy || (current.leftover.length === 0 && !current.streams.some((stream) => !stream.done))) return;
        const roundKey = current.key;
        current.busy = true;
        setLoading(true);
        try {
            await loadBatch(roundKey, () => false);
        } finally {
            if (state.current.key === roundKey) {
                state.current.busy = false;
                setLoading(false);
            }
        }
    }, [enabled, loadBatch]);

    useEffect(() => {
        setItems([]);
        setError(null);
        setSource(null);
        state.current = { key, streams: [], seen: new Set(), busy: false, leftover: [] };
        if (!enabled) {
            setHasMore(false);
            setLoading(false);
            return;
        }

        let cancelled = false;
        const run = async () => {
            state.current.busy = true;
            setLoading(true);
            try {
                if (list.startsWith('imdb:')) {
                    // IMDb chart: comes complete from the app's own server
                    const loaded = await loadImdbList(list.slice(5), type);
                    if (cancelled) return;
                    setSource(loaded.source);
                    const metas = loaded.items.map((entry: any) => toPreview(entry, entry?.type ?? type)).filter((meta: MetaPreview | null): meta is MetaPreview => meta !== null && matches(meta));
                    setItems(metas);
                    setHasMore(false);
                    // fill in missing posters/names from Cinemeta
                    const missing = metas.filter((meta: MetaPreview) => !meta.poster || meta.name === meta.id).slice(0, 60);
                    const filled = await runLimited(missing.map((meta: MetaPreview) => async () => {
                        const response2 = await fetch(`${CINEMETA}/meta/${encodeURIComponent(meta.type)}/${encodeURIComponent(meta.id)}.json`).catch(() => null);
                        const data = response2 && response2.ok ? await response2.json().catch(() => null) : null;
                        return data?.meta ? toPreview(data.meta, meta.type) : null;
                    }), PARALLEL);
                    if (cancelled) return;
                    const byId = new Map(filled.filter((meta): meta is MetaPreview => meta !== null).map((meta) => [meta.id, meta]));
                    if (byId.size > 0) setItems((list) => list.map((meta) => (byId.has(meta.id) ? { ...meta, ...byId.get(meta.id), genres: meta.genres.length > 0 ? meta.genres : byId.get(meta.id)!.genres } : meta)));
                    return;
                }

                state.current.streams = buildStreams(options);
                setHasMore(true);
                // the first 5,000 titles load by themselves (they show up as they arrive)
                await loadBatch(key, () => cancelled);
            } catch (caught) {
                if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught));
            } finally {
                if (!cancelled && state.current.key === key) {
                    state.current.busy = false;
                    setLoading(false);
                }
            }
        };
        run();
        return () => {
            cancelled = true;
        };
    }, [key]);

    return { active: enabled, items, loading, hasMore, error, source, loadMore };
};

export default useFastCatalog;
