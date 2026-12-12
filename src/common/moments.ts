// In-video Moment Search: find what was said in movies and shows, with the time it was said.
// Subtitles come from Stremio's own OpenSubtitles add-on (free, no key). The app downloads a
// title's English subtitles once, keeps its lines in this PC's browser storage (IndexedDB) and
// searches them. The index grows over time: titles you search for, what you are watching
// (Continue Watching) and popular movies, a few at a time in the background.

export type MomentLine = [number, string]; // [start ms, words]
type IndexedVideo = {
    videoId: string, // movie id, or show episode id (tt…:season:episode)
    id: string, // the movie / show id
    type: 'movie' | 'series',
    name: string,
    poster: string | null,
    episode: string | null, // "S1 E3"
    lines: MomentLine[],
    at: number,
};
type Missing = { videoId: string, at: number };
export type TitleToIndex = { id: string, type: 'movie' | 'series', name: string, poster?: string | null, videoIds?: string[] };
export type Moment = {
    videoId: string, id: string, type: 'movie' | 'series', name: string, poster: string | null,
    episode: string | null, time: number, text: string, count: number,
};

const SUBTITLES = 'https://opensubtitles-v3.strem.io';
const CINEMETA = 'https://v3-cinemeta.strem.io';
const KEEP_MS = 60 * 86400000;
const MISSING_MS = 7 * 86400000;

// ---------- storage (IndexedDB: subtitles are too big for normal storage)
let dbPromise: Promise<IDBDatabase> | null = null;
const db = () => {
    if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
            const request = indexedDB.open('dzmz-moments', 1);
            request.onupgradeneeded = () => {
                request.result.createObjectStore('videos', { keyPath: 'videoId' });
                request.result.createObjectStore('missing', { keyPath: 'videoId' });
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        dbPromise.catch(() => {
            dbPromise = null;
        });
    }
    return dbPromise;
};
const run = async <T>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const database = await db();
    return new Promise((resolve, reject) => {
        const request = work(database.transaction(store, mode).objectStore(store));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
};

// everything indexed, kept in memory after the first read (searching is then instant)
let memory: IndexedVideo[] | null = null;
const loadAll = async () => {
    if (memory) return memory;
    try {
        const all = await run<IndexedVideo[]>('videos', 'readonly', (store) => store.getAll());
        memory = (all || []).filter((video) => Date.now() - video.at < KEEP_MS);
    } catch {
        memory = [];
    }
    return memory;
};
const known = async (videoId: string) => {
    const all = await loadAll();
    if (all.some((video) => video.videoId === videoId)) return true;
    try {
        const missing = await run<Missing | undefined>('missing', 'readonly', (store) => store.get(videoId));
        return Boolean(missing && Date.now() - missing.at < MISSING_MS);
    } catch {
        return false;
    }
};

// ---------- change listeners (so the search updates while titles are indexed)
const listeners = new Set<() => void>();
export const onIndexChange = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};
const changed = () => listeners.forEach((listener) => listener());

