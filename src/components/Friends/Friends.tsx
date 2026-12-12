import React, { useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import {
    acceptRequest,
    addFriend,
    cancelRequest,
    declineRequest,
    dismissNotice,
    formatCode,
    getMyId,
    inviteFriend,
    joinFriendParty,
    lookupFriendCode,
    parseCode,
    removeFriend,
    requestFavorites,
    startFriends,
    useFriends,
    useFriendSettings,
    useFriendsLive,
    useIncomingRequests,
    useOutgoingRequests,
    type CodeLookup,
    type Friend,
    type SharedShot,
    type SharedTitle,
    RECOMMEND_ACK_EVENT,
    isFriendOnline,
    myLook,
    recommendToFriend,
    requestLook,
    requestWeather,
    type SharedLook,
} from 'stremio/common/friends';
import { CLICK_STYLES, CURSOR_STYLES, POSTER_STYLES, TRAIL_STYLES, setFx } from 'stremio/common/fx';
import { WALL_STYLES, setExtras, type WallStyle } from 'stremio/common/extras';
import themes from 'stremio/themes';
import { useCore } from 'stremio/core';
import useProfile from 'stremio/common/useProfile';
import useToast from 'stremio/common/Toast/useToast';
import { useExtras } from 'stremio/common/extras';
import { useParty } from 'stremio/common/watchParty';
import { describe as describeWeather } from 'stremio/common/weather';
import styles from './Friends.less';

const stopKeys = (event: React.KeyboardEvent) => event.stopPropagation();

const Face = ({ name, avatar, className }: { name: string, avatar?: string | null, className?: string }) => (
    <span className={classNames(className, styles['face'])}>
        {avatar ? <img src={avatar} alt={''} /> : <span>{(name || '?').slice(0, 1).toUpperCase()}</span>}
    </span>
);

// ---------- stars (1-10 = five stars with halves) ----------

export const StarRating = ({ value, onChange, size = 'normal', className }: { value: number | null, onChange?: (value: number | null) => void, size?: 'small' | 'normal', className?: string }) => {
    const [hover, setHover] = useState<number | null>(null);
    const shown = hover ?? value ?? 0;
    const readOnly = typeof onChange !== 'function';
    return (
        <div
            className={classNames(className, styles['stars'], styles[size], { [styles['read-only']]: readOnly })}
            onMouseLeave={() => setHover(null)}
            title={value ? `Your rating: ${value / 2} / 5` : readOnly ? 'Not rated' : 'Rate it'}
        >
            {[1, 2, 3, 4, 5].map((star) => {
                const full = shown >= star * 2;
                const half = !full && shown >= star * 2 - 1;
                return (
                    <span key={star} className={styles['star']}>
                        <span className={styles['star-bg']}>★</span>
                        <span className={styles['star-fill']} style={{ width: full ? '100%' : half ? '50%' : '0%' }}>★</span>
                        {
                            readOnly ?
                                null
                                :
                                <>
                                    <button
                                        type={'button'}
                                        className={styles['star-left']}
                                        aria-label={`${star - 0.5} stars`}
                                        onMouseEnter={() => setHover(star * 2 - 1)}
                                        onClick={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            onChange!(value === star * 2 - 1 ? null : star * 2 - 1);
                                        }}
                                    />
                                    <button
                                        type={'button'}
                                        className={styles['star-right']}
                                        aria-label={`${star} stars`}
                                        onMouseEnter={() => setHover(star * 2)}
                                        onClick={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            onChange!(value === star * 2 ? null : star * 2);
                                        }}
                                    />
                                </>
                        }
                    </span>
                );
            })}
        </div>
    );
};

// ---------- runs once for the whole app ----------

export const FriendsService = () => {
    useEffect(() => {
        startFriends();
    }, []);
    return null;
};

