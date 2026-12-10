// Copyright (C) 2017-2026 Smart code 203358507

import { useCallback } from 'react';
import { useCore } from 'stremio/core';
import { setShowNotify, useNotifyShows } from 'stremio/common/notifyShows';

const useDetailsActions = (metaItem: MetaItemMetaDetails | null, libraryItem: LibraryItem | null) => {
    const core = useCore();

    const toggleLibrary = useCallback(() => {
        if (metaItem === null) {
            return;
        }

        core.transport.dispatch({
            action: 'Ctx',
            args: metaItem.inLibrary ?
                { action: 'RemoveFromLibrary', args: metaItem.id }
                :
                { action: 'AddToLibrary', args: metaItem },
        });
    }, [core, metaItem]);

    const toggleWatched = useCallback(() => {
        if (metaItem === null) {
            return;
        }

        core.transport.dispatch({
            action: 'MetaDetails',
            args: {
                action: 'MarkAsWatched',
                args: !metaItem.watched,
            },
        });
    }, [core, metaItem]);

    const toggleNotifications = useCallback(() => {
        if (libraryItem === null) {
            return;
        }

        core.transport.dispatch({
            action: 'Ctx',
            args: {
                action: 'ToggleLibraryItemNotifications',
                args: [libraryItem._id, !libraryItem.state.noNotif],
            },
        });
    }, [core, libraryItem]);

    // the bell on a show: on = you chose this show, it is in your Library and
    // Stremio's notifications for it are enabled. Turning it on for a show that
    // isn't in your Library adds it (new episodes are tracked through the Library).
    const notifyShows = useNotifyShows();
    const chosen = metaItem !== null && notifyShows.shows.includes(metaItem.id);
    const notifyOn = chosen && metaItem !== null && metaItem.inLibrary && libraryItem !== null && !libraryItem.state.noNotif;
    const toggleNotify = useCallback(() => {
        if (metaItem === null) {
            return;
        }

        if (notifyOn) {
            setShowNotify(metaItem.id, false);
            return;
        }

        setShowNotify(metaItem.id, true);
        if (!metaItem.inLibrary || libraryItem === null) {
            core.transport.dispatch({
                action: 'Ctx',
                args: { action: 'AddToLibrary', args: metaItem },
            });
        } else if (libraryItem.state.noNotif) {
            core.transport.dispatch({
                action: 'Ctx',
                args: { action: 'ToggleLibraryItemNotifications', args: [libraryItem._id, false] },
            });
        }
    }, [core, metaItem, libraryItem, notifyOn]);

    const markVideoWatched = useCallback((video: Pick<Video, 'id' | 'released'>, watched: boolean) => {
        core.transport.dispatch({
            action: 'MetaDetails',
            args: {
                action: 'MarkVideoAsWatched',
                args: [{ id: video.id, released: video.released }, watched],
            },
        });
    }, [core]);

    const markSeasonWatched = useCallback((season: number, watched: boolean) => {
        core.transport.dispatch({
            action: 'MetaDetails',
            args: {
                action: 'MarkSeasonAsWatched',
                args: [season, watched],
            },
        });
    }, [core]);

    return { toggleLibrary, toggleWatched, toggleNotifications, notifyOn, toggleNotify, markVideoWatched, markSeasonWatched };
};

export default useDetailsActions;
