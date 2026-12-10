import { useCallback, useEffect, useRef, useState } from 'react';
import type { MetaPreview } from 'stremio/common/cinemeta';

// Fast year filtering for Cinemeta (the default Movies / Series add-on).
// Cinemeta keeps a ranked list for every single year, so instead of paging
// through the Popular list and keeping 1-2 titles per 100, this asks for every
// year in the range at the same time and mixes them by rank. A decade gives
// 1000 titles in one go; scrolling fetches the next 100 of every year.

const CINEMETA = 'https://v3-cinemeta.strem.io';
const PAGE_SIZE = 100;
const MAX_YEARS = 80;
const PARALLEL = 10;
// with a genre on top, keep fetching until at least this many match
const MIN_FIRST_LOAD = 60;

type Options = {
    enabled: boolean,
    type: string,
    from: number | null,
    to: number | null,
    genre: string | null,
};

const yearOf = (meta: MetaPreview) => {
    const match = meta.releaseInfo?.match(/\d{4}/);
    return match ? Number(match[0]) : null;
};

const fetchYearPage = async (type: string, year: number, skip: number): Promise<MetaPreview[]> => {
    const extra = skip > 0 ? `genre=${year}&skip=${skip}` : `genre=${year}`;
    const response = await fetch(`${CINEMETA}/catalog/${encodeURIComponent(type)}/year/${extra}.json`);
    if (!response.ok) return [];
    const body = await response.json();
    return (Array.isArray(body?.metas) ? body.metas : [])
        .filter((meta: any) => typeof meta?.id === 'string' && typeof meta?.name === 'string')
        .map((meta: any) => ({
            id: meta.id,
            type: typeof meta.type === 'string' ? meta.type : type,
            name: meta.name,
            poster: typeof meta.poster === 'string' ? meta.poster : null,
            releaseInfo: typeof meta.releaseInfo === 'string' ? meta.releaseInfo : String(year),
            imdbRating: typeof meta.imdbRating === 'string' ? meta.imdbRating : null,
            description: typeof meta.description === 'string' ? meta.description : null,
            genres: (Array.isArray(meta.genres) ? meta.genres : Array.isArray(meta.genre) ? meta.genre : []).filter((g: unknown) => typeof g === 'string'),
        }));
};

// runs tasks with at most `limit` at the same time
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

const useFastYearCatalog = ({ enabled, type, from, to, genre }: Options) => {
    const [items, setItems] = useState<MetaPreview[]>([]);
    const [loading, setLoading] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const state = useRef<{ key: string, years: number[], skip: Record<number, number>, done: Set<number>, seen: Set<string>, busy: boolean }>({
        key: '', years: [], skip: {}, done: new Set(), seen: new Set(), busy: false,
    });

    const key = enabled ? `${type}|${from}|${to}|${genre}` : '';

    const matches = useCallback((meta: MetaPreview) => {
        const year = yearOf(meta);
        if (year !== null && ((from !== null && year < from) || (to !== null && year > to))) return false;
        if (genre && meta.genres.length > 0 && !meta.genres.some((g) => g.toLowerCase() === genre.toLowerCase())) return false;
        return true;
    }, [from, to, genre]);

    const loadRound = useCallback(async (roundKey: string): Promise<number> => {
        const current = state.current;
        const years = current.years.filter((year) => !current.done.has(year));
        if (years.length === 0) return 0;
        const pages = await runLimited(years.map((year) => () => fetchYearPage(type, year, current.skip[year] ?? 0).catch(() => [])), PARALLEL);
        if (state.current.key !== roundKey) return 0;
        years.forEach((year, index) => {
            current.skip[year] = (current.skip[year] ?? 0) + PAGE_SIZE;
            if (pages[index].length < PAGE_SIZE) current.done.add(year);
        });
        // mix: rank 1 of every year, then rank 2 of every year, ...
        const mixed: MetaPreview[] = [];
        const longest = Math.max(0, ...pages.map((page) => page.length));
        for (let rank = 0; rank < longest; rank++) {
            pages.forEach((page) => {
                const meta = page[rank];
                if (meta && !current.seen.has(meta.id) && matches(meta)) {
                    current.seen.add(meta.id);
                    mixed.push(meta);
                }
            });
        }
        setItems((list) => list.concat(mixed));
        setHasMore(current.done.size < current.years.length);
        return mixed.length;
    }, [type, matches]);

    const loadMore = useCallback(async () => {
        const current = state.current;
        if (!enabled || current.busy || current.done.size >= current.years.length) return;
        const roundKey = current.key;
        current.busy = true;
        setLoading(true);
        try {
            await loadRound(roundKey);
        } finally {
            if (state.current.key === roundKey) {
                state.current.busy = false;
                setLoading(false);
            }
        }
    }, [enabled, loadRound]);

    // new filters: start over and load the first batch right away
    useEffect(() => {
        const maxYear = new Date().getFullYear() + 1;
        const end = Math.min(to ?? maxYear, maxYear);
        const start = Math.max(from ?? 1900, end - MAX_YEARS + 1);
        const years: number[] = [];
        if (enabled) for (let year = end; year >= start; year--) years.push(year);
        state.current = { key, years, skip: {}, done: new Set(), seen: new Set(), busy: false };
        setItems([]);
        setHasMore(years.length > 0);
        if (!enabled || years.length === 0) {
            setLoading(false);
            return;
        }

        let cancelled = false;
        (async () => {
            state.current.busy = true;
            setLoading(true);
            let found = 0;
            // with a genre, a few rounds may be needed to fill the screen
            for (let round = 0; round < 6 && found < MIN_FIRST_LOAD && !cancelled; round++) {
                const added = await loadRound(key);
                found += added;
                if (state.current.key !== key || state.current.done.size >= state.current.years.length) break;
                if (!genre) break;
            }
            if (!cancelled && state.current.key === key) {
                state.current.busy = false;
                setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [key]);

    return { active: enabled, items, loading, hasMore, loadMore };
};

export default useFastYearCatalog;
