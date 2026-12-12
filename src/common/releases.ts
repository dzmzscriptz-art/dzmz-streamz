// "In theaters" / "Coming soon" lists. No key needed; they refresh by themselves.
// - movies: Wikipedia's "List of American films of <year>" (theatrical release dates),
//   matched to Stremio's movie catalog (Cinemeta) for the poster and the details page
// - shows: TVmaze's free TV schedule (series and season premieres)

export type Release = {
    id: string, // IMDb id (tt…) when found, else "search:<name>"
    type: 'movie' | 'series',
    name: string,
    poster: string | null,
    rating: string | null,
    genres: string[],
    released: string | null, // YYYY-MM-DD
    note?: string, // "Season 2", network…
};

const CINEMETA = 'https://v3-cinemeta.strem.io';
const MONTHS_FULL = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

const pad = (value: number) => String(value).padStart(2, '0');
const day = (offset: number) => {
    const date = new Date(Date.now() + offset * 86400000);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- small saved caches (so the panel opens instantly and lists refresh by themselves)
const readCache = <T>(key: string, maxAge: number): T | null => {
    try {
        const saved = JSON.parse(localStorage.getItem(key) || 'null');
        return saved && Date.now() - saved.at < maxAge ? saved.data as T : null;
    } catch {
        return null;
    }
};
const writeCache = (key: string, data: unknown) => {
    try {
        localStorage.setItem(key, JSON.stringify({ at: Date.now(), data }));
    } catch {
        // full storage: just don't keep it
    }
};
export const cacheAge = (kind: 'theaters' | 'soon-movies' | 'soon-shows') => {
    try {
        const saved = JSON.parse(localStorage.getItem(`dzmz-releases-${kind}`) || 'null');
        return saved && typeof saved.at === 'number' ? saved.at as number : null;
    } catch {
        return null;
    }
};

import { pageImage } from './posterFallback';

// ---------- Wikipedia: theatrical release lists
type Listed = { name: string, date: string, wiki?: string };

const monthOf = (text: string) => {
    const letters = text.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (letters.length < 3) return null;
    const index = MONTHS_FULL.findIndex((month) => month === letters || (letters.length >= 3 && letters.length <= 4 && month.startsWith(letters)));
    return index >= 0 ? index + 1 : null;
};
const cleanText = (element: Element | null | undefined) => (element?.textContent ?? '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();

// reads a wiki table, repeating cells that span several rows
const tableRows = (table: HTMLTableElement) => {
    const rows: Element[][] = [];
    let carry: ({ cell: Element, left: number } | undefined)[] = [];
    Array.from(table.rows).forEach((tr) => {
        const row: Element[] = [];
        const next: typeof carry = [];
        let col = 0;
        const fillCarried = () => {
            while (carry[col] && carry[col]!.left > 0) {
                row[col] = carry[col]!.cell;
                next[col] = carry[col]!.left > 1 ? { cell: carry[col]!.cell, left: carry[col]!.left - 1 } : undefined;
                col++;
            }
        };
        Array.from(tr.cells).forEach((cell) => {
            fillCarried();
            const span = Math.max(1, Math.min(20, parseInt(cell.getAttribute('colspan') || '1', 10) || 1));
            const down = Math.max(1, Math.min(200, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1));
            for (let i = 0; i < span; i++) {
                row[col] = cell;
                if (down > 1) next[col] = { cell, left: down - 1 };
                col++;
            }
        });
        fillCarried();
        carry = next;
        rows.push(row);
    });
    return rows;
};

const parseYearPage = (html: string, year: number): Listed[] => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const found: Listed[] = [];
    Array.from(doc.querySelectorAll('table.wikitable')).forEach((table) => {
        tableRows(table as HTMLTableElement).forEach((row) => {
            let month: number | null = null;
            let date: number | null = null;
            let name: string | null = null;
            let wiki: string | null = null;
            const seen = new Set<Element>();
            row.forEach((cell) => {
                if (!cell || seen.has(cell)) return;
                seen.add(cell);
                const text = cleanText(cell);
                const both = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})$/.exec(text);
                if (both && monthOf(both[1])) {
                    month = month ?? monthOf(both[1]);
                    date = date ?? Number(both[2]);
                    return;
                }
                if (month === null && cell.querySelector('i') === null && monthOf(text)) {
                    month = monthOf(text);
                    return;
                }
                if (date === null && /^\d{1,2}$/.test(text)) {
                    date = Number(text);
                    return;
                }
                if (name === null && cell.tagName === 'TD') {
                    const italic = cell.querySelector('i');
                    const title = cleanText(italic);
                    if (title.length > 0 && title.length < 120) {
                        name = title;
                        // the movie's own Wikipedia page (for its poster), unless it has none yet (red link)
                        const link = italic?.querySelector('a[href^="/wiki/"]') ?? cell.querySelector('a[href^="/wiki/"]');
                        const href = link?.getAttribute('href') ?? '';
                        if (href && !/redlink=1|[?&]action=edit/.test(href)) {
                            try {
                                wiki = decodeURIComponent(href.replace(/^\/wiki\//, '').split('#')[0]).replace(/_/g, ' ');
                            } catch {
                                wiki = null;
                            }
                        }
                    }
                }
            });
            if (name && month && date && date >= 1 && date <= 31) found.push({ name, date: `${year}-${pad(month)}-${pad(date)}`, ...(wiki ? { wiki } : {}) });
        });
    });
    const unique = new Map<string, Listed>();
    found.forEach((item) => {
        const key = `${item.name.toLowerCase()}|${item.date}`;
        if (!unique.has(key)) unique.set(key, item);
    });
    return Array.from(unique.values());
};

const loadYear = async (year: number): Promise<Listed[]> => {
    const key = `dzmz-releases-wiki2-${year}`;
    const cached = readCache<Listed[]>(key, 12 * 60 * 60 * 1000);
    if (cached) return cached;
    const page = `List_of_American_films_of_${year}`;
    const response = await fetch(`https://en.wikipedia.org/w/api.php?action=parse&page=${page}&prop=text&format=json&formatversion=2&redirects=1&origin=*`);
    if (!response.ok) throw new Error(`Wikipedia answered ${response.status}`);
    const json = await response.json();
    if (json?.error) return [];
    const html = typeof json?.parse?.text === 'string' ? json.parse.text : '';
    const items = parseYearPage(html, year);
    writeCache(key, items);
    return items;
};

// ---------- Cinemeta: poster, IMDb id, rating for a movie title
type Match = { id: string, poster: string | null, rating: string | null, genres: string[] } | null;
const normalize = (text: string) => text.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
const matchCacheKey = 'dzmz-releases-matches';
let matches: Record<string, { at: number, match: Match }> | null = null;
const loadMatches = () => {
    if (matches) return matches;
    try {
        matches = JSON.parse(localStorage.getItem(matchCacheKey) || '{}') || {};
    } catch {
        matches = {};
    }
    return matches!;
};
const saveMatches = () => {
    try {
        const all = loadMatches();
        const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at).slice(0, 600);
        const kept: typeof all = {};
        keys.forEach((key) => {
            kept[key] = all[key];
        });
        matches = kept;
        localStorage.setItem(matchCacheKey, JSON.stringify(kept));
    } catch {
        // just don't keep it
    }
};

