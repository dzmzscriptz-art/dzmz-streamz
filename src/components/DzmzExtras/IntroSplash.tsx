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

    // the launcher opens the window hidden and reveals it once it has drawn: the show starts
    // when the launcher says the window is really on screen, so the animation and sound line up
    // (outside the desktop app: as soon as the page is visible)
    const [started, setStarted] = useState(false);
    useEffect(() => {
        if (!visible || started) return undefined;
        let cancelled = false;
        let launcher = true;
        const check = async () => {
            if (cancelled) return;
            if (launcher) {
                try {
                    const response = await fetch(`${window.location.origin}/dzmz/shown`, { cache: 'no-store' });
                    const body = response.ok ? await response.json() : null;
                    if (body && typeof body.shown === 'boolean') {
                        if (body.shown) {
                            if (!cancelled) setStarted(true);
                            return;
                        }
                    } else {
                        launcher = false;
                    }
                } catch {
                    launcher = false;
                }
            }
            if (!launcher && document.visibilityState === 'visible') {
                if (!cancelled) setStarted(true);
                return;
            }
            window.setTimeout(check, 120);
        };
        check();
        // never wait long: if no signal comes (an older launcher, or opened another way),
        // start about 3 seconds after the window is visible
        let fallback = 0;
        const armFallback = () => {
            if (document.visibilityState === 'visible' && !fallback) fallback = window.setTimeout(() => setStarted(true), 3000);
        };
        armFallback();
        document.addEventListener('visibilitychange', armFallback);
        const lastResort = window.setTimeout(() => setStarted(true), 12000);
        return () => {
            cancelled = true;
            window.clearTimeout(fallback);
            window.clearTimeout(lastResort);
            document.removeEventListener('visibilitychange', armFallback);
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