// pop-ups for invites and friend requests, on any screen
export const FriendNotices = () => {
    const live = useFriendsLive();
    const incoming = useIncomingRequests();
    const friends = useFriends();
    const friendAvatar = (id: string) => incoming.find((request) => request.id === id)?.avatar ?? friends.find((friend) => friend.id === id)?.avatar ?? null;
    const [viewingShot, setViewingShot] = useState<{ shot: SharedShot, from: string } | null>(null);
    useEffect(() => {
        const timers = live.notices
            .filter((notice) => notice.kind === 'accepted')
            .map((notice) => window.setTimeout(() => dismissNotice(notice.id), 7000));
        return () => timers.forEach((timer) => window.clearTimeout(timer));
    }, [live.notices]);
    if (live.notices.length === 0 && viewingShot === null) return null;
    return (
        <>
        {viewingShot ? <ImageViewer src={viewingShot.shot.data} title={`From ${viewingShot.from}${viewingShot.shot.title ? ` · ${viewingShot.shot.title}` : ''}`} filename={downloadName(viewingShot.shot.title, viewingShot.shot.mime)} onClose={() => setViewingShot(null)} /> : null}
        <div className={styles['notices']}>
            {live.notices.map((notice) => (
                <div key={notice.id} className={styles['notice']}>
                    {
                        notice.kind === 'recommend' && notice.item.poster ?
                            <img className={styles['notice-poster']} src={notice.item.poster} alt={''} />
                            : notice.kind === 'shot' ?
                                <img className={styles['notice-poster']} src={notice.shot.data} alt={''} />
                                : notice.kind === 'request' || notice.kind === 'recommend' ?
                                    <Face name={notice.fromName} avatar={friendAvatar(notice.from)} className={styles['notice-face']} />
                                    :
                                    <div className={styles['notice-icon']}>{notice.kind === 'invite' ? '🎬' : '🤝'}</div>
                    }
                    <div className={styles['notice-body']}>
                        <div className={styles['notice-text']}>
                            {
                                notice.kind === 'invite' ? <><b>{notice.fromName}</b> invited you to a watch party</>
                                    : notice.kind === 'request' ? <><b>{notice.fromName}</b> wants to be friends</>
                                        : notice.kind === 'recommend' ? <><b>{notice.fromName}</b> recommends <b>{notice.item.name}</b></>
                                            : notice.kind === 'shot' ? <><b>{notice.fromName}</b> sent you a {notice.shot.mime === 'image/gif' ? 'GIF' : 'screenshot'}{notice.shot.title ? <> from <b>{notice.shot.title}</b></> : null}</>
                                                : <><b>{notice.fromName}</b> accepted your friend request</>
                            }
                        </div>
                        <div className={styles['notice-actions']}>
                            {
                                notice.kind === 'recommend' ?
                                    <a
                                        className={styles['primary']}
                                        href={`#/metadetails/${encodeURIComponent(notice.item.type)}/${encodeURIComponent(notice.item.id)}`}
                                        onClick={() => dismissNotice(notice.id)}
                                    >
                                        Watch
                                    </a>
                                    : null
                            }
                            {
                                notice.kind === 'shot' ?
                                    <button type={'button'} className={styles['primary']} onClick={() => {
                                        dismissNotice(notice.id);
                                        setViewingShot({ shot: notice.shot, from: notice.fromName });
                                    }}>View</button>
                                    : null
                            }
                            {
                                notice.kind === 'invite' ?
                                    <button type={'button'} className={styles['primary']} onClick={() => {
                                        dismissNotice(notice.id);
                                        joinFriendParty(notice.code);
                                    }}>Join</button>
                                    : notice.kind === 'request' ?
                                        <button type={'button'} className={styles['primary']} onClick={() => acceptRequest(notice.from)}>Accept</button>
                                        : null
                            }
                            {
                                notice.kind === 'request' ?
                                    <button type={'button'} className={styles['ghost']} onClick={() => declineRequest(notice.from)}>Decline</button>
                                    :
                                    <button type={'button'} className={styles['ghost']} onClick={() => dismissNotice(notice.id)}>{notice.kind === 'accepted' ? 'OK' : 'Not now'}</button>
                            }
                        </div>
                    </div>
                </div>
            ))}
        </div>
        </>
    );
};

// ---------- a friend's favorites ----------