const findMovie = async (name: string, year: number): Promise<Match> => {
    const key = `${normalize(name)}|${year}`;
    const known = loadMatches()[key];
    // found: keep 30 days; not found yet (new announcements): look again after a day
    if (known && Date.now() - known.at < (known.match ? 30 : 1) * 86400000) return known.match;
    let match: Match = null;
    try {
        const response = await fetch(`${CINEMETA}/catalog/movie/top/search=${encodeURIComponent(name)}.json`);
        const json = response.ok ? await response.json() : null;
        const metas: any[] = Array.isArray(json?.metas) ? json.metas : [];
        const yearOf = (meta: any) => Number(String(meta?.releaseInfo ?? meta?.year ?? '').slice(0, 4)) || null;
        const target = normalize(name);
        const close = (meta: any) => {
            const metaYear = yearOf(meta);
            return metaYear === null || Math.abs(metaYear - year) <= 1;
        };
        const best = metas.find((meta) => normalize(String(meta?.name ?? '')) === target && close(meta)) ??
            metas.find((meta) => normalize(String(meta?.name ?? '')).startsWith(target) && yearOf(meta) === year);
        if (best && typeof best.id === 'string' && /^tt\d+$/.test(best.id)) {
            match = {
                id: best.id,
                poster: typeof best.poster === 'string' ? best.poster : `https://images.metahub.space/poster/medium/${best.id}/img`,
                rating: typeof best.imdbRating === 'string' && best.imdbRating ? best.imdbRating : null,
                genres: Array.isArray(best.genres) ? best.genres.filter((genre: any) => typeof genre === 'string').slice(0, 3)
                    : Array.isArray(best.genre) ? best.genre.filter((genre: any) => typeof genre === 'string').slice(0, 3) : [],
            };
        }
    } catch {
        return null; // try again next time
    }
    loadMatches()[key] = { at: Date.now(), match };
    return match;
};

