import { createLocalStore } from './localStore';

// Watch stats recorded by DZMZ STREAMZ on this device (from the first day this
// version is used). They feed the Stats tab: Wrapped, achievements and streaks.

export type TitleStats = {
    id: string,
    type: string,
    name: string,
    poster: string | null,
    genres: string[],
    seconds: number,
    episodes: number,
    completed: boolean,
    lastWatched: number,
};

export type Stats = {
    since: number,
    days: Record<string, number>,               // yyyy-mm-dd -> seconds watched
    episodesByDay: Record<string, number>,      // yyyy-mm-dd -> episodes finished
    hours: number[],                            // 24 buckets of seconds watched
    titles: Record<string, TitleStats>,
    genres: Record<string, number>,             // genre -> seconds
    finished: Record<string, number>,           // video id -> time finished
    counters: { swipes: number, likes: number, spins: number },
    achievements: Record<string, number>,       // id -> unlocked at
};

const EMPTY: Stats = {
    since: Date.now(),
    days: {},
    episodesByDay: {},
    hours: new Array(24).fill(0),
    titles: {},
    genres: {},
    finished: {},
    counters: { swipes: 0, likes: 0, spins: 0 },
    achievements: {},
};

const store = createLocalStore<Stats>('dzmz-stats', EMPTY);
export const useStats = store.use;
export const getStats = store.get;

export const dayKey = (date: Date = new Date()) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// ------------------------------------------------------------------ achievements

export type Achievement = {
    id: string,
    icon: string,
    name: string,
    description: string,
    check: (stats: Stats, extra: { streak: number, favorites: number }) => boolean,
};

const titlesWithGenre = (stats: Stats, genre: string) => Object.values(stats.titles)
    .filter((title) => title.seconds >= 600 && title.genres.some((g) => g.toLowerCase() === genre.toLowerCase())).length;
const totalSeconds = (stats: Stats) => Object.values(stats.days).reduce((sum, seconds) => sum + seconds, 0);
const maxDay = (record: Record<string, number>) => Object.values(record).reduce((max, value) => Math.max(max, value), 0);

export const ACHIEVEMENTS: Achievement[] = [
    { id: 'first', icon: '🎬', name: 'Lights, Camera…', description: 'Watch your first title', check: (s) => Object.values(s.titles).some((t) => t.seconds >= 60) },
    { id: 'binge', icon: '📺', name: 'Binge Master', description: 'Finish 10 episodes in one day', check: (s) => maxDay(s.episodesByDay) >= 10 },
    { id: 'night-owl', icon: '🦉', name: 'Night Owl', description: 'Watch something past 3 AM', check: (s) => s.hours[3] + s.hours[4] >= 300 },
    { id: 'early-bird', icon: '🌅', name: 'Early Bird', description: 'Watch something between 5 and 8 AM', check: (s) => s.hours[5] + s.hours[6] + s.hours[7] >= 300 },
    { id: 'marathon', icon: '🏃', name: 'Marathon', description: 'Watch 5 hours in a single day', check: (s) => maxDay(s.days) >= 5 * 3600 },
    { id: 'horror', icon: '👻', name: 'Horror Survivor', description: 'Watch 20 horror titles', check: (s) => titlesWithGenre(s, 'Horror') >= 20 },
    { id: 'comedy', icon: '😂', name: 'Class Clown', description: 'Watch 20 comedies', check: (s) => titlesWithGenre(s, 'Comedy') >= 20 },
    { id: 'action', icon: '💥', name: 'Adrenaline Junkie', description: 'Watch 20 action titles', check: (s) => titlesWithGenre(s, 'Action') >= 20 },
    { id: 'scifi', icon: '🚀', name: 'Space Cadet', description: 'Watch 10 sci-fi titles', check: (s) => titlesWithGenre(s, 'Sci-Fi') >= 10 },
    { id: 'romance', icon: '💘', name: 'Hopeless Romantic', description: 'Watch 10 romance titles', check: (s) => titlesWithGenre(s, 'Romance') >= 10 },
    { id: 'explorer', icon: '🧭', name: 'Genre Explorer', description: 'Watch titles from 10 different genres', check: (s) => Object.keys(s.genres).filter((g) => s.genres[g] >= 600).length >= 10 },
    { id: 'hours-10', icon: '⏱️', name: 'Getting Comfy', description: 'Watch 10 hours in total', check: (s) => totalSeconds(s) >= 10 * 3600 },
    { id: 'hours-100', icon: '🛋️', name: 'Couch Legend', description: 'Watch 100 hours in total', check: (s) => totalSeconds(s) >= 100 * 3600 },
    { id: 'streak-3', icon: '🔥', name: 'On Fire', description: 'Watch 3 days in a row', check: (_s, e) => e.streak >= 3 },
    { id: 'streak-7', icon: '🔥', name: 'Week Warrior', description: 'Watch 7 days in a row', check: (_s, e) => e.streak >= 7 },
    { id: 'streak-30', icon: '🌋', name: 'Unstoppable', description: 'Watch 30 days in a row', check: (_s, e) => e.streak >= 30 },
    { id: 'collector', icon: '⭐', name: 'Collector', description: 'Save 25 favorites', check: (_s, e) => e.favorites >= 25 },
    { id: 'swiper', icon: '👆', name: 'Swipe King', description: 'Swipe 100 cards', check: (s) => s.counters.swipes >= 100 },
    { id: 'spinner', icon: '🎡', name: 'Wheel Spinner', description: 'Spin the wheel 10 times', check: (s) => s.counters.spins >= 10 },
];

