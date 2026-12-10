import React, { useMemo } from 'react';
import { MultiselectMenu } from 'stremio/components';
import { CLICK_STYLES, CURSOR_COLORS, CURSOR_STYLES, POSTER_STYLES, TRAIL_STYLES, setFx, useFx } from 'stremio/common/fx';
import type { FxSettings } from 'stremio/common/fx';
import { Group, Row } from '../components';

type Option = { value: string, label: string };

const ROWS: { key: keyof FxSettings, rowId: string, label: string, options: Option[] }[] = [
    { key: 'poster', rowId: 'fxPoster', label: 'Poster hover style', options: POSTER_STYLES },
    { key: 'trail', rowId: 'fxTrail', label: 'Mouse trail', options: TRAIL_STYLES },
    { key: 'click', rowId: 'fxClick', label: 'Click effect', options: CLICK_STYLES },
    { key: 'cursor', rowId: 'fxCursor', label: 'Cursor', options: CURSOR_STYLES },
    { key: 'cursorColor', rowId: 'fxCursorColor', label: 'Cursor color', options: CURSOR_COLORS },
];

const Effects = () => {
    const fx = useFx();

    const menus = useMemo(() => ROWS.map(({ key, options }) => ({
        options,
        value: fx[key],
        onSelect: (value: string) => setFx({ [key]: value }),
    })), [fx]);

    return (
        <Group
            rowId={'effects'}
            title={'Effects & cursor'}
            description={'Poster animations, mouse trails, click effects and custom cursors. They work with every theme and switch off while a video plays.'}
        >
            {ROWS.map(({ key, rowId, label }, index) => (
                key === 'cursorColor' && fx.cursor === 'default' ?
                    null
                    :
                    <Row key={key} rowId={rowId} label={label} control={'wide'}>
                        <MultiselectMenu className={'multiselect'} portal={true} {...menus[index]} />
                    </Row>
            ))}
        </Group>
    );
};

export default Effects;
