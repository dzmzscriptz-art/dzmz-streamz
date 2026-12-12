import React from 'react';
import { usePlatform } from 'stremio/common/Platform';
import { setUnsplashKey, testUnsplashKey, useUnsplashKey } from 'stremio/common/unsplash';
import { Row, RowButton } from '../components';
import styles from './ProfilePicture.less';

// your own free Unsplash key, for picking Watch Party room wallpapers
const UnsplashKey = () => {
    const platform = usePlatform();
    const saved = useUnsplashKey();
    const [draft, setDraft] = React.useState(saved);
    const [status, setStatus] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);
    React.useEffect(() => setDraft(saved), [saved]);

    const save = async () => {
        const key = draft.trim();
        if (!key || busy) return;
        setBusy(true);
        setStatus('Checking the key...');
        const result = await testUnsplashKey(key);
        setBusy(false);
        if (result === true) {
            setUnsplashKey(key);
            setStatus('Saved - pick a room wallpaper on the Party page when you host a party.');
        } else {
            setStatus(`Not saved: ${result}`);
        }
    };

    return (
        <Row
            rowId={'extrasUnsplash'}
            label={'Unsplash key (room wallpapers)'}
            description={status ?? (saved ?
                'Saved. Everyone in your party sees the wallpaper you pick; they do not need a key.'
                :
                'Press "Get a free key": 1) sign up (free) 2) click New Application, accept the terms, any name 3) copy the Access Key (not the Secret key) and paste it here. Only needed once; 50 photo searches an hour.')}
            control={'wide'}
        >
            <div className={styles['name-row']}>
                <input
                    className={styles['name-input']}
                    type={'password'}
                    value={draft}
                    placeholder={'Paste your Unsplash Access Key'}
                    spellCheck={false}
                    autoComplete={'off'}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        event.stopPropagation();
                        if (event.key === 'Enter') save();
                    }}
                />
                {!saved ? <RowButton label={'Get a free key'} onClick={() => platform.openExternal('https://unsplash.com/oauth/applications')} /> : null}
                <RowButton label={busy ? 'Checking...' : 'Save'} disabled={busy || !draft.trim() || draft.trim() === saved} onClick={save} />
                {saved ? <RowButton label={'Remove'} variant={'danger'} onClick={() => {
                    setUnsplashKey('');
                    setDraft('');
                    setStatus('Removed.');
                }} /> : null}
            </div>
        </Row>
    );
};

export default UnsplashKey;
