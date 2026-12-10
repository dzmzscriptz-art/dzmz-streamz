import React, { useEffect, useState } from 'react';
import classNames from 'classnames';
import { MainNavBars } from 'stremio/components';
import { PartyChat, ReactionRain } from 'stremio/components/WatchParty';
import { FriendsPanel } from 'stremio/components/Friends';
import useProfile from 'stremio/common/useProfile';
import {
    createParty,
    joinParty,
    leaveParty,
    normalizeCode,
    nowWatchingHref,
    setPartyName,
    useParty,
    usePartyName,
} from 'stremio/common/watchParty';
import styles from './Party.less';

const stopKeys = (event: React.KeyboardEvent) => event.stopPropagation();

const Party = () => {
    const party = useParty();
    const savedName = usePartyName();
    const profile: any = useProfile();
    const [code, setCode] = useState('');
    const [copied, setCopied] = useState(false);

    // first time: suggest a name from the Stremio account
    useEffect(() => {
        if (savedName) return;
        const email: unknown = profile?.auth?.user?.email;
        if (typeof email === 'string' && email.includes('@')) setPartyName(email.split('@')[0]);
    }, [savedName, profile?.auth?.user?.email]);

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
                                <span className={styles['label']}>Your name in the party</span>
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

                                <div className={styles['section']}>
                                    <div className={styles['label']}>In the party ({party.members.length})</div>
                                    <div className={styles['members']}>
                                        {party.members.map((member) => (
                                            <div key={member.id} className={styles['member']}>
                                                <span className={styles['avatar']}>{(member.name || '?').slice(0, 1).toUpperCase()}</span>
                                                <span className={styles['member-name']}>{member.name}</span>
                                                {member.host ? <span className={styles['tag']}>host</span> : null}
                                            </div>
                                        ))}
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
