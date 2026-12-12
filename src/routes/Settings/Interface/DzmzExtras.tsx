import React from 'react';
import { MultiselectMenu, Toggle } from 'stremio/components';
import { WALL_STYLES, setExtras, useExtras, type WallStyle } from 'stremio/common/extras';
import { playWhoosh } from 'stremio/common/sfx';
import { Group, Row } from '../components';
import GiphyKey from './GiphyKey';
import UnsplashKey from './UnsplashKey';
import { useAddonUpdateLog } from 'stremio/common/addonUpdates';

const COUNTDOWNS = [3, 5, 10, 15].map((seconds) => ({ value: String(seconds), label: `${seconds} seconds` }));

// add-ons pull their own updates (with what the last check did)
const AddonUpdatesRow = ({ on, onToggle }: { on: boolean, onToggle: () => void }) => {
    const log = useAddonUpdateLog();
    const ago = (at: number) => {
        const minutes = Math.round((Date.now() - at) / 60000);
        return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;
    };
    const last = log ?
        ` Last check ${ago(log.at)}: ${log.updated.length > 0 ? `updated ${log.updated.map((item) => `${item.name} (${item.from} → ${item.to})`).join(', ')}` : `${log.checked} add-on${log.checked === 1 ? '' : 's'} already up to date`}${log.failed > 0 ? `, ${log.failed} could not be reached` : ''}.`
        :
        '';
    return (
        <Row
            rowId={'extrasAddonUpdates'}
            label={'Update add-ons automatically'}
            description={`Checks your add-ons for new versions when the app starts and every 6 hours, and updates them for you.${on ? last : ''}`}
        >
            <Toggle aria-label={'Update add-ons automatically'} checked={on} onClick={onToggle} />
        </Row>
    );
};

