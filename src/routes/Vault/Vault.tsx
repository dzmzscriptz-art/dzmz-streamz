import React, { useCallback, useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import { MainNavBars } from 'stremio/components';
import useToast from 'stremio/common/Toast/useToast';
import { isFriendOnline, sendShotToFriend, useFriends } from 'stremio/common/friends';
import styles from './Vault.less';

// Everything saved from the app: screenshots, GIFs and posters.
// The files live in Pictures\DZMZ STREAMZ; the app server lists and manages them.

type Item = { name: string, size: number, at: number };
type Filter = 'all' | 'shots' | 'gifs' | 'posters';

const FILTERS: { id: Filter, label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'shots', label: 'Screenshots' },
    { id: 'gifs', label: 'GIFs' },
    { id: 'posters', label: 'Posters' },
];

export const VAULT_CHANGED = 'dzmz-vault-changed';

const kindOf = (name: string): Filter => (/\.gif$/i.test(name) ? 'gifs' : /^Poster - /.test(name) ? 'posters' : 'shots');
const fileUrl = (name: string, at: number) => `${window.location.origin}/dzmz/vault/file?name=${encodeURIComponent(name)}&v=${Math.round(at)}`;
const label = (name: string) => name.replace(/\.[a-z0-9]+$/i, '').replace(/^Poster - /, '');