export const getStreak = (stats: Stats, minimumSeconds = 300) => {
    const day = new Date();
    // today still counts as "in progress": start from yesterday if nothing yet
    if ((stats.days[dayKey(day)] ?? 0) < minimumSeconds) day.setDate(day.getDate() - 1);
    let streak = 0;
    while ((stats.days[dayKey(day)] ?? 0) >= minimumSeconds) {
        streak++;
        day.setDate(day.getDate() - 1);
    }
    return streak;
};

export const ACHIEVEMENT_EVENT = 'dzmz-achievement-unlocked';

const favoritesCount = () => {
    try {
        const stored = JSON.parse(localStorage.getItem('dzmz-favorites') ?? '[]');
        return Array.isArray(stored) ? stored.length : 0;
    } catch {
        return 0;
    }
};

// unlocks anything newly earned and announces it (the pop-up listens for this)
export const checkAchievements = (stats: Stats): Stats => {
    const extra = { streak: getStreak(stats), favorites: favoritesCount() };
    const unlocked = ACHIEVEMENTS.filter((achievement) => !stats.achievements[achievement.id] && achievement.check(stats, extra));
    if (unlocked.length === 0) return stats;
    const now = Date.now();
    const next = { ...stats, achievements: { ...stats.achievements } };
    unlocked.forEach((achievement) => {
        next.achievements[achievement.id] = now;
        window.dispatchEvent(new CustomEvent(ACHIEVEMENT_EVENT, { detail: achievement.id }));
    });
    return next;
};

// ------------------------------------------------------------------ recording

type TitleInfo = { id: string, type: string, name: string, poster: string | null, genres: string[] };

// called every few seconds while something plays
export const recordWatch = (title: TitleInfo, seconds: number) => {
    if (!(seconds > 0) || seconds > 120) return;
    const now = new Date();
    store.set((current) => {
        const day = dayKey(now);
        const previous = current.titles[title.id];
        const hours = current.hours.length === 24 ? [...current.hours] : new Array(24).fill(0);
        hours[now.getHours()] += seconds;
        const genres = { ...current.genres };
        title.genres.forEach((genre) => {
            genres[genre] = (genres[genre] ?? 0) + seconds;
        });
        const next: Stats = {
            ...current,
            days: { ...current.days, [day]: (current.days[day] ?? 0) + seconds },
            hours,
            genres,
            titles: {
                ...current.titles,
                [title.id]: {
                    id: title.id,
                    type: title.type,
                    name: title.name || previous?.name || 'Untitled',
                    poster: title.poster ?? previous?.poster ?? null,
                    genres: title.genres.length > 0 ? title.genres : previous?.genres ?? [],
                    seconds: (previous?.seconds ?? 0) + seconds,
                    episodes: previous?.episodes ?? 0,
                    completed: previous?.completed ?? false,
                    lastWatched: now.getTime(),
                },
            },
        };
        return checkAchievements(next);
    });
};

