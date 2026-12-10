import { createLocalStore } from './localStore';

// Movies and shows on the spin wheel.
export type WheelItem = { id: string, type: string, name: string, poster: string | null };

const store = createLocalStore<WheelItem[]>('dzmz-wheel', []);
export const useWheel = store.use;
export const getWheel = store.get;

export const addToWheel = (item: WheelItem) => store.set((current) => (
    current.some((entry) => entry.id === item.id) ? current : [...current, { id: item.id, type: item.type, name: item.name, poster: item.poster ?? null }]
));
export const removeFromWheel = (id: string) => store.set((current) => current.filter((entry) => entry.id !== id));
export const clearWheel = () => store.set([]);
export const isOnWheel = (id: string) => store.get().some((entry) => entry.id === id);
