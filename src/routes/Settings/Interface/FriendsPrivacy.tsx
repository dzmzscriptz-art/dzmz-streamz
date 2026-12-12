import React from 'react';
import { Toggle } from 'stremio/components';
import { setShareFavorites, setShareLook, setShareRatings, useFriendSettings } from 'stremio/common/friends';
import { setExtras, useExtras } from 'stremio/common/extras';
import { setWeatherSettings, useWeatherSettings } from 'stremio/common/weather';
import { Group, Row } from '../components';

// What friends can see and do. Everything starts off.
const FriendsPrivacy = () => {
    const settings = useFriendSettings();
    const extras = useExtras();
    const weather = useWeatherSettings();
    const shareFavorites = settings.shareFavorites === true;
    const shareRatings = settings.shareRatings === true;
    const summary = shareFavorites && shareRatings ? 'Friends see your favorites with your star ratings.'
        : shareFavorites ? 'Friends see your favorites, without your ratings.'
            : shareRatings ? 'Friends see only the favorites you rated, with your ratings.'
                : 'Friends see nothing - your favorites and ratings are private.';
    return (
        <Group rowId={'friendsPrivacy'} title={'Friends & privacy'} description={summary}>
            <Row
                rowId={'friendsShareFavorites'}
                label={'Friends can see my favorites'}
                description={'Lets friends you have added open your Favorites list.'}
            >
                <Toggle aria-label={'Friends can see my favorites'} checked={shareFavorites} onClick={() => setShareFavorites(!shareFavorites)} />
            </Row>
            <Row
                rowId={'friendsShareRatings'}
                label={'Friends can see my ratings'}
                description={'Shows your star ratings to friends. With favorites off, they only see the titles you rated.'}
            >
                <Toggle aria-label={'Friends can see my ratings'} checked={shareRatings} onClick={() => setShareRatings(!shareRatings)} />
            </Row>
            <Row
                rowId={'friendsShareLook'}
                label={'Friends can see my look'}
                description={'Shares your theme, custom colors, effects, cursor and live wallpaper, so friends can copy it with one click.'}
            >
                <Toggle aria-label={'Friends can see my look'} checked={settings.shareLook === true} onClick={() => setShareLook(!(settings.shareLook === true))} />
            </Row>
            <Row
                rowId={'friendsRecommend'}
                label={'Recommend to friends'}
                description={'Right-click a poster to send it to a friend, and get pop-ups when friends recommend something to you.'}
            >
                <Toggle aria-label={'Recommend to friends'} checked={extras.recommendFriends} onClick={() => setExtras({ recommendFriends: !extras.recommendFriends })} />
            </Row>
            <Row
                rowId={'friendsWeather'}
                label={'Friends can see my weather'}
                description={weather.place ?
                    `Friends see your weather and town (${weather.place.name === 'My location' ? 'your location' : weather.place.name.split(',')[0]}) next to your name.`
                    :
                    weather.share ? 'Almost there: set your place in the Weather section below so friends can see it.' : 'Friends see your weather and town next to your name. You pick the place in the Weather section.'}
            >
                <Toggle aria-label={'Friends can see my weather'} checked={weather.share} onClick={() => setWeatherSettings({ share: !weather.share })} />
            </Row>
        </Group>
    );
};

export default FriendsPrivacy;
