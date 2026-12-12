import React from 'react';
import { usePlatform } from 'stremio/common/Platform';
import { setTmdbKey, testTmdbKey, useTmdbKey } from 'stremio/common/releases';
import { Row, RowButton } from '../components';
import styles from './ProfilePicture.less';

// your own free TMDB key, for the In theaters / Coming soon button
const TmdbKey = () => {
    const platform = usePlatform();
    const saved = useTmdbKey();
    const [draft, setDraft] = React.useState(saved);
    const [status, setStatus] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);
    React.useEffect(() => setDraft(saved), [saved]);

    const save = async () => {
        const key = draft.trim();
        if (!key || busy) return;
        setBusy(true);
        setStatus('Checking the key...');
        const result = await testTmdbKey(key);
        setBusy(false);
        if (result === true) {
            setTmdbKey(key);
            setStatus('Saved - press the ticket button at the top right.');
        } else {
            setStatus(`Not saved: ${result}`);
        }
    };

    return (
        <Row
            rowId={'extrasTmdb'}
            label={'TMDB key (In theaters & Coming soon)'}
            description={status ?? (saved ?
                'Saved. This product uses the TMDB API but is not endorsed or certified by TMDB.'
                :
                'Press "Get a free key": 1) sign up on TMDB (free) and confirm your email 2) on the API page click Create, choose Developer, accept the terms 3) fill the short form (any app name, URL can be http://localhost, say it is a personal app) 4) copy the API Key (or the long Read Access Token) and paste it here. Only needed once.')}
            control={'wide'}
        >
            <div className={styles['name-row']}>
                <input
                    className={styles['name-input']}
                    type={'password'}
                    value={draft}
                    placeholder={'Paste your TMDB API Key'}
                    spellCheck={false}
                    autoComplete={'off'}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        event.stopPropagation();
                        if (event.key === 'Enter') save();
                    }}
                />
                {!saved ? <RowButton label={'Get a free key'} onClick={() => platform.openExternal('https://www.themoviedb.org/settings/api')} /> : null}
                <RowButton label={busy ? 'Checking...' : 'Save'} disabled={busy || !draft.trim() || draft.trim() === saved} onClick={save} />
                {saved ? <RowButton label={'Remove'} variant={'danger'} onClick={() => {
                    setTmdbKey('');
                    setDraft('');
                    setStatus('Removed.');
                }} /> : null}
            </div>
        </Row>
    );
};

export default TmdbKey;
