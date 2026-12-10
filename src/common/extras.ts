import { createLocalStore } from './localStore';

// On/off switches for DZMZ STREAMZ extras (Settings -> Interface -> DZMZ extras).
export type Extras = {
    intro: boolean,
    introSound: boolean,
    liveWall: boolean,
    binge: boolean,
    bingeCountdown: number,
};

const store = createLocalStore<Extras>('dzmz-extras', {
    intro: true,
    introSound: true,
    liveWall: false,
    binge: false,
    bingeCountdown: 5,
});

export const getExtras = store.get;
export const setExtras = (changes: Partial<Extras>) => store.set((current) => ({ ...current, ...changes }));
export const useExtras = store.use;
