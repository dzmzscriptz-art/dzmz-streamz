import React, { useMemo, useState } from 'react';
import classNames from 'classnames';
import Icon from '@stremio/stremio-icons/react';
import { useNavigate } from 'react-router';
import { MainNavBars } from 'stremio/components';
import { removeLiked, resetSeen, useSwipes } from 'stremio/common/swipes';
import { addToWheel, removeFromWheel, useWheel } from 'stremio/common/wheel';
import styles from './YourSwipes.less';

const FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'movie', label: 'Movies' },
    { id: 'series', label: 'Shows' },
];

const YourSwipes = () => {
    const navigate = useNavigate();
    const swipes = useSwipes();
    const wheel = useWheel();
    const [filter, setFilter] = useState('all');
    const onWheel = useMemo(() => new Set(wheel.map(({ id }) => id)), [wheel]);
    const items = swipes.liked.filter(({ type }) => filter === 'all' || type === filter);

    return (
        <MainNavBars className={styles['swipes-container']} route={'swipes'}>
            <div className={styles['swipes-content']}>
                <div className={styles['header']}>
                    <h1 className={styles['title']}>
                        <Icon className={styles['title-icon']} name={'thumbs-up'} />
                        Your Swipes
                    </h1>
                    <div className={styles['controls']}>
                        {FILTERS.map(({ id, label }) => (
                            <button key={id} type={'button'} className={classNames(styles['chip'], { [styles['active']]: filter === id })} onClick={() => setFilter(id)}>
                                {label}
                            </button>
                        ))}
                        <button type={'button'} className={styles['chip']} title={'Show cards you skipped again in the Swipe tab'} onClick={resetSeen}>
                            Reshuffle skipped
                        </button>
                    </div>
                </div>
                {
                    items.length === 0 ?
                        <div className={styles['empty']}>
                            <Icon className={styles['empty-icon']} name={'heart-outline'} />
                            <div className={styles['empty-title']}>No swipes yet</div>
                            <div className={styles['empty-text']}>Go to the Swipe tab and swipe right on anything you'd watch. It lands here.</div>
                            <a className={styles['go']} href={'#/swipe'}>Start swiping</a>
                        </div>
                        :
                        <div className={styles['grid']}>
                            {items.map((item) => (
                                <div key={item.id} className={styles['card']}>
                                    <button type={'button'} className={styles['poster']} onClick={() => navigate(`/metadetails/${encodeURIComponent(item.type)}/${encodeURIComponent(item.id)}`)}>
                                        {item.poster ? <img src={item.poster} alt={''} loading={'lazy'} /> : <Icon className={styles['poster-icon']} name={item.type === 'series' ? 'series' : 'movies'} />}
                                        <span className={styles['badge']}>{item.type === 'series' ? 'Show' : 'Movie'}</span>
                                    </button>
                                    <div className={styles['name']} title={item.name}>{item.name}</div>
                                    <div className={styles['sub']}>{[item.releaseInfo, item.imdbRating ? `★ ${item.imdbRating}` : null].filter(Boolean).join(' · ')}</div>
                                    <div className={styles['buttons']}>
                                        <button
                                            type={'button'}
                                            className={classNames(styles['small'], { [styles['on']]: onWheel.has(item.id) })}
                                            title={onWheel.has(item.id) ? 'Remove from the wheel' : 'Add to the wheel'}
                                            onClick={() => onWheel.has(item.id) ? removeFromWheel(item.id) : addToWheel(item)}
                                        >
                                            🎡 {onWheel.has(item.id) ? 'On wheel' : 'Wheel'}
                                        </button>
                                        <button type={'button'} className={styles['small']} title={'Remove'} onClick={() => removeLiked(item.id)}>
                                            <Icon className={styles['small-icon']} name={'close'} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                }
            </div>
        </MainNavBars>
    );
};

export default YourSwipes;
