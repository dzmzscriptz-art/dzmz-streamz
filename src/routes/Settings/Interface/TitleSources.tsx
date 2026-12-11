import React from 'react';
import { Toggle } from 'stremio/components';
import { setSources, testSource, useSources } from 'stremio/common/titleSources';
import { Group, Row, RowButton } from '../components';
import styles from './ProfilePicture.less';

type KeySource = 'tmdb' | 'trakt';

const KEY_ROWS: { source: KeySource, label: string, description: string, placeholder: string }[] = [
    {
        source: 'tmdb',
        label: 'TMDB API key',
        description: 'Free from themoviedb.org (Settings > API). Adds trending, popular, top rated, now playing and coming soon.',
        placeholder: 'Paste your TMDB API key or read access token',
    },
    {
        source: 'trakt',
        label: 'Trakt client ID',
        description: 'Free from trakt.tv (Settings > Your API Apps > New application). Adds trending, popular, most watched and anticipated.',
        placeholder: 'Paste your Trakt client ID',
    },
];

const KeyRow = ({ source, label, description, placeholder }: typeof KEY_ROWS[number]) => {
    const sources = useSources();
    const saved = sources[source];
    const [draft, setDraft] = React.useState(saved);
    const [status, setStatus] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);
    React.useEffect(() => setDraft(saved), [saved]);

    const save = async () => {
        const key = draft.trim();
        if (!key) return;
        setBusy(true);
        setStatus('Checking the key...');
        const result = await testSource(source, key);
        setBusy(false);
        if (result === true) {
            setSources({ [source]: key });
            setStatus('Added - its lists are in Discover > List.');
        } else {
            setStatus(`Not added: ${result}`);
        }
    };
    const remove = () => {
        setSources({ [source]: '' });
        setDraft('');
        setStatus('Removed.');
    };

    return (
        <Row rowId={`titleSource-${source}`} label={label} description={status ?? (saved ? `${description} Added.` : description)} control={'wide'}>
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
                        if (event.key === 'Enter') save();
                    }}
                />
                <RowButton label={busy ? 'Checking...' : 'Save'} disabled={busy || !draft.trim() || draft.trim() === saved} onClick={save} />
                {saved ? <RowButton label={'Remove'} variant={'danger'} onClick={remove} /> : null}
            </div>
        </Row>
    );
};

// Where Discover can pull extra movies and shows from. Keys stay on this device.
const TitleSources = () => {
    const sources = useSources();
    return (
        <Group
            rowId={'titleSources'}
            title={'Title sources'}
            description={'Paste a free key to pull more movies and shows (titles, posters, ratings) into Discover > List. Remove it any time. The same title from different places only shows once. Keys stay on this PC.'}
        >
            {KEY_ROWS.map((row) => <KeyRow key={row.source} {...row} />)}
            <Row rowId={'titleSource-tvmaze'} label={'TVMaze (no key needed)'} description={'TV shows airing today and new on streaming today.'}>
                <Toggle aria-label={'TVMaze'} checked={sources.tvmaze} onClick={() => setSources({ tvmaze: !sources.tvmaze })} />
            </Row>
        </Group>
    );
};

export default TitleSources;
