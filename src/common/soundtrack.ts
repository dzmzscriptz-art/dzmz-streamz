// Finds the official soundtrack album of a movie or show on Deezer (no key needed) with its
// track list and 30-second previews. Deezer does not let web pages ask it directly, so the
// app server passes the requests along (/dzmz/proxy).

export type SoundtrackTrack = { title: string, artist: string, preview: string | null, duration: number, link: string | null };
export type Soundtrack = { title: string, artist: string, cover: string | null, year: string | null, link: string | null, tracks: SoundtrackTrack[] };

const viaServer = async (url: string) => {
    const response = await fetch(`${window.location.origin}/dzmz/proxy?url=${encodeURIComponent(url)}`, { headers: { 'x-dzmz': '1' } });
    if (!response.ok) throw new Error(`Deezer answered ${response.status}`);
    return response.json();
};

const plain = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const SOUNDTRACK_WORDS = /soundtrack|original|music from|score|\bost\b|motion picture|series|music/;

const cache = new Map<string, Promise<Soundtrack | null>>();

export const findSoundtrack = (options: { name: string, year?: string | null, season?: number | null }): Promise<Soundtrack | null> => {
    const key = `${options.name}|${options.year ?? ''}|${options.season ?? ''}`;
    let job = cache.get(key);
    if (!job) {
        job = search(options).catch(() => null);
        cache.set(key, job);
    }
    return job;
};

const search = async ({ name, year, season }: { name: string, year?: string | null, season?: number | null }): Promise<Soundtrack | null> => {
    const wanted = plain(name);
    if (!wanted) return null;
    const queries = [
        ...(season ? [`${name} season ${season} soundtrack`] : []),
        `${name} soundtrack`,
        `${name} original score`,
    ];
    const seen = new Set<number>();
    const albums: any[] = [];
    for (const query of queries) {
        const body = await viaServer(`https://api.deezer.com/search/album?q=${encodeURIComponent(query)}&limit=25`).catch(() => null);
        (Array.isArray(body?.data) ? body.data : []).forEach((album: any) => {
            if (album && typeof album.id === 'number' && !seen.has(album.id)) {
                seen.add(album.id);
                albums.push(album);
            }
        });
        if (albums.length >= 25) break;
    }
    // the album's name must contain the title; soundtrack-like words and the season count up
    const scored = albums
        .map((album) => {
            const title = plain(String(album.title ?? ''));
            if (!title.includes(wanted)) return null;
            let score = 0;
            if (SOUNDTRACK_WORDS.test(title)) score += 10;
            if (/soundtrack|music from|motion picture/.test(title)) score += 5;
            if (season && new RegExp(`season ${season}\\b|s${season}\\b`).test(title)) score += 8;
            if (season && /season \d+/.test(title) && !new RegExp(`season ${season}\\b`).test(title)) score -= 6;
            if (/karaoke|tribute|cover|piano version|lullaby|inspired by/.test(title)) score -= 12;
            score -= Math.max(0, title.length - wanted.length - 40) / 10;
            return { album, score };
        })
        .filter((entry): entry is { album: any, score: number } => entry !== null)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);
    if (scored.length === 0) return null;
    // the closest release year wins among the best few
    const details = await Promise.all(scored.map(({ album }) => viaServer(`https://api.deezer.com/album/${album.id}`).catch(() => null)));
    let best: any = null;
    let bestScore = -Infinity;
    details.forEach((album, index) => {
        if (!album || !Array.isArray(album.tracks?.data) || album.tracks.data.length === 0) return;
        const albumYear = typeof album.release_date === 'string' ? Number(album.release_date.slice(0, 4)) : null;
        const distance = year && albumYear ? Math.abs(albumYear - Number(year)) : 2;
        const score = scored[index].score - Math.min(10, distance) * 1.5;
        if (score > bestScore) {
            bestScore = score;
            best = album;
        }
    });
    if (!best) return null;
    return {
        title: String(best.title),
        artist: String(best.artist?.name ?? ''),
        cover: best.cover_big ?? best.cover_medium ?? null,
        year: typeof best.release_date === 'string' ? best.release_date.slice(0, 4) : null,
        link: typeof best.link === 'string' ? best.link : null,
        tracks: best.tracks.data.map((track: any) => ({
            title: String(track.title ?? ''),
            artist: String(track.artist?.name ?? ''),
            preview: typeof track.preview === 'string' && track.preview ? track.preview : null,
            duration: Number(track.duration) || 0,
            link: typeof track.link === 'string' ? track.link : null,
        })),
    };
};