const FriendFavoritesModal = ({ friend, onClose }: { friend: Friend, onClose: () => void }) => {
    const live = useFriendsLive();
    const entry = live.favorites[friend.id];
    const [sort, setSort] = useState<'rating' | 'name'>('rating');
    useEffect(() => {
        requestFavorites(friend.id);
    }, [friend.id]);
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    const items = useMemo(() => {
        const list = [...(entry?.items ?? [])];
        if (sort === 'rating') list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.name.localeCompare(b.name));
        else list.sort((a, b) => a.name.localeCompare(b.name));
        return list;
    }, [entry, sort]);
    return (
        <div className={styles['modal-backdrop']} onClick={onClose}>
            <div className={styles['modal']} onClick={(event) => event.stopPropagation()}>
                <div className={styles['modal-header']}>
                    <div className={styles['modal-title']}>{friend.name}'s favorites</div>
                    <select className={styles['sort']} value={sort} onChange={(event) => setSort(event.target.value as 'rating' | 'name')} onKeyDown={stopKeys}>
                        <option value={'rating'}>Their top rated</option>
                        <option value={'name'}>A–Z</option>
                    </select>
                    <button type={'button'} className={styles['close']} onClick={onClose} aria-label={'Close'}>✕</button>
                </div>
                {
                    !entry || (entry.status === 'loading' && entry.items.length === 0) ?
                        <div className={styles['modal-message']}>Loading…</div>
                        : entry.status === 'hidden' ?
                            <div className={styles['modal-message']}>{friend.name} keeps their favorites private.</div>
                            : entry.status === 'offline' && entry.items.length === 0 ?
                                <div className={styles['modal-message']}>{friend.name} is offline. Favorites show when they have DZMZ STREAMZ open.</div>
                                : items.length === 0 ?
                                    <div className={styles['modal-message']}>{friend.name} has no favorites yet.</div>
                                    :
                                    <div className={styles['fav-grid']}>
                                        {items.map((item) => (
                                            <a
                                                key={item.id}
                                                className={styles['fav']}
                                                href={`#/metadetails/${encodeURIComponent(item.type)}/${encodeURIComponent(item.id)}`}
                                                onClick={onClose}
                                                title={item.name}
                                            >
                                                {
                                                    item.poster ?
                                                        <img className={styles['fav-poster']} src={item.poster} alt={''} loading={'lazy'} />
                                                        :
                                                        <div className={styles['fav-poster']} />
                                                }
                                                <div className={styles['fav-name']}>{item.name}</div>
                                                <StarRating value={item.rating} size={'small'} />
                                            </a>
                                        ))}
                                    </div>
                }
                {entry?.status === 'offline' && entry.items.length > 0 ? <div className={styles['muted']}>Offline - showing what they shared last time.</div> : null}
            </div>
        </div>
    );
};

// ---------- a friend's look (theme, effects, wallpaper) ----------

const LOOK_BACKUP_KEY = 'dzmz-look-backup';
const labelOf = (list: { value: string, label: string }[], value: string) => list.find((entry) => entry.value === value)?.label ?? value;

const useApplyLook = () => {
    const core = useCore();
    const profile: any = useProfile();
    return (look: SharedLook, keepBackup: boolean) => {
        if (keepBackup) {
            try {
                localStorage.setItem(LOOK_BACKUP_KEY, JSON.stringify(myLook()));
            } catch {
                // ignore
            }
        }
        if (look.themeId === themes.CUSTOM_THEME_ID && look.colors) {
            themes.setCustomColors(look.colors as any);
            themes.setCustomEffects((look.effects ?? []) as any);
        }
        if (look.fx) setFx(look.fx);
        if (look.wall) {
            const known = WALL_STYLES.some(({ value }) => value === look.wall.wallStyle);
            setExtras({ liveWall: look.wall.liveWall === true, wallStyle: (known ? look.wall.wallStyle : 'wall') as WallStyle, wallFollowMouse: look.wall.wallFollowMouse !== false });
        }
        const exists = themes.list().some(({ manifest }: any) => manifest.id === look.themeId);
        if (exists && profile?.settings) {
            core.transport.dispatch({ action: 'Ctx', args: { action: 'UpdateSettings', args: { ...profile.settings, interfaceTheme: look.themeId } } });
            themes.set(look.themeId);
        }
    };
};

const readBackup = (): SharedLook | null => {
    try {
        return JSON.parse(localStorage.getItem(LOOK_BACKUP_KEY) ?? 'null');
    } catch {
        return null;
    }
};

