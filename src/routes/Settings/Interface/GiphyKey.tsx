import React from 'react';
import { usePlatform } from 'stremio/common/Platform';
import { setGiphyKey, testGiphyKey, useGiphyKey } from 'stremio/common/giphy';
import { Row, RowButton } from '../components';
import styles from './ProfilePicture.less';

// your own free GIPHY key, for the GIF button in the Watch Party chat
const GiphyKey = () => {
    const platform = usePlatform();
    const saved = useGiphyKey();
    const [draft, setDraft] = React.useState(saved);
    const [status, setStatus] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);
    React.useEffect(() => setDraft(saved), [saved]);

    const save = async () => {
        const key = draft.trim();
        if (!key || busy) return;
        setBusy(true);
        setStatus('Checking the key...');
        const result = await testGiphyKey(key);
        setBusy(false);
        if (result === true) {
            setGiphyKey(key);
            setStatus('Saved - the GIF button in the Watch Party chat is ready.');
        } else {
            setStatus(`Not saved: ${result}`);
        }
    };

    return (
        <Row
            rowId={'extrasGiphy'}
            label={'GIPHY key (GIFs in Watch Party chat)'}
            description={status ?? (saved ?
                'Saved. Friends can see your GIFs without a key; they need their own only to send GIFs.'
                :
                'Press "Get a free key": 1) sign up (free) 2) click Create an API Key 3) choose API, any name 4) copy the key and paste it here. Only needed once; 100 GIF searches an hour.')}
            control={'wide'}
        >
            <div className={styles['name-row']}>
                <input
                    className={styles['name-input']}
                    type={'password'}
                    value={draft}
                    placeholder={'Paste your GIPHY API key'}
                    spellCheck={false}
                    autoComplete={'off'}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        event.stopPropagation();
                        if (event.key === 'Enter') save();
                    }}
                />
                {!saved ? <RowButton label={'Get a free key'} onClick={() => platform.openExternal('https://developers.giphy.com/dashboard/')} /> : null}
                <RowButton label={busy ? 'Checking...' : 'Save'} disabled={busy || !draft.trim() || draft.trim() === saved} onClick={save} />
                {saved ? <RowButton label={'Remove'} variant={'danger'} onClick={() => {
                    setGiphyKey('');
                    setDraft('');
                    setStatus('Removed.');
                }} /> : null}
            </div>
        </Row>
    );
};

export default GiphyKey;
