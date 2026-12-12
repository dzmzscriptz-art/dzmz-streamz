import { useEffect } from 'react';
import { useCore } from 'stremio/core';
import { indexTitles, type TitleToIndex } from 'stremio/common/moments';

// Grows the Moment Search index in the background: a minute after start, what you are
// watching (Continue Watching), then popular movies and shows. A few at a time.
const START_AFTER_MS = 60 * 1000;

const MomentsIndexer = () => {
    const core = useCore();
    useEffect(() => {
        let cancelled = false;
        const timer = window.setTimeout(async () => {
            if (cancelled) return;
            // what you are watching (the episode you are on, and the next ones)
            try {
                const state: any = await core.transport.getState('continue_watching_preview');
                const items: any[] = Array.isArray(state?.items) ? state.items : [];
                const titles: TitleToIndex[] = items.slice(0, 20).map((item) => {
                    const libraryItem = item?.libraryItem ?? item;
                    const id = libraryItem?._id;
                    const type = libraryItem?.type;
                    const current = libraryItem?.state?.video_id;
                    const videoIds = type === 'series' && typeof current === 'string' && current.split(':').length >= 3 ?
                        [0, 1, 2].map((step) => {
                            const parts = current.split(':');
                            parts[parts.length - 1] = String(Number(parts[parts.length - 1]) + step);
                            return parts.join(':');
                        })
                        :
                        undefined;
                    return { id, type, name: libraryItem?.name ?? '', poster: libraryItem?.poster ?? null, videoIds };
                }).filter((title) => typeof title.id === 'string' && title.name);
                if (!cancelled) indexTitles(titles);
            } catch {
                // nothing to add
            }
            // popular movies and shows
            for (const type of ['movie', 'series'] as const) {
                try {
                    const response = await fetch(`https://v3-cinemeta.strem.io/catalog/${type}/top.json`);
                    const json = response.ok ? await response.json() : null;
                    const metas: any[] = Array.isArray(json?.metas) ? json.metas : [];
                    if (!cancelled) {
                        indexTitles(metas.slice(0, type === 'movie' ? 60 : 15).map((meta) => ({
                            id: meta.id, type, name: meta.name, poster: meta.poster ?? null,
                        })));
                    }
                } catch {
                    // try next time
                }
            }
        }, START_AFTER_MS);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, []);
    return null;
};

export default MomentsIndexer;
