import { useEffect, useState } from 'react';
import { createLocalStore } from './localStore';

// Weather picks: the local weather (Open-Meteo - free, no key) picks a Board row like
// "Rainy Day Comfort Movies". Off until turned on in Settings; the place is a city you
// choose (or this PC's location, if allowed) and stays on this PC. Friends see it only if
// "Share my weather with friends" is on.

export type Place = { name: string, lat: number, lon: number };
export type WeatherSettings = { enabled: boolean, place: Place | null, share: boolean };
const store = createLocalStore<WeatherSettings>('dzmz-weather', { enabled: false, place: null, share: false });
export const useWeatherSettings = store.use;
export const getWeatherSettings = store.get;
export const setWeatherSettings = (patch: Partial<WeatherSettings>) => store.set((current) => ({ ...current, ...patch }));

export type Weather = { temp: number, unit: 'F' | 'C', code: number, isDay: boolean, place: string, at: number };

// °F where people use it, °C everywhere else
const fahrenheit = () => {
    try {
        const region = new Intl.Locale(navigator.language).maximize().region;
        return region === 'US' || region === 'LR' || region === 'MM' || region === 'BS' || region === 'KY' || region === 'PW';
    } catch {
        return /-US$/i.test(navigator.language);
    }
};

export const findPlaces = async (query: string): Promise<Place[]> => {
    const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.trim())}&count=6&language=en&format=json`);
    if (!response.ok) throw new Error('could not look that place up');
    const body = await response.json();
    return (Array.isArray(body?.results) ? body.results : []).map((entry: any) => ({
        name: [entry.name, entry.admin1, entry.country_code ?? entry.country].filter(Boolean).join(', '),
        lat: Number(entry.latitude),
        lon: Number(entry.longitude),
    })).filter((place: Place) => Number.isFinite(place.lat) && Number.isFinite(place.lon));
};

// this PC's location (Windows may ask first); rounded, so it is only roughly where you are
export const myPosition = () => new Promise<Place>((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('location is not available here'));
    navigator.geolocation.getCurrentPosition(
        (position) => resolve({ name: 'My location', lat: Math.round(position.coords.latitude * 100) / 100, lon: Math.round(position.coords.longitude * 100) / 100 }),
        () => reject(new Error('location was not allowed - type your city instead')),
        { timeout: 10000, maximumAge: 60 * 60 * 1000 },
    );
});

const memory = new Map<string, Promise<Weather>>();
export const getWeather = (place: Place): Promise<Weather> => {
    const unit: 'F' | 'C' = fahrenheit() ? 'F' : 'C';
    const key = `${place.lat},${place.lon},${unit},${Math.floor(Date.now() / (20 * 60 * 1000))}`;
    let job = memory.get(key);
    if (!job) {
        job = fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,weather_code,is_day${unit === 'F' ? '&temperature_unit=fahrenheit' : ''}&timezone=auto`)
            .then((response) => {
                if (!response.ok) throw new Error('weather not available');
                return response.json();
            })
            .then((body) => ({
                temp: Math.round(Number(body?.current?.temperature_2m)),
                unit,
                code: Number(body?.current?.weather_code) || 0,
                isDay: body?.current?.is_day === 1,
                place: place.name,
                at: Date.now(),
            }));
        memory.set(key, job);
        job.catch(() => memory.delete(key));
    }
    return job;
};

// WMO weather codes -> words and an emoji
export const describe = (weather: { code: number, isDay: boolean }) => {
    const code = weather.code;
    if (code >= 95) return { text: 'Thunderstorm', emoji: '⛈️' };
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { text: 'Snow', emoji: '❄️' };
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { text: code <= 57 ? 'Drizzle' : 'Rain', emoji: '🌧️' };
    if (code === 45 || code === 48) return { text: 'Fog', emoji: '🌫️' };
    if (code === 2 || code === 3) return { text: code === 3 ? 'Cloudy' : 'Partly cloudy', emoji: weather.isDay ? '⛅' : '☁️' };
    return { text: 'Clear', emoji: weather.isDay ? '☀️' : '🌙' };
};

export type Mood = { id: string, title: string, genres: string[] };