const toMovies = async (listed: Listed[]): Promise<Release[]> => {
    const out: Release[] = new Array(listed.length);
    let next = 0;
    const worker = async () => {
        while (next < listed.length) {
            const index = next++;
            const item = listed[index];
            const match = await findMovie(item.name, Number(item.date.slice(0, 4)));
            // not in Stremio's catalog yet: use the poster from the movie's Wikipedia page
            let poster = match ? match.poster : null;
            if (!poster && item.wiki) poster = await pageImage(item.wiki).catch(() => null);
            out[index] = {
                id: match ? match.id : `search:${item.name}`,
                type: 'movie',
                name: item.name,
                poster,
                rating: match ? match.rating : null,
                genres: match ? match.genres : [],
                released: item.date,
            };
        }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    saveMatches();
    const seen = new Set<string>();
    return out.filter((item) => item && !seen.has(item.id) && Boolean(seen.add(item.id)));
};

// ---------- the lists

// movies that opened in US theaters in the last 5 weeks, newest first
export const loadTheaters = async (): Promise<Release[]> => {
    const cached = readCache<Release[]>('dzmz-releases-theaters2', 6 * 60 * 60 * 1000);
    if (cached) return cached;
    const today = day(0);
    const from = day(-35);
    const thisYear = new Date().getFullYear();
    const years = from.slice(0, 4) === String(thisYear) ? [thisYear] : [thisYear - 1, thisYear];
    const listed = (await Promise.all(years.map(loadYear))).flat()
        .filter((item) => item.date >= from && item.date <= today)
        .sort((a, b) => b.date.localeCompare(a.date));
    if (listed.length === 0) throw new Error('Wikipedia had no recent releases');
    const items = await toMovies(listed.slice(0, 60));
    writeCache('dzmz-releases-theaters2', items);
    return items;
};

// movies opening in US theaters in the next year, soonest first
export const loadSoonMovies = async (): Promise<Release[]> => {
    const cached = readCache<Release[]>('dzmz-releases-soon-movies2', 6 * 60 * 60 * 1000);
    if (cached) return cached;
    const tomorrow = day(1);
    const until = day(365);
    const thisYear = new Date().getFullYear();
    const lists = await Promise.all([loadYear(thisYear), loadYear(thisYear + 1).catch(() => [] as Listed[])]);
    const listed = lists.flat()
        .filter((item) => item.date >= tomorrow && item.date <= until)
        .sort((a, b) => a.date.localeCompare(b.date));
    if (listed.length === 0) throw new Error('Wikipedia had no upcoming releases');
    const items = await toMovies(listed.slice(0, 90));
    writeCache('dzmz-releases-soon-movies2', items);
    return items;
};

// TVmaze: series premieres and new seasons in the next 3 weeks (US TV + streaming)
const SKIP_TYPES = new Set(['News', 'Talk Show', 'Sports', 'Variety', 'Award Show', 'Panel Show', 'Game Show']);
const tvmaze = async (url: string) => {
    for (let attempt = 0; attempt < 3; attempt++) {
        const response = await fetch(url);
        if (response.status === 429) {
            await wait(2500);
            continue;
        }
        if (!response.ok) throw new Error(`TVmaze answered ${response.status}`);
        return response.json();
    }
    throw new Error('TVmaze is busy - try again in a minute');
};
export const loadSoonShows = async (): Promise<Release[]> => {
    const cached = readCache<Release[]>('dzmz-releases-soon-shows', 12 * 60 * 60 * 1000);
    if (cached) return cached;
    const byShow = new Map<number, Release>();
    const take = (episode: any) => {
        const show = episode?.show ?? episode?._embedded?.show;
        if (!show || typeof show.id !== 'number' || typeof show.name !== 'string') return;
        if (episode.number !== 1 || typeof episode.airdate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(episode.airdate)) return;
        if (show.language && show.language !== 'English') return;
        if (SKIP_TYPES.has(show.type)) return;
        if ((show.weight ?? 0) < 55) return;
        if (byShow.has(show.id) && byShow.get(show.id)!.released! <= episode.airdate) return;
        const imdb = show.externals && typeof show.externals.imdb === 'string' && /^tt\d+$/.test(show.externals.imdb) ? show.externals.imdb : null;
        const network = show.network?.name ?? show.webChannel?.name ?? null;
        const season = typeof episode.season === 'number' ? episode.season : 1;
        byShow.set(show.id, {
            id: imdb ?? `search:${show.name}`,
            type: 'series',
            name: show.name,
            poster: show.image?.medium ?? show.image?.original ?? null,
            rating: typeof show.rating?.average === 'number' ? show.rating.average.toFixed(1) : null,
            genres: Array.isArray(show.genres) ? show.genres.slice(0, 3) : [],
            released: episode.airdate,
            note: [season > 1 ? `Season ${season}` : 'New show', network].filter(Boolean).join(' · '),
        });
    };
    // TVmaze allows about 20 requests per 10 seconds, so go gently
    for (let offset = 1; offset <= 21; offset++) {
        const date = day(offset);
        const [tv, web] = await Promise.all([
            tvmaze(`https://api.tvmaze.com/schedule?country=US&date=${date}`).catch(() => []),
            tvmaze(`https://api.tvmaze.com/schedule/web?date=${date}`).catch(() => []),
        ]);
        (Array.isArray(tv) ? tv : []).forEach(take);
        (Array.isArray(web) ? web : []).forEach(take);
        await wait(1100);
    }
    const items = Array.from(byShow.values()).filter((item) => item.poster)
        .sort((a, b) => (a.released || '').localeCompare(b.released || ''));
    if (items.length > 0) writeCache('dzmz-releases-soon-shows', items);
    return items;
};

// ---------- labels
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Dec 19", "Feb 1, 2027"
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
// "this week" / "2 weeks ago" for theater releases
export const openedLabel = (released: string | null) => {
    if (!released || released.length !== 10) return '';
    const [year, month, date] = released.split('-').map(Number);
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const days = Math.round((start - new Date(year, month - 1, date).getTime()) / 86400000);
    if (days <= 0) return 'out today';
    if (days < 7) return 'new this week';
    return `out ${Math.floor(days / 7)} wk${days >= 14 ? 's' : ''}`;
};