const post = async (action: string, body: unknown) => {
    const response = await fetch(`${window.location.origin}/dzmz/vault/${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dzmz': '1' },
        body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok) throw new Error(json?.error || `answered ${response.status}`);
    return json;
};

const toDataUrl = async (url: string) => {
    const blob = await (await fetch(url)).blob();
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
};

const Vault = () => {
    const toast = useToast();
    const friends = useFriends();
    const [items, setItems] = useState<Item[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState<Filter>('all');
    const [open, setOpen] = useState<Item | null>(null);
    const [sendFor, setSendFor] = useState<string | null>(null);
    // two clicks to delete (the app window blocks browser "are you sure?" pop-ups)
    const [armed, setArmed] = useState<string | null>(null);
    useEffect(() => {
        if (!armed) return undefined;
        const timer = window.setTimeout(() => setArmed(null), 4000);
        return () => window.clearTimeout(timer);
    }, [armed]);

    const load = useCallback(() => {
        fetch(`${window.location.origin}/dzmz/vault/list`)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`answered ${response.status}`))))
            .then((body) => {
                setItems(Array.isArray(body?.items) ? body.items : []);
                setError(null);
            })
            .catch(() => {
                setItems([]);
                setError('The Vault needs the DZMZ STREAMZ desktop app.');
            });
    }, []);
    useEffect(() => {
        load();
        window.addEventListener(VAULT_CHANGED, load);
        return () => window.removeEventListener(VAULT_CHANGED, load);
    }, [load]);
    useEffect(() => {
        if (!open) return undefined;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(null);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    const shown = useMemo(() => (items ?? []).filter((item) => filter === 'all' || kindOf(item.name) === filter), [items, filter]);

    const saveAs = (item: Item) => {
        post('saveas', { name: item.name })
            .then((result) => {
                if (result?.path) toast.show({ type: 'success', title: `Saved to ${result.path}`, timeout: 4000 });
            })
            .catch((err) => toast.show({ type: 'error', title: `Could not save: ${err.message}`, timeout: 4000 }));
    };
    const show = (item: Item) => {
        post('show', { name: item.name }).catch(() => undefined);
    };
    const remove = (item: Item) => {
        if (armed !== item.name) {
            setArmed(item.name);
            return;
        }
        setArmed(null);
        post('delete', { name: item.name })
            .then(() => {
                if (open?.name === item.name) setOpen(null);
                load();
            })
            .catch((err) => toast.show({ type: 'error', title: `Could not delete: ${err.message}`, timeout: 4000 }));
    };
    const send = async (item: Item, friendId: string, friendName: string) => {
        setSendFor(null);
        try {
            const data = await toDataUrl(fileUrl(item.name, item.at));
            const mime = /\.gif$/i.test(item.name) ? 'image/gif' : /\.png$/i.test(item.name) ? 'image/png' : 'image/jpeg';
            const outcome = sendShotToFriend(friendId, { mime, data, title: label(item.name) });
            toast.show(outcome === 'sent' ?
                { type: 'success', title: `Sent to ${friendName}`, timeout: 2500 }
                : outcome === 'too-big' ?
                    { type: 'error', title: 'Too big to send', timeout: 3500 }
                    :
                    { type: 'info', title: `${friendName} is offline`, timeout: 3000 });
        } catch {
            toast.show({ type: 'error', title: 'Could not send', timeout: 3000 });
        }
    };

    const actions = (item: Item) => (
        <div className={styles['actions']} onClick={(event) => event.stopPropagation()}>
            <button type={'button'} className={styles['primary']} onClick={() => saveAs(item)}>Save to…</button>
            <button type={'button'} className={styles['ghost']} onClick={() => show(item)}>Show in folder</button>
            {
                friends.length > 0 ?
                    <div className={styles['send-wrap']}>
                        <button type={'button'} className={styles['ghost']} onClick={() => setSendFor(sendFor === item.name ? null : item.name)}>Send ▾</button>
                        {
                            sendFor === item.name ?
                                <div className={styles['send-menu']}>
                                    {friends.map((friend) => (
                                        <button key={friend.id} type={'button'} disabled={!isFriendOnline(friend.id)} onClick={() => send(item, friend.id, friend.name)}>
                                            {friend.name}{isFriendOnline(friend.id) ? '' : ' (offline)'}
                                        </button>
                                    ))}
                                </div>
                                :
                                null
                        }
                    </div>
                    :
                    null
            }
            <button type={'button'} className={classNames(styles['danger'], { [styles['armed']]: armed === item.name })} onClick={() => remove(item)} title={'Delete'}>
                {armed === item.name ? 'Delete? Click again' : '🗑'}
            </button>
        </div>
    );

    return (
        <MainNavBars className={styles['vault-container']} route={'vault'}>
            <div className={styles['vault-content']}>
                <div className={styles['header']}>
                    <h1 className={styles['title']}>Vault</h1>
                    <div className={styles['subtitle']}>
                        Your screenshots, GIFs and saved posters. Use <b>Save to…</b> to put one on your Desktop or anywhere else.
                    </div>
                </div>
                <div className={styles['filters']}>
                    {FILTERS.map((entry) => (
                        <button
                            key={entry.id}
                            type={'button'}
                            className={classNames(styles['chip'], { [styles['active']]: filter === entry.id })}
                            onClick={() => setFilter(entry.id)}
                        >
                            {entry.label}
                            {items ? <span className={styles['count']}>{entry.id === 'all' ? items.length : items.filter((item) => kindOf(item.name) === entry.id).length}</span> : null}
                        </button>
                    ))}
                </div>
                {
                    error ?
                        <div className={styles['empty']}>{error}</div>
                        : items === null ?
                            <div className={styles['empty']}>Opening the Vault…</div>
                            : shown.length === 0 ?
                                <div className={styles['empty']}>
                                    Nothing here yet. Use 📸 or GIF in the player (turn them on in Settings → DZMZ extras),
                                    or right-click any poster and pick <b>Save poster to Vault</b>.
                                </div>
                                :
                                <div className={styles['grid']}>
                                    {shown.map((item) => (
                                        <div key={item.name} className={classNames(styles['card'], styles[kindOf(item.name)])} onClick={() => setOpen(item)}>
                                            <div className={styles['thumb']}>
                                                <img src={fileUrl(item.name, item.at)} alt={''} loading={'lazy'} />
                                                {kindOf(item.name) === 'gifs' ? <span className={styles['badge']}>GIF</span> : null}
                                            </div>
                                            <div className={styles['name']} title={item.name}>{label(item.name)}</div>
                                            <div className={styles['date']}>{new Date(item.at).toLocaleString()}</div>
                                            {actions(item)}
                                        </div>
                                    ))}
                                </div>
                }
            </div>
            {
                open ?
                    <div className={styles['viewer-backdrop']} onClick={() => setOpen(null)}>
                        <div className={styles['viewer']} onClick={(event) => event.stopPropagation()}>
                            <div className={styles['viewer-header']}>
                                <div className={styles['viewer-title']}>{label(open.name)}</div>
                                <button type={'button'} className={styles['close']} onClick={() => setOpen(null)} aria-label={'Close'}>✕</button>
                            </div>
                            <img className={styles['viewer-image']} src={fileUrl(open.name, open.at)} alt={''} />
                            {actions(open)}
                        </div>
                    </div>
                    :
                    null
            }
        </MainNavBars>
    );
};

export default Vault;
