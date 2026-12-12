import React from 'react';
import { usePlatform } from 'stremio/common/Platform';
import { setOmdbKey, setTmdbKey, testOmdbKey, testTmdbKey, useOmdbKey, useTmdbKey } from 'stremio/common/posterKeys';
import { forgetMissingPosters } from 'stremio/common/posterFallback';
import { Row, RowButton } from '../components';
import styles from './ProfilePicture.less';

type KeyRowProps = {
    rowId: string,
    label: string,
    help: string,
    savedText: string,
    placeholder: string,
    signUp: string,
    saved: string,
    save: (key: string) => void,
    test: (key: string) => Promise<true | string>,
};

// one optional key: paste once, it is checked, then kept on this PC
const KeyRow = ({ rowId, label, help, savedText, placeholder, signUp, saved, save, test }: KeyRowProps) => {
    const platform = usePlatform();
    const [draft, setDraft] = React.useState(saved);
    const [status, setStatus] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);
    React.useEffect(() => setDraft(saved), [saved]);
    const submit = async () => {
        const key = draft.trim();
        if (!key || busy) return;
        setBusy(true);
        setStatus('Checking the key...');
        const result = await test(key);
        setBusy(false);
        if (result === true) {
            save(key);
            forgetMissingPosters();
            setStatus(`Saved. ${savedText}`);
        } else {
            setStatus(`Not saved: ${result}`);
        }
    };
    return (
        <Row rowId={rowId} label={label} description={status ?? (saved ? `Saved. ${savedText}` : help)} control={'wide'}>
            <div className={styles['name-row']}>
                <input
                    className={styles['name-input']}
                    type={'password'}
                    value={draft}
                    placeholder={placeholder}
                    spellCheck={false}
                    autoComplete={'off'}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        event.stopPropagation();
                        if (event.key === 'Enter') submit();
                    }}
                />
                {!saved ? <RowButton label={'Get a free key'} onClick={() => platform.openExternal(signUp)} /> : null}
                <RowButton label={busy ? 'Checking...' : 'Save'} disabled={busy || !draft.trim() || draft.trim() === saved} onClick={submit} />
                {saved ? <RowButton label={'Remove'} variant={'danger'} onClick={() => {
                    save('');
                    setDraft('');
                    setStatus('Removed.');
                }} /> : null}
            </div>
        </Row>
    );
};

// extra poster sources for titles with no poster (optional; free sources are used either way)
const PosterKeys = () => {
    const tmdb = useTmdbKey();
    const omdb = useOmdbKey();
    return (
        <>
            <KeyRow
                rowId={'extrasTmdbKey'}
                label={'TMDB key (more posters, optional)'}
                help={'Finds posters for titles that have none. Press "Get a free key": sign up (free), then on the API page request a key, choose Developer, fill the short form (any app name, URL http://localhost) and paste the API Key here. Only needed once.'}
                savedText={'Missing posters are also looked up on TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.'}
                placeholder={'Paste your TMDB API Key'}
                signUp={'https://www.themoviedb.org/settings/api'}
                saved={tmdb}
                save={setTmdbKey}
                test={testTmdbKey}
            />
            <KeyRow
                rowId={'extrasOmdbKey'}
                label={'OMDb key (more posters, optional)'}
                help={'A last place to look for missing posters. Press "Get a free key", choose FREE, enter your email, open the activation link OMDb emails you, then paste the key here. Only needed once; 1,000 lookups a day.'}
                savedText={'Missing posters are also looked up on OMDb.'}
                placeholder={'Paste your OMDb API key'}
                signUp={'https://www.omdbapi.com/apikey.aspx'}
                saved={omdb}
                save={setOmdbKey}
                test={testOmdbKey}
            />
        </>
    );
};

export default PosterKeys;