const DzmzExtras = () => {
    const extras = useExtras();

    return (
        <Group rowId={'dzmzExtras'} title={'DZMZ extras'} description={'Turn the fun stuff on or off whenever you like.'}>
            <Row rowId={'extrasIntro'} label={'Intro animation when the app opens'}>
                <Toggle aria-label={'Intro animation'} checked={extras.intro} onClick={() => setExtras({ intro: !extras.intro })} />
            </Row>
            {
                extras.intro &&
                    <Row rowId={'extrasIntroSound'} label={'Intro whoosh sound'}>
                        <Toggle aria-label={'Intro sound'} checked={extras.introSound} onClick={() => {
                            if (!extras.introSound) playWhoosh(0.35);
                            setExtras({ introSound: !extras.introSound });
                        }} />
                    </Row>
            }
            <Row rowId={'extrasWall'} label={'Live wallpaper on the Board'} description={'A moving background behind the home page. Pick a style below.'}>
                <Toggle aria-label={'Live wallpaper'} checked={extras.liveWall} onClick={() => setExtras({ liveWall: !extras.liveWall })} />
            </Row>
            {
                extras.liveWall &&
                    <Row rowId={'extrasWallStyle'} label={'Wallpaper style'} control={'wide'}>
                        <MultiselectMenu
                            className={'multiselect'}
                            portal={true}
                            options={WALL_STYLES}
                            value={extras.wallStyle}
                            onSelect={(value: string) => setExtras({ wallStyle: value as WallStyle })}
                        />
                    </Row>
            }
            {
                extras.liveWall &&
                    <Row rowId={'extrasWallMouse'} label={'Follow the mouse'} description={'The wallpaper leans and shifts as you move your mouse. Turn off to keep it still.'}>
                        <Toggle aria-label={'Wallpaper follows the mouse'} checked={extras.wallFollowMouse} onClick={() => setExtras({ wallFollowMouse: !extras.wallFollowMouse })} />
                    </Row>
            }
            <Row rowId={'extrasBinge'} label={'Binge mode'} description={'Jumps to the next episode with a countdown when the credits start.'}>
                <Toggle aria-label={'Binge mode'} checked={extras.binge} onClick={() => setExtras({ binge: !extras.binge })} />
            </Row>
            {
                extras.binge &&
                    <Row rowId={'extrasBingeCountdown'} label={'Next-episode countdown'} control={'wide'}>
                        <MultiselectMenu
                            className={'multiselect'}
                            portal={true}
                            options={COUNTDOWNS}
                            value={String(extras.bingeCountdown)}
                            onSelect={(value: string) => setExtras({ bingeCountdown: Number(value) })}
                        />
                    </Row>
            }
            {
                extras.binge &&
                    <Row
                        rowId={'extrasSkipIntro'}
                        label={'Skip show intros and recaps'}
                        description={'Part of Binge mode: jumps past the opening song and "previously on" by itself. Off = a Skip button shows instead.'}
                    >
                        <Toggle aria-label={'Skip show intros'} checked={extras.skipIntro} onClick={() => setExtras({ skipIntro: !extras.skipIntro })} />
                    </Row>
            }
            <Row
                rowId={'extrasCreditsRec'}
                label={'Suggest a movie at the end credits'}
                description={'When a movie reaches its end credits, they shrink to the top right corner and a movie like the one you just watched is suggested. To catch the exact start of the credits, the app looks at the picture and subtitles in the background from halfway through the movie, and remembers it.'}
            >
                <Toggle aria-label={'Suggest a movie at the end credits'} checked={extras.creditsRec !== false} onClick={() => setExtras({ creditsRec: extras.creditsRec === false })} />
            </Row>
            <Row
                rowId={'extrasSoundtrack'}
                label={'Soundtrack button when paused'}
                description={'Pause a movie or show to see its official soundtrack, with 30-second previews and links to Spotify and YouTube Music.'}
            >
                <Toggle aria-label={'Soundtrack button when paused'} checked={extras.soundtrack !== false} onClick={() => setExtras({ soundtrack: extras.soundtrack === false })} />
            </Row>
            <Row
                rowId={'extrasPartyGifs'}
                label={'GIFs in Watch Party chat'}
                description={'A GIF button in the party chat (GIPHY). Off: no GIF button, and GIFs from friends show as [GIF].'}
            >
                <Toggle aria-label={'GIFs in Watch Party chat'} checked={extras.partyGifs !== false} onClick={() => setExtras({ partyGifs: extras.partyGifs === false })} />
            </Row>
            {extras.partyGifs !== false ? <GiphyKey /> : null}
            <Row
                rowId={'extrasPartyWallpapers'}
                label={'Watch Party room wallpapers'}
                description={'The party host can pick a wallpaper (Unsplash photo) for the Party page, and everyone in the party sees it. Off: no wallpapers shown or picked.'}
            >
                <Toggle aria-label={'Watch Party room wallpapers'} checked={extras.partyWallpapers !== false} onClick={() => setExtras({ partyWallpapers: extras.partyWallpapers === false })} />
            </Row>
            {extras.partyWallpapers !== false ? <UnsplashKey /> : null}
            <AddonUpdatesRow on={extras.addonAutoUpdate !== false} onToggle={() => setExtras({ addonAutoUpdate: extras.addonAutoUpdate === false })} />
            <Row
                rowId={'extrasCapture'}
                label={'Screenshot and GIF maker'}
                description={'Adds 📸 and GIF buttons in the player. Screenshots and 5-second GIFs get the title stamped on, ready to save or send to a friend.'}
            >
                <Toggle aria-label={'Screenshot and GIF maker'} checked={extras.captureTool} onClick={() => setExtras({ captureTool: !extras.captureTool })} />
            </Row>
            <Row
                rowId={'extrasPauseCast'}
                label={'"Who\'s that?" when paused'}
                description={'Pause a movie or show and the cast shows up on the side. Click an actor to see what else they are in.'}
            >
                <Toggle aria-label={'Show cast when paused'} checked={extras.pauseCast} onClick={() => setExtras({ pauseCast: !extras.pauseCast })} />
            </Row>
        </Group>
    );
};

export default DzmzExtras;
