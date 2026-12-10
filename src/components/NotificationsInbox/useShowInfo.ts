import { useEffect, useState } from 'react';

// Notifications only carry ids (show "tt0944947", episode "tt0944947:8:6"),
// so names, posters and episode titles are looked up from Cinemeta and kept
// on this device.

export type EpisodeInfo = { season: number | null, episode: number | null, title: string | null };
export type ShowInfo = { name: string | null, poster: string | null, episodes: Record<string, EpisodeInfo>, at: number };

const STORAGE_KEY = 'dzmz-show-info';
const CINEMETA = 'https://v3-cinemeta.strem.io';
const REFRESH_AFTER = 6 * 60 * 60 * 1000;

const readCache = (): Record<string, ShowInfo> => {
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
        return stored && typeof stored === 'object' ? stored : {};
    } catch {
        return {};
    }
};

const writeCache = (cache: Record<string, ShowInfo>) => {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
    } catch {
        // ignore
    }
};

// "tt123:2:5" -> season 2, episode 5
export const parseEpisodeId = (videoId: string): EpisodeInfo => {
    const parts = videoId.split(':');
    // anime ids look like "kitsu:<show>:<episode>"
    if (parts[0] === 'kitsu') {
        const episode = Number(parts[parts.length - 1]);
        return { season: null, episode: Number.isFinite(episode) ? episode : null, title: null };
    }
    const season = parts.length >= 3 ? Number(parts[parts.length - 2]) : NaN;
    const episode = parts.length >= 2 ? Number(parts[parts.length - 1]) : NaN;
    return {
        season: Number.isFinite(season) ? season : null,
        episode: Number.isFinite(episode) ? episode : null,
        title: null,
    };
};

const inFlight = new Set<string>();

const fetchShow = async (metaId: string, type: string): Promise<ShowInfo | null> => {
    if (!metaId.startsWith('tt')) return null;
    const response = await fetch(`${CINEMETA}/meta/${encodeURIComponent(type)}/${encodeURIComponent(metaId)}.json`);
    if (!response.ok) return null;
    const body = await response.json();
    const meta = body?.meta;
    if (!meta) return null;
    const episodes: Record<string, EpisodeInfo> = {};
    (Array.isArray(meta.videos) ? meta.videos : []).forEach((video: any) => {
        if (typeof video?.id === 'string') {
            episodes[video.id] = {
                season: typeof video.season === 'number' ? video.season : null,
                episode: typeof video.episode === 'number' ? video.episode : (typeof video.number === 'number' ? video.number : null),
                title: typeof video.name === 'string' ? video.name : (typeof video.title === 'string' ? video.title : null),
            };
        }
    });
    return { name: meta.name ?? null, poster: meta.poster ?? null, episodes, at: Date.now() };
};

// keeps only the episodes we need, so the saved data stays small
const trim = (info: ShowInfo, videoIds: string[]): ShowInfo => ({
    ...info,
    episodes: Object.fromEntries(videoIds.filter((id) => info.episodes[id]).map((id) => [id, info.episodes[id]])),
});

const useShowInfo = (wanted: { metaId: string, videoIds: string[] }[]) => {
    const [cache, setCache] = useState<Record<string, ShowInfo>>(readCache);
    const key = wanted.map(({ metaId, videoIds }) => `${metaId}:${videoIds.join(',')}`).join('|');

    useEffect(() => {
        let cancelled = false;
        const current = readCache();
        const missing = wanted.filter(({ metaId, videoIds }) => {
            const info = current[metaId];
            if (!info) return true;
            const stale = Date.now() - info.at > REFRESH_AFTER;
            return stale && videoIds.some((id) => !info.episodes[id]);
        });

        missing.forEach(({ metaId, videoIds }) => {
            if (inFlight.has(metaId)) return;
            inFlight.add(metaId);
            fetchShow(metaId, 'series')
                .then((info) => {
                    const latest = readCache();
                    latest[metaId] = info ? trim(info, videoIds) : { name: null, poster: null, episodes: {}, at: Date.now() };
                    writeCache(latest);
                    if (!cancelled) setCache({ ...latest });
                })
                .catch(() => {
                    // offline or unknown show: the inbox falls back to the ids
                })
                .finally(() => inFlight.delete(metaId));
        });

        return () => {
            cancelled = true;
        };
    }, [key]);

    return cache;
};

export default useShowInfo;
