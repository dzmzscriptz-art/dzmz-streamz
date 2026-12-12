import React, { useState } from 'react';
import classNames from 'classnames';
import { MainNavBars } from 'stremio/components';
import { PartyChat, ReactionRain } from 'stremio/components/WatchParty';
import { FriendsPanel } from 'stremio/components/Friends';
import {
    createParty,
    joinParty,
    leaveParty,
    normalizeCode,
    nowWatchingHref,
    setEveryoneControls,
    setMemberControl,
    setReadyCheck,
    setWaitForLaggers,
    setPartyName,
    setWallpaper,
    useParty,
    usePartyName,
} from 'stremio/common/watchParty';
import { usePlatform } from 'stremio/common/Platform';
import { useExtras } from 'stremio/common/extras';
import WallpaperPicker from './WallpaperPicker';
import styles from './Party.less';

const stopKeys = (event: React.KeyboardEvent) => event.stopPropagation();

const Party = () => {
    const party = useParty();
    const savedName = usePartyName();
    const [code, setCode] = useState('');
    const [copied, setCopied] = useState(false);
    const [pickingWall, setPickingWall] = useState(false);
    const platform = usePlatform();
    const wallpapersOn = useExtras().partyWallpapers !== false;


    const busy = party.status === 'connecting';
    const connected = party.status === 'connected';
    const nameMissing = savedName.trim() === '';

    const copyCode = () => {
        if (!party.code) return;
        navigator.clipboard?.writeText(party.code).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
        }).catch(() => undefined);
    };

    return (
        <MainNavBars className={styles['party-container']} route={'party'}>
            {
                connected && wallpapersOn && party.wallpaper ?
                    // the room's wallpaper (picked by the host), with the photographer's credit
                    <>
                        <div className={styles['wallpaper']} style={{ backgroundImage: `url("${party.wallpaper.url}")` }} />
                        <div className={styles['wall-credit']}>
                            Photo by <button type={'button'} onClick={() => platform.openExternal(party.wallpaper!.byUrl)}>{party.wallpaper.by}</button> on <button type={'button'} onClick={() => platform.openExternal(party.wallpaper!.photoUrl)}>Unsplash</button>
                        </div>
                    </>
                    :
                    null
            }
            {pickingWall ? <WallpaperPicker onClose={() => setPickingWall(false)} /> : null}
            <ReactionRain />
            <div className={styles['party-content']}>
                <div className={styles['header']}>
                    <h1 className={styles['title']}>Watch Party</h1>
                    <div className={styles['subtitle']}>
                        Watch together in sync: play, pause and skipping are shared, plus chat and reactions.
                        Everyone streams from their own add-ons. Add friends below to invite them in one click.
                    </div>
                </div>

                {
                    !connected ?
                        <div className={styles['setup']}>
                            <label className={styles['field']}>
                                <span className={styles['label']}>Your username (also in Settings)</span>
                                <input
                                    className={styles['input']}
                                    value={savedName}
                                    maxLength={24}
                                    placeholder={'Your name'}
                                    onChange={(event) => setPartyName(event.target.value)}
                                    onKeyDown={stopKeys}
                                />
                            </label>
                            <div className={styles['cards']}>
                                <div className={styles['card']}>
                                    <div className={styles['card-title']}>Start a party</div>
                                    <div className={styles['card-text']}>You get a code to send your friends. Keep DZMZ STREAMZ open while the party runs.</div>
                                    <button type={'button'} className={styles['primary']} disabled={busy || nameMissing} onClick={() => createParty()}>
                                        {busy && party.role === 'host' ? 'Starting…' : 'Start party'}
                                    </button>
                                </div>
                                <div className={styles['card']}>
                                    <div className={styles['card-title']}>Join a party</div>
                                    <div className={styles['card-text']}>Type the code your friend sent you.</div>
                                    <form
                                        className={styles['join-row']}
                                        onSubmit={(event) => {
                                            event.preventDefault();
                                            joinParty(code);
                                        }}
                                    >
                                        <input
                                            className={classNames(styles['input'], styles['code-input'])}
                                            value={code}
                                            placeholder={'CODE'}
                                            onChange={(event) => setCode(normalizeCode(event.target.value))}
                                            onKeyDown={stopKeys}
                                        />
                                        <button type={'submit'} className={styles['primary']} disabled={busy || nameMissing || code.length < 4}>
                                            {busy && party.role === 'guest' ? 'Joining…' : 'Join'}
                                        </button>
                                    </form>
                                </div>
                            </div>
                            {nameMissing ? <div className={styles['hint']}>Enter a name first.</div> : null}
                            {party.status === 'error' && party.error ? <div className={styles['error']}>{party.error}</div> : null}
                        </div>
                        :
                        <div className={styles['room']}>
                            <div className={styles['side']}>
                                <div className={styles['code-box']}>
                                    <div className={styles['label']}>Party code</div>
                                    <button type={'button'} className={styles['code']} onClick={copyCode} title={'Copy code'}>
                                        {party.code}
                                    </button>
                                    <div className={styles['muted']}>{copied ? 'Copied!' : 'Click the code to copy it'}</div>
                                </div>

                                {
                                    party.role === 'host' && wallpapersOn ?
                                        <div className={styles['section']}>
                                            <div className={styles['label']}>Room wallpaper</div>
                                            <div className={styles['wall-actions']}>
                                                <button type={'button'} className={styles['secondary']} onClick={() => setPickingWall(true)}>🖼 {party.wallpaper ? 'Change' : 'Pick'} wallpaper</button>
                                                {party.wallpaper ? <button type={'button'} className={styles['secondary']} onClick={() => setWallpaper(null)}>Remove</button> : null}
                                            </div>
                                            <div className={styles['muted']}>Everyone in the party sees it.</div>
                                        </div>
                                        :
                                        null
                                }

                                <div className={styles['section']}>
                                    <div className={styles['label']}>In the party ({party.members.length})</div>
                                    {
                                        party.role === 'host' ?
                                            <>
                                                <label className={styles['everyone']}>
                                                    <input type={'checkbox'} checked={party.everyoneControls} onChange={(event) => setEveryoneControls(event.target.checked)} />
                                                    <span>Everyone can pause, play and skip</span>
                                                </label>
                                                <label className={styles['everyone']}>
                                                    <input type={'checkbox'} checked={party.readyCheck} onChange={(event) => setReadyCheck(event.target.checked)} />
                                                    <span>Ready check: wait for everyone to load, then 3-2-1</span>
                                                </label>
                                                <label className={styles['everyone']}>
                                                    <input type={'checkbox'} checked={party.waitForLaggers} onChange={(event) => setWaitForLaggers(event.target.checked)} />
                                                    <span>Pause everyone when someone is buffering</span>
                                                </label>
                                            </>
                                            :
                                            <div className={styles['muted']}>
                                                {party.readyCheck ? '✓ Ready check on' : 'Ready check off'} · {party.waitForLaggers ? '✓ waits for anyone buffering' : 'does not wait for buffering'}
                                            </div>
                                    }
                                    <div className={styles['members']}>
                                        {party.members.map((member) => (
                                            <div key={member.id} className={styles['member']}>
                                                <span className={styles['avatar']}>{(member.name || '?').slice(0, 1).toUpperCase()}</span>
                                                <span className={styles['member-name']}>{member.name}{member.id === party.myId ? ' (you)' : ''}</span>
                                                {
                                                    member.videoKey ?
                                                        <span className={styles['tag']} title={member.buffering ? 'Buffering' : member.ready ? 'Stream loaded' : 'Loading'}>
                                                            {member.buffering ? '⏳' : member.ready ? '▶' : '…'}
                                                        </span>
                                                        :
                                                        null
                                                }
                                                {member.host ? <span className={styles['tag']}>host</span> : null}
                                                {
                                                    !member.host && party.role === 'host' && !party.everyoneControls ?
                                                        <button
                                                            type={'button'}
                                                            className={classNames(styles['control-toggle'], { [styles['on']]: member.canControl })}
                                                            title={member.canControl ? 'Can pause, play and skip for everyone - click to take it away' : 'Click to let them pause, play and skip for everyone'}
                                                            onClick={() => setMemberControl(member.id, !member.canControl)}
                                                        >
                                                            {member.canControl ? '🎮 Control on' : '🎮 Give control'}
                                                        </button>
                                                        : !member.host && member.canControl ?
                                                            <span className={styles['tag']}>🎮</span>
                                                            : null
                                                }
                                            </div>
                                        ))}
                                    </div>
                                    <div className={styles['muted']}>
                                        Volume, subtitles and fullscreen are always your own - they never change anyone else's screen.
                                    </div>
                                </div>

                                <div className={styles['section']}>
                                    <div className={styles['label']}>Now watching</div>
                                    {
                                        party.nowWatching ?
                                            <a className={styles['now']} href={nowWatchingHref(party.nowWatching)}>
                                                {party.nowWatching.poster ? <img className={styles['poster']} src={party.nowWatching.poster} alt={''} /> : null}
                                                <div className={styles['now-info']}>
                                                    <div className={styles['now-title']}>{party.nowWatching.title}</div>
                                                    <div className={styles['muted']}>started by {party.nowWatching.by}</div>
                                                    {
                                                        party.nowWatching.release ?
                                                            <div className={styles['release']}>
                                                                {(party.nowWatching.release.filename || party.nowWatching.release.label.split('\n').slice(-1)[0] || '').slice(0, 120)}
                                                            </div>
                                                            :
                                                            null
                                                    }
                                                    <div className={styles['now-action']}>Join - plays the same stream ▸</div>
                                                </div>
                                            </a>
                                            :
                                            <div className={styles['muted']}>
                                                Nothing yet. When anyone in the party starts a movie or episode, it shows up here for everyone.
                                            </div>
                                    }
                                </div>

                                <button type={'button'} className={styles['leave']} onClick={leaveParty}>
                                    {party.role === 'host' ? 'End party' : 'Leave party'}
                                </button>
                            </div>
                            <PartyChat className={styles['room-chat']} />
                        </div>
                }

                <FriendsPanel />
            </div>
        </MainNavBars>
    );
};

export default Party;
