import { createLocalStore } from './localStore';

// On/off switches for DZMZ STREAMZ extras (Settings -> Interface -> DZMZ extras).
export type WallStyle = 'wall' | 'flat' | 'carousel' | 'rain' | 'backdrops' | 'starfield' | 'aurora';

export const WALL_STYLES: { value: WallStyle, label: string }[] = [
    { value: 'wall', label: '3D poster wall' },
    { value: 'flat', label: 'Flat poster wall' },
    { value: 'carousel', label: 'Spinning poster carousel' },
    { value: 'rain', label: 'Falling posters' },
    { value: 'backdrops', label: 'Movie scenes slideshow' },
    { value: 'starfield', label: 'Warp-speed starfield' },
    { value: 'aurora', label: 'Aurora glow' },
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
