import React, { useCallback, useRef, useState } from 'react';
import Avatar from 'stremio/components/Avatar';
import useToast from 'stremio/common/Toast/useToast';
import { useCurrentProfileAvatar } from 'stremio/common/useAvatar';
import { clearCustomAvatar, readImageFile, saveCustomAvatar, useCustomAvatar } from 'stremio/common/customAvatar';
import AvatarEditor from './AvatarEditor';
import { Group, Row, RowButton } from '../components';
import styles from './ProfilePicture.less';

const ProfilePicture = () => {
    const toast = useToast();
    const inputRef = useRef<HTMLInputElement>(null);
    const customAvatar = useCustomAvatar();
    const { avatarUrl } = useCurrentProfileAvatar();
    const [busy, setBusy] = useState(false);
    const [editing, setEditing] = useState<{ image: HTMLImageElement, dataUrl: string, isGif: boolean } | null>(null);

    const chooseImage = useCallback(() => {
        inputRef.current?.click();
    }, []);

    const onFileChange = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        setBusy(true);
        try {
            const { dataUrl, image } = await readImageFile(file);
            setEditing({ image, dataUrl, isGif: file.type === 'image/gif' });
        } catch (error) {
            toast.show({ type: 'error', title: error instanceof Error ? error.message : 'Could not use that image', timeout: 5000 });
        } finally {
            setBusy(false);
        }
    }, [toast]);

    const onSave = useCallback((dataUrl: string) => {
        try {
            saveCustomAvatar(dataUrl);
            toast.show({ type: 'success', title: 'Profile picture updated', timeout: 3000 });
            setEditing(null);
        } catch (error) {
            toast.show({ type: 'error', title: error instanceof Error ? error.message : 'Could not save that image', timeout: 5000 });
        }
    }, [toast]);

    const onCancel = useCallback(() => setEditing(null), []);

    return (
        <Group rowId={'profilePicture'} title={'Profile picture'} description={'Use any image from your computer as the picture in the top right. Saved on this device.'}>
            <Row rowId={'profilePictureChoose'} label={'Your picture'} control={'wide'}>
                <div className={styles['picture-row']}>
                    <Avatar className={styles['preview']} src={avatarUrl} />
                    <RowButton label={busy ? 'Loading…' : 'Choose image'} disabled={busy} onClick={chooseImage} />
                    {
                        customAvatar !== null &&
                            <RowButton label={'Remove'} variant={'danger'} onClick={clearCustomAvatar} />
                    }
                </div>
                <input
                    ref={inputRef}
                    className={styles['file-input']}
                    type={'file'}
                    accept={'image/*'}
                    tabIndex={-1}
                    onChange={onFileChange}
                />
                {
                    editing !== null &&
                        <AvatarEditor
                            image={editing.image}
                            originalDataUrl={editing.dataUrl}
                            isGif={editing.isGif}
                            onSave={onSave}
                            onCancel={onCancel}
                        />
                }
            </Row>
        </Group>
    );
};

export default ProfilePicture;
