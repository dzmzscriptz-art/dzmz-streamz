import { createLocalStore } from './localStore';

// On/off switches for DZMZ STREAMZ extras (Settings -> Interface -> DZMZ extras).
export type WallStyle = 'wall' | 'flat' | 'rain'
    | 'neon-grid' | 'rain-glass' | 'cinema' | 'fireflies' | 'lava' | 'matrix' | 'snow' | 'ocean' | 'constellations' | 'smoke';

export const WALL_STYLES: { value: WallStyle, label: string }[] = [
    { value: 'wall', label: '3D poster wall' },
    { value: 'flat', label: 'Flat poster wall' },
    { value: 'rain', label: 'Falling posters' },
    { value: 'neon-grid', label: 'Neon grid (synthwave)' },
    { value: 'rain-glass', label: 'Rain on glass' },
    { value: 'cinema', label: 'Cinema projector' },
    { value: 'fireflies', label: 'Fireflies' },
    { value: 'lava', label: 'Lava lamp' },
    { value: 'matrix', label: 'Matrix code rain' },
    { value: 'snow', label: 'Snowfall' },
    { value: 'ocean', label: 'Ocean waves' },
    { value: 'constellations', label: 'Constellations' },
    { value: 'smoke', label: 'Smoke' },
];

export type Extras = {
    intro: boolean,
    introSound: boolean,
    liveWall: boolean,
    wallStyle: WallStyle,
    wallFollowMouse: boolean,
    binge: boolean,
    bingeCountdown: number,
    skipIntro: boolean,
    recommendFriends: boolean,
    captureTool: boolean,
    pauseCast: boolean,
};

const store = createLocalStore<Extras>('dzmz-extras', {
    intro: true,
    introSound: true,
    liveWall: false,
    wallStyle: 'wall',
    wallFollowMouse: true,
    binge: false,
    bingeCountdown: 5,
    skipIntro: false,
    recommendFriends: false,
    captureTool: false,
    pauseCast: false,
});

export const getExtras = store.get;
export const setExtras = (changes: Partial<Extras>) => store.set((current) => ({ ...current, ...changes }));
export const useExtras = store.use;
