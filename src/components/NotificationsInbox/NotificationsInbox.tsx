import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import classNames from 'classnames';
import Icon from '@stremio/stremio-icons/react';
import { useNavigate } from 'react-router';
import { useCore } from 'stremio/core';
import useNotifications from 'stremio/common/useNotifications';
import { setShowAll, setShowNotify, useNotifyShows } from 'stremio/common/notifyShows';
import useShowInfo, { parseEpisodeId } from './useShowInfo';
import { dueReminders, removeReminder, useReminders, type Reminder } from 'stremio/common/releaseReminders';
import styles from './NotificationsInbox.less';

type Group = {
    metaId: string,
    items: { videoId: string, released: Date }[],
    latest: number,
};

const timeAgo = (date: Date) => {
    const seconds = (Date.now() - date.getTime()) / 1000;
    if (!Number.isFinite(seconds)) return '';
    if (seconds < 0) return 'coming soon';
    const days = Math.floor(seconds / 86400);
    if (days >= 1) return days === 1 ? 'yesterday' : `${days} days ago`;
    const hours = Math.floor(seconds / 3600);
    if (hours >= 1) return `${hours} h ago`;
    return 'just now';
};

const episodeLabel = (season: number | null, episode: number | null) => {
    if (season !== null && episode !== null) return `S${season} · E${episode}`;
    if (episode !== null) return `Episode ${episode}`;
    return 'New episode';
};

type Props = {
    className?: string,
};

