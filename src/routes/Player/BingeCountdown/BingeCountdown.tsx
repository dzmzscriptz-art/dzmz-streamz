import React from 'react';
import classNames from 'classnames';
import styles from './BingeCountdown.less';

type Props = {
    className?: string,
    seconds: number,
    total: number,
    title: string | null,
    onPlayNow: () => void,
    onCancel: () => void,
};

// Binge mode: "Next episode in 5…" with a draining ring
const BingeCountdown = ({ className, seconds, total, title, onPlayNow, onCancel }: Props) => (
    <div className={classNames(className, styles['binge'])}>
        <div className={styles['card']}>
            <div className={styles['ring']} style={{ '--progress': `${(seconds / Math.max(1, total)) * 100}%` } as React.CSSProperties}>
                <span>{seconds}</span>
            </div>
            <div className={styles['text']}>
                <div className={styles['label']}>BINGE MODE · Next episode</div>
                {title ? <div className={styles['title']}>{title}</div> : null}
            </div>
            <button type={'button'} className={styles['play']} onClick={onPlayNow}>Play now</button>
            <button type={'button'} className={styles['cancel']} onClick={onCancel}>Cancel</button>
        </div>
    </div>
);

export default BingeCountdown;
