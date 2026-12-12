import React, { useEffect, useState } from 'react';
import classnames from 'classnames';
import { MetaItem, MetaRow } from 'stremio/components';
import { moodFor, moodItems, useWeather, type MoodItem } from 'stremio/common/weather';

// a Board row picked by the local weather (Settings > Weather), e.g. "Rainy Day Comfort Movies"
const WeatherRow = ({ className }: { className?: string }) => {
    const weather = useWeather();
    const [hour, setHour] = useState(() => new Date().getHours());
    useEffect(() => {
        const timer = window.setInterval(() => setHour(new Date().getHours()), 5 * 60 * 1000);
        return () => window.clearInterval(timer);
    }, []);
    const mood = weather ? moodFor(weather, hour) : null;
    const [items, setItems] = useState<MoodItem[]>([]);
    useEffect(() => {
        setItems([]);
        if (!mood) return undefined;
        let alive = true;
        moodItems(mood).then((found) => alive && setItems(found)).catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [mood?.id]);
    if (!weather || !mood || items.length === 0) return null;
    const place = weather.place.split(',')[0];
    return (
        <MetaRow
            className={classnames(className, 'animation-fade-in')}
            title={`${mood.title}  ·  ${weather.temp}°${weather.unit}${place && place !== 'My location' ? ` in ${place}` : ''}`}
            catalog={{ items }}
            itemComponent={MetaItem}
        />
    );
};

export default WeatherRow;
