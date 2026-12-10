import React, { useCallback, useRef } from 'react';
import useToast from 'stremio/common/Toast/useToast';
import { Group, Row, RowButton } from '../components';
import styles from './ProfilePicture.less';

// Everything DZMZ STREAMZ keeps on this device (favorites, picture, custom theme).
const KEY_PREFIXES = ['dzmz-', 'stremio-custom-theme'];
const BACKUP_KIND = 'dzmz-streamz-backup';

const ownKeys = () => {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) keys.push(key);
    }
    return keys;
};

const BackupRestore = () => {
    const toast = useToast();
    const inputRef = useRef<HTMLInputElement>(null);

    const backup = useCallback(() => {
        const data: Record<string, string> = {};
        ownKeys().forEach((key) => {
            const value = localStorage.getItem(key);
            if (value !== null) data[key] = value;
        });
        const blob = new Blob([JSON.stringify({ kind: BACKUP_KIND, version: 1, createdAt: new Date().toISOString(), data })], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `DZMZ-STREAMZ-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast.show({ type: 'success', title: 'Backup saved to your Downloads folder', timeout: 4000 });
    }, [toast]);

    const chooseFile = useCallback(() => inputRef.current?.click(), []);

    const onFileChange = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
            const parsed = JSON.parse(await file.text());
            if (parsed?.kind !== BACKUP_KIND || typeof parsed.data !== 'object' || parsed.data === null) {
                throw new Error('That file is not a DZMZ STREAMZ backup');
            }
            Object.entries(parsed.data as Record<string, unknown>).forEach(([key, value]) => {
                if (typeof value === 'string' && KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
                    localStorage.setItem(key, value);
                }
            });
            toast.show({ type: 'success', title: 'Backup restored - reloading…', timeout: 2000 });
            setTimeout(() => window.location.reload(), 1200);
        } catch (error) {
            toast.show({ type: 'error', title: error instanceof Error ? error.message : 'Could not read that backup', timeout: 5000 });
        }
    }, [toast]);

    return (
        <Group
            rowId={'backup'}
            title={'Backup & restore'}
            description={'Save your favorites, profile picture and custom theme to a file, or load them back (for example on another PC).'}
        >
            <Row rowId={'backupButtons'} label={'Your DZMZ STREAMZ data'} control={'wide'}>
                <div className={styles['picture-row']}>
                    <RowButton label={'Back up'} onClick={backup} />
                    <RowButton label={'Restore'} onClick={chooseFile} />
                </div>
                <input ref={inputRef} className={styles['file-input']} type={'file'} accept={'application/json,.json'} tabIndex={-1} onChange={onFileChange} />
            </Row>
        </Group>
    );
};

export default BackupRestore;