const NotificationsInbox = ({ className }: Props) => {
    const core = useCore();
    const navigate = useNavigate();
    const notifications = useNotifications();
    const notifyShows = useNotifyShows();
    const [open, setOpen] = useState(false);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState<{ top: number, right: number }>({ top: 64, right: 16 });

    // the panel is drawn on top of the whole app (the top bar would cut it off)
    useLayoutEffect(() => {
        if (!open || !buttonRef.current) return;
        const place = () => {
            const rect = buttonRef.current?.getBoundingClientRect();
            if (rect) setPosition({ top: rect.bottom + 8, right: Math.max(8, window.innerWidth - rect.right) });
        };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as Node;
            if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    const groups = useMemo<Group[]>(() => {
        const items = notifications?.items ?? {};
        return Object.entries(items)
            .map(([metaId, list]) => {
                const episodes = (list ?? []).map((item) => ({ videoId: item.videoId, released: new Date(item.videoReleased) }))
                    .sort((a, b) => b.released.getTime() - a.released.getTime());
                return { metaId, items: episodes, latest: episodes[0]?.released.getTime() ?? 0 };
            })
            .filter((group) => group.items.length > 0)
            .filter((group) => notifyShows.showAll || notifyShows.shows.includes(group.metaId))
            .sort((a, b) => b.latest - a.latest);
    }, [notifications, notifyShows]);

    // titles you asked to be told about (Coming soon, right-click) that are out now
    const reminders = useReminders();
    const outNow = useMemo(() => dueReminders(reminders), [reminders]);
    const openReminder = useCallback((item: Reminder) => {
        removeReminder(item.id);
        setOpen(false);
        if (item.id.startsWith('tt')) navigate(`/metadetails/${item.type}/${encodeURIComponent(item.id)}`);
        else navigate(`/search?search=${encodeURIComponent(item.name)}`);
    }, [navigate]);
    const count = groups.reduce((total, group) => total + group.items.length, 0) + outNow.length;
    const info = useShowInfo(useMemo(() => groups.map(({ metaId, items }) => ({ metaId, videoIds: items.map(({ videoId }) => videoId) })), [groups]));

    const dismiss = useCallback((metaId: string) => {
        core.transport.dispatch({
            action: 'Ctx',
            args: { action: 'DismissNotificationItem', args: metaId },
        });
    }, [core]);

    const openEpisode = useCallback((metaId: string, videoId: string) => {
        dismiss(metaId);
        setOpen(false);
        navigate(`/metadetails/series/${encodeURIComponent(metaId)}/${encodeURIComponent(videoId)}`);
    }, [dismiss, navigate]);

    const openShow = useCallback((metaId: string) => {
        dismiss(metaId);
        setOpen(false);
        navigate(`/metadetails/series/${encodeURIComponent(metaId)}`);
    }, [dismiss, navigate]);

    // stop notifying: removes the show from your bell list (and, when showing
    // every Library show, turns Stremio's notifications for it off as well)
    const stopShow = useCallback((metaId: string) => {
        setShowNotify(metaId, false);
        dismiss(metaId);
        if (notifyShows.showAll) {
            core.transport.dispatch({
                action: 'Ctx',
                args: { action: 'ToggleLibraryItemNotifications', args: [metaId, true] },
            });
        }
    }, [core, dismiss, notifyShows.showAll]);

    const markAllRead = useCallback(() => {
        groups.forEach(({ metaId }) => dismiss(metaId));
        outNow.forEach(({ id }) => removeReminder(id));
    }, [groups, dismiss, outNow]);

    return (
        <div className={classNames(className, styles['inbox'])}>
            <button
                ref={buttonRef}
                type={'button'}
                className={classNames(styles['bell'], { [styles['open']]: open, [styles['has-new']]: count > 0 })}
                title={count > 0 ? `${count} new notification${count === 1 ? '' : 's'}` : 'Notifications'}
                aria-label={'Notifications'}
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                <Icon className={styles['bell-icon']} name={count > 0 ? 'notifications' : 'notifications-outline'} />
                {count > 0 ? <span className={styles['badge']}>{count > 99 ? '99+' : count}</span> : null}
            </button>
            {
                open ? createPortal(
                    <div ref={panelRef} className={styles['panel']} style={{ top: position.top, right: position.right }} role={'dialog'} aria-label={'Notifications'}>
                        <div className={styles['header']}>
                            <div className={styles['title']}>Notifications</div>
                            {
                                count > 0 ?
                                    <button type={'button'} className={styles['mark-read']} onClick={markAllRead}>Mark all as read</button>
                                    :
                                    null
                            }
                        </div>
                        {
                            outNow.length > 0 ?
                                <div className={styles['list']}>
                                    <div className={styles['section-label']}>🍿 Out now</div>
                                    {outNow.map((item) => (
                                        <div key={item.id} className={styles['show']}>
                                            <button type={'button'} className={styles['poster']} onClick={() => openReminder(item)} title={item.name}>
                                                {
                                                    item.poster ?
                                                        <img src={item.poster} alt={''} loading={'lazy'} />
                                                        :
                                                        <Icon className={styles['poster-icon']} name={item.type === 'series' ? 'series' : 'movies-outline'} />
                                                }
                                            </button>
                                            <div className={styles['details']}>
                                                <div className={styles['show-row']}>
                                                    <button type={'button'} className={styles['show-name']} onClick={() => openReminder(item)}>
                                                        {item.name}
                                                    </button>
                                                    <button type={'button'} className={styles['dismiss']} title={'Clear'} aria-label={'Clear'} onClick={() => removeReminder(item.id)}>
                                                        <Icon className={styles['dismiss-icon']} name={'close'} />
                                                    </button>
                                                </div>
                                                <button type={'button'} className={styles['episode']} onClick={() => openReminder(item)}>
                                                    <span className={styles['episode-number']}>{item.type === 'series' ? (item.note?.split(' · ')[0] || 'New show') : 'Movie'}</span>
                                                    <span className={styles['episode-title']}>is out now</span>
                                                    <span className={styles['episode-date']}>{item.released ? timeAgo(new Date(`${item.released}T12:00:00`)) : ''}</span>
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                :
                                null
                        }
                        {
                            groups.length === 0 && outNow.length > 0 ?
                                null
                                :
                            groups.length === 0 ?
                                <div className={styles['empty']}>
                                    <Icon className={styles['empty-icon']} name={'notifications-outline'} />
                                    <div className={styles['empty-title']}>You're all caught up</div>
                                    <div className={styles['empty-text']}>
                                        Open any show and press its 🔔 bell button to get told here when a new episode comes out. You can also right-click a title in Coming soon (🎬 button at the top) to get told when it's out.
                                    </div>
                                </div>
                                :
                                <div className={styles['list']}>
                                    {groups.map(({ metaId, items }) => {
                                        const show = info[metaId];
                                        return (
                                            <div key={metaId} className={styles['show']}>
                                                <button type={'button'} className={styles['poster']} onClick={() => openShow(metaId)} title={show?.name ?? metaId}>
                                                    {
                                                        show?.poster ?
                                                            <img src={show.poster} alt={''} loading={'lazy'} />
                                                            :
                                                            <Icon className={styles['poster-icon']} name={'series'} />
                                                    }
                                                </button>
                                                <div className={styles['details']}>
                                                    <div className={styles['show-row']}>
                                                        <button type={'button'} className={styles['show-name']} onClick={() => openShow(metaId)}>
                                                            {show?.name ?? 'Your show'}
                                                        </button>
                                                        <button type={'button'} className={styles['dismiss']} title={'Stop notifying me about this show'} aria-label={'Stop notifying'} onClick={() => stopShow(metaId)}>
                                                            <Icon className={styles['dismiss-icon']} name={'notifications-outline'} />
                                                        </button>
                                                        <button type={'button'} className={styles['dismiss']} title={'Clear'} aria-label={'Clear'} onClick={() => dismiss(metaId)}>
                                                            <Icon className={styles['dismiss-icon']} name={'close'} />
                                                        </button>
                                                    </div>
                                                    {items.slice(0, 4).map(({ videoId, released }) => {
                                                        const episode = show?.episodes[videoId] ?? parseEpisodeId(videoId);
                                                        return (
                                                            <button key={videoId} type={'button'} className={styles['episode']} onClick={() => openEpisode(metaId, videoId)}>
                                                                <span className={styles['episode-number']}>{episodeLabel(episode.season, episode.episode)}</span>
                                                                <span className={styles['episode-title']}>{episode.title ?? ''}</span>
                                                                <span className={styles['episode-date']}>{timeAgo(released)}</span>
                                                            </button>
                                                        );
                                                    })}
                                                    {
                                                        items.length > 4 ?
                                                            <button type={'button'} className={styles['more']} onClick={() => openShow(metaId)}>
                                                                +{items.length - 4} more
                                                            </button>
                                                            :
                                                            null
                                                    }
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                        }
                        <label className={styles['footer']}>
                            <input type={'checkbox'} checked={notifyShows.showAll} onChange={(event) => setShowAll(event.target.checked)} />
                            <span>Include every show in my Library (not just the ones I turned the bell on for)</span>
                        </label>
                    </div>,
                    document.body
                )
                    :
                    null
            }
        </div>
    );
};

export default NotificationsInbox;
