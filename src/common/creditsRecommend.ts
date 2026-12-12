// Picks one movie to suggest when a movie reaches its end credits: IMDb's "More like this"
// first, else the best-rated movies of the same genre from Stremio's catalog. Suggestions
// already shown recently are skipped, so it is not the same pick every time.

export type Recommendation = {
    id: string,
    name: string,
    poster: string | null,
    background: string | null,
    year: string | null,
    rating: string | null,
    genres: string[],
    description: string | null,
    runtime: string | null,
};

type Candidate = { id: string, name: string, poster: string | null, year: string | null, rating: string | null, genres: string[] };

const CINEMETA = 'https://v3-cinemeta.strem.io';
const SHOWN_KEY = 'dzmz-credits-recs';

const readShown = (): string[] => {
    try {
        const list = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? '[]');
        return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : [];
    } catch {
        return [];
    }
};
export const rememberShown = (id: string) => {
    try {
        localStorage.setItem(SHOWN_KEY, JSON.stringify([id, ...readShown().filter((other) => other !== id)].slice(0, 60)));
    } catch {
        // only used to vary the picks
    }
};

const getJson = async (url: string, headers?: Record<string, string>) => {
    const response = await fetch(url, headers ? { headers } : undefined);
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
};

const fromImdb = async (id: string): Promise<Candidate[]> => {
    const items = await getJson(`${window.location.origin}/dzmz/imdb-similar?id=${encodeURIComponent(id)}`);
    return (Array.isArray(items) ? items : [])
        .filter((item: any) => item && item.type === 'movie' && typeof item.id === 'string')
        .map((item: any) => ({ id: item.id, name: item.name, poster: item.poster ?? null, year: item.year ?? null, rating: item.rating ?? null, genres: Array.isArray(item.genres) ? item.genres : [] }));
};

const fromCinemeta = async (genres: string[], year: string | null): Promise<Candidate[]> => {
    const lists = await Promise.all(genres.slice(0, 2).map((genre) => getJson(`${CINEMETA}/catalog/movie/top/genre=${encodeURIComponent(genre)}.json`).catch(() => null)));
    const seen = new Set<string>();
    const all: Candidate[] = [];
    lists.forEach((list) => (Array.isArray(list?.metas) ? list.metas : []).forEach((meta: any) => {
        if (!meta || typeof meta.id !== 'string' || seen.has(meta.id)) return;
        seen.add(meta.id);
        all.push({
            id: meta.id,
            name: meta.name,
            poster: meta.poster ?? null,
            year: typeof meta.releaseInfo === 'string' ? meta.releaseInfo.slice(0, 4) : null,
            rating: meta.imdbRating ?? null,
            genres: Array.isArray(meta.genres) ? meta.genres : [],
        });
    }));
    // shares the most genres, then closest in time, then rated highest
    const wanted = new Set(genres.map((genre) => genre.toLowerCase()));
    const yearNumber = year ? Number(year) : null;
    const score = (candidate: Candidate) => {
        const shared = candidate.genres.filter((genre) => wanted.has(genre.toLowerCase())).length;
        const distance = yearNumber && candidate.year ? Math.min(30, Math.abs(Number(candidate.year) - yearNumber)) : 15;
        return shared * 10 - distance / 3 + (Number(candidate.rating) || 0);
    };
    return all.sort((a, b) => score(b) - score(a));
};

// the current movie's details: genres and year (from Stremio's catalog if not given)
const describe = async (id: string) => {
    const body = await getJson(`${CINEMETA}/meta/movie/${encodeURIComponent(id)}.json`).catch(() => null);
    return body?.meta ?? null;
};

export const recommendAfter = async (movie: { id: string, genres?: string[], year?: string | null }, skip: string[] = []): Promise<Recommendation | null> => {
    const avoid = new Set([movie.id, ...skip, ...readShown()]);
    let candidates = await fromImdb(movie.id).catch(() => [] as Candidate[]);
    if (candidates.filter((candidate) => !avoid.has(candidate.id)).length === 0) {
        let genres = movie.genres ?? [];
        let year = movie.year ?? null;
        if (genres.length === 0) {
            const meta = await describe(movie.id);
            genres = Array.isArray(meta?.genres) ? meta.genres : Array.isArray(meta?.genre) ? meta.genre : [];
            year = year ?? (typeof meta?.releaseInfo === 'string' ? meta.releaseInfo.slice(0, 4) : null);
        }
        if (genres.length > 0) candidates = await fromCinemeta(genres, year).catch(() => [] as Candidate[]);
    }
    let pick = candidates.find((candidate) => !avoid.has(candidate.id));
    // everything was suggested already: allow repeats rather than nothing
    if (!pick) pick = candidates.find((candidate) => candidate.id !== movie.id && !skip.includes(candidate.id));
    if (!pick) return null;
    const meta = await describe(pick.id);
    return {
        id: pick.id,
        name: meta?.name ?? pick.name,
        poster: meta?.poster ?? pick.poster,
        background: meta?.background ?? null,
        year: pick.year ?? (typeof meta?.releaseInfo === 'string' ? meta.releaseInfo.slice(0, 4) : null),
        rating: pick.rating ?? meta?.imdbRating ?? null,
        genres: pick.genres.length > 0 ? pick.genres : Array.isArray(meta?.genres) ? meta.genres : [],
        description: typeof meta?.description === 'string' ? meta.description : null,
        runtime: typeof meta?.runtime === 'string' ? meta.runtime : null,
    };
};
