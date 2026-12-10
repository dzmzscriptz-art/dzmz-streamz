import { createLocalStore } from './localStore';
import type { MetaPreview } from './cinemeta';

// Swipe deck: liked cards ("Your Swipes") and every card already seen.
export type SwipedItem = MetaPreview & { swipedAt: number };
type SwipeData = { liked: SwipedItem[], seen: string[] };

const store = createLocalStore<SwipeData>('dzmz-swipes', { liked: [], seen: [] });
export const useSwipes = store.use;
export const getSwipes = store.get;

const MAX_SEEN = 5000;

export const markSeen = (item: MetaPreview, liked: boolean) => store.set((current) => {
    const seen = current.seen.includes(item.id) ? current.seen : [...current.seen, item.id].slice(-MAX_SEEN);
    const withoutItem = current.liked.filter((entry) => entry.id !== item.id);
    return {
        seen,
        liked: liked ? [{ ...item, swipedAt: Date.now() }, ...withoutItem] : withoutItem,
    };
});

export const undoSwipe = (id: string) => store.set((current) => ({
    seen: current.seen.filter((seenId) => seenId !== id),
    liked: current.liked.filter((entry) => entry.id !== id),
}));

export const removeLiked = (id: string) => store.set((current) => ({
    ...current,
    liked: current.liked.filter((entry) => entry.id !== id),
}));

export const resetSeen = () => store.set((current) => ({ ...current, seen: current.liked.map((entry) => entry.id) }));
