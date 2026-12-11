// Copyright (C) 2017-2023 Smart code 203358507

const React = require('react');
const { useTranslation } = require('react-i18next');
const { useParams, useNavigate } = require('react-router');
const { useSearchParams } = require('react-router-dom');
const classnames = require('classnames');
const { default: Icon } = require('@stremio/stremio-icons/react');
const { useCore } = require('stremio/core');
const { CONSTANTS, useBinaryState, useMediaQuery, useOnScrollToBottom, withCoreSuspender } = require('stremio/common');
const { epgDateKey, parseEpgDate } = require('stremio/common/EPG');
const screenSizes = require('stremio/common/screen-sizes.less');
const { default: getMetaDetailsHref } = require('stremio/common/getMetaDetailsHref');
const { useRouteActive } = require('stremio/common/useRouteFocused');
const { useNavigateWithOrigin } = require('stremio-router');
const { AddonDetailsModal, Button, DelayedRenderer, Image, MainNavBars, MetaItem, MetaPreview, ModalDialog, MultiselectMenu } = require('stremio/components');
const { default: MetaPreviewSheet } = require('stremio/components/MetaPreviewSheet');
const useDiscover = require('./useDiscover');
const useSelectableInputs = require('./useSelectableInputs');
const { default: FiltersSheet } = require('./FiltersSheet');
const { default: Guide } = require('./Guide');
const { default: DaySelector } = require('./Guide/DaySelector');
const { default: ProgramPreview } = require('./Guide/ProgramPreview');
const { default: useLiveTvGuide } = require('./useLiveTvGuide');
const { default: useYearFilter, YEAR_FROM_PARAM, YEAR_TO_PARAM } = require('./useYearFilter');
const { getCinemetaContext, discoverPath, itemHasGenre, YEAR_CATALOG_ID, TOP_CATALOG_ID, YEAR_GENRE_PARAM } = require('./cinemetaYear');
const { default: useFastCatalog } = require('./useFastCatalog');

// DZMZ "List" filter: browse a list directly instead of the catalog / add-on above
const LIST_PARAM = 'dzlist';
const LIST_OPTIONS = [
    { value: '', label: 'Catalog above (normal)' },
    { value: 'any', label: 'Everything (no list)' },
    { value: 'popular', label: 'Popular' },
    { value: 'new', label: 'New releases' },
    { value: 'featured', label: 'Featured' },
    { value: 'imdb:top', label: 'IMDb Top 250 Movies' },
    { value: 'imdb:toptv', label: 'IMDb Top 250 Shows' },
    { value: 'imdb:top1000', label: 'IMDb Top 1000 Movies' },
    { value: 'imdb:mostvoted-movies', label: 'IMDb Most-Voted Movies' },
    { value: 'imdb:mostvoted-series', label: 'IMDb Most-Voted Shows' },
    { value: 'imdb:moviemeter', label: 'IMDb Most Popular Movies' },
    { value: 'imdb:tvmeter', label: 'IMDb Most Popular Shows' },
    { value: 'imdb:boxoffice', label: 'IMDb Box Office (this weekend)' },
    { value: 'imdb:top-english-movies', label: 'IMDb Top English Movies' },
    { value: 'imdb:bottom', label: 'IMDb Lowest Rated' },
];
const styles = require('./styles');

