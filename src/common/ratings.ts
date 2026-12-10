import { createLocalStore } from './localStore';

// Your own ratings, 1-10 (shown as five stars with halves). Kept on this PC.
const store = createLocalStore<Record<string, number>>('dzmz-ratings', {});

export const useRatings = store.use;
export const getRatings = store.get;
export const getRating = (id: string): number | null => {
    const value = store.get()[id];
    return typeof value === 'number' && value >= 1 && value <= 10 ? value : null;
};
export const setRating = (id: string, rating: number | null) => {
    store.set((current) => {
        const next = { ...current };
        if (rating === null || rating < 1) delete next[id];
        else next[id] = Math.max(1, Math.min(10, Math.round(rating)));
        return next;
    });
};
