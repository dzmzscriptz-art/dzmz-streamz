// "In theaters" / "Coming soon" lists, from the app server (IMDb)
export type Release = {
    id: string,
    type: 'movie' | 'series',
    name: string,
    poster: string | null,
    rating: string | null,
    genres: string[],
    released: string | null,
};
export type TheatersData = { boxOffice: Release[], recent: Release[] };
export type SoonData = { soon: Release[] };

const cache: Record<string, { at: number, data: any }> = {};

const clean = (list: any): Release[] => (Array.isArray(list) ? list : [])
    .filter((item: any) => item && typeof item.id === 'string' && /^tt\d+$/.test(item.id) && typeof item.name === 'string')
    .map((item: any) => ({
        id: item.id,
        type: item.type === 'series' ? 'series' : 'movie',
        name: item.name,
        // IMDb posters come full size; ask for a small one
        poster: typeof item.poster === 'string' ? item.poster.replace(/\._V1_.*\.(jpg|png)$/i, '._V1_QL75_UX300_.$1') : null,
        rating: typeof item.rating === 'string' ? item.rating : null,
        genres: Array.isArray(item.genres) ? item.genres.filter((genre: any) => typeof genre === 'string').slice(0, 3) : [],
        released: typeof item.released === 'string' ? item.released : null,
    }));

export function loadReleases(kind: 'theaters'): Promise<TheatersData>;
export function loadReleases(kind: 'soon'): Promise<SoonData>;
export async function loadReleases(kind: 'theaters' | 'soon'): Promise<any> {
    const known = cache[kind];
    if (known && Date.now() - known.at < 30 * 60 * 1000) return known.data;
    const response = await fetch(`${window.location.origin}/dzmz/releases?kind=${kind}`);
    const json = await response.json().catch(() => null);
    if (!response.ok || !json || json.error) throw new Error(json && json.error ? json.error : `the app server answered ${response.status}`);
    const data = kind === 'theaters' ? { boxOffice: clean(json.boxOffice), recent: clean(json.recent) } : { soon: clean(json.soon) };
    cache[kind] = { at: Date.now(), data };
    return data;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Dec 19", "Mar 2027", "2027"
export const releaseLabel = (released: string | null) => {
    if (!released) return 'Date TBA';
    const [year, month, day] = released.split('-').map(Number);
    const thisYear = new Date().getFullYear();
    if (month && day) return `${MONTHS[month - 1]} ${day}${year !== thisYear ? `, ${year}` : ''}`;
    if (month) return `${MONTHS[month - 1]} ${year}`;
    return String(year);
};

// "in 6 days", "tomorrow", "out now"
export const countdown = (released: string | null) => {
    if (!released || released.length !== 10) return null;
    const [year, month, day] = released.split('-').map(Number);
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const days = Math.round((new Date(year, month - 1, day).getTime() - start) / 86400000);
    if (days <= 0) return 'out now';
    if (days === 1) return 'tomorrow';
    if (days < 60) return `in ${days} days`;
    return null;
};