// what to watch in this weather, at this hour
export const moodFor = (weather: Weather, hour = new Date().getHours()): Mood => {
    const night = hour >= 20 || hour < 5;
    const { text, emoji } = describe(weather);
    const hot = weather.unit === 'F' ? weather.temp >= 85 : weather.temp >= 29;
    const freezing = weather.unit === 'F' ? weather.temp <= 32 : weather.temp <= 0;
    if (text === 'Thunderstorm') return night ? { id: 'storm-night', title: `${emoji} Late-Night Storm Thrillers`, genres: ['Thriller', 'Horror', 'Mystery'] } : { id: 'storm', title: `${emoji} Stormy Day Thrillers`, genres: ['Thriller', 'Mystery', 'Action'] };
    if (text === 'Snow') return { id: 'snow', title: `${emoji} Snowed In: Cozy Watches`, genres: ['Family', 'Fantasy', 'Romance', 'Animation'] };
    if (text === 'Rain' || text === 'Drizzle') return night ? { id: 'rain-night', title: `${emoji} Rainy Night Mysteries`, genres: ['Mystery', 'Crime', 'Thriller'] } : { id: 'rain', title: `${emoji} Rainy Day Comfort Movies`, genres: ['Comedy', 'Romance', 'Family', 'Animation'] };
    if (text === 'Fog') return night ?
        { id: 'fog-night', title: `${emoji} Foggy Night Chills`, genres: ['Horror', 'Mystery', 'Thriller'] }
        :
        { id: 'fog-day', title: `${emoji} Foggy Day Mysteries`, genres: ['Mystery', 'Crime', 'Thriller'] };
    if (freezing) return { id: 'freezing', title: '🥶 Too Cold to Go Out', genres: ['Comedy', 'Adventure', 'Fantasy'] };
    if (text === 'Clear') {
        if (night) return { id: 'clear-night', title: `${emoji} Clear Night Sci-Fi`, genres: ['Sci-Fi', 'Fantasy', 'Adventure'] };
        if (hot) return { id: 'hot', title: '🔥 Too Hot Outside: Blockbusters', genres: ['Action', 'Adventure', 'Sci-Fi'] };
        return { id: 'sunny', title: `${emoji} Sunny Day Adventures`, genres: ['Adventure', 'Comedy', 'Family'] };
    }
    return night ? { id: 'cloudy-night', title: `${emoji} Late-Night Picks`, genres: ['Crime', 'Drama', 'Thriller'] } : { id: 'cloudy', title: `${emoji} Cloudy Day Dramas`, genres: ['Drama', 'Romance', 'Crime'] };
};

export type MoodItem = { id: string, type: string, name: string, poster: string, posterShape: 'poster', href: string };

// well-rated movies in the mood's genres (Stremio's catalog), in a different order each day
const moodCache = new Map<string, Promise<MoodItem[]>>();
export const moodItems = (mood: Mood): Promise<MoodItem[]> => {
    const day = new Date().toDateString();
    const key = `${mood.id}|${day}`;
    let job = moodCache.get(key);
    if (!job) {
        job = Promise.all(mood.genres.map((genre) => fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/genre=${encodeURIComponent(genre)}.json`)
            .then((response) => (response.ok ? response.json() : null)).catch(() => null)))
            .then((lists) => {
                const seen = new Set<string>();
                const items: MoodItem[] = [];
                const columns = lists.map((list) => (Array.isArray(list?.metas) ? list.metas : [])
                    .filter((meta: any) => meta && typeof meta.id === 'string' && meta.poster && Number(meta.imdbRating) >= 6.5));
                for (let index = 0; columns.some((column) => index < column.length); index++) {
                    columns.forEach((column) => {
                        const meta = column[index];
                        if (!meta || seen.has(meta.id)) return;
                        seen.add(meta.id);
                        items.push({ id: meta.id, type: 'movie', name: meta.name, poster: meta.poster, posterShape: 'poster', href: `#/metadetails/movie/${encodeURIComponent(meta.id)}` });
                    });
                }
                // the same list every time today, a new order tomorrow
                let seed = 0;
                for (const char of key) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
                const pool = items.slice(0, 60);
                for (let index = pool.length - 1; index > 0; index--) {
                    seed = (seed * 1103515245 + 12345) >>> 0;
                    const other = seed % (index + 1);
                    [pool[index], pool[other]] = [pool[other], pool[index]];
                }
                return pool;
            });
        moodCache.set(key, job);
        job.catch(() => moodCache.delete(key));
    }
    return job;
};

// the current weather, refreshed every 20 minutes while something shows it
export const useWeather = (): Weather | null => {
    const settings = useWeatherSettings();
    const [weather, setWeather] = useState<Weather | null>(null);
    const place = settings.enabled ? settings.place : null;
    const placeKey = place ? `${place.lat},${place.lon},${place.name}` : null;
    useEffect(() => {
        setWeather(null);
        if (!place) return undefined;
        let alive = true;
        const load = () => getWeather(place).then((found) => alive && setWeather(found)).catch(() => undefined);
        load();
        const timer = window.setInterval(load, 20 * 60 * 1000);
        return () => {
            alive = false;
            window.clearInterval(timer);
        };
    }, [placeKey]);
    return weather;
};
