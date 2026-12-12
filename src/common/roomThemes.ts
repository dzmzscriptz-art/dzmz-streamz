// Built-in themes for the Watch Party room (no key needed). The host picks one and everyone
// in the party sees it behind the room. Each is plain CSS: layered gradients, some moving.

export type RoomTheme = {
    id: string,
    name: string,
    background: string, // CSS background
    size?: string, // CSS background-size
    motion?: 'drift' | 'twinkle' | 'pulse' | 'scroll',
    position?: string, // CSS background-position
    repeat?: string, // CSS background-repeat
};

export const ROOM_THEMES: RoomTheme[] = [
    {
        id: 'neon-city', name: '🌃 Neon City', motion: 'drift',
        background: 'radial-gradient(circle at 20% 30%, rgba(255,43,214,0.55), transparent 40%), radial-gradient(circle at 80% 20%, rgba(0,229,255,0.45), transparent 42%), radial-gradient(circle at 60% 85%, rgba(124,77,255,0.5), transparent 45%), linear-gradient(160deg, #0a0820, #120a2e)',
        size: '160% 160%',
    },
    {
        id: 'synthwave', name: '🌅 Synthwave',
        // sun on the horizon, neon grid only on the floor
        background: 'radial-gradient(circle at 50% 100%, #ffd24a 0 9%, #ff5a7a 16%, rgba(255,43,214,0.3) 28%, transparent 45%), repeating-linear-gradient(90deg, rgba(255,43,214,0.22) 0 1px, transparent 1px 72px), repeating-linear-gradient(0deg, rgba(255,43,214,0.22) 0 1px, transparent 1px 46px), linear-gradient(transparent calc(58% - 1px), rgba(255,140,230,0.55) 58%, transparent calc(58% + 2px)), linear-gradient(#10031c 0%, #36094d 50%, #1c0529 58%, #0b0216 100%)',
        size: '100% 58%, 100% 42%, 100% 42%, 100% 100%, 100% 100%',
        position: 'top, bottom, bottom, center, center',
        repeat: 'no-repeat',
    },
    {
        id: 'starry', name: '✨ Starry Night', motion: 'twinkle',
        background: 'radial-gradient(1.5px 1.5px at 20px 30px, #fff, transparent), radial-gradient(1px 1px at 90px 120px, #cfe8ff, transparent), radial-gradient(1.5px 1.5px at 160px 60px, #fff, transparent), radial-gradient(1px 1px at 210px 170px, #ffe9c4, transparent), radial-gradient(1px 1px at 50px 190px, #fff, transparent), radial-gradient(ellipse at 70% 20%, rgba(80,60,180,0.45), transparent 55%), linear-gradient(180deg, #050816, #0b1230)',
        size: '240px 240px, 240px 240px, 240px 240px, 240px 240px, 240px 240px, 100% 100%, 100% 100%',
    },
    {
        id: 'aurora', name: '🌌 Aurora', motion: 'drift',
        background: 'radial-gradient(ellipse at 30% 20%, rgba(57,255,136,0.45), transparent 50%), radial-gradient(ellipse at 70% 35%, rgba(0,180,216,0.45), transparent 50%), radial-gradient(ellipse at 50% 60%, rgba(124,77,255,0.4), transparent 55%), linear-gradient(180deg, #02101a, #061a24 60%, #020b12)',
        size: '180% 180%',
    },
    {
        id: 'cinema', name: '🎭 Cinema Curtains', motion: 'pulse',
        background: 'radial-gradient(ellipse at 50% 0%, rgba(255,210,140,0.35), transparent 55%), repeating-linear-gradient(90deg, #4a0610 0 18px, #7a0c1c 30px, #4a0610 46px), linear-gradient(#200206, #0c0103)',
    },
    {
        id: 'galaxy', name: '🪐 Galaxy', motion: 'drift',
        background: 'radial-gradient(ellipse at 35% 45%, rgba(255,90,200,0.4), transparent 45%), radial-gradient(ellipse at 65% 55%, rgba(90,110,255,0.45), transparent 50%), radial-gradient(1px 1px at 40px 60px, #fff, transparent), radial-gradient(1px 1px at 130px 20px, #fff, transparent), radial-gradient(1px 1px at 180px 150px, #fff, transparent), linear-gradient(135deg, #07021a, #160433)',
        size: '170% 170%, 170% 170%, 200px 200px, 200px 200px, 200px 200px, 100% 100%',
    },
    {
        id: 'ocean', name: '🌊 Deep Ocean', motion: 'drift',
        background: 'radial-gradient(ellipse at 30% 10%, rgba(0,229,255,0.35), transparent 45%), radial-gradient(ellipse at 75% 30%, rgba(0,120,255,0.35), transparent 50%), linear-gradient(180deg, #02203a, #011326 55%, #000814)',
        size: '170% 170%',
    },
    {
        id: 'lava', name: '🌋 Lava Lamp', motion: 'drift',
        background: 'radial-gradient(circle at 25% 70%, rgba(255,90,0,0.6), transparent 35%), radial-gradient(circle at 70% 30%, rgba(255,40,80,0.55), transparent 38%), radial-gradient(circle at 55% 80%, rgba(255,176,0,0.45), transparent 35%), linear-gradient(160deg, #1a0302, #2a0806)',
        size: '180% 180%',
    },
    {
        id: 'matrix', name: '💚 Matrix', motion: 'scroll',
        background: 'repeating-linear-gradient(90deg, rgba(0,255,65,0.10) 0 2px, transparent 2px 22px), repeating-linear-gradient(180deg, rgba(0,255,65,0.16) 0 1px, transparent 1px 8px), radial-gradient(ellipse at 50% 30%, rgba(0,255,65,0.25), transparent 60%), linear-gradient(#000a02, #001a06)',
    },
    {
        id: 'fireplace', name: '🔥 Cozy Fireplace', motion: 'pulse',
        background: 'radial-gradient(ellipse at 50% 110%, rgba(255,140,0,0.65), transparent 45%), radial-gradient(ellipse at 30% 100%, rgba(255,60,0,0.45), transparent 40%), radial-gradient(ellipse at 70% 100%, rgba(255,190,60,0.35), transparent 40%), linear-gradient(#140905, #241008)',
    },
    {
        id: 'popcorn', name: '🍿 Popcorn Night',
        background: 'radial-gradient(ellipse at 50% 40%, rgba(255,230,160,0.2), transparent 60%), repeating-linear-gradient(90deg, rgba(200,20,40,0.45) 0 40px, rgba(255,240,220,0.08) 40px 80px), linear-gradient(#14060a, #0b0306)',
    },
    {
        id: 'vaporwave', name: '🌴 Vaporwave', motion: 'drift',
        background: 'radial-gradient(circle at 30% 30%, rgba(255,126,219,0.5), transparent 40%), radial-gradient(circle at 75% 60%, rgba(0,255,234,0.4), transparent 45%), linear-gradient(135deg, #2b0f4c, #1a0b2e 60%, #0d2a3a)',
        size: '170% 170%',
    },
];

export const roomTheme = (id: unknown): RoomTheme | null => (typeof id === 'string' ? ROOM_THEMES.find((theme) => theme.id === id) ?? null : null);
export const isRoomTheme = (id: unknown): id is string => roomTheme(id) !== null;
