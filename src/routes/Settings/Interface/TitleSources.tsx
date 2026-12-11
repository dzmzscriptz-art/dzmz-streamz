import React from 'react';
import { addSource, removeSource, useSources } from 'stremio/common/titleSources';
import { Group, Row, RowButton } from '../components';
import styles from './ProfilePicture.less';

const hide = (value: string) => (/^https?:\/\//i.test(value) ? value.replace(/([?&](api_?key|key|token|client_id|apikey)=)[^&]+/gi, '$1•••') : `${value.slice(0, 4)}•••${value.slice(-3)}`);

// Paste any API key or link to pull more movies and shows into Discover; remove it any time.
const TitleSources = () => {
    const sources = useSources();
    const [pasted, setPasted] = React.useState('');
    const [name, setName] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [status, setStatus] = React.useState<string | null>(null);

    const add = async () => {
        if (busy || !pasted.trim()) return;
        setBusy(true);
        setStatus('Checking...');
        const result = await addSource(pasted, name);
        setBusy(false);
        setStatus(result.message);
        if (result.ok) {
            setPasted('');
            setName('');
        }
    };
    const stop = (event: React.KeyboardEvent<HTMLInputElement>) => {
        event.stopPropagation();
        if (event.key === 'Enter') add();
    };

    return (
        <Group
            rowId={'titleSources'}
            title={'Title sources'}
            description={'Paste an API key or an API link to pull more movies and shows (titles, posters, ratings) into Discover > List. Remove it any time. The same title from different places only shows once. Everything stays on this PC.'}
        >
            <Row
                rowId={'titleSourceAdd'}
                label={'Add a source'}
                description={status ?? 'TMDB and Trakt keys are recognised on their own. For any other site, paste its full API link (with your key in it) that returns movies or shows.'}
                control={'wide'}
            >
                <div className={styles['name-row']}>
                    <input
                        className={styles['name-input']}
                        value={pasted}
                        placeholder={'Paste an API key or link'}
                        spellCheck={false}
                        autoComplete={'off'}
                        onChange={(event) => setPasted(event.target.value)}
                        onKeyDown={stop}
                    />
                    <input
                        className={styles['name-input']}
                        style={{ flex: '0 1 10rem' }}
                        value={name}
                        maxLength={40}
                        placeholder={'Name (optional)'}
                        onChange={(event) => setName(event.target.value)}
                        onKeyDown={stop}
                    />
                    <RowButton label={busy ? 'Checking...' : 'Add'} disabled={busy || !pasted.trim()} onClick={add} />
                </div>
            </Row>
            {sources.map((source) => (
                <Row
                    key={source.id}
                    rowId={`titleSource-${source.id}`}
                    label={source.name}
                    description={`${source.kind === 'tmdb' ? 'TMDB key' : source.kind === 'trakt' ? 'Trakt key' : 'API link'}: ${hide(source.value)}`}
                >
                    <RowButton label={'Remove'} variant={'danger'} onClick={() => {
                        removeSource(source.id);
                        setStatus(`Removed "${source.name}".`);
                    }} />
                </Row>
            ))}
        </Group>
    );
};

export default TitleSources;
