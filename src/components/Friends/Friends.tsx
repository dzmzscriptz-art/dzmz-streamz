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
    setShareFavorites,
    startFriends,
    useFriends,
    useFriendSettings,
    useFriendsLive,
    useIncomingRequests,
    useOutgoingRequests,
    type CodeLookup,
    type Friend,
} from 'stremio/common/friends';
import { useParty } from 'stremio/common/watchParty';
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
    const incomingAvatar = (id: string) => incoming.find((request) => request.id === id)?.avatar ?? null;
    useEffect(() => {
        const timers = live.notices
            .filter((notice) => notice.kind === 'accepted')
            .map((notice) => window.setTimeout(() => dismissNotice(notice.id), 7000));
        return () => timers.forEach((timer) => window.clearTimeout(timer));
    }, [live.notices]);
    if (live.notices.length === 0) return null;
    return (
        <div className={styles['notices']}>
            {live.notices.map((notice) => (
                <div key={notice.id} className={styles['notice']}>
                    {
                        notice.kind === 'request' ?
                            <Face name={notice.fromName} avatar={incomingAvatar(notice.from)} className={styles['notice-face']} />
                            :
                            <div className={styles['notice-icon']}>{notice.kind === 'invite' ? '🎬' : '🤝'}</div>
                    }
                    <div className={styles['notice-body']}>
                        <div className={styles['notice-text']}>
                            {
                                notice.kind === 'invite' ? <><b>{notice.fromName}</b> invited you to a watch party</>
                                    : notice.kind === 'request' ? <><b>{notice.fromName}</b> wants to be friends</>
                                        : <><b>{notice.fromName}</b> accepted your friend request</>
                            }
                        </div>
                        <div className={styles['notice-actions']}>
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
                                    <button type={'button'} className={styles['ghost']} onClick={() => dismissNotice(notice.id)}>{notice.kind === 'invite' ? 'Not now' : 'OK'}</button>
                            }
                        </div>
                    </div>
                </div>
            ))}
        </div>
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

// ---------- the friends list (Watch Party tab) ----------

export const FriendsPanel = () => {
    const friends = useFriends();
    const incoming = useIncomingRequests();
    const outgoing = useOutgoingRequests();
    const settings = useFriendSettings();
    const live = useFriendsLive();
    const party = useParty();
    const myCode = formatCode(getMyId());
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
    const [invited, setInvited] = useState<Record<string, number>>({});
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
                <label className={styles['privacy']}>
                    <input type={'checkbox'} checked={settings.shareFavorites} onChange={(event) => setShareFavorites(event.target.checked)} />
                    <span>Friends can see my favorites and ratings</span>
                </label>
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
                            return (
                                <div key={friend.id} className={classNames(styles['friend'], { [styles['online']]: online })}>
                                    <div className={styles['avatar']}>
                                        {friend.avatar ? <img src={friend.avatar} alt={''} /> : <span>{friend.name.slice(0, 1).toUpperCase()}</span>}
                                        <span className={styles['dot']} />
                                    </div>
                                    <div className={styles['info']}>
                                        <div className={styles['name']}>{friend.name}</div>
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
                                        <button
                                            type={'button'}
                                            className={styles['remove']}
                                            title={'Remove friend'}
                                            onClick={() => {
                                                if (window.confirm(`Remove ${friend.name} from your friends?`)) removeFriend(friend.id);
                                            }}
                                        >
                                            ✕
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
        </div>
    );
};
