import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

// Client-side release-year filter for Discover.
// The range lives in the `year_from` / `year_to` query params, which are
// stripped from the catalog request (addons never see them).

export const YEAR_FROM_PARAM = 'year_from';
export const YEAR_TO_PARAM = 'year_to';

const MIN_YEAR = 1920;
const ANY = '';

type Range = { from: number | null, to: number | null };

type MetaLike = { releaseInfo?: string | null, released?: Date | string | null };

type SetQueryParams = (
    updater: (params: URLSearchParams) => URLSearchParams,
    options?: { replace?: boolean },
) => void;

const parseYear = (value: string | null): number | null => {
    if (value === null || !/^\d{4}$/.test(value)) return null;
    return Number(value);
};

// "2019" -> [2019, 2019], "2019–2022" -> [2019, 2022], "2019–" -> [2019, now]
export const getYearSpan = (item: MetaLike, currentYear: number): [number, number] | null => {
    if (typeof item.releaseInfo === 'string') {
        const years = item.releaseInfo.match(/\d{4}/g);
        if (years && years.length > 0) {
            const start = Number(years[0]);
            if (years.length > 1) return [start, Number(years[1])];
            const ongoing = /\d{4}\s*[-–—]\s*$/.test(item.releaseInfo.trim());
            return [start, ongoing ? currentYear : start];
        }
    }
    const released = item.released instanceof Date ? item.released : typeof item.released === 'string' ? new Date(item.released) : null;
    if (released !== null && !Number.isNaN(released.getTime())) {
        const year = released.getFullYear();
        return [year, year];
    }
    return null;
};

type Options = {
    // year already applied by the addon itself (e.g. Cinemeta's by-year catalog)
    lockedYear?: number | null,
    // return true when the change was handled (e.g. by navigating to another catalog)
    onRangeChange?: (from: number | null, to: number | null) => boolean,
};

const useYearFilter = (queryParams: URLSearchParams, setQueryParams: SetQueryParams, { lockedYear = null, onRangeChange }: Options = {}) => {
    const { t } = useTranslation();
    const currentYear = new Date().getFullYear();

    const range: Range = useMemo(() => {
        if (lockedYear !== null) return { from: lockedYear, to: lockedYear };
        let from = parseYear(queryParams.get(YEAR_FROM_PARAM));
        let to = parseYear(queryParams.get(YEAR_TO_PARAM));
        if (from !== null && to !== null && from > to) [from, to] = [to, from];
        return { from, to };
    }, [queryParams, lockedYear]);

    const active = range.from !== null || range.to !== null;

    const setRange = useCallback((from: number | null, to: number | null) => {
        if (from !== null && to !== null && from > to) [from, to] = [to, from];
        if (onRangeChange?.(from, to)) return;
        setQueryParams((params) => {
            const next = new URLSearchParams(params);
            if (from !== null) next.set(YEAR_FROM_PARAM, String(from)); else next.delete(YEAR_FROM_PARAM);
            if (to !== null) next.set(YEAR_TO_PARAM, String(to)); else next.delete(YEAR_TO_PARAM);
            return next;
        }, { replace: true });
    }, [setQueryParams, onRangeChange]);

    const years = useMemo(() => {
        const list: number[] = [];
        for (let year = currentYear + 1; year >= MIN_YEAR; year--) list.push(year);
        return list;
    }, [currentYear]);

    const anyLabel = t('ANY', { defaultValue: 'Any' });

    // Quick picker: Any / decades / single years
    const yearInput = useMemo(() => {
        const options = [
            { value: ANY, label: anyLabel, default: true },
        ];
        const firstDecade = Math.floor(currentYear / 10) * 10;
        for (let decade = firstDecade; decade >= 1950; decade -= 10) {
            options.push({ value: `${decade}:${decade + 9}`, label: `${decade}s`, default: false });
        }
        options.push({ value: `:1949`, label: 'Before 1950', default: false });
        years.forEach((year) => options.push({ value: `${year}:${year}`, label: String(year), default: false }));

        const value = active ? `${range.from ?? ''}:${range.to ?? ''}` : ANY;
        const known = options.some((option) => option.value === value);
        if (!known) {
            options.splice(1, 0, { value, label: describe(range), default: false });
        }

        return {
            id: 'year',
            label: t('YEAR', { defaultValue: 'Year' }),
            active,
            options,
            value,
            title: active ? describe(range) : () => t('YEAR', { defaultValue: 'Year' }),
            onSelect: (selected: string) => {
                if (selected === ANY) return setRange(null, null);
                const [from, to] = selected.split(':');
                setRange(parseYear(from), parseYear(to));
            },
        };
    }, [range, active, years, anyLabel, currentYear, setRange, t]);

    const makeBoundInput = (bound: 'from' | 'to') => ({
        id: `year:${bound}`,
        label: bound === 'from' ? t('YEAR_FROM', { defaultValue: 'Year from' }) : t('YEAR_TO', { defaultValue: 'Year to' }),
        active: range[bound] !== null,
        options: [
            { value: ANY, label: anyLabel, default: true },
            ...years.map((year) => ({ value: String(year), label: String(year), default: false })),
        ],
        value: range[bound] !== null ? String(range[bound]) : ANY,
        title: range[bound] !== null
            ? `${bound === 'from' ? 'From' : 'To'} ${range[bound]}`
            : () => (bound === 'from' ? t('YEAR_FROM', { defaultValue: 'Year from' }) : t('YEAR_TO', { defaultValue: 'Year to' })),
        onSelect: (selected: string) => {
            const year = parseYear(selected);
            if (bound === 'from') setRange(year, range.to); else setRange(range.from, year);
        },
    });

    const fromInput = useMemo(() => makeBoundInput('from'), [range, years, anyLabel, setRange, t]);
    const toInput = useMemo(() => makeBoundInput('to'), [range, years, anyLabel, setRange, t]);

    const matches = useCallback((item: MetaLike) => {
        if (!active || lockedYear !== null) return true;
        const span = getYearSpan(item, currentYear);
        if (span === null) return false;
        const from = range.from ?? -Infinity;
        const to = range.to ?? Infinity;
        // a series running 2015–2022 matches a 2018 filter
        return span[0] <= to && span[1] >= from;
    }, [active, range, currentYear, lockedYear]);

    return { range, active, locked: lockedYear !== null, yearInput, fromInput, toInput, matches, clear: () => setRange(null, null) };
};

function describe({ from, to }: Range): string {
    if (from !== null && to !== null) {
        if (from === to) return String(from);
        if (from % 10 === 0 && to === from + 9) return `${from}s`;
        return `${from}–${to}`;
    }
    if (from !== null) return `${from} and later`;
    if (to !== null) return `Up to ${to}`;
    return 'Any';
}

export default useYearFilter;
