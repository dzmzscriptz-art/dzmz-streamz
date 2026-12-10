import React, { useEffect, useState } from 'react';
import { ACHIEVEMENTS, ACHIEVEMENT_EVENT, type Achievement } from 'stremio/common/stats';
import { playChime } from 'stremio/common/sfx';
import styles from './DzmzExtras.less';

// "Achievement unlocked!" banner, shown one at a time.
const AchievementToast = () => {
    const [queue, setQueue] = useState<Achievement[]>([]);

    useEffect(() => {
        const onUnlocked = (event: Event) => {
            const id = (event as CustomEvent<string>).detail;
            const achievement = ACHIEVEMENTS.find((item) => item.id === id);
            if (achievement) setQueue((current) => [...current, achievement]);
        };
        window.addEventListener(ACHIEVEMENT_EVENT, onUnlocked);
        return () => window.removeEventListener(ACHIEVEMENT_EVENT, onUnlocked);
    }, []);

    const current = queue[0] ?? null;
    useEffect(() => {
        if (!current) return;
        playChime();
        const timeout = setTimeout(() => setQueue((list) => list.slice(1)), 4800);
        return () => clearTimeout(timeout);
    }, [current]);

    if (!current) return null;

    return (
        <a key={current.id} className={styles['achievement']} href={'#/stats'} onClick={() => setQueue((list) => list.slice(1))}>
            <div className={styles['achievement-icon']}>{current.icon}</div>
            <div className={styles['achievement-text']}>
                <div className={styles['achievement-kicker']}>🏆 Achievement unlocked!</div>
                <div className={styles['achievement-name']}>{current.name}</div>
                <div className={styles['achievement-description']}>{current.description}</div>
            </div>
        </a>
    );
};

export default AchievementToast;
