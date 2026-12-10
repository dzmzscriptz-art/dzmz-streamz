import React, { useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import { MainNavBars } from 'stremio/components';
import { ACHIEVEMENTS, getStreak, resetStats, useStats, wrappedSummary } from 'stremio/common/stats';
import styles from './Stats.less';

const useCountUp = (value: number, duration = 1200, key: unknown = null) => {
    const [shown, setShown] = useState(0);
    useEffect(() => {
        let frame = 0;
        const start = performance.now();
        const tick = (now: number) => {
            const t = Math.min(1, (now - start) / duration);
            setShown(value * (1 - Math.pow(1 - t, 3)));
            if (t < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [value, duration, key]);
    return shown;
};

const hoursText = (seconds: number) => {
    const hours = seconds / 3600;
    return hours >= 10 ? Math.round(hours).toString() : hours.toFixed(1);
};

const hourLabel = (hour: number) => `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? 'AM' : 'PM'}`;

const Stats = () => {
    const stats = useStats();
    const summary = useMemo(() => wrappedSummary(stats), [stats]);
    const [resetArmed, setResetArmed] = React.useState(false);
    const streak = getStreak(stats);
    const [card, setCard] = useState(0);
    const unlocked = ACHIEVEMENTS.filter(({ id }) => stats.achievements[id]).length;
    const hasData = summary.totalSeconds >= 60;

    const totalHours = useCountUp(summary.yearSeconds / 3600, 1400, card);
    const streakShown = useCountUp(streak, 900);

    const cards = [
        // 1. total time
        <div key={'time'} className={classNames(styles['wrapped-card'], styles['grad-1'])}>
            <div className={styles['kicker']}>Your {summary.year} on DZMZ STREAMZ</div>
            <div className={styles['huge']}>{totalHours >= 10 ? Math.round(totalHours) : totalHours.toFixed(1)}</div>
            <div className={styles['big-label']}>hours watched</div>
            <div className={styles['facts']}>
                <span><b>{summary.movies}</b> movies</span>
                <span><b>{summary.episodes}</b> episodes</span>
                <span><b>{summary.activeDays}</b> days watching</span>
            </div>
        </div>,
        // 2. top genres
        <div key={'genres'} className={classNames(styles['wrapped-card'], styles['grad-2'])}>
            <div className={styles['kicker']}>Your top genres</div>
            <div className={styles['bars']}>
                {summary.genres.slice(0, 5).map(([genre, seconds], index) => (
                    <div key={genre} className={styles['bar-row']} style={{ '--delay': `${index * 120}ms` } as React.CSSProperties}>
                        <span className={styles['bar-name']}>{index + 1}. {genre}</span>
                        <span className={styles['bar']} style={{ width: `${Math.max(8, (seconds / (summary.genres[0]?.[1] || 1)) * 100)}%` }} />
                        <span className={styles['bar-value']}>{hoursText(seconds)} h</span>
                    </div>
                ))}
                {summary.genres.length === 0 ? <div className={styles['muted']}>Genres show up after you watch a few things.</div> : null}
            </div>
        </div>,
        // 3. most binged show
        <div key={'show'} className={classNames(styles['wrapped-card'], styles['grad-3'])}>
            <div className={styles['kicker']}>Your most-binged show</div>
            {
                summary.topShow ?
                    <div className={styles['feature']}>
                        {summary.topShow.poster ? <img className={styles['feature-poster']} src={summary.topShow.poster} alt={''} /> : null}
                        <div className={styles['feature-name']}>{summary.topShow.name}</div>
                        <div className={styles['feature-sub']}>{summary.topShow.episodes} episodes · {hoursText(summary.topShow.seconds)} hours</div>
                    </div>
                    :
                    <div className={styles['muted']}>No shows yet. Start a series!</div>
            }
        </div>,
        // 4. top titles
        <div key={'top'} className={classNames(styles['wrapped-card'], styles['grad-4'])}>
            <div className={styles['kicker']}>Your top 5</div>
            <div className={styles['top-list']}>
                {summary.titles.slice(0, 5).map((title, index) => (
                    <div key={title.id} className={styles['top-row']} style={{ '--delay': `${index * 120}ms` } as React.CSSProperties}>
                        <span className={styles['rank']}>{index + 1}</span>
                        {title.poster ? <img src={title.poster} alt={''} /> : <span className={styles['no-poster']} />}
                        <span className={styles['top-name']}>{title.name}</span>
                        <span className={styles['top-time']}>{hoursText(title.seconds)} h</span>
                    </div>
                ))}
            </div>
        </div>,
        // 5. time of day
        <div key={'clock'} className={classNames(styles['wrapped-card'], styles['grad-5'])}>
            <div className={styles['kicker']}>When you watch</div>
            <div className={styles['hours-chart']}>
                {stats.hours.map((seconds, hour) => (
                    <span key={hour} className={classNames({ [styles['peak']]: hour === summary.peakHour })}
                        style={{ height: `${Math.max(3, (seconds / (Math.max(...stats.hours) || 1)) * 100)}%` }}
                        title={`${hourLabel(hour)}: ${hoursText(seconds)} h`} />
                ))}
            </div>
            <div className={styles['big-label']}>
                Peak time: <b>{hourLabel(summary.peakHour)}</b>
            </div>
            <div className={styles['muted']}>
                {summary.peakHour >= 22 || summary.peakHour <= 4 ? '🦉 Certified night owl.' : summary.peakHour <= 9 ? '🌅 An early bird with a remote.' : summary.peakHour <= 17 ? '☀️ Daytime viewer. Living the dream.' : '🌙 Classic evening watcher.'}
            </div>
        </div>,
        // 6. personality
        <div key={'personality'} className={classNames(styles['wrapped-card'], styles['grad-6'])}>
            <div className={styles['kicker']}>Your movie personality</div>
            <div className={styles['personality']}>{summary.personality.name}</div>
            <div className={styles['personality-text']}>{summary.personality.text}</div>
            {summary.topGenre ? <div className={styles['muted']}>Based on your #1 genre: {summary.topGenre}</div> : null}
        </div>,
    ];

    return (
        <MainNavBars className={styles['stats-container']} route={'stats'}>
            <div className={styles['stats-content']}>
                <div className={styles['top']}>
                    <h1 className={styles['title']}>Your Stats</h1>
                    <div className={classNames(styles['streak'], { [styles['hot']]: streak > 0 })}>
                        <span className={styles['flame']} aria-hidden={'true'}>🔥</span>
                        <span className={styles['streak-number']}>{Math.round(streakShown)}</span>
                        <span className={styles['streak-label']}>day streak{streak === 0 ? ' · watch 5 min today to start one' : ''}</span>
                    </div>
                </div>

                <section className={styles['section']}>
                    <div className={styles['section-title']}>Wrapped</div>
                    {
                        hasData ?
                            <div className={styles['wrapped']}>
                                <button type={'button'} className={styles['nav-button']} disabled={card === 0} onClick={() => setCard(card - 1)}>‹</button>
                                <div className={styles['stage']} key={card}>{cards[card]}</div>
                                <button type={'button'} className={styles['nav-button']} disabled={card === cards.length - 1} onClick={() => setCard(card + 1)}>›</button>
                                <div className={styles['dots']}>
                                    {cards.map((_, index) => (
                                        <button key={index} type={'button'} className={classNames(styles['dot'], { [styles['active']]: index === card })} onClick={() => setCard(index)} aria-label={`Card ${index + 1}`} />
                                    ))}
                                </div>
                                <div className={styles['muted']}>Tip: press Windows + Shift + S to screenshot a card and share it.</div>
                            </div>
                            :
                            <div className={styles['empty']}>
                                Your Wrapped builds up as you watch. Play something and come back!
                            </div>
                    }
                </section>

                <section className={styles['section']}>
                    <div className={styles['section-title']}>Achievements <span className={styles['count']}>{unlocked} / {ACHIEVEMENTS.length}</span></div>
                    <div className={styles['badges']}>
                        {ACHIEVEMENTS.map((achievement) => {
                            const at = stats.achievements[achievement.id];
                            return (
                                <div key={achievement.id} className={classNames(styles['badge'], { [styles['unlocked']]: !!at })} title={achievement.description}>
                                    <div className={styles['badge-icon']}>{at ? achievement.icon : '🔒'}</div>
                                    <div className={styles['badge-name']}>{achievement.name}</div>
                                    <div className={styles['badge-text']}>{achievement.description}</div>
                                    {at ? <div className={styles['badge-date']}>Unlocked {new Date(at).toLocaleDateString()}</div> : null}
                                </div>
                            );
                        })}
                    </div>
                </section>

                <div className={styles['footer']}>
                    Tracking since {new Date(stats.since).toLocaleDateString()} on this PC.
                    <button type={'button'} onClick={() => {
                        if (resetArmed) {
                            setResetArmed(false);
                            resetStats();
                        } else {
                            setResetArmed(true);
                            window.setTimeout(() => setResetArmed(false), 4000);
                        }
                    }}>{resetArmed ? 'Reset everything? Click again' : 'Reset stats'}</button>
                </div>
            </div>
        </MainNavBars>
    );
};

export default Stats;