const FriendLookModal = ({ friend, onClose }: { friend: Friend, onClose: () => void }) => {
    const live = useFriendsLive();
    const toast = useToast();
    const applyLook = useApplyLook();
    const entry = live.looks[friend.id];
    const look = entry?.look ?? null;
    const [backup, setBackup] = useState<SharedLook | null>(readBackup);
    useEffect(() => {
        requestLook(friend.id);
    }, [friend.id]);
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    const swatches = look ? (look.colors ?? (themes.presetColors(look.themeId) as any)) : null;
    return (
        <div className={styles['modal-backdrop']} onClick={onClose}>
            <div className={classNames(styles['modal'], styles['look-modal'])} onClick={(event) => event.stopPropagation()}>
                <div className={styles['modal-header']}>
                    <div className={styles['modal-title']}>{friend.name}'s look</div>
                    <button type={'button'} className={styles['close']} onClick={onClose} aria-label={'Close'}>✕</button>
                </div>
                {
                    !entry || (entry.status === 'loading' && !look) ?
                        <div className={styles['modal-message']}>Loading…</div>
                        : entry.status === 'hidden' ?
                            <div className={styles['modal-message']}>{friend.name} keeps their look private.</div>
                            : !look ?
                                <div className={styles['modal-message']}>{friend.name} is offline. Their look shows when they have DZMZ STREAMZ open.</div>
                                :
                                <>
                                    <div className={styles['look-theme']}>
                                        <div className={styles['look-name']}>{look.themeName}</div>
                                        {
                                            swatches ?
                                                <div className={styles['swatches']}>
                                                    {Object.values(swatches).slice(0, 6).map((color: any, index: number) => (
                                                        <span key={index} className={styles['swatch']} style={{ background: String(color) }} />
                                                    ))}
                                                </div>
                                                :
                                                null
                                        }
                                    </div>
                                    <div className={styles['look-list']}>
                                        <div><span>Poster hover</span><b>{labelOf(POSTER_STYLES, look.fx?.poster)}</b></div>
                                        <div><span>Mouse trail</span><b>{labelOf(TRAIL_STYLES, look.fx?.trail)}</b></div>
                                        <div><span>Click effect</span><b>{labelOf(CLICK_STYLES, look.fx?.click)}</b></div>
                                        <div><span>Cursor</span><b>{labelOf(CURSOR_STYLES, look.fx?.cursor)}</b></div>
                                        <div><span>Live wallpaper</span><b>{look.wall?.liveWall ? labelOf(WALL_STYLES, look.wall.wallStyle) : 'Off'}</b></div>
                                    </div>
                                    <div className={styles['viewer-actions']}>
                                        <button
                                            type={'button'}
                                            className={styles['primary']}
                                            onClick={() => {
                                                applyLook(look, true);
                                                setBackup(readBackup());
                                                toast.show({ type: 'success', title: `You're using ${friend.name}'s look`, timeout: 3000 });
                                            }}
                                        >
                                            Use this look
                                        </button>
                                        {
                                            backup ?
                                                <button
                                                    type={'button'}
                                                    className={styles['ghost']}
                                                    onClick={() => {
                                                        applyLook(backup, false);
                                                        try {
                                                            localStorage.removeItem(LOOK_BACKUP_KEY);
                                                        } catch {
                                                            // ignore
                                                        }
                                                        setBackup(null);
                                                        toast.show({ type: 'success', title: 'Your old look is back', timeout: 3000 });
                                                    }}
                                                >
                                                    Put my old look back
                                                </button>
                                                :
                                                null
                                        }
                                    </div>
                                </>
                }
            </div>
        </div>
    );
};

// ---------- the friends list (Watch Party tab) ----------