const { default: toPath } = require('stremio-router/toPath');
const { useSources, sourceListOptions } = require('stremio/common/titleSources');
const { usePlatform } = require('stremio/common/Platform');
const MY_SOURCES_LIST = 'src:everything';
const MY_SOURCES_OPTION = '__dzmz-my-sources';
const DIRECT_VIDEO = /\.(mp4|webm|m4v|mov|mkv|m3u8|mpd)(\?|#|$)/i;

const SCROLL_TO_BOTTOM_THRESHOLD = 400;
// whether the big details panel on the right is shown (off by default: more room for posters)
const PREVIEW_STORAGE_KEY = 'dzmz-discover-preview';
const readPreviewShown = () => {
    try {
        return localStorage.getItem(PREVIEW_STORAGE_KEY) === 'shown';
    } catch (_) {
        return false;
    }
};
// IMDb's genres (sub-genres are loaded from IMDb by the app server)
const IMDB_GENRES = [
    'Action', 'Adult', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family',
    'Fantasy', 'Film-Noir', 'Game-Show', 'History', 'Horror', 'Music', 'Musical', 'Mystery', 'News', 'Reality-TV',
    'Romance', 'Sci-Fi', 'Short', 'Sport', 'Talk-Show', 'Thriller', 'War', 'Western'
];
const IMDB_GENRE_LIST = /^imdb:(genre|interest)-(movie|series)-(.+)$/;

// used when a catalog has no genre list of its own
const DEFAULT_GENRES = [
    'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family',
    'Fantasy', 'History', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Sport', 'Thriller', 'War', 'Western'
];
// while filtering on the client, prefetch this many screens ahead so
// matches keep appearing without any button presses
const FILTER_PREFETCH_SCREENS = 2.5;

const Discover = () => {
    const { type, transportUrl, catalogId } = useParams();
    const urlParams = React.useMemo(() => ({
        type,
        transportUrl,
        catalogId
    }), [type, transportUrl, catalogId]);
    const [queryParams, setQueryParams] = useSearchParams();
    // the selected EPG date lives in the `epg_date` query param only -
    // it is stripped from the catalog extra passed to the discover model
    const epgDate = React.useMemo(() => {
        const date = queryParams.get('epg_date');
        return parseEpgDate(date) !== null ? date : null;
    }, [queryParams]);
    const catalogQueryParams = React.useMemo(() => {
        const params = new URLSearchParams(queryParams);
        params.delete('epg_date');
        params.delete(YEAR_FROM_PARAM);
        params.delete(YEAR_TO_PARAM);
        params.delete(YEAR_GENRE_PARAM);
        params.delete(LIST_PARAM);
        return params;
    }, [queryParams]);
    const { t } = useTranslation();
    const core = useCore();
    const { navigateWithOrigin } = useNavigateWithOrigin();
    const routeActive = useRouteActive();
    const [discover, loadNextPage] = useDiscover(urlParams, catalogQueryParams);
    // DZMZ: opening Discover without choosing a catalog goes to Cinemeta's
    // Popular list (instead of whichever add-on happens to be first)
    const defaultCatalogHandledRef = React.useRef(false);
    React.useEffect(() => {
        if (defaultCatalogHandledRef.current || typeof transportUrl === 'string' || discover.selected === null) {
            return;
        }

        const type = discover.selected.request.path.type;
        const cinemetaTop = discover.selectable.catalogs.find(({ id, addon }) => id === 'top' && addon.manifest.id === 'com.linvo.cinemeta');
        defaultCatalogHandledRef.current = true;
        if (cinemetaTop && discover.selected.request.base !== cinemetaTop.addon.transportUrl) {
            const search = window.location.hash.includes('?') ? window.location.hash.slice(window.location.hash.indexOf('?') + 1) : '';
            const path = toPath(cinemetaTop.deepLinks.discover);
            navigate(search ? `${path}${path.includes('?') ? '&' : '?'}${search}` : path, { replace: true });
        }
    }, [transportUrl, discover.selected, discover.selectable.catalogs]);
    const navigate = useNavigate();
    // Cinemeta has its own by-year catalog: single years are loaded from it directly (fast),
    // ranges/decades and other add-ons are filtered on the client
    const cinemeta = React.useMemo(() => getCinemetaContext(discover), [discover.selected, discover.selectable]);
    const lockedYear = React.useMemo(() => {
        if (cinemeta === null || !cinemeta.onYearCatalog) {
            return null;
        }

        const year = parseInt(queryParams.get('genre'), 10);
        return Number.isInteger(year) ? year : null;
    }, [cinemeta, queryParams]);
    // the add-on's own genre filter, when the current catalog has one (a list of years does not count)
    const dzList = queryParams.get(LIST_PARAM) || '';
    // the catalog's own genre list (also kept while an IMDb genre chip is showing its list)
    const catalogGenreExtra = React.useMemo(() => {
        const extra = discover.selectable.extra.find(({ name }) => name === 'genre');
        if (!extra) {
            return null;
        }

        const values = extra.options.map(({ value }) => value).filter((value) => typeof value === 'string');
        return values.length > 0 && values.every((value) => /^\d{4}$/.test(value)) ? null : extra;
    }, [discover.selectable]);
    // with a DZMZ list chosen, genres are always filtered by DZMZ
    const serverGenreExtra = dzList ? null : catalogGenreExtra;
    // genres IMDb has that the catalog's genre row leaves out (Adult, Reality-TV, Film-Noir, ...):
    // their chips show IMDb's list for that genre, most popular first
    const imdbGenreMatch = dzList.match(IMDB_GENRE_LIST);
    const imdbGenreActive = imdbGenreMatch !== null && imdbGenreMatch[1] === 'genre' ? imdbGenreMatch[3] : null;
    const imdbType = type === 'series' ? 'series' : 'movie';
    const setListParam = React.useCallback((value) => {
        setQueryParams((params) => {
            const next = new URLSearchParams(params);
            if (value) next.set(LIST_PARAM, value); else next.delete(LIST_PARAM);
            return next;
        }, { replace: true });
    }, [setQueryParams]);
    React.useEffect(() => {
        // switching between Movies and Series keeps the chosen IMDb genre
        if (imdbGenreMatch && imdbGenreMatch[2] !== imdbType) setListParam(`imdb:${imdbGenreMatch[1]}-${imdbType}-${imdbGenreMatch[3]}`);
    }, [imdbGenreMatch && imdbGenreMatch[0], imdbType, setListParam]);
    // they filter what is shown, exactly like the other genre chips (and stay on)
    const extraImdbChips = (have) => {
        const known = new Set(have.map((genre) => String(genre).toLowerCase()));
        return IMDB_GENRES
            .filter((genre) => !known.has(genre.toLowerCase()))
            .map((genre) => ({ key: genre, extraGenre: true, label: t(genre, { defaultValue: genre }), active: clientGenre === genre }));
    };
    // from the catalog's own genre row: browse Everything, filtered by that genre
    const browseExtraGenre = React.useCallback((genre) => {
        setQueryParams((params) => {
            const next = new URLSearchParams(params);
            next.set(LIST_PARAM, 'any');
            next.set(YEAR_GENRE_PARAM, genre);
            return next;
        }, { replace: true });
    }, [setQueryParams]);
    // otherwise the genre is filtered here, on what has loaded
    const clientGenre = serverGenreExtra === null ? queryParams.get(YEAR_GENRE_PARAM) : null;
    const onYearRangeChange = React.useCallback((from, to) => {
        if (cinemeta === null) {
            return false;
        }

        if (cinemeta.onYearCatalog) {
            const params = [];
            if (typeof clientGenre === 'string' && clientGenre.length > 0) params.push(['genre', clientGenre]);
            if (from !== null) params.push([YEAR_FROM_PARAM, String(from)]);
            if (to !== null) params.push([YEAR_TO_PARAM, String(to)]);
            navigate(discoverPath(cinemeta.base, cinemeta.type, TOP_CATALOG_ID, params));
            return true;
        }

        return false;
    }, [cinemeta, clientGenre, queryParams, navigate]);
    const yearFilter = useYearFilter(queryParams, setQueryParams, { lockedYear, onRangeChange: onYearRangeChange });
    const preservedQuery = React.useMemo(() => {
        if (lockedYear !== null) {
            return '';
        }

        const params = new URLSearchParams();
        [YEAR_FROM_PARAM, YEAR_TO_PARAM, YEAR_GENRE_PARAM, LIST_PARAM].forEach((name) => {
            const value = queryParams.get(name);
            if (value !== null) params.set(name, value);
        });
        return params.toString();
    }, [queryParams, lockedYear]);
    const setClientGenre = React.useCallback((value) => {
        setQueryParams((params) => {
            const next = new URLSearchParams(params);
            if (value) next.set(YEAR_GENRE_PARAM, value); else next.delete(YEAR_GENRE_PARAM);
            return next;
        }, { replace: true });
    }, [setQueryParams]);
    const clientGenreOptions = cinemeta !== null && cinemeta.genres.length > 0 ? cinemeta.genres : DEFAULT_GENRES;
    // chips shown above the posters: Action, Comedy, Horror...
    const genreBar = React.useMemo(() => {
        if (discover.selected === null) {
            return null;
        }

        const chipExtra = serverGenreExtra ?? (imdbGenreActive !== null ? catalogGenreExtra : null);
        if (chipExtra !== null) {
            const allOption = chipExtra.options.find(({ value }) => value === null) ?? null;
            const values = chipExtra.options.filter(({ value }) => typeof value === 'string');
            const chips = values.map(({ value, selected, deepLinks }) => ({ key: value, label: t(value, { defaultValue: value }), active: imdbGenreActive === null && selected, href: deepLinks.discover }));
            // leaving an IMDb genre list: drop it from the address
            const query = imdbGenreActive !== null ?
                (() => {
                    const params = new URLSearchParams(preservedQuery);
                    params.delete(LIST_PARAM);
                    return params.toString();
                })()
                :
                preservedQuery;
            return {
                chips: [
                    ...(allOption !== null ? [{ key: '__all', label: t('ALL', { defaultValue: 'All' }), active: imdbGenreActive === null && allOption.selected, href: allOption.deepLinks.discover }] : []),
                    ...chips,
                    ...extraImdbChips(values.map(({ value }) => value)),
                ],
                onSelect: (chip) => {
                    if (chip.extraGenre) return browseExtraGenre(chip.key);
                    navigate(`${toPath(chip.href)}${query ? `${chip.href.includes('?') ? '&' : '?'}${query}` : ''}`);
                },
            };
        }

        return {
            chips: [
                { key: '__all', label: t('ALL', { defaultValue: 'All' }), active: typeof clientGenre !== 'string' && imdbGenreActive === null },
                ...clientGenreOptions.map((genre) => ({ key: genre, label: t(genre, { defaultValue: genre }), active: clientGenre === genre && imdbGenreActive === null })),
                ...extraImdbChips(clientGenreOptions),
            ],
            onSelect: (chip) => {
                if (imdbGenreActive !== null) setListParam('');
                setClientGenre(chip.key === '__all' ? null : chip.key);
            },
        };
    }, [discover.selected, serverGenreExtra, catalogGenreExtra, imdbGenreActive, browseExtraGenre, clientGenre, clientGenreOptions, preservedQuery, navigate, setClientGenre, setListParam, t]);
    const genreInput = React.useMemo(() => {
        if (serverGenreExtra !== null || discover.selected === null) {
            return null;
        }

        return {
            id: 'year:genre',
            label: t('GENRE', { defaultValue: 'Genre' }),
            active: typeof clientGenre === 'string',
            options: [
                { value: '', label: t('ANY', { defaultValue: 'Any' }), default: true },
                ...clientGenreOptions.map((genre) => ({ value: genre, label: t(genre, { defaultValue: genre }), default: false }))
            ],
            value: clientGenre ?? '',
            title: typeof clientGenre === 'string' ? t(clientGenre, { defaultValue: clientGenre }) : () => t('GENRE', { defaultValue: 'Genre' }),
            onSelect: setClientGenre
        };
    }, [serverGenreExtra, discover.selected, clientGenre, clientGenreOptions, setClientGenre, t]);
    const [coreSelectInputs, hasNextPage] = useSelectableInputs(discover, preservedQuery);
    const setDzList = React.useCallback((value) => {
        setQueryParams((params) => {
            const next = new URLSearchParams(params);
            if (value) next.set(LIST_PARAM, value); else next.delete(LIST_PARAM);
            return next;
        }, { replace: true });
    }, [setQueryParams]);
    // your title sources (Settings > Title sources) add their lists here
    const titleSources = useSources();
    // "My sources" in the type menu (next to Movie, Series, ...): everything from all your sources
    const mySourcesOn = dzList === MY_SOURCES_LIST;
    const selectInputs = React.useMemo(() => {
        if (titleSources.length === 0 && !mySourcesOn) return coreSelectInputs;
        return coreSelectInputs.map((input, index) => {
            if (index !== 0) return input;
            return {
                ...input,
                options: [...input.options, { value: MY_SOURCES_OPTION, label: 'My sources' }],
                value: mySourcesOn ? MY_SOURCES_OPTION : input.value,
                title: mySourcesOn ? 'My sources' : input.title,
                onSelect: (value) => {
                    if (value === MY_SOURCES_OPTION) {
                        // start clean: no genre / year filter left over from another page
                        return setQueryParams((params) => {
                            const next = new URLSearchParams(params);
                            [YEAR_FROM_PARAM, YEAR_TO_PARAM, YEAR_GENRE_PARAM, 'genre'].forEach((name) => next.delete(name));
                            next.set(LIST_PARAM, MY_SOURCES_LIST);
                            return next;
                        }, { replace: true });
                    }
                    if (mySourcesOn) setDzList('');
                    input.onSelect(value);
                },
            };
        });
    }, [coreSelectInputs, titleSources.length, mySourcesOn, setDzList, setQueryParams]);
    const listOptions = React.useMemo(() => [...LIST_OPTIONS, ...sourceListOptions(titleSources, type)], [titleSources, type]);
    const listInput = React.useMemo(() => {
        const current = listOptions.find(({ value }) => value === dzList) ?? listOptions[0];
        const listActive = dzList !== '' && !IMDB_GENRE_LIST.test(dzList);
        return {
            id: 'year:list',
            label: 'List',
            active: listActive,
            options: listOptions.map(({ value, label }) => ({ value, label, default: value === '' })),
            value: listActive ? dzList : '',
            title: listActive ? current.label : () => 'List',
            onSelect: setDzList,
        };
    }, [dzList, setDzList, listOptions]);
    // core-provided filters + our client-side year range
    const filterInputs = React.useMemo(() => {
        return [...selectInputs, listInput, yearFilter.fromInput, yearFilter.toInput, ...(genreInput !== null ? [genreInput] : [])];
    }, [selectInputs, listInput, yearFilter.fromInput, yearFilter.toInput, genreInput]);
    const [filtersOpen, openFilters, closeFilters] = useBinaryState(false);
    const selectedTypeOption = selectInputs[0].options.find(({ value }) => value === selectInputs[0].value);
    const selectedCatalogOption = selectInputs[1].options.find(({ value }) => value === selectInputs[1].value);
    const activeFilterCount = filterInputs.filter(({ id, active }) => active && id !== 'year:to').length;
    const [addonModalOpen, openAddonModal, closeAddonModal] = useBinaryState(false);
    const [mobilePreviewOpen, openMobilePreview, closeMobilePreview] = useBinaryState(false);
    const [selectedMetaItemIndex, setSelectedMetaItemIndex] = React.useState(0);
    const isMobile = useMediaQuery(`(max-width: ${screenSizes.xsmall})`);
    const [previewShown, setPreviewShown] = React.useState(readPreviewShown);
    const togglePreview = React.useCallback(() => {
        setPreviewShown((shown) => {
            try {
                localStorage.setItem(PREVIEW_STORAGE_KEY, shown ? 'hidden' : 'shown');
            } catch (_) {
                // ignore
            }
            return !shown;
        });
    }, []);

    const compactEpgDate = useMediaQuery(`(max-width: ${screenSizes.xsmall}) and (max-height: ${screenSizes['phone-landscape-size']}) and (orientation: landscape)`);

    const selectedMetaItem = React.useMemo(() => {
        return discover.catalog?.content.type === 'Ready' &&
            discover.catalog.content.content[selectedMetaItemIndex] || null;
    }, [discover.catalog, selectedMetaItemIndex]);

    const visibleMetaItems = React.useMemo(() => {
        if (discover.catalog?.content.type !== 'Ready') {
            return [];
        }

        return discover.catalog.content.content
            .map((metaItem, index) => ({ metaItem, index }))
            .filter(({ metaItem }) => yearFilter.matches(metaItem))
            .filter(({ metaItem }) => typeof clientGenre !== 'string' || itemHasGenre(metaItem, clientGenre));
    }, [discover.catalog, yearFilter.matches, clientGenre]);
    // Cinemeta + a year filter: load whole years straight from Cinemeta, in parallel
    const isEpgCatalog = discover.selectable.catalogs.find(({ selected }) => selected)?.isEpgGuide === true;
    const platform = usePlatform();
    // direct video files play here; anything else opens in your browser
    const [sourceVideo, setSourceVideo] = React.useState(null);
    const [sourceVideoError, setSourceVideoError] = React.useState(false);
    React.useEffect(() => setSourceVideoError(false), [sourceVideo]);
    const openSourceLink = React.useCallback((link) => {
        if (typeof link !== 'string') return;
        if (DIRECT_VIDEO.test(link)) setSourceVideo(link);
        else platform.openExternal(link);
    }, [platform]);
    const fastGenre = serverGenreExtra !== null ?
        (cinemeta !== null && cinemeta.onYearCatalog ? null : queryParams.get('genre'))
        :
        (typeof clientGenre === 'string' ? clientGenre : null);
    const selectedType = discover.selected !== null ? discover.selected.request.path.type : 'movie';
    const fast = useFastCatalog({
        enabled: !isEpgCatalog && (dzList !== '' || (cinemeta !== null && yearFilter.active && (cinemeta.type === 'movie' || cinemeta.type === 'series'))),
        list: dzList || 'any',
        type: selectedType === 'series' ? 'series' : 'movie',
        from: yearFilter.range.from,
        to: yearFilter.range.to,
        genre: fastGenre,
    });
    const fastContainerRef = React.useRef(null);
    const onFastScroll = React.useCallback((event) => {
        const container = event.currentTarget;
        if (container.scrollHeight - container.scrollTop - container.clientHeight < container.clientHeight * 2) {
            fast.loadMore();
        }
    }, [fast.loadMore]);
    // keep going until the screen is full
    React.useEffect(() => {
        const container = fastContainerRef.current;
        if (fast.active && !fast.loading && fast.hasMore && container && container.scrollHeight <= container.clientHeight * 1.5) {
            fast.loadMore();
        }
    }, [fast.active, fast.loading, fast.hasMore, fast.items.length]);
    const clientFiltering = !fast.active && ((yearFilter.active && !yearFilter.locked) || typeof clientGenre === 'string');
    const loadedCount = discover.catalog?.content.type === 'Ready' ? discover.catalog.content.content.length : 0;
    // only one next-page request at a time: wait until the previous page has arrived
    const pendingPageRef = React.useRef(null);
    const requestNextPage = React.useCallback(() => {
        if (pendingPageRef.current === loadedCount) {
            return;
        }

        pendingPageRef.current = loadedCount;
        loadNextPage();
    }, [loadedCount, loadNextPage]);
    // true when the list is short enough that the next page should be fetched right away
    const needsMoreItems = React.useCallback(() => {
        const container = metasContainerRef.current;
        if (!container) {
            return false;
        }

        const ahead = clientFiltering ? container.clientHeight * FILTER_PREFETCH_SCREENS : SCROLL_TO_BOTTOM_THRESHOLD;
        return container.scrollHeight - container.scrollTop - container.clientHeight <= ahead;
    }, [clientFiltering]);

    const metasContainerRef = React.useRef();
    const previousCatalogSizeRef = React.useRef(0);

    const [epgSelection, setEpgSelection] = React.useState(null);
    const isEpgLayout = discover.selectable.catalogs.find(({ selected }) => selected)?.isEpgGuide === true;
    const guide = useLiveTvGuide(discover, epgDate, isEpgLayout);
    const selectedEpg = React.useMemo(() => {
        if (!isEpgLayout) {
            return null;
        }

        const selectedProgram = epgSelection && guide.programs[epgSelection.channelId]?.find(({ startTime }) => startTime.getTime() === epgSelection.start);
        const channel = guide.channels.find(({ id }) => selectedProgram ? id === epgSelection.channelId : guide.programs[id]?.length > 0);
        if (!channel) {
            return null;
        }

        const programs = guide.programs[channel.id];
        return {
            program: selectedProgram ?? programs.find(({ endTime }) => endTime.getTime() > guide.now) ?? programs[0],
            channelHref: getMetaDetailsHref(channel.deepLinks),
        };
    }, [isEpgLayout, epgSelection, guide.channels, guide.programs, guide.now]);
    const onEpgDayChange = React.useCallback((day) => {
        const date = epgDateKey(day);
        setEpgSelection(null);
        setQueryParams((params) => {
            const nextParams = new URLSearchParams(params);
            nextParams.set('epg_date', date);
            return nextParams;
        }, { replace: true });
    }, [setQueryParams]);
    const onEpgProgramFocus = React.useCallback((program, channel) => {
        setEpgSelection({ channelId: channel.id, start: program.startTime.getTime() });
    }, []);

    React.useEffect(() => {
        if (!isEpgLayout && discover.catalog?.content.type === 'Loading' && metasContainerRef.current) {
            metasContainerRef.current.scrollTop = 0;
            previousCatalogSizeRef.current = 0;
            pendingPageRef.current = null;
        }
    }, [discover.catalog, isEpgLayout]);
    React.useEffect(() => {
        if (!isEpgLayout && discover.catalog?.content.type === 'Ready') {
            const catalogSize = discover.catalog.content.content.length;
            const hasNewItems = catalogSize > previousCatalogSizeRef.current;
            previousCatalogSizeRef.current = catalogSize;
            if (!hasNextPage || !hasNewItems || !metasContainerRef.current) {
                return;
            }

            if (needsMoreItems()) {
                requestNextPage();
            }
        }
    }, [discover.catalog, isEpgLayout, hasNextPage, requestNextPage, needsMoreItems]);
    // when the year range changes the list may shrink - fetch more to fill the screen
    React.useEffect(() => {
        if (isEpgLayout || discover.catalog?.content.type !== 'Ready' || !hasNextPage || !metasContainerRef.current) {
            return;
        }

        if (needsMoreItems()) {
            requestNextPage();
        }
    }, [yearFilter.range, clientGenre]);
    // keep the selected item inside the filtered list
    React.useEffect(() => {
        if (visibleMetaItems.length > 0 && !visibleMetaItems.some(({ index }) => index === selectedMetaItemIndex)) {
            setSelectedMetaItemIndex(visibleMetaItems[0].index);
        }
    }, [visibleMetaItems, selectedMetaItemIndex]);
    const addToLibrary = React.useCallback(() => {
        if (selectedMetaItem === null) {
            return;
        }

        core.transport.dispatch({
            action: 'Ctx',
            args: {
                action: 'AddToLibrary',
                args: selectedMetaItem
            }
        });
    }, [selectedMetaItem]);
    const removeFromLibrary = React.useCallback(() => {
        if (selectedMetaItem === null) {
            return;
        }

        core.transport.dispatch({
            action: 'Ctx',
            args: {
                action: 'RemoveFromLibrary',
                args: selectedMetaItem.id
            }
        });
    }, [selectedMetaItem]);
    const toggleWatched = React.useCallback(() => {
        if (selectedMetaItem === null) {
            return;
        }

        core.transport.dispatch({
            action: 'Ctx',
            args: {
                action: 'MetaItemMarkAsWatched',
                args: {
                    meta_item: selectedMetaItem,
                    is_watched: !selectedMetaItem.watched,
                }
            }
        });
    }, [selectedMetaItem]);
    const metaItemsOnFocusCapture = React.useCallback((event) => {
        if (event.target.dataset.index !== undefined && event.target.dataset.index !== null && !isNaN(event.target.dataset.index)) {
            setSelectedMetaItemIndex(parseInt(event.target.dataset.index, 10));
        }
    }, []);
    const metaItemOnClick = React.useCallback((event) => {
        const index = Number(event.currentTarget.dataset.index);
        const hasIndex = Number.isInteger(index);

        if (isMobile && hasIndex) {
            event.preventDefault();
            setSelectedMetaItemIndex(index);
            openMobilePreview();
            return;
        }

        if (!hasIndex) {
            return;
        }

        if (!previewShown) {
            // no preview panel: open the movie or show right away
            return;
        }

        if (event.currentTarget.dataset.index !== selectedMetaItemIndex.toString()) {
            event.preventDefault();
            event.currentTarget.focus();
        }
    }, [isMobile, selectedMetaItemIndex, openMobilePreview, previewShown]);
    const onEpgProgramClick = React.useCallback((program, channel) => {
        if (!isMobile && program === selectedEpg?.program) {
            if (selectedEpg.channelHref !== null) {
                navigateWithOrigin(selectedEpg.channelHref);
            }
            return;
        }

        onEpgProgramFocus(program, channel);
        if (isMobile) {
            openMobilePreview();
        }
    }, [isMobile, selectedEpg, onEpgProgramFocus, openMobilePreview, navigateWithOrigin]);
    const onScrollToBottom = React.useCallback(() => {
        if (hasNextPage) {
            loadNextPage();
        }
    }, [hasNextPage, loadNextPage]);
    const onScrollToBottomDefault = useOnScrollToBottom(onScrollToBottom, SCROLL_TO_BOTTOM_THRESHOLD);
    const onScroll = React.useCallback((event) => {
        if (clientFiltering) {
            if (hasNextPage && needsMoreItems()) {
                requestNextPage();
            }
            return;
        }

        onScrollToBottomDefault(event);
    }, [clientFiltering, hasNextPage, needsMoreItems, requestNextPage, onScrollToBottomDefault]);
    React.useEffect(() => {
        if (!isMobile) closeFilters();
        closeAddonModal();
        closeMobilePreview();
        setSelectedMetaItemIndex(0);
        setEpgSelection(null);
    }, [discover.selected, isMobile, closeFilters, closeAddonModal, closeMobilePreview]);
    const renderEmptyState = () => (
        <DelayedRenderer delay={500}>
            <div className={styles['message-container']}>
                <Image className={styles['image']} src={require('/assets/images/empty.png')} alt={' '} />
                <div className={styles['message-label']}>{t('NO_CATALOG_SELECTED')}</div>
            </div>
        </DelayedRenderer>
    );

    const renderErrorState = (msg) => (
        <div className={styles['message-container']}>
            <Image className={styles['image']} src={require('/assets/images/empty.png')} alt={' '} />
            <div className={styles['message-label']}>{msg}</div>
        </div>
    );

    const renderCatalogContent = () => {
        // in EPG mode the discover catalog is intentionally not loaded -
        // the guide feeds from the LiveTvGuide model instead
        if (isEpgLayout) {
            return (
                <Guide
                    {...guide}
                    selectedProgram={isMobile ? null : selectedEpg?.program ?? null}
                    onProgramClick={onEpgProgramClick}
                    onProgramFocus={onEpgProgramFocus}
                />
            );
        }

        if (fast.active) {
            return (
                <div ref={fastContainerRef} className={classnames(styles['meta-items-container'], 'animation-fade-in')} onScroll={onFastScroll}>
                    {fast.items.map((meta) => (
                        meta.link ?
                            // a video/item from your sources without an IMDb id: opens its own link
                            <MetaItem
                                key={meta.id}
                                type={meta.type}
                                name={meta.name}
                                poster={meta.poster}
                                posterShape={'poster'}
                                onClick={(event) => {
                                    event.preventDefault();
                                    openSourceLink(meta.link);
                                }}
                            />
                            :
                            <MetaItem
                                key={meta.id}
                                type={meta.type}
                                name={meta.name}
                                poster={meta.poster}
                                posterShape={'poster'}
                                href={`#/metadetails/${encodeURIComponent(meta.type)}/${encodeURIComponent(meta.id)}`}
                            />
                    ))}
                    {
                        fast.loading && fast.items.length === 0 ?
                            Array(30).fill(null).map((_, index) => (
                                <div key={`placeholder-${index}`} className={styles['meta-item-placeholder']}>
                                    <div className={styles['poster-container']} />
                                    <div className={styles['title-bar-container']}>
                                        <div className={styles['title-label']} />
                                    </div>
                                </div>
                            ))
                            :
                            null
                    }
                    <div className={styles['year-filter-footer']}>
                        <div className={styles['year-filter-status']}>
                            {
                                fast.error ?
                                    fast.error
                                    :
                                fast.loading ?
                                    (fast.items.length > 0 ? `${fast.items.length} titles · loading more…` : 'Loading…')
                                    :
                                    fast.items.length === 0 ?
                                        (yearFilter.active || fastGenre ? 'Nothing on this list matches your year/genre filter — clear them to see the whole list.' : 'Nothing found for these filters.')
                                        :
                                        `${fast.items.length} titles${fast.hasMore ? '' : ' · that\'s everything'}${fast.source ? ` · from ${fast.source}` : ''}`
                            }
                        </div>
                        <div className={styles['year-filter-actions']}>
                            {
                                yearFilter.active ?
                                    <Button className={styles['year-filter-button']} title={'Clear year filter'} onClick={yearFilter.clear}>
                                        Clear year filter
                                    </Button>
                                    :
                                    null
                            }
                            {
                                dzList ?
                                    <Button className={styles['year-filter-button']} title={'Back to the normal catalog'} onClick={() => setDzList('')}>
                                        Back to catalog
                                    </Button>
                                    :
                                    null
                            }
                        </div>
                    </div>
                </div>
            );
        }

        if (discover.catalog === null) return renderEmptyState();
        if (discover.catalog.content.type === 'Err') return renderErrorState(discover.catalog.content.content);

        if (discover.catalog.content.type === 'Loading') {
            return (
                <div ref={metasContainerRef} className={classnames(styles['meta-items-container'], 'animation-fade-in')}>
                    {Array(CONSTANTS.CATALOG_PAGE_SIZE).fill(null).map((_, index) => (
                        <div key={index} className={styles['meta-item-placeholder']}>
                            <div className={styles['poster-container']} />
                            <div className={styles['title-bar-container']}>
                                <div className={styles['title-label']} />
                            </div>
                        </div>
                    ))}
                </div>
            );
        }

        return (
            <div ref={metasContainerRef} className={classnames(styles['meta-items-container'], 'animation-fade-in')} onScroll={onScroll} onFocusCapture={metaItemsOnFocusCapture}>
                {visibleMetaItems.map(({ metaItem, index }) => (
                    <MetaItem
                        key={index}
                        className={classnames({ 'selected': previewShown && selectedMetaItemIndex === index })}
                        type={metaItem.type}
                        name={metaItem.name}
                        poster={metaItem.poster}
                        posterShape={metaItem.posterShape}
                        playname={previewShown && selectedMetaItemIndex === index}
                        deepLinks={metaItem.deepLinks}
                        watched={metaItem.watched}
                        data-index={index}
                        onClick={metaItemOnClick}
                    />
                ))}
                {
                    clientFiltering ?
                        <div className={styles['year-filter-footer']}>
                            <div className={styles['year-filter-status']}>
                                {
                                    visibleMetaItems.length === 0 ?
                                        hasNextPage ?
                                            t('YEAR_FILTER_SEARCHING', { defaultValue: 'Looking for titles from those years…' })
                                            :
                                            t('YEAR_FILTER_EMPTY', { defaultValue: 'No titles from those years in this catalog so far.' })
                                        :
                                        hasNextPage ?
                                            t('YEAR_FILTER_STATUS_LOADING', { defaultValue: 'Found {{shown}} so far, loading more…', shown: visibleMetaItems.length })
                                            :
                                            t('YEAR_FILTER_STATUS_DONE', { defaultValue: 'Found {{shown}} titles', shown: visibleMetaItems.length })
                                }
                            </div>
                            <div className={styles['year-filter-actions']}>
                                <Button className={styles['year-filter-button']} title={t('CLEAR_YEAR_FILTER', { defaultValue: 'Clear year filter' })} onClick={yearFilter.clear}>
                                    {t('CLEAR_YEAR_FILTER', { defaultValue: 'Clear year filter' })}
                                </Button>
                            </div>
                        </div>
                        :
                        null
                }
            </div>
        );
    };

    const showHref = selectedMetaItem?.deepLinks.player ?? selectedMetaItem?.deepLinks.metaDetailsStreams ?? selectedMetaItem?.deepLinks.metaDetailsVideos ?? null;
    const metaPreviewProps = selectedMetaItem && {
        name: selectedMetaItem.name,
        logo: selectedMetaItem.logo,
        runtime: selectedMetaItem.runtime,
        releaseInfo: selectedMetaItem.releaseInfo,
        released: selectedMetaItem.released,
        description: selectedMetaItem.description,
        trailerHref: selectedMetaItem.trailerStreams[0]?.deepLinks.player ?? null,
        inLibrary: selectedMetaItem.inLibrary,
        onToggleLibrary: selectedMetaItem.inLibrary ? removeFromLibrary : addToLibrary,
        watched: selectedMetaItem.watched,
        onToggleWatched: toggleWatched,
        favoriteItem: selectedMetaItem,
    };

    const renderMetaPreview = () => {
        if (isMobile) {
            return null;
        }

        if (isEpgLayout) {
            if (selectedEpg !== null) {
                return (
                    <ProgramPreview
                        className={styles['preview']}
                        program={selectedEpg.program}
                        now={guide.now}
                        channelHref={selectedEpg.channelHref}
                    />
                );
            } else if (guide.loading) {
                return <div className={styles['preview']} />;
            }

            return null;
        }

        if (!previewShown || fast.active) {
            return null;
        }

        if (selectedMetaItem !== null) {
            return (
                <MetaPreview
                    {...metaPreviewProps}
                    className={styles['preview']}
                    background={selectedMetaItem.poster}
                    links={selectedMetaItem.links}
                    show={showHref !== null ? { href: showHref } : null}
                />
            );
        } else if (discover.catalog?.content.type === 'Loading') {
            return <div className={styles['preview']} />;
        }

        return null;
    };

    React.useEffect(() => {
        if (!routeActive) {
            closeFilters();
            closeMobilePreview();
        }
    }, [routeActive, closeFilters, closeMobilePreview]);
    const pendingHrefRef = React.useRef(null);
    const onMobileShowClick = React.useCallback((event) => {
        event.preventDefault();
        pendingHrefRef.current = selectedEpg !== null ? selectedEpg.channelHref : getMetaDetailsHref(selectedMetaItem && selectedMetaItem.deepLinks);
        closeMobilePreview();
    }, [selectedEpg, selectedMetaItem, closeMobilePreview]);
    const onMobilePreviewExited = React.useCallback(() => {
        const href = pendingHrefRef.current;
        pendingHrefRef.current = null;
        if (typeof href === 'string') {
            navigateWithOrigin(href);
        }
    }, [navigateWithOrigin]);
    const renderMobilePreview = () => {
        if (selectedEpg !== null) {
            return (
                <ProgramPreview
                    program={selectedEpg.program}
                    now={guide.now}
                    channelHref={selectedEpg.channelHref}
                    onShowClick={onMobileShowClick}
                />
            );
        }

        return (
            <MetaPreview
                {...metaPreviewProps}
                background={selectedMetaItem.background || selectedMetaItem.poster}
                links={selectedMetaItem.links?.filter((link) => link?.category !== 'Cast' && link?.category !== 'Directors')}
                show={showHref !== null ? { href: showHref, icon: 'chevron-forward', onClick: onMobileShowClick } : null}
            />
        );
    };
    return (
        <MainNavBars className={styles['discover-container']} route={'discover'}>
            <div className={styles['discover-content']}>
                <div className={styles['catalog-container']}>
                    <div className={classnames(styles['selectable-inputs-container'], { [styles['epg-inputs']]: isEpgLayout })}>
                        {isMobile ? <div className={styles['mobile-filters']}>
                            <div className={styles['catalog-summary']}>
                                <div className={styles['catalog-type']}>{selectedTypeOption?.label ?? t('SELECT_TYPE')}</div>
                                <div className={styles['catalog-name']} title={selectedCatalogOption?.label}>{selectedCatalogOption?.label ?? t('SELECT_CATALOG')}</div>
                            </div>
                            <Button
                                className={styles['mobile-filter-button']}
                                role={'button'}
                                aria-label={t('CATALOG_FILTERS')}
                                aria-haspopup={'dialog'}
                                aria-expanded={filtersOpen}
                                onClick={openFilters}
                            >
                                <Icon name={'filters'} />
                                <span>{t('FILTERS')}</span>
                                {activeFilterCount > 0 && <span className={styles['filter-count']}>{activeFilterCount}</span>}
                            </Button>
                        </div> : <div className={styles['selectable-inputs']}>
                            {selectInputs.map(({ title, options, value, onSelect }, index) => (
                                <MultiselectMenu
                                    key={index}
                                    className={styles['select-input']}
                                    title={title}
                                    options={options}
                                    value={value}
                                    onSelect={onSelect}
                                    portal={isEpgLayout}
                                />
                            ))}
                            {
                                !isEpgLayout ?
                                    <MultiselectMenu
                                        className={classnames(styles['year-input'], styles['list-input'], { [styles['active']]: listInput.active })}
                                        title={listInput.title}
                                        options={listInput.options}
                                        value={listInput.value}
                                        onSelect={listInput.onSelect}
                                    />
                                    :
                                    null
                            }
                            {
                                !isEpgLayout ?
                                    <MultiselectMenu
                                        className={classnames(styles['year-input'], { [styles['active']]: yearFilter.active })}
                                        title={yearFilter.yearInput.title}
                                        options={yearFilter.yearInput.options}
                                        value={yearFilter.yearInput.value}
                                        onSelect={yearFilter.yearInput.onSelect}
                                    />
                                    :
                                    null
                            }
                            <div className={styles['filter-container']}>
                                {
                                    !isEpgLayout ?
                                        <Button
                                            className={classnames(styles['filter-button'], styles['always-visible'], { [styles['preview-on']]: previewShown })}
                                            title={previewShown ? 'Hide details panel' : 'Show details panel'}
                                            onClick={togglePreview}
                                        >
                                            <Icon className={styles['filter-icon']} name={previewShown ? 'eye' : 'eye-off'} />
                                        </Button>
                                        :
                                        null
                                }
                                <Button className={classnames(styles['filter-button'], styles['always-visible'])} title={t('ALL_FILTERS')} onClick={openFilters}>
                                    <Icon className={styles['filter-icon']} name={'filters'} />
                                </Button>
                            </div>
                        </div>}
                        {
                            isEpgLayout && compactEpgDate ?
                                <DaySelector
                                    compact={true}
                                    selectedDate={guide.selectedDate}
                                    today={guide.today}
                                    onDayChange={onEpgDayChange}
                                />
                                :
                                null
                        }
                    </div>
                    {
                        !isEpgLayout && genreBar !== null && genreBar.chips.length > 0 ?
                            <div className={styles['genre-bar']} role={'tablist'} aria-label={t('GENRE', { defaultValue: 'Genre' })}>
                                {genreBar.chips.map((chip) => (
                                    <button
                                        key={chip.key}
                                        type={'button'}
                                        role={'tab'}
                                        aria-selected={chip.active}
                                        className={classnames(styles['genre-chip'], { [styles['active']]: chip.active })}
                                        onClick={() => genreBar.onSelect(chip)}
                                    >
                                        {chip.label}
                                    </button>
                                ))}
                            </div>
                            :
                            null
                    }
                    {
                        discover.catalog !== null && !discover.catalog.installed ?
                            <div className={styles['missing-addon-warning-container']}>
                                <div className={styles['warning-label']}>{t('ERR_ADDON_NOT_INSTALLED')}</div>
                                <Button className={styles['install-button']} title={t('INSTALL_ADDON')} onClick={openAddonModal}>
                                    <div className={styles['label']}>{t('ADDON_INSTALL')}</div>
                                </Button>
                            </div>
                            :
                            null
                    }
                    {
                        isEpgLayout && !compactEpgDate ?
                            <DaySelector
                                selectedDate={guide.selectedDate}
                                today={guide.today}
                                onDayChange={onEpgDayChange}
                            />
                            :
                            null
                    }
                    {renderCatalogContent()}
                </div>
                {renderMetaPreview()}
            </div>
            {
                selectedEpg !== null || selectedMetaItem !== null ?
                    <MetaPreviewSheet
                        show={isMobile && mobilePreviewOpen}
                        onCloseRequest={closeMobilePreview}
                        onExited={onMobilePreviewExited}
                        ariaLabel={selectedEpg?.program.title ?? selectedMetaItem.name}
                    >
                        {renderMobilePreview()}
                    </MetaPreviewSheet>
                    :
                    null
            }
            <FiltersSheet inputs={isEpgLayout ? selectInputs : filterInputs} show={isMobile && filtersOpen} onCloseRequest={closeFilters} />
            {
                sourceVideo !== null ?
                    // a video from your sources, played right here (Esc or click outside to close)
                    <div
                        style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0, 0, 0, 0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '1rem' }}
                        onClick={(event) => {
                            if (event.target === event.currentTarget) setSourceVideo(null);
                        }}
                        onKeyDown={(event) => {
                            if (event.key === 'Escape') setSourceVideo(null);
                        }}
                        tabIndex={-1}
                    >
                        <video
                            src={sourceVideo}
                            controls
                            autoPlay
                            style={{ maxWidth: '90vw', maxHeight: '80vh', borderRadius: '0.8rem', background: '#000' }}
                            onError={() => setSourceVideoError(true)}
                        />
                        {
                            sourceVideoError ?
                                <div style={{ color: '#fff', opacity: 0.85 }}>This video can't play inside the app - use "Open in browser".</div>
                                :
                                null
                        }
                        <div style={{ display: 'flex', gap: '1rem' }}>
                            <Button className={styles['year-filter-button']} title={'Open in browser'} onClick={() => platform.openExternal(sourceVideo)}>Open in browser</Button>
                            <Button className={styles['year-filter-button']} title={'Close'} onClick={() => setSourceVideo(null)}>Close</Button>
                        </div>
                    </div>
                    :
                    null
            }
            {
                filtersOpen && !isMobile ?
                    <ModalDialog title={t('CATALOG_FILTERS')} className={styles['selectable-inputs-modal']} onCloseRequest={closeFilters}>
                        {(isEpgLayout ? selectInputs : filterInputs).map(({ id, title, options, value, onSelect }) => (
                            <MultiselectMenu
                                key={id}
                                className={classnames(styles['select-input'], { [styles['year-range-input']]: id.startsWith('year:') })}
                                title={title}
                                options={options}
                                value={value}
                                onSelect={onSelect}
                            />
                        ))}
                    </ModalDialog>
                    :
                    null
            }
            {
                addonModalOpen && discover.selected !== null ?
                    <AddonDetailsModal transportUrl={discover.selected.request.base} onCloseRequest={closeAddonModal} />
                    :
                    null
            }
        </MainNavBars>
    );
};

const DiscoverFallback = () => (
    <MainNavBars className={styles['discover-container']} route={'discover'} />
);

module.exports = withCoreSuspender(Discover, DiscoverFallback);
