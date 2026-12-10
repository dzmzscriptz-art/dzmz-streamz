// Copyright (C) 2017-2026 Smart code 203358507

import React from 'react';
import { useTranslation } from 'react-i18next';
import useRating from 'stremio/common/useRating';
import ToggleButton from 'stremio/components/ToggleButton';
import { useFavoriteToggle } from 'stremio/common/favorites';
import RateButton from './RateButton';

export type GroupsProps = {
    inLibrary: boolean,
    onToggleLibrary: () => void,
    watched?: boolean,
    onToggleWatched?: () => void,
    ratingInfo?: Loadable<RatingInfo> | null,
    favoriteItem?: Parameters<typeof useFavoriteToggle>[0],
    // new-episode notifications for shows: null hides the bell
    notify?: { on: boolean, onToggle: () => void } | null,
};

type Props = GroupsProps & {
    className: string,
};

const Groups = ({ className, inLibrary, onToggleLibrary, watched, onToggleWatched, ratingInfo = null, favoriteItem = null, notify = null }: Props) => {
    const { t } = useTranslation();
    const favorite = useFavoriteToggle(favoriteItem);
    const { onLiked, onLoved, liked, loved } = useRating(ratingInfo ?? undefined);

    return (
        <React.Fragment>
            <div className={className} role={'group'}>
                <ToggleButton
                    variant={'library'}
                    on={inLibrary}
                    label={inLibrary ? t('REMOVE_FROM_LIB') : t('ADD_TO_LIB')}
                    onClick={onToggleLibrary}
                />
                {
                    notify !== null ?
                        <ToggleButton
                            variant={'notify'}
                            on={notify.on}
                            label={notify.on ? 'Turn off new-episode notifications' : 'Notify me about new episodes'}
                            onClick={notify.onToggle}
                        />
                        :
                        null
                }
                {
                    favoriteItem ?
                        <ToggleButton
                            variant={'favorite'}
                            on={favorite.on}
                            label={favorite.on ? t('REMOVE_FROM_FAVORITES', { defaultValue: 'Remove from Favorites' }) : t('ADD_TO_FAVORITES', { defaultValue: 'Add to Favorites' })}
                            onClick={favorite.toggle}
                        />
                        :
                        null
                }
                {
                    typeof onToggleWatched === 'function' ?
                        <ToggleButton
                            variant={'watched'}
                            on={watched === true}
                            label={watched ? t('CTX_MARK_UNWATCHED') : t('CTX_MARK_WATCHED')}
                            onClick={onToggleWatched}
                        />
                        :
                        null
                }
            </div>
            {
                ratingInfo !== null ?
                    <div className={className} role={'group'}>
                        <RateButton
                            icon={'thumbs-up-outline'}
                            fill={'thumbs-up'}
                            on={liked}
                            disabled={ratingInfo.type !== 'Ready'}
                            label={liked ? t('RATING_UNLIKE') : t('RATING_LIKE')}
                            onClick={onLiked}
                        />
                        <RateButton
                            icon={'heart-outline'}
                            fill={'heart'}
                            on={loved}
                            disabled={ratingInfo.type !== 'Ready'}
                            label={loved ? t('RATING_UNLOVE') : t('RATING_LOVE')}
                            onClick={onLoved}
                        />
                    </div>
                    :
                    null
            }
        </React.Fragment>
    );
};

export default Groups;