// ---------- subtitles
const CUE = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->/;
const NOT_DIALOGUE = /opensubtitles|subtitle|synced|corrected by|www\.|\.com\b|\.org\b|addic7ed|subscene|advertise/i;
export const parseSubtitles = (text: string): MomentLine[] => {
    const lines: MomentLine[] = [];
    text.replace(/\r/g, '').split(/\n\s*\n/).forEach((block) => {
        const match = CUE.exec(block);
        if (!match) return;
        const words = block.slice(block.indexOf('\n', match.index) + 1)
            .replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
        if (!words || NOT_DIALOGUE.test(words)) return;
        const start = ((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000 + Number(match[4].padEnd(3, '0'));
        lines.push([start, words.slice(0, 300)]);
    });
    return lines.sort((a, b) => a[0] - b[0]);
};

const getText = async (url: string) => {
    try {
        const response = await fetch(url);
        if (response.ok) return await response.text();
    } catch {
        // blocked by the browser: try through the app server
    }
    const response = await fetch(`${window.location.origin}/dzmz/proxy?url=${encodeURIComponent(url)}`, { headers: { 'x-dzmz': '1' } });
    return response.ok ? response.text() : '';
};

const fetchLines = async (type: string, videoId: string): Promise<MomentLine[] | null> => {
    const response = await fetch(`${SUBTITLES}/subtitles/${type}/${encodeURIComponent(videoId)}.json`);
    if (!response.ok) return null;
    const json = await response.json();
    const tracks: any[] = Array.isArray(json?.subtitles) ? json.subtitles : [];
    const english = tracks.filter((track) => typeof track?.url === 'string' && /^(eng|en|english)$/i.test(String(track.lang ?? '')));
    for (const track of english.slice(0, 2)) {
        const lines = parseSubtitles(await getText(track.url).catch(() => ''));
        if (lines.length >= 30) return lines;
    }
    return null;
};

// ---------- which videos of a title to index
const episodeLabel = (videoId: string) => {
    const parts = videoId.split(':');
    return parts.length >= 3 ? `S${parts[parts.length - 2]} E${parts[parts.length - 1]}` : null;
};
const showEpisodes = async (id: string): Promise<string[]> => {
    const response = await fetch(`${CINEMETA}/meta/series/${encodeURIComponent(id)}.json`);
    const json = response.ok ? await response.json() : null;
    const videos: any[] = Array.isArray(json?.meta?.videos) ? json.meta.videos : [];
    // the first season (or the first one with episodes), up to 10 episodes
    const aired = videos.filter((video) => typeof video?.id === 'string' && Number(video.season) > 0 && (!video.released || new Date(video.released).getTime() < Date.now()));
    const season = aired.length > 0 ? Math.min(...aired.map((video) => Number(video.season))) : null;
    return aired.filter((video) => Number(video.season) === season)
        .sort((a, b) => Number(a.episode) - Number(b.episode))
        .slice(0, 10)
        .map((video) => video.id);
};

// ---------- background indexing queue
const queue: TitleToIndex[] = [];
const queued = new Set<string>();
let working = 0;
const MAX_WORKING = 2;
let indexingNow = 0;
export const indexingCount = () => queue.length + indexingNow;

const indexVideo = async (title: TitleToIndex, videoId: string) => {
    if (await known(videoId)) return;
    let lines: MomentLine[] | null = null;
    try {
        lines = await fetchLines(title.type, videoId);
    } catch {
        return; // offline or blocked: try again another time
    }
    if (!lines) {
        await run('missing', 'readwrite', (store) => store.put({ videoId, at: Date.now() })).catch(() => undefined);
        return;
    }
    const video: IndexedVideo = {
        videoId, id: title.id, type: title.type, name: title.name, poster: title.poster ?? null,
        episode: title.type === 'series' ? episodeLabel(videoId) : null, lines, at: Date.now(),
    };
    await run('videos', 'readwrite', (store) => store.put(video)).catch(() => undefined);
    const all = await loadAll();
    const index = all.findIndex((other) => other.videoId === videoId);
    if (index >= 0) all[index] = video;
    else all.push(video);
    changed();
};

const work = async () => {
    if (working >= MAX_WORKING) return;
    const title = queue.shift();
    if (!title) return;
    working++;
    indexingNow++;
    try {
        const videoIds = title.videoIds && title.videoIds.length > 0 ? title.videoIds
            : title.type === 'series' ? await showEpisodes(title.id).catch(() => [] as string[]) : [title.id];
        for (const videoId of videoIds) await indexVideo(title, videoId);
    } finally {
        working--;
        indexingNow--;
        queued.delete(`${title.type}:${title.id}`);
        changed();
        window.setTimeout(work, 400);
    }
};

// adds titles to the background index (already indexed ones are skipped)
export const indexTitles = (titles: TitleToIndex[], first = false) => {
    titles.forEach((title) => {
        if (!title || !/^tt\d+$/.test(title.id) || (title.type !== 'movie' && title.type !== 'series')) return;
        const key = `${title.type}:${title.id}`;
        if (queued.has(key)) return;
        queued.add(key);
        if (first) queue.unshift(title);
        else queue.push(title);
    });
    changed();
    for (let i = 0; i < MAX_WORKING; i++) work();
};

// ---------- searching
const normalize = (text: string) => text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export const indexedCount = async () => {
    const all = await loadAll();
    return new Set(all.map((video) => `${video.type}:${video.id}`)).size;
};

// lines that contain everything typed (also across two lines in a row); best: one per video
export const searchMoments = async (query: string, limit = 60): Promise<Moment[]> => {
    const wanted = normalize(query);
    if (wanted.length < 3) return [];
    const all = await loadAll();
    const results: Moment[] = [];
    all.forEach((video) => {
        let first: MomentLine | null = null;
        let count = 0;
        const normalized = video.lines.map(([, words]) => normalize(words));
        for (let i = 0; i < video.lines.length; i++) {
            const here = normalized[i].includes(wanted);
            // split over two lines in a row (only when neither line has it on its own)
            const across = !here && i + 1 < video.lines.length && !normalized[i + 1].includes(wanted) &&
                `${normalized[i]} ${normalized[i + 1]}`.includes(wanted);
            if (here || across) {
                count++;
                if (!first) first = across ? [video.lines[i][0], `${video.lines[i][1]} ${video.lines[i + 1][1]}`] : video.lines[i];
            }
        }
        if (first) {
            results.push({
                videoId: video.videoId, id: video.id, type: video.type, name: video.name, poster: video.poster,
                episode: video.episode, time: first[0], text: first[1], count,
            });
        }
    });
    return results.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
};

// ---------- jumping to the moment: the player starts there
const PENDING = 'dzmz-moment-start';
export const setMomentStart = (videoId: string, time: number) => {
    try {
        sessionStorage.setItem(PENDING, JSON.stringify({ videoId, time, at: Date.now() }));
    } catch {
        // ignore
    }
};
// the time to start at for this video (asked for in the last 30 minutes), or null
export const momentStartFor = (videoId: string | null | undefined): number | null => {
    try {
        const pending = JSON.parse(sessionStorage.getItem(PENDING) || 'null');
        if (pending && pending.videoId === videoId && Date.now() - pending.at < 30 * 60000 && Number.isFinite(pending.time)) {
            return Math.max(0, pending.time - 2000); // a moment before the line
        }
    } catch {
        // ignore
    }
    return null;
};
export const clearMomentStart = () => {
    try {
        sessionStorage.removeItem(PENDING);
    } catch {
        // ignore
    }
};

export const formatTime = (ms: number) => {
    const total = Math.floor(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