export const FriendsPanel = () => {
    const friends = useFriends();
    const incoming = useIncomingRequests();
    const outgoing = useOutgoingRequests();
    const settings = useFriendSettings();
    const live = useFriendsLive();
    const party = useParty();
    const myCode = formatCode(getMyId());
    // ask online friends for their weather now and then (they answer only if they share it)
    const onlineIds = friends.filter((friend) => live.presence[friend.id]?.online).map((friend) => friend.id).join(',');
    useEffect(() => {
        const ask = () => {
            onlineIds.split(',').filter(Boolean).forEach((id) => {
                const known = live.weather?.[id];
                if (!known || Date.now() - known.at > 20 * 60 * 1000) requestWeather(id);
            });
        };
        const first = window.setTimeout(ask, 1500);
        const timer = window.setInterval(ask, 5 * 60 * 1000);
        return () => {
            window.clearTimeout(first);
            window.clearInterval(timer);
        };
    }, [onlineIds]);
    const [code, setCode] = useState('');
    const [message, setMessage] = useState<string | null>(null);
    const [lookup, setLookup] = useState<CodeLookup | 'loading' | null>(null);
    const fullCode = parseCode(code);
    useEffect(() => {
        if (fullCode.length !== 8) {
            setLookup(null);
            return undefined;
        }
        let cancelled = false;
        setLookup('loading');
        lookupFriendCode(fullCode).then((result) => {
            if (!cancelled) setLookup(result);
        });
        return () => {
            cancelled = true;
        };
    }, [fullCode]);
    const [copied, setCopied] = useState(false);
    const [viewing, setViewing] = useState<Friend | null>(null);
    const [lookOf, setLookOf] = useState<Friend | null>(null);
    const [invited, setInvited] = useState<Record<string, number>>({});
    const [armedRemove, setArmedRemove] = useState<string | null>(null);
    const inParty = party.status === 'connected';

    const sorted = useMemo(() => [...friends].sort((a, b) => {
        const onlineA = live.presence[a.id]?.online ? 1 : 0;
        const onlineB = live.presence[b.id]?.online ? 1 : 0;
        return onlineB - onlineA || a.name.localeCompare(b.name);
    }), [friends, live.presence]);
    const onlineCount = friends.filter((friend) => live.presence[friend.id]?.online).length;

    const submit = (event: React.FormEvent) => {
        event.preventDefault();
        const who = lookup !== null && lookup !== 'loading' && lookup.status === 'found' ? lookup.name : null;
        const error = addFriend(code);
        if (error) {
            setMessage(error);
        } else {
            setMessage(who ? `Friend request sent to ${who}.` : 'Friend request sent. It goes through as soon as they open DZMZ STREAMZ.');
            setCode('');
            setLookup(null);
        }
    };

    const copy = () => {
        navigator.clipboard?.writeText(myCode).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
        }).catch(() => undefined);
    };

    return (
        <div className={styles['panel']}>
            <div className={styles['panel-header']}>
                <h2 className={styles['panel-title']}>Friends <span className={styles['count']}>{onlineCount}/{friends.length} online</span></h2>
                {live.status === 'error' && live.error ? <div className={styles['warning']}>{live.error}</div> : null}
            </div>

            <div className={styles['top-row']}>
                <div className={styles['my-code']}>
                    <div className={styles['label']}>Your friend code</div>
                    <button type={'button'} className={styles['code']} onClick={copy} title={'Copy'}>{myCode}</button>
                    <div className={styles['muted']}>{copied ? 'Copied!' : 'Send this to friends so they can add you.'}</div>
                </div>
                <form className={styles['add']} onSubmit={submit}>
                    <div className={styles['label']}>Add a friend</div>
                    <div className={styles['add-row']}>
                        <input
                            className={styles['input']}
                            value={code}
                            placeholder={'ABCD-1234'}
                            onChange={(event) => {
                                const raw = parseCode(event.target.value);
                                setCode(raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw);
                                setMessage(null);
                            }}
                            onKeyDown={stopKeys}
                        />
                    </div>
                    {
                        lookup === 'loading' ?
                            <div className={styles['lookup']}><span className={styles['muted']}>Looking them up…</span></div>
                            : lookup !== null && lookup.status === 'found' ?
                                <div className={styles['lookup']}>
                                    <Face name={lookup.name} avatar={lookup.avatar} className={styles['lookup-face']} />
                                    <div className={styles['lookup-name']}>{lookup.name}</div>
                                    <button type={'submit'} className={styles['primary']}>Send friend request</button>
                                </div>
                                : lookup !== null && lookup.status === 'offline' ?
                                    <div className={styles['lookup']}>
                                        <div className={styles['muted']}>Nobody with that code is online right now. You can still send it - it goes through when they open DZMZ STREAMZ.</div>
                                        <button type={'submit'} className={styles['primary']}>Send anyway</button>
                                    </div>
                                    : lookup !== null && lookup.status === 'error' ?
                                        <div className={styles['muted']}>{lookup.message}</div>
                                        : null
                    }
                    {message ? <div className={styles['muted']}>{message}</div> : null}
                </form>
                <a className={styles['privacy-status']} href={'#/settings'} title={'Change in Settings → Interface → Friends & privacy'}>
                    <span className={styles['privacy-line']}>
                        {settings.shareFavorites === true ? '🔓' : '🔒'} Favorites: <b>{settings.shareFavorites === true ? 'shared' : 'private'}</b>
                    </span>
                    <span className={styles['privacy-line']}>
                        {settings.shareRatings === true ? '🔓' : '🔒'} Ratings: <b>{settings.shareRatings === true ? 'shared' : 'private'}</b>
                    </span>
                    <span className={styles['privacy-line']}>
                        {settings.shareLook === true ? '🔓' : '🔒'} Look: <b>{settings.shareLook === true ? 'shared' : 'private'}</b>
                    </span>
                    <span className={styles['muted']}>Change in Settings → Friends & privacy</span>
                </a>
            </div>

            {
                incoming.length > 0 ?
                    <div className={styles['requests']}>
                        <div className={styles['label']}>Friend requests</div>
                        {incoming.map((request) => (
                            <div key={request.id} className={styles['request']}>
                                <Face name={request.name} avatar={request.avatar} className={styles['request-face']} />
                                <span className={styles['request-name']}>{request.name}</span>
                                <span className={styles['muted']}>{formatCode(request.id)}</span>
                                <button type={'button'} className={styles['primary']} onClick={() => acceptRequest(request.id)}>Accept</button>
                                <button type={'button'} className={styles['ghost']} onClick={() => declineRequest(request.id)}>Decline</button>
                            </div>
                        ))}
                    </div>
                    :
                    null
            }

            {
                friends.length === 0 ?
                    <div className={styles['empty']}>No friends yet. Add someone with their friend code, or send them yours.</div>
                    :
                    <div className={styles['list']}>
                        {sorted.map((friend) => {
                            const presence = live.presence[friend.id];
                            const online = presence?.online === true;
                            const theirParty = online ? presence?.party ?? null : null;
                            const sameParty = theirParty !== null && inParty && theirParty === party.code;
                            const theirWeather = online ? live.weather?.[friend.id]?.weather ?? null : null;
                            const weatherLook = theirWeather ? describeWeather(theirWeather) : null;
                            return (
                                <div key={friend.id} className={classNames(styles['friend'], { [styles['online']]: online })}>
                                    <div className={styles['avatar']}>
                                        {friend.avatar ? <img src={friend.avatar} alt={''} /> : <span>{friend.name.slice(0, 1).toUpperCase()}</span>}
                                        <span className={styles['dot']} />
                                    </div>
                                    <div className={styles['info']}>
                                        <div className={styles['name']}>
                                            {friend.name}
                                            {
                                                theirWeather && weatherLook ?
                                                    <span className={styles['friend-weather']} title={`${weatherLook.text}${theirWeather.place ? ` in ${theirWeather.place}` : ''}`}>
                                                        {weatherLook.emoji} {theirWeather.temp}°{theirWeather.unit}{theirWeather.place ? ` · ${theirWeather.place}` : ''}
                                                    </span>
                                                    :
                                                    null
                                            }
                                        </div>
                                        <div className={styles['status']}>
                                            {
                                                !online ? 'Offline'
                                                    : sameParty ? 'In your party'
                                                        : theirParty ? `In a watch party${presence?.watching ? ` · ${presence.watching}` : ''}`
                                                            : 'Online'
                                            }
                                        </div>
                                    </div>
                                    <div className={styles['actions']}>
                                        {
                                            theirParty && !sameParty ?
                                                <button type={'button'} className={styles['primary']} onClick={() => joinFriendParty(theirParty)}>Join</button>
                                                : null
                                        }
                                        {
                                            inParty && online && !sameParty ?
                                                <button
                                                    type={'button'}
                                                    className={styles['primary']}
                                                    onClick={() => {
                                                        if (inviteFriend(friend.id)) setInvited((current) => ({ ...current, [friend.id]: Date.now() }));
                                                    }}
                                                >
                                                    {invited[friend.id] ? 'Invited ✓' : 'Invite'}
                                                </button>
                                                : null
                                        }
                                        <button type={'button'} className={styles['ghost']} onClick={() => setViewing(friend)}>Favorites</button>
                                        <button type={'button'} className={styles['ghost']} onClick={() => setLookOf(friend)}>🎨 Look</button>
                                        <button
                                            type={'button'}
                                            className={styles['remove']}
                                            title={'Remove friend'}
                                            onClick={() => {
                                                if (armedRemove === friend.id) {
                                                    setArmedRemove(null);
                                                    removeFriend(friend.id);
                                                } else {
                                                    setArmedRemove(friend.id);
                                                    window.setTimeout(() => setArmedRemove((current) => (current === friend.id ? null : current)), 4000);
                                                }
                                            }}
                                        >
                                            {armedRemove === friend.id ? 'Remove?' : '✕'}
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
            }

            {
                outgoing.length > 0 ?
                    <div className={styles['requests']}>
                        <div className={styles['label']}>Waiting for them to accept</div>
                        {outgoing.map((request) => (
                            <div key={request.id} className={styles['request']}>
                                <Face name={request.name || '?'} avatar={request.avatar} className={styles['request-face']} />
                                <span className={styles['request-name']}>{request.name || formatCode(request.id)}</span>
                                <span className={styles['muted']}>{request.name ? formatCode(request.id) : 'sent'}</span>
                                <button type={'button'} className={styles['ghost']} onClick={() => cancelRequest(request.id)}>Cancel</button>
                            </div>
                        ))}
                    </div>
                    :
                    null
            }

            {viewing ? <FriendFavoritesModal friend={viewing} onClose={() => setViewing(null)} /> : null}
            {lookOf ? <FriendLookModal friend={lookOf} onClose={() => setLookOf(null)} /> : null}
        </div>
    );
};

// ---------- image viewer (screenshots and GIFs) ----------

export const downloadName = (title: string, mime: string) => {
    const base = (title || 'DZMZ STREAMZ').replace(/[^A-Za-z0-9 _.-]+/g, '').trim().slice(0, 60) || 'DZMZ STREAMZ';
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
    return `${base} ${stamp}.${mime === 'image/gif' ? 'gif' : mime === 'image/png' ? 'png' : 'jpg'}`;
};

// the app window cannot do normal downloads, so the DZMZ app server writes the file into Pictures\DZMZ STREAMZ
export const saveImage = async (dataUrl: string, filename: string): Promise<string> => {
    try {
        const response = await fetch(`${window.location.origin}/dzmz/shots/save`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-dzmz': '1' },
            body: JSON.stringify({ name: filename, data: dataUrl }),
        });
        const body = await response.json().catch(() => null);
        if (response.ok && typeof body?.path === 'string') {
            window.dispatchEvent(new Event('dzmz-vault-changed'));
            return body.path;
        }
        throw new Error(body?.error || `answered ${response.status}`);
    } catch (error) {
        // not in the desktop app: try a normal download
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        return '';
    }
};

const showInFolder = (path: string) => {
    fetch(`${window.location.origin}/dzmz/shots/open`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dzmz': '1' },
        body: JSON.stringify({ path }),
    }).catch(() => undefined);
};

export const ImageViewer = ({ src, title, filename, onClose, children }: { src: string, title: string, filename: string, onClose: () => void, children?: React.ReactNode }) => {
    const [saved, setSaved] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        setSaved(null);
    }, [src]);
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);
    return (
        <div className={styles['modal-backdrop']} onClick={onClose}>
            <div className={classNames(styles['modal'], styles['viewer'])} onClick={(event) => event.stopPropagation()}>
                <div className={styles['modal-header']}>
                    <div className={styles['modal-title']}>{title}</div>
                    <button type={'button'} className={styles['close']} onClick={onClose} aria-label={'Close'}>✕</button>
                </div>
                <img className={styles['viewer-image']} src={src} alt={''} />
                {
                    saved ?
                        <div className={styles['saved-line']}>
                            ✓ Saved to <b>{saved}</b>
                            <button type={'button'} className={styles['ghost']} onClick={() => showInFolder(saved)}>Show in folder</button>
                        </div>
                        :
                        null
                }
                <div className={styles['viewer-actions']}>
                    <button
                        type={'button'}
                        className={styles['primary']}
                        disabled={saving}
                        onClick={() => {
                            setSaving(true);
                            saveImage(src, filename).then((path) => {
                                if (path) setSaved(path);
                            }).finally(() => setSaving(false));
                        }}
                    >
                        {saving ? 'Saving…' : saved ? 'Save again' : 'Save'}
                    </button>
                    {children}
                </div>
            </div>
        </div>
    );
};

