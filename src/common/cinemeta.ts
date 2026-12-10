// Direct Cinemeta lookups used by the DZMZ STREAMZ extras (swipe deck, wheel, poster wall).

export type MetaPreview = {
    id: string,
    type: string,
    name: string,
    poster: string | null,
    releaseInfo: string | null,
    imdbRating: string | null,
    description: string | null,
    genres: string[],
};

const CINEMETA = 'https://v3-cinemeta.strem.io';

const toPreview = (meta: any, type: string): MetaPreview | null => {
    if (!meta || typeof meta.id !== 'string' || typeof meta.name !== 'string') return null;
    const genres = Array.isArray(meta.genres) ? meta.genres : Array.isArray(meta.genre) ? meta.genre : [];
    return {
        id: meta.id,
        type: typeof meta.type === 'string' ? meta.type : type,
        name: meta.name,
        poster: typeof meta.poster === 'string' ? meta.poster : null,
        releaseInfo: typeof meta.releaseInfo === 'string' ? meta.releaseInfo : (typeof meta.year === 'string' ? meta.year : null),
        imdbRating: typeof meta.imdbRating === 'string' ? meta.imdbRating : null,
        description: typeof meta.description === 'string' ? meta.description : null,
        genres: genres.filter((genre: unknown) => typeof genre === 'string'),
    };
};

export const fetchCatalog = async (type: 'movie' | 'series', options: { genre?: string | null, skip?: number, search?: string } = {}): Promise<MetaPreview[]> => {
    const extra: string[] = [];
    if (options.search) extra.push(`search=${encodeURIComponent(options.search)}`);
    if (options.genre) extra.push(`genre=${encodeURIComponent(options.genre)}`);
    if (options.skip) extra.push(`skip=${options.skip}`);
    const url = `${CINEMETA}/catalog/${type}/top${extra.length > 0 ? `/${extra.join('&')}` : ''}.json`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Cinemeta ${response.status}`);
    const body = await response.json();
    return (Array.isArray(body?.metas) ? body.metas : [])
        .map((meta: any) => toPreview(meta, type))
        .filter((meta: MetaPreview | null): meta is MetaPreview => meta !== null);
};

export const searchAll = async (query: string): Promise<MetaPreview[]> => {
    const [movies, series] = await Promise.all([
        fetchCatalog('movie', { search: query }).catch(() => []),
        fetchCatalog('series', { search: query }).catch(() => []),
    ]);
    const merged: MetaPreview[] = [];
    for (let i = 0; i < Math.max(movies.length, series.length); i++) {
        if (movies[i]) merged.push(movies[i]);
        if (series[i]) merged.push(series[i]);
    }
    return merged;
};

export const detailsHref = (item: { id: string, type: string }) => `#/metadetails/${encodeURIComponent(item.type)}/${encodeURIComponent(item.id)}`;

export const CINEMETA_GENRES = [
    'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family',
    'Fantasy', 'History', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western',
];

export type MetaExtra = {
    trailer: string | null,      // YouTube id
    background: string | null,
    description: string | null,
    runtime: string | null,
    cast: string[],
    director: string[],
};

const extraCache = new Map<string, Promise<MetaExtra | null>>();

// Full details for one title (trailer, background, cast...), cached in memory.
export const fetchMetaExtra = (type: string, id: string): Promise<MetaExtra | null> => {
    const key = `${type}/${id}`;
    const cached = extraCache.get(key);
    if (cached) return cached;
    const promise = fetch(`${CINEMETA}/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`)
        .then((response) => (response.ok ? response.json() : null))
        .then((body) => {
            const meta = body?.meta;
            if (!meta) return null;
            const fromStreams = Array.isArray(meta.trailerStreams) ? meta.trailerStreams.find((stream: any) => typeof stream?.ytId === 'string')?.ytId : null;
            const fromTrailers = Array.isArray(meta.trailers) ? meta.trailers.find((trailer: any) => typeof trailer?.source === 'string')?.source : null;
            const names = (value: unknown) => Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : [];
            return {
                trailer: fromStreams ?? fromTrailers ?? null,
                background: typeof meta.background === 'string' ? meta.background : null,
                description: typeof meta.description === 'string' ? meta.description : null,
                runtime: typeof meta.runtime === 'string' ? meta.runtime : null,
                cast: names(meta.cast).slice(0, 5),
                director: names(meta.director).slice(0, 2),
            };
        })
        .catch(() => null);
    extraCache.set(key, promise);
    return promise;
};
