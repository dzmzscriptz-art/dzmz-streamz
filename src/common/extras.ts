import { createLocalStore } from './localStore';

// On/off switches for DZMZ STREAMZ extras (Settings -> Interface -> DZMZ extras).
export type WallStyle = 'wall' | 'flat' | 'rain';

export const WALL_STYLES: { value: WallStyle, label: string }[] = [
    { value: 'wall', label: '3D poster wall' },
    { value: 'flat', label: 'Flat poster wall' },
    { value: 'rain', label: 'Falling posters' },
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
    creditsRec: boolean,
    soundtrack: boolean,
    partyGifs: boolean,
    partyWallpapers: boolean,
    addonAutoUpdate: boolean,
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
    creditsRec: true,
    soundtrack: true,
    partyGifs: true,
    partyWallpapers: true,
    addonAutoUpdate: true,
});

export const getExtras = store.get;
export const setExtras = (changes: Partial<Extras>) => store.set((current) => ({ ...current, ...changes }));
export const useExtras = store.use;
