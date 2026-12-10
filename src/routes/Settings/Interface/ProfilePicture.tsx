import React, { useCallback, useRef, useState } from 'react';
import Avatar from 'stremio/components/Avatar';
import useToast from 'stremio/common/Toast/useToast';
import { useCurrentProfileAvatar } from 'stremio/common/useAvatar';
import { clearCustomAvatar, readImageFile, saveCustomAvatar, useCustomAvatar } from 'stremio/common/customAvatar';
import { USERNAME_MAX, getUsername, setUsername, useUsername } from 'stremio/common/username';
import { setShareFavorites, useFriendSettings } from 'stremio/common/friends';
import { Toggle } from 'stremio/components';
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
    const username = useUsername();
    const [draftName, setDraftName] = useState(() => username || getUsername());
    const friendSettings = useFriendSettings();
    const saveName = useCallback(() => {
        const trimmed = draftName.trim();
        if (trimmed.length < 2) {
            toast.show({ type: 'error', title: 'Usernames need at least 2 characters', timeout: 3000 });
            setDraftName(username);
            return;
        }
        if (trimmed !== username) {
            setUsername(trimmed);
            toast.show({ type: 'success', title: 'Username saved', timeout: 2500 });
        }
    }, [draftName, username, toast]);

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
        <Group rowId={'profilePicture'} title={'Profile'} description={'Your username and picture are what friends and watch parties see. Your email is never shown.'}>
            <Row rowId={'profileUsername'} label={'Username'} control={'wide'}>
                <div className={styles['name-row']}>
                    <input
                        className={styles['name-input']}
                        value={draftName}
                        maxLength={USERNAME_MAX}
                        placeholder={'Pick a username'}
                        onChange={(event) => setDraftName(event.target.value)}
                        onBlur={saveName}
                        onKeyDown={(event) => {
                            event.stopPropagation();
                            if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                        }}
                    />
                    <RowButton label={'Save'} disabled={draftName.trim() === username} onClick={saveName} />
                </div>
            </Row>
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
            <Row
                rowId={'profileShareFavorites'}
                label={'Friends can see my favorites and ratings'}
                description={'When on, friends you have added can open your Favorites list with your star ratings.'}
            >
                <Toggle aria-label={'Share favorites with friends'} checked={friendSettings.shareFavorites} onClick={() => setShareFavorites(!friendSettings.shareFavorites)} />
            </Row>
        </Group>
    );
};

export default ProfilePicture;
