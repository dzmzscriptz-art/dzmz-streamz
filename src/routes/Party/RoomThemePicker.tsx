import React, { useEffect } from 'react';
import classNames from 'classnames';
import { ROOM_THEMES } from 'stremio/common/roomThemes';
import { setWallpaper } from 'stremio/common/watchParty';
import styles from './Party.less';

// the host picks a theme for the party room; everyone in the party sees it
const RoomThemePicker = ({ current, onClose }: { current: string | null, onClose: () => void }) => {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onClose]);
    const pick = (id: string | null) => {
        setWallpaper(id);
        onClose();
    };
    return (
        <div className={styles['wall-modal']} onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
        }}>
            <div className={styles['wall-box']}>
                <div className={styles['wall-head']}>
                    <div className={styles['wall-title']}>Room theme</div>
                    <button type={'button'} className={styles['wall-close']} onClick={onClose}>✕</button>
                </div>
                <div className={styles['muted']}>Everyone in the party sees the theme you pick.</div>
                <div className={styles['theme-grid']}>
                    <button type={'button'} className={classNames(styles['theme-cell'], { [styles['on']]: current === null })} onClick={() => pick(null)}>
                        <span className={styles['theme-swatch']} />
                        <span className={styles['theme-name']}>None</span>
                    </button>
                    {ROOM_THEMES.map((theme) => (
                        <button key={theme.id} type={'button'} className={classNames(styles['theme-cell'], { [styles['on']]: current === theme.id })} onClick={() => pick(theme.id)}>
                            <span
                                className={classNames(styles['theme-swatch'], theme.motion ? styles[`motion-${theme.motion}`] : null)}
                                style={{ background: theme.background, backgroundSize: theme.size, backgroundPosition: theme.position, backgroundRepeat: theme.repeat }}
                            />
                            <span className={styles['theme-name']}>{theme.name}</span>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default RoomThemePicker;
