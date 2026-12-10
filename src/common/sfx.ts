// Tiny synthesized sound effects (no audio files): intro whoosh, wheel tick,
// achievement chime. Browsers may block sound until the first click; then
// these simply stay quiet.

let audio: AudioContext | null = null;

const context = (): AudioContext | null => {
    try {
        if (audio === null) {
            const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
            if (!Ctor) return null;
            audio = new Ctor();
        }
        if (audio.state === 'suspended') audio.resume().catch(() => {});
        return audio;
    } catch {
        return null;
    }
};

export const soundReady = () => context()?.state === 'running';

const noiseBuffer = (ctx: AudioContext, seconds: number) => {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
};

// filtered noise sweeping up + a low boom
export const playWhoosh = (volume = 0.5) => {
    const ctx = context();
    if (!ctx) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer(ctx, 1.6);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(3200, now + 0.9);
    filter.frequency.exponentialRampToValueAtTime(600, now + 1.5);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.exponentialRampToValueAtTime(volume, now + 0.75);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);
    noise.connect(filter).connect(noiseGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 1.6);

    const boom = ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(90, now + 0.8);
    boom.frequency.exponentialRampToValueAtTime(38, now + 1.8);
    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.0001, now + 0.78);
    boomGain.gain.exponentialRampToValueAtTime(volume * 0.9, now + 0.85);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.9);
    boom.connect(boomGain).connect(ctx.destination);
    boom.start(now + 0.78);
    boom.stop(now + 2);
};

export const playTick = (volume = 0.15) => {
    const ctx = context();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1500, now);
    osc.frequency.exponentialRampToValueAtTime(600, now + 0.03);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
};

export const playChime = (volume = 0.25) => {
    const ctx = context();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = frequency;
        const gain = ctx.createGain();
        const start = now + index * 0.09;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.65);
    });
};
