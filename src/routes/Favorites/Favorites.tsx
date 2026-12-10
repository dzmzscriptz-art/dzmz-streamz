import React, { useCallback, useMemo, useState } from 'react';
import classNames from 'classnames';
import Icon from '@stremio/stremio-icons/react';
import { MainNavBars, MetaItem } from 'stremio/components';
import { removeFavorite, useFavorites } from 'stremio/common/favorites';
import { setRating, useRatings } from 'stremio/common/ratings';
import { StarRating } from 'stremio/components/Friends';
import styles from './Favorites.less';

const TYPE_FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'movie', label: 'Movies' },
    { id: 'series', label: 'Shows' },
    { id: 'other', label: 'Other' },
];

const SORTS = [
    { id: 'recent', label: 'Recently added' },
    { id: 'rating', label: 'My rating' },
    { id: 'name', label: 'A–Z' },
    { id: 'newest', label: 'Newest release' },
    { id: 'oldest', label: 'Oldest release' },
];

const yearOf = (releaseInfo: string | null) => {
    const match = releaseInfo?.match(/\d{4}/);
    return match ? Number(match[0]) : null;
};

const Favorites = () => {
    const favorites = useFavorites();
    const ratings = useRatings();
    const [typeFilter, setTypeFilter] = useState('all');
    const [sort, setSort] = useState('recent');

    const counts = useMemo(() => ({
        all: favorites.length,
        movie: favorites.filter(({ type }) => type === 'movie').length,
        series: favorites.filter(({ type }) => type === 'series').length,
        other: favorites.filter(({ type }) => type !== 'movie' && type !== 'series').length,
    }), [favorites]);

    const items = useMemo(() => {
        const filtered = favorites.filter(({ type }) => {
            if (typeFilter === 'all') return true;
            if (typeFilter === 'other') return type !== 'movie' && type !== 'series';
            return type === typeFilter;
        });
        const sorted = [...filtered];
        switch (sort) {
            case 'name':
                sorted.sort((a, b) => a.name.localeCompare(b.name));
                break;
            case 'rating':
                sorted.sort((a, b) => (ratings[b.id] ?? 0) - (ratings[a.id] ?? 0) || a.name.localeCompare(b.name));
                break;
            case 'newest':
                sorted.sort((a, b) => (yearOf(b.releaseInfo) ?? -1) - (yearOf(a.releaseInfo) ?? -1));
                break;
            case 'oldest':
                sorted.sort((a, b) => (yearOf(a.releaseInfo) ?? 9999) - (yearOf(b.releaseInfo) ?? 9999));
                break;
            default:
                sorted.sort((a, b) => b.addedAt - a.addedAt);
        }
        return sorted;
    }, [favorites, typeFilter, sort, ratings]);

    const onDismissClick = useCallback((event: React.MouseEvent<HTMLElement>) => {
        const id = (event.currentTarget.closest('[data-favorite-id]') as HTMLElement | null)?.dataset.favoriteId;
        if (id) removeFavorite(id);
    }, []);

    return (
        <MainNavBars className={styles['favorites-container']} route={'favorites'}>
            <div className={styles['favorites-content']}>
                <div className={styles['header']}>
                    <h1 className={styles['title']}>
                        <Icon className={styles['title-icon']} name={'star'} />
                        Favorites
                    </h1>
                    <div className={styles['controls']}>
                        <div className={styles['chips']} role={'tablist'}>
                            {TYPE_FILTERS.filter(({ id }) => id !== 'other' || counts.other > 0).map(({ id, label }) => (
                                <button
                                    key={id}
                                    type={'button'}
                                    role={'tab'}
                                    aria-selected={typeFilter === id}
                                    className={classNames(styles['chip'], { [styles['active']]: typeFilter === id })}
                                    onClick={() => setTypeFilter(id)}
                                >
                                    {label}
                                    <span className={styles['count']}>{counts[id as keyof typeof counts]}</span>
                                </button>
                            ))}
                        </div>
                        <select className={styles['sort']} value={sort} onChange={(event) => setSort(event.target.value)} aria-label={'Sort'}>
                            {SORTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                        </select>
                    </div>
                </div>
                {
                    favorites.length === 0 ?
                        <div className={styles['empty']}>
                            <Icon className={styles['empty-icon']} name={'star-outline'} />
                            <div className={styles['empty-title']}>No favorites yet</div>
                            <div className={styles['empty-text']}>
                                Open any movie or show and press the ☆ star button to save it here.
                            </div>
                        </div>
                        :
                        <div className={styles['grid']}>
                            {items.map((item) => (
                                <div key={item.id} className={styles['cell']} data-favorite-id={item.id}>
                                    <MetaItem
                                        type={item.type}
                                        name={item.name}
                                        poster={item.poster}
                                        posterShape={item.posterShape}
                                        href={item.href ?? undefined}
                                        onDismissClick={onDismissClick}
                                    />
                                    <StarRating
                                        className={styles['rating']}
                                        value={ratings[item.id] ?? null}
                                        onChange={(value) => setRating(item.id, value)}
                                    />
                                </div>
                            ))}
                        </div>
                }
            </div>
        </MainNavBars>
    );
};

export default Favorites;