// ---------- right-click a poster -> recommend to a friend ----------

export const RECOMMEND_OPEN_EVENT = 'dzmz-recommend-open';
type RecommendRequest = { x: number, y: number, item: SharedTitle, more: (() => void) | null };

export const openRecommendMenu = (request: RecommendRequest) => {
    window.dispatchEvent(new CustomEvent(RECOMMEND_OPEN_EVENT, { detail: request }));
};

export const RecommendMenu = () => {
    const extras = useExtras();
    const friends = useFriends();
    const live = useFriendsLive();
    const toast = useToast();
    const [request, setRequest] = useState<RecommendRequest | null>(null);

    useEffect(() => {
        const onOpen = (event: Event) => setRequest((event as CustomEvent<RecommendRequest>).detail);
        window.addEventListener(RECOMMEND_OPEN_EVENT, onOpen);
        return () => window.removeEventListener(RECOMMEND_OPEN_EVENT, onOpen);
    }, []);
    useEffect(() => {
        const onAck = (event: Event) => {
            const { name, ok } = (event as CustomEvent<{ name: string, ok: boolean }>).detail;
            toast.show(ok ?
                { type: 'success', title: `${name} got your recommendation`, timeout: 3000 }
                :
                { type: 'info', title: `${name} has recommendations turned off`, timeout: 4000 });
        };
        window.addEventListener(RECOMMEND_ACK_EVENT, onAck);
        return () => window.removeEventListener(RECOMMEND_ACK_EVENT, onAck);
    }, [toast]);
    useEffect(() => {
        if (!request) return undefined;
        const close = () => setRequest(null);
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') close();
        };
        window.addEventListener('keydown', onKey);
        window.addEventListener('resize', close);
        window.addEventListener('wheel', close, { passive: true });
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', close);
            window.removeEventListener('wheel', close);
        };
    }, [request]);

    if (!request) return null;
    const recommending = extras.recommendFriends;
    const sorted = [...friends].sort((a, b) => Number(Boolean(live.presence[b.id]?.online)) - Number(Boolean(live.presence[a.id]?.online)) || a.name.localeCompare(b.name));
    const width = 260;
    const left = Math.min(request.x, window.innerWidth - width - 12);
    const top = Math.max(12, Math.min(request.y, window.innerHeight - Math.min(460, 130 + (recommending ? sorted.length * 48 : 0)) - 12));
    const savePoster = () => {
        const item = request.item;
        setRequest(null);
        if (!item.poster) {
            toast.show({ type: 'error', title: 'This one has no poster', timeout: 3000 });
            return;
        }
        fetch(`${window.location.origin}/dzmz/vault/add-url`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-dzmz': '1' },
            body: JSON.stringify({ url: item.poster, name: `Poster - ${item.name}` }),
        })
            .then((response) => (response.ok ? response.json() : response.json().then((body) => Promise.reject(new Error(body?.error || 'failed')))))
            .then(() => {
                window.dispatchEvent(new Event('dzmz-vault-changed'));
                toast.show({ type: 'success', title: `Poster of ${item.name} saved to your Vault`, timeout: 3000 });
            })
            .catch((error) => toast.show({ type: 'error', title: `Could not save the poster (${error.message})`, timeout: 4000 }));
    };
    const send = (friend: Friend) => {
        const result = recommendToFriend(friend.id, request.item);
        if (result === 'queued') toast.show({ type: 'info', title: `${friend.name} is offline - they'll get it when they open DZMZ STREAMZ`, timeout: 4000 });
        setRequest(null);
    };
    return (
        <div className={styles['menu-backdrop']} onClick={() => setRequest(null)} onContextMenu={(event) => {
            event.preventDefault();
            setRequest(null);
        }}>
            <div className={styles['menu']} style={{ left, top, width }} onClick={(event) => event.stopPropagation()}>
                <button type={'button'} className={styles['menu-item']} onClick={savePoster}>
                    <span className={styles['menu-icon']}>🖼</span>
                    <span className={styles['menu-name']}>Save poster to Vault</span>
                </button>
                {recommending ? <div className={styles['menu-title']}>Recommend <b>{request.item.name}</b> to…</div> : null}
                {
                    !recommending ? null : sorted.length === 0 ?
                        <div className={styles['menu-empty']}>Add friends in the Watch Party tab first.</div>
                        :
                        <div className={styles['menu-list']}>
                            {sorted.map((friend) => (
                                <button key={friend.id} type={'button'} className={styles['menu-item']} onClick={() => send(friend)}>
                                    <Face name={friend.name} avatar={friend.avatar} className={styles['menu-face']} />
                                    <span className={styles['menu-name']}>{friend.name}</span>
                                    <span className={classNames(styles['menu-dot'], { [styles['on']]: isFriendOnline(friend.id) })} />
                                </button>
                            ))}
                        </div>
                }
                {
                    request.more ?
                        <button type={'button'} className={classNames(styles['menu-item'], styles['menu-more'])} onClick={() => {
                            const more = request.more;
                            setRequest(null);
                            window.setTimeout(() => more?.(), 0);
                        }}>
                            More options…
                        </button>
                        :
                        null
                }
            </div>
        </div>
    );
};
