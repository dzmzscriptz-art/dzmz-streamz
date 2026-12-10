import React from 'react';
import { MultiselectMenu, Toggle } from 'stremio/components';
import { WALL_STYLES, setExtras, useExtras, type WallStyle } from 'stremio/common/extras';
import { playWhoosh } from 'stremio/common/sfx';
import { Group, Row } from '../components';

const COUNTDOWNS = [3, 5, 10, 15].map((seconds) => ({ value: String(seconds), label: `${seconds} seconds` }));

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
            <Row rowId={'extrasBinge'} label={'Binge mode'} description={'Skips intros and recaps, and jumps to the next episode with a countdown when the credits start.'}>
                <Toggle aria-label={'Binge mode'} checked={extras.binge} onClick={() => setExtras({ binge: !extras.binge })} />
            </Row>
            <Row
                rowId={'extrasSkipIntro'}
                label={'Skip show intros and recaps'}
                description={extras.binge ?
                    'On automatically while Binge mode is on.'
                    :
                    'Jumps past the opening song and "previously on". Times come from Stremio and the free TheIntroDB / IntroDB databases; if a show is missing, skip the intro yourself once and later episodes of that season skip it for you. Off = a Skip button instead.'}
            >
                <Toggle aria-label={'Skip show intros'} checked={extras.skipIntro || extras.binge} disabled={extras.binge} onClick={() => setExtras({ skipIntro: !extras.skipIntro })} />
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
        </Group>
    );
};

export default DzmzExtras;
