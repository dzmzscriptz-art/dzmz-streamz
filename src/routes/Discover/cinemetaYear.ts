// Cinemeta (the default Movies/Series add-on) has a built-in by-year catalog
// (id "year", shown as "New") that takes the year as its required "genre" value.
// Using it lets the add-on return a whole year at once instead of the app
// paging through the Popular catalog and filtering on the client.

export const CINEMETA_ID = 'com.linvo.cinemeta';
export const YEAR_CATALOG_ID = 'year';
export const TOP_CATALOG_ID = 'top';
// genre picked by the user, applied on the client while on the by-year catalog
export const YEAR_GENRE_PARAM = 'year_genre';

type ManifestExtra = { name: string, options?: string[] };
type ManifestCatalog = { type: string, id: string, extra?: ManifestExtra[] };

type DiscoverLike = {
    selectable: { catalogs: { addon: { transportUrl: string, manifest: { id: string, catalogs?: ManifestCatalog[] } } }[] },
    selected: { request: { base: string, path: { type: string, id: string } } } | null,
};

const FALLBACK_MIN_YEAR: Record<string, number> = { movie: 1920, series: 1960 };

const extraOptions = (catalogs: ManifestCatalog[] | undefined, type: string, id: string, name: string): string[] | null => {
    const catalog = catalogs?.find((c) => c.type === type && c.id === id);
    const options = catalog?.extra?.find((e) => e.name === name)?.options;
    return Array.isArray(options) && options.length > 0 ? options : null;
};

export type CinemetaContext = {
    base: string,
    type: string,
    onYearCatalog: boolean,
    genres: string[],
    supportsYear: (year: number) => boolean,
};

export const getCinemetaContext = (discover: DiscoverLike): CinemetaContext | null => {
    const request = discover.selected?.request;
    if (!request) return null;

    const option = discover.selectable.catalogs.find(({ addon }) => addon.transportUrl === request.base);
    if (!option || option.addon.manifest.id !== CINEMETA_ID) return null;

    const { type, id } = request.path;
    const catalogs = option.addon.manifest.catalogs;
    const yearOptions = extraOptions(catalogs, type, YEAR_CATALOG_ID, 'genre');
    const hasYearCatalog = yearOptions !== null || (catalogs ?? []).some((c) => c.type === type && c.id === YEAR_CATALOG_ID);
    if (!hasYearCatalog) return null;

    const maxYear = new Date().getFullYear() + 1;
    const supportsYear = (year: number) => yearOptions !== null
        ? yearOptions.includes(String(year))
        : year >= (FALLBACK_MIN_YEAR[type] ?? 1960) && year <= maxYear;

    return {
        base: request.base,
        type,
        onYearCatalog: id === YEAR_CATALOG_ID,
        genres: extraOptions(catalogs, type, TOP_CATALOG_ID, 'genre') ?? [],
        supportsYear,
    };
};

export const discoverPath = (base: string, type: string, catalogId: string, params: [string, string][]) => {
    const query = new URLSearchParams(params).toString();
    return `/discover/${encodeURIComponent(base)}/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}${query ? `?${query}` : ''}`;
};

export const itemHasGenre = (item: { links?: { category: string, name: string }[] }, genre: string) => {
    const wanted = genre.toLocaleLowerCase();
    const genres = (item.links ?? []).filter(({ category }) => category === 'Genres');
    // items without genre info are kept rather than hidden
    return genres.length === 0 || genres.some(({ name }) => name.toLocaleLowerCase() === wanted);
};
