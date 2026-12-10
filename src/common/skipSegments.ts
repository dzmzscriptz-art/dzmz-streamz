// Where the intro, recap and credits are in an episode (all in milliseconds).
// 1. Stremio's own skip data (when the player has it)
// 2. the free community databases TheIntroDB and IntroDB, asked through the DZMZ app server
// 3. what this PC learned: when you skip an intro by hand, later episodes of that season skip the same part

import { createLocalStore } from './localStore';

export type Segment = { start: number, end: number | null };
export type Segments = { intro: Segment[], recap: Segment[], credits: Segment[], source: string | null };

export const EMPTY_SEGMENTS: Segments = { intro: [], recap: [], credits: [], source: null };

const memory = new Map<string, Promise<Segments>>();

const clean = (list: unknown): Segment[] => (Array.isArray(list) ? list : [])
    .map((entry: any) => ({
        start: typeof entry?.start === 'number' ? entry.start : (typeof entry?.start_ms === 'number' ? entry.start_ms : 0),
        end: typeof entry?.end === 'number' ? entry.end : (typeof entry?.end_ms === 'number' ? entry.end_ms : null),
    }))
    .filter((entry) => entry.end === null || entry.end > entry.start);

const normalize = (body: any, source: string | null): Segments => ({
    intro: clean(body?.intro),
    recap: clean(body?.recap),
    credits: clean(body?.credits),
    source: typeof body?.source === 'string' ? body.source : source,
});

export const fetchSegments = (imdb: string, season: number | null, episode: number | null, durationMs: number | null): Promise<Segments> => {
    if (!/^tt\d{5,9}$/.test(imdb)) return Promise.resolve(EMPTY_SEGMENTS);
    const query = new URLSearchParams({ imdb });
    if (season !== null && episode !== null) {
        query.set('season', String(season));
        query.set('episode', String(episode));
    }
    if (durationMs && durationMs > 0) query.set('duration', String(Math.round(durationMs)));
    const key = `${imdb}:${season}:${episode}:${Math.round((durationMs ?? 0) / 60000)}`;
    let request = memory.get(key);
    if (!request) {
        request = (async () => {
            try {
                const response = await fetch(`${window.location.origin}/dzmz/skip?${query}`);
                if (response.ok) return normalize(await response.json(), null);
            } catch {
                // app server not there (e.g. not on the desktop app): ask TheIntroDB directly
            }
            try {
                const direct = new URLSearchParams({ imdb_id: imdb });
                if (season !== null && episode !== null) {
                    direct.set('season', String(season));
                    direct.set('episode', String(episode));
                }
                if (durationMs && durationMs > 300000) direct.set('duration_ms', String(Math.round(durationMs)));
                const response = await fetch(`https://api.theintrodb.org/v4/media?${direct}`);
                if (response.ok) {
                    const body = await response.json();
                    return normalize({ intro: body.intro, recap: body.recap, credits: body.credits }, 'TheIntroDB');
                }
            } catch {
                // offline or not listed
            }
            return EMPTY_SEGMENTS;
        })();
        memory.set(key, request);
    }
    return request;
};

// ---------- learned from your own skips ----------

const learnedStore = createLocalStore<Record<string, { start: number, end: number, at: number }>>('dzmz-learned-intros', {});
const learnedKey = (imdb: string, season: number) => `${imdb}:${season}`;

export const getLearnedIntro = (imdb: string, season: number | null): Segment | null => {
    if (season === null) return null;
    const entry = learnedStore.get()[learnedKey(imdb, season)];
    return entry ? { start: entry.start, end: entry.end } : null;
};

export const learnIntro = (imdb: string, season: number | null, start: number, end: number) => {
    if (season === null || end - start < 15000 || end - start > 240000) return;
    learnedStore.set((current) => ({ ...current, [learnedKey(imdb, season)]: { start: Math.max(0, start - 2000), end, at: Date.now() } }));
};

export const forgetLearnedIntro = (imdb: string, season: number | null) => {
    if (season === null) return;
    learnedStore.set((current) => {
        const next = { ...current };
        delete next[learnedKey(imdb, season)];
        return next;
    });
};
