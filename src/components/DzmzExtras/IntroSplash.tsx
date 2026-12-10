import React, { useEffect, useState } from 'react';
import { getExtras } from 'stremio/common/extras';
import { playWhoosh } from 'stremio/common/sfx';
import styles from './DzmzExtras.less';

const DURATION = 2600;
let playedThisLaunch = false;

// Studio-style intro: glitchy DZMZ logo, scanline sweep, whoosh + boom.
// Shown once each time the app opens (turn off in Settings → Interface → DZMZ extras).
const IntroSplash = () => {
    const [visible, setVisible] = useState(() => !playedThisLaunch && getExtras().intro && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const [leaving, setLeaving] = useState(false);

    // the launcher opens the window hidden for a moment: start the show only once
    // the window is actually on screen, so the animation and sound line up
    const [started, setStarted] = useState(() => document.visibilityState === 'visible');
    useEffect(() => {
        if (!visible || started) return;
        const onVisible = () => {
            if (document.visibilityState === 'visible') setStarted(true);
        };
        document.addEventListener('visibilitychange', onVisible);
        const fallback = setTimeout(() => setStarted(true), 8000);
        return () => {
            document.removeEventListener('visibilitychange', onVisible);
            clearTimeout(fallback);
        };
    }, [visible, started]);

    useEffect(() => {
        if (!visible || !started) return;
        playedThisLaunch = true;
        if (getExtras().introSound) playWhoosh(0.45);
        const fade = setTimeout(() => setLeaving(true), DURATION - 500);
        const done = setTimeout(() => setVisible(false), DURATION);
        return () => {
            clearTimeout(fade);
            clearTimeout(done);
        };
    }, [visible, started]);

    if (!visible) return null;

    if (!started) {
        // plain dark screen until the window shows up
        return <div className={styles['intro']} />;
    }

    return (
        <div className={`${styles['intro']} ${leaving ? styles['leaving'] : ''}`} onClick={() => setVisible(false)} role={'presentation'}>
            <div className={styles['intro-scan']} />
            <div className={styles['intro-logo']}>
                <div className={styles['intro-top']} data-text={'DZMZ'}>DZMZ</div>
                <div className={styles['intro-bottom']}>STREAMZ</div>
            </div>
            <div className={styles['intro-flash']} />
            <div className={styles['intro-skip']}>click to skip</div>
        </div>
    );
};

export default IntroSplash;
