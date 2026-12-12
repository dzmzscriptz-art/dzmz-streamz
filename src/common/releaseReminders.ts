import { createLocalStore } from './localStore';

// "Notify me when it's out": titles picked from Coming soon (right-click). When the release
// date arrives they show up in the notification bell until opened or cleared.

export type Reminder = {
    id: string, // IMDb id (tt…) or "search:<name>"
    type: 'movie' | 'series',
    name: string,
    poster: string | null,
    released: string | null, // YYYY-MM-DD
    note?: string,
};

const store = createLocalStore<Reminder[]>('dzmz-release-reminders', []);
export const useReminders = store.use;

const clean = (list: unknown): Reminder[] => (Array.isArray(list) ? list : [])
    .filter((item: any) => item && typeof item.id === 'string' && typeof item.name === 'string');

export const hasReminder = (list: Reminder[], id: string) => clean(list).some((item) => item.id === id);

export const addReminder = (item: Reminder) => store.set((current) => [
    ...clean(current).filter((other) => other.id !== item.id),
    { id: item.id, type: item.type === 'series' ? 'series' : 'movie', name: item.name, poster: item.poster ?? null, released: item.released ?? null, note: item.note },
]);

export const removeReminder = (id: string) => store.set((current) => clean(current).filter((item) => item.id !== id));

const today = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

// the ones that are out now (release date today or earlier)
export const dueReminders = (list: Reminder[]) => {
    const now = today();
    return clean(list)
        .filter((item) => typeof item.released === 'string' && item.released.length === 10 && item.released <= now)
        .sort((a, b) => (b.released || '').localeCompare(a.released || ''));
};
