import { createLocalStore } from './localStore';

// Shows the user turned the bell on for. By default the inbox only lists these
// (Stremio itself turns notifications on for every show in the Library).
type NotifySettings = { shows: string[], showAll: boolean };

const store = createLocalStore<NotifySettings>('dzmz-notify-shows', { shows: [], showAll: false });

export const useNotifyShows = store.use;
export const getNotifyShows = store.get;

export const setShowNotify = (metaId: string, on: boolean) => store.set((current) => ({
    ...current,
    shows: on ? Array.from(new Set([...current.shows, metaId])) : current.shows.filter((id) => id !== metaId),
}));

export const setShowAll = (showAll: boolean) => store.set((current) => ({ ...current, showAll }));
