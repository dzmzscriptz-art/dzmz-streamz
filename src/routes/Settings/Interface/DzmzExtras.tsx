import React from 'react';
import { MultiselectMenu, Toggle } from 'stremio/components';
import { setExtras, useExtras } from 'stremio/common/extras';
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
            <Row rowId={'extrasWall'} label={'Live poster wall on the Board'} description={'A moving 3D wall of posters behind the home page that leans with your mouse.'}>
                <Toggle aria-label={'Live poster wall'} checked={extras.liveWall} onClick={() => setExtras({ liveWall: !extras.liveWall })} />
            </Row>
            <Row rowId={'extrasBinge'} label={'Binge mode'} description={'Skips intros when the timing is known, and jumps to the next episode with a countdown when the credits start.'}>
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
        </Group>
    );
};

export default DzmzExtras;
