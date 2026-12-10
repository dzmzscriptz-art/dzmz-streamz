import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import themes from 'stremio/themes';
import type { CustomThemeColors, Effect } from 'stremio/themes';
import { useCore } from 'stremio/core';
import { ColorInput, Toggle } from 'stremio/components';
import { Group, Row, RowButton } from '../components';

type Props = {
    profile: Profile,
};

const FIELDS: { key: keyof CustomThemeColors, rowId: string, label: string }[] = [
    { key: 'backgroundPrimary', rowId: 'themeBg1', label: 'Background' },
    { key: 'backgroundSecondary', rowId: 'themeBg2', label: 'Background glow' },
    { key: 'foreground', rowId: 'themeFg', label: 'Text' },
    { key: 'accent', rowId: 'themeAccent', label: 'Accent (highlights, buttons)' },
    { key: 'action', rowId: 'themeAction', label: 'Play button' },
];

const EFFECTS: { effect: Effect, rowId: string, label: string }[] = [
    { effect: 'neon', rowId: 'themeNeon', label: 'Neon glow' },
    { effect: 'scanlines', rowId: 'themeScanlines', label: 'Retro scanlines' },
    { effect: 'synthwave', rowId: 'themeSynthwave', label: 'Synthwave grid' },
    { effect: 'glitch', rowId: 'themeGlitch', label: 'Glitch titles' },
    { effect: 'rainbow', rowId: 'themeRainbow', label: 'Rainbow color cycle' },
    { effect: 'aurora', rowId: 'themeAurora', label: 'Aurora clouds' },
    { effect: 'embers', rowId: 'themeEmbers', label: 'Fire glow' },
    { effect: 'tilt', rowId: 'themeTilt', label: '3D poster tilt' },
    { effect: 'pulse', rowId: 'themePulse', label: 'Pulsing glow' },
];

const CustomTheme = ({ profile }: Props) => {
    const { t } = useTranslation();
    const core = useCore();
    const [colors, setColors] = useState<CustomThemeColors>(() => themes.getCustomColors());
    const [effects, setEffects] = useState<Effect[]>(() => themes.getCustomEffects());
    const selectedTheme = profile.settings.interfaceTheme ?? themes.default;
    const isCustomActive = selectedTheme === themes.CUSTOM_THEME_ID;

    const activateCustom = useCallback(() => {
        if (profile.settings.interfaceTheme === themes.CUSTOM_THEME_ID) return;
        core.transport.dispatch({
            action: 'Ctx',
            args: {
                action: 'UpdateSettings',
                args: {
                    ...profile.settings,
                    interfaceTheme: themes.CUSTOM_THEME_ID,
                },
            },
        });
    }, [profile.settings]);

    const onColorChange = useCallback((key: keyof CustomThemeColors, value: string) => {
        setColors(themes.setCustomColors({ [key]: value }));
        activateCustom();
    }, [activateCustom]);

    const handlers = useMemo(() => Object.fromEntries(
        FIELDS.map(({ key }) => [key, (value: string) => onColorChange(key, value)])
    ) as Record<keyof CustomThemeColors, (value: string) => void>, [onColorChange]);

    const toggleEffect = useCallback((effect: Effect) => {
        const next = effects.includes(effect) ? effects.filter((e) => e !== effect) : [...effects, effect];
        // the synthwave grid and scanlines both use the same overlay layer
        // effects drawn on the same layer can't be combined: the one just turned on wins
        const LAYERS: Effect[][] = [['scanlines', 'synthwave'], ['aurora', 'embers', 'matrix']];
        const layer = LAYERS.find((group) => group.includes(effect));
        const cleaned = layer && next.includes(effect) ? next.filter((e) => e === effect || !layer.includes(e)) : next;
        setEffects(themes.setCustomEffects(cleaned));
        activateCustom();
    }, [effects, activateCustom]);

    const copyCurrentTheme = useCallback(() => {
        const source = themes.presetColors(selectedTheme);
        if (source) {
            setColors(themes.setCustomColors(source));
            setEffects(themes.setCustomEffects(themes.presetEffects(selectedTheme)));
            activateCustom();
        }
    }, [selectedTheme, activateCustom]);

    return (
        <Group
            rowId={'customTheme'}
            title={t('SETTINGS_CUSTOM_THEME', { defaultValue: 'Custom theme' })}
            description={t('SETTINGS_CUSTOM_THEME_DESCRIPTION', {
                defaultValue: isCustomActive
                    ? 'Your custom theme is active. Changes apply right away.'
                    : 'Pick any color below to switch to your own custom theme.',
            })}
        >
            {FIELDS.map(({ key, rowId, label }) => (
                <Row key={key} rowId={rowId} label={label} control={'wide'}>
                    <ColorInput className={'color-input'} value={colors[key]} onChange={handlers[key]} />
                </Row>
            ))}
            {EFFECTS.map(({ effect, rowId, label }) => (
                <Row key={effect} rowId={rowId} label={label}>
                    <Toggle aria-label={label} checked={effects.includes(effect)} onClick={() => toggleEffect(effect)} />
                </Row>
            ))}
            {
                !isCustomActive &&
                    <Row rowId={'themeCopy'} label={t('SETTINGS_CUSTOM_THEME_COPY', { defaultValue: 'Start from the current theme' })}>
                        <RowButton label={t('SETTINGS_CUSTOM_THEME_COPY_BUTTON', { defaultValue: 'Copy colors' })} onClick={copyCurrentTheme} />
                    </Row>
            }
        </Group>
    );
};

export default CustomTheme;