// called once when a movie or episode is (nearly) finished
export const recordFinished = (title: TitleInfo, videoId: string) => {
    store.set((current) => {
        if (current.finished[videoId]) return current;
        const day = dayKey();
        const previous = current.titles[title.id];
        const isEpisode = title.type === 'series' || videoId !== title.id;
        const finished = { ...current.finished, [videoId]: Date.now() };
        // keep the list from growing forever
        const keys = Object.keys(finished);
        if (keys.length > 3000) keys.slice(0, keys.length - 3000).forEach((key) => delete finished[key]);
        const next: Stats = {
            ...current,
            finished,
            episodesByDay: isEpisode ? { ...current.episodesByDay, [day]: (current.episodesByDay[day] ?? 0) + 1 } : current.episodesByDay,
            titles: previous ? {
                ...current.titles,
                [title.id]: { ...previous, episodes: previous.episodes + (isEpisode ? 1 : 0), completed: true },
            } : current.titles,
        };
        return checkAchievements(next);
    });
};

export const countAction = (counter: keyof Stats['counters']) => {
    store.set((current) => checkAchievements({
        ...current,
        counters: { ...EMPTY.counters, ...current.counters, [counter]: (current.counters?.[counter] ?? 0) + 1 },
    }));
};

export const resetStats = () => store.set({ ...EMPTY, since: Date.now(), hours: new Array(24).fill(0) });

// ------------------------------------------------------------------ wrapped

const PERSONALITIES: Record<string, { name: string, text: string }> = {
    'Action': { name: 'The Adrenaline Junkie', text: 'Explosions, chases and big fights. You like your movies loud.' },
    'Horror': { name: 'The Fearless One', text: 'Lights off, volume up. Nothing scares you, or so you say.' },
    'Comedy': { name: 'The Class Clown', text: 'Life is better laughing. You always pick the funny one.' },
    'Drama': { name: 'The Deep Feeler', text: 'Big stories, big feelings. You are here for the tears.' },
    'Sci-Fi': { name: 'The Future Seeker', text: 'Space, robots and time travel. Your head is in another galaxy.' },
    'Romance': { name: 'The Hopeless Romantic', text: 'You believe in love at first sight and the airport chase.' },
    'Animation': { name: 'The Forever Young', text: 'Cartoons are for everyone, and you know it.' },
    'Thriller': { name: 'The Edge-of-Seat Detective', text: 'Twists, tension and suspense keep you hooked.' },
    'Crime': { name: 'The Mastermind', text: 'Heists, cops and cons. You always spot the culprit first.' },
    'Documentary': { name: 'The Truth Seeker', text: 'Real stories hit different. You love to learn.' },
    'Fantasy': { name: 'The Dreamer', text: 'Dragons, magic and far-away worlds are your happy place.' },
    'Mystery': { name: 'The Puzzle Solver', text: 'Whodunit? You need to know.' },
    'Adventure': { name: 'The Explorer', text: 'Treasure maps and epic journeys. You want to see it all.' },
    'Family': { name: 'The Cozy One', text: 'Blanket, snacks and a feel-good movie. Perfect.' },
};

export const personalityFor = (genre: string | null) => (genre && PERSONALITIES[genre]) || { name: 'The Explorer', text: 'A bit of everything. You are impossible to put in a box.' };

export const wrappedSummary = (stats: Stats) => {
    const year = new Date().getFullYear();
    const yearSeconds = Object.entries(stats.days).filter(([day]) => day.startsWith(String(year))).reduce((sum, [, s]) => sum + s, 0);
    const genres = Object.entries(stats.genres).sort((a, b) => b[1] - a[1]);
    const titles = Object.values(stats.titles).sort((a, b) => b.seconds - a.seconds);
    const shows = Object.values(stats.titles).filter((t) => t.type === 'series').sort((a, b) => (b.episodes - a.episodes) || (b.seconds - a.seconds));
    const peakHour = stats.hours.reduce((best, seconds, hour) => seconds > stats.hours[best] ? hour : best, 0);
    const activeDays = Object.values(stats.days).filter((seconds) => seconds >= 300).length;
    const bestDay = Object.entries(stats.days).sort((a, b) => b[1] - a[1])[0] ?? null;
    return {
        year,
        totalSeconds: totalSeconds(stats),
        yearSeconds,
        genres,
        topGenre: genres[0]?.[0] ?? null,
        titles,
        topShow: shows[0] ?? null,
        peakHour,
        activeDays,
        bestDay,
        personality: personalityFor(genres[0]?.[0] ?? null),
        movies: Object.values(stats.titles).filter((t) => t.type === 'movie').length,
        episodes: Object.values(stats.episodesByDay).reduce((sum, n) => sum + n, 0),
    };
};
