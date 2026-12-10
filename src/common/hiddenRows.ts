import { createLocalStore } from './localStore';

// Board rows you chose to hide (e.g. a library catalog from an add-on). Kept on this PC.
export type HiddenRow = { key: string, label: string };

const store = createLocalStore<HiddenRow[]>('dzmz-hidden-rows', []);

export const useHiddenRows = store.use;
export const rowKey = (catalog: any): string | null => {
    const link = catalog?.deepLinks?.discover;
    return typeof link === 'string' && link.length > 0 ? link : null;
};
export const hideRow = (key: string, label: string) => store.set((list) => (list.some((row) => row.key === key) ? list : list.concat({ key, label: label || 'Row' })));
export const showRow = (key: string) => store.set((list) => list.filter((row) => row.key !== key));
