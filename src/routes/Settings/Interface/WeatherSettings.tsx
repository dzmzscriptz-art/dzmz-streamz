import React from 'react';
import { Toggle } from 'stremio/components';
import { usePlatform } from 'stremio/common/Platform';
import { describe, findPlaces, moodFor, myPosition, setWeatherSettings, useWeather, useWeatherSettings, type Place } from 'stremio/common/weather';
import { Group, Row, RowButton } from '../components';
import styles from './ProfilePicture.less';

// Weather picks: off until turned on; the place stays on this PC
const WeatherSettings = () => {
    const platform = usePlatform();
    const settings = useWeatherSettings();
    const weather = useWeather();
    const [query, setQuery] = React.useState('');
    const [results, setResults] = React.useState<Place[] | null>(null);
    const [status, setStatus] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);

    const search = async () => {
        if (!query.trim() || busy) return;
        setBusy(true);
        setStatus('Looking...');
        try {
            const found = await findPlaces(query);
            setResults(found);
            setStatus(found.length === 0 ? 'No place found with that name.' : 'Pick your place:');
        } catch (error) {
            setStatus(error instanceof Error ? error.message : String(error));
        }
        setBusy(false);
    };
    const choose = (place: Place) => {
        setWeatherSettings({ place });
        setResults(null);
        setQuery('');
        setStatus(`Set to ${place.name}.`);
    };
    const useLocation = async () => {
        setBusy(true);
        setStatus("Asking for this PC's location...");
        try {
            choose(await myPosition());
        } catch (error) {
            setStatus(error instanceof Error ? error.message : String(error));
        }
        setBusy(false);
    };

    const now = weather ? describe(weather) : null;
    return (
        <Group
            rowId={'weather'}
            title={'Weather'}
            description={'Your local weather picks a row on the Board, like "Rainy Day Comfort Movies" or "Late-Night Storm Thrillers". Off until you turn it on; your place stays on this PC.'}
        >
            <Row rowId={'weatherEnabled'} label={'Weather picks on the Board'} description={'Adds a row at the top of the Board that matches the weather and time of day where you are.'}>
                <Toggle aria-label={'Weather picks on the Board'} checked={settings.enabled} onClick={() => setWeatherSettings({ enabled: !settings.enabled })} />
            </Row>
            {
                settings.enabled || settings.share ?
                    <>
                        <Row
                            rowId={'weatherPlace'}
                            label={'Your place'}
                            description={status ?? (settings.place ?
                                `${settings.place.name}${weather && now ? `: ${now.emoji} ${now.text}, ${weather.temp}°${weather.unit} - Board row: ${moodFor(weather).title}` : ''}`
                                :
                                "Type your city (or use this PC's location) so the app knows your weather.")}
                            control={'wide'}
                        >
                            <div className={styles['name-row']}>
                                <input
                                    className={styles['name-input']}
                                    value={query}
                                    placeholder={'City, e.g. Chicago'}
                                    onChange={(event) => setQuery(event.target.value)}
                                    onKeyDown={(event) => {
                                        event.stopPropagation();
                                        if (event.key === 'Enter') search();
                                    }}
                                />
                                <RowButton label={'Search'} disabled={busy || !query.trim()} onClick={search} />
                                <RowButton label={'Use my location'} disabled={busy} onClick={useLocation} />
                            </div>
                        </Row>
                        {
                            results && results.length > 0 ?
                                results.map((place) => (
                                    <Row key={`${place.lat},${place.lon}`} rowId={`weatherPick-${place.lat}-${place.lon}`} label={place.name}>
                                        <RowButton label={'Choose'} onClick={() => choose(place)} />
                                    </Row>
                                ))
                                :
                                null
                        }
                        <Row rowId={'weatherShare'} label={'Share my weather with friends'} description={'Friends see your weather and town next to your name (only the place you set here). Same switch as in Friends & privacy.'}>
                            <Toggle aria-label={'Share my weather with friends'} checked={settings.share} onClick={() => setWeatherSettings({ share: !settings.share })} />
                        </Row>
                        <Row rowId={'weatherCredit'} label={'Weather data by Open-Meteo.com'} description={'Free weather service, no account needed.'}>
                            <RowButton label={'Open-Meteo.com'} onClick={() => platform.openExternal('https://open-meteo.com/')} />
                        </Row>
                    </>
                    :
                    null
            }
        </Group>
    );
};

export default WeatherSettings;
