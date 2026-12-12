// Where a movie's end credits start (milliseconds), found two ways and remembered per movie:
//  - the picture: the app server looks at tiny frames from the end of the movie; credits are
//    mostly dark with little colour (white text on black)
//  - the subtitles: the talking stops right before the credits
// Used by the end-credits movie suggestion in the player.

const REMEMBERED_KEY = 'dzmz-credits-start';

const rememberedKey = (id: string, durationMs: number) => `${id}:${Math.round(durationMs / 60000)}`;
const readRemembered = (): Record<string, number> => {
    try {
        const map = JSON.parse(localStorage.getItem(REMEMBERED_KEY) ?? '{}');
        return map && typeof map === 'object' ? map : {};
    } catch {
        return {};
    }
};
export const getRememberedCredits = (id: string, durationMs: number): number | null => {
    const value = readRemembered()[rememberedKey(id, durationMs)];
    return typeof value === 'number' && value > 0 ? value : null;
};
export const rememberCredits = (id: string, durationMs: number, start: number) => {
    try {
        const map = readRemembered();
        map[rememberedKey(id, durationMs)] = Math.round(start);
        const keys = Object.keys(map);
        if (keys.length > 2000) keys.slice(0, keys.length - 2000).forEach((key) => delete map[key]);
        localStorage.setItem(REMEMBERED_KEY, JSON.stringify(map));
    } catch {
        // only a speed-up
    }
};

// ---------------- the picture (done by the app server with ffmpeg) ----------------
const pictureCheck = async (streamUrl: string, durationMs: number): Promise<number | null> => {
    const response = await fetch(`${window.location.origin}/dzmz/credits?url=${encodeURIComponent(streamUrl)}&duration=${Math.round(durationMs)}`, { headers: { 'x-dzmz': '1' } });
    if (!response.ok) return null;
    const body = await response.json().catch(() => null);
    return body && typeof body.start === 'number' ? body.start : null;
};

// ---------------- the subtitles ----------------
type Track = { lang?: string, url?: string | null };
const CUE_TIME = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/g;
// lines that are about the subtitles themselves, often put at the very end
const SUBTITLE_CREDIT = /subtitle|synced|corrected|opensubtitles|www\.|\.com|\.org|addic7ed|subscene|advertise/i;
const toMs = (h: string, m: string, s: string, ms: string) => ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(ms.padEnd(3, '0'));

// when the talking ends: the last line before a long quiet stretch near the end of the movie
export const dialogueEnd = (text: string, durationMs: number): number | null => {
    const cues: { start: number, end: number }[] = [];
    const blocks = text.replace(/\r/g, '').split(/\n\s*\n/);
    blocks.forEach((block) => {
        CUE_TIME.lastIndex = 0;
        const match = CUE_TIME.exec(block);
        if (!match) return;
        const words = block.slice(match.index + match[0].length).trim();
        if (!words || SUBTITLE_CREDIT.test(words)) return;
        cues.push({ start: toMs(match[1], match[2], match[3], match[4]), end: toMs(match[5], match[6], match[7], match[8]) });
    });
    if (cues.length < 20) return null;
    cues.sort((a, b) => a.start - b.start);
    for (let index = 0; index < cues.length - 1; index++) {
        const gap = cues[index + 1].start - cues[index].end;
        // a quiet stretch of 90 s+ in the last part of the movie: the talking has ended
        if (gap >= 90000 && cues[index].end >= durationMs * 0.75) return cues[index].end;
    }
    const last = cues[cues.length - 1].end;
    return last >= durationMs * 0.75 ? last : null;
};

const subtitlesCheck = async (tracks: Track[], durationMs: number): Promise<number | null> => {
    const withUrl = tracks.filter((track) => typeof track.url === 'string' && /^https?:/i.test(track.url as string));
    const english = withUrl.filter((track) => /^(en|eng|english)$/i.test(track.lang ?? ''));
    for (const track of [...english, ...withUrl].slice(0, 3)) {
        const url = track.url as string;
        const text = await fetch(url).then((response) => (response.ok ? response.text() : ''))
            .catch(() => fetch(`${window.location.origin}/dzmz/proxy?url=${encodeURIComponent(url)}`, { headers: { 'x-dzmz': '1' } }).then((response) => (response.ok ? response.text() : '')).catch(() => ''));
        const end = text ? dialogueEnd(text, durationMs) : null;
        if (end !== null) return end;
    }
    return null;
};

// ---------------- both together ----------------
export const detectCredits = async (options: { streamUrl: string | null, durationMs: number, subtitles: Track[] }): Promise<number | null> => {
    const { streamUrl, durationMs, subtitles } = options;
    const [picture, talkEnds] = await Promise.all([
        streamUrl ? pictureCheck(streamUrl, durationMs).catch(() => null) : Promise.resolve(null),
        subtitlesCheck(subtitles, durationMs).catch(() => null),
    ]);
    if (picture !== null && talkEnds !== null) {
        // the picture says credits while people are still talking for a while: a dark scene
        // fooled it - the end of the talking is the better answer
        if (picture < talkEnds - 30000) return talkEnds + 5000;
        return picture;
    }
    if (picture !== null) return picture;
    if (talkEnds !== null) return talkEnds + 5000;
    return null;
};
