// Copyright (C) 2017-2023 Smart code 203358507

const React = require('react');
const { useNavigate } = require('react-router');
const { useTranslate } = require('stremio/common');
const { default: toPath } = require('stremio-router/toPath');

const CINEMETA_ID = 'com.linvo.cinemeta';

// keeps client-side params (e.g. the year filter) when switching type/catalog/genre
const withPreserved = (path, preservedQuery) => {
    if (typeof preservedQuery !== 'string' || preservedQuery.length === 0) {
        return path;
    }

    return `${path}${path.includes('?') ? '&' : '?'}${preservedQuery}`;
};

const mapSelectableInputs = (discover, t, navigate, preservedQuery) => {
    const selectedType = discover.selectable.types.find(({ selected }) => selected);
    const typeSelect = {
        id: 'type',
        label: t.string('TYPE'),
        options: discover.selectable.types
            .map(({ type, deepLinks }) => ({
                value: deepLinks.discover,
                label: t.stringWithPrefix(type, 'TYPE_')
            })),
        value: selectedType
            ? selectedType.deepLinks.discover
            : undefined,
        title: discover.selected !== null
            ? () => t.stringWithPrefix(discover.selected.request.path.type, 'TYPE_')
            : t.string('SELECT_TYPE'),
        onSelect: (value) => {
            navigate(withPreserved(toPath(value), preservedQuery));
        }
    };
    const selectedCatalog = discover.selectable.catalogs.find(({ selected }) => selected);
    const catalogSelect = {
        id: 'catalog',
        label: t.string('CATALOG'),
        // DZMZ: Cinemeta (Popular / New / Featured) first, then each add-on's
        // catalogs labelled with the add-on's name
        options: discover.selectable.catalogs
            .map(({ id, name, addon, deepLinks }, index) => ({ id, name, addon, deepLinks, index, cinemeta: addon.manifest.id === CINEMETA_ID }))
            .sort((a, b) => (a.cinemeta === b.cinemeta ? a.index - b.index : a.cinemeta ? -1 : 1))
            .map(({ id, name, addon, deepLinks, cinemeta }) => ({
                value: deepLinks.discover,
                label: cinemeta ?
                    t.catalogTitle({ addon, id, name })
                    :
                    `${t.catalogTitle({ addon, id, name })} · ${addon.manifest.name}`,
                description: addon.manifest.name,
                title: `${name} (${addon.manifest.name})`
            })),
        value: selectedCatalog ?
            selectedCatalog.deepLinks.discover
            : undefined,
        title: discover.selected !== null
            ? () => {
                const selectableCatalog = discover.selectable.catalogs
                    .find(({ id }) => id === discover.selected.request.path.id);
                return selectableCatalog ? t.catalogTitle(selectableCatalog, false) : discover.selected.request.path.id;
            }
            :
            t.string('SELECT_CATALOG'),
        onSelect: (value) => {
            navigate(withPreserved(toPath(value), preservedQuery));
        }
    };
    const extraSelects = discover.selectable.extra.map(({ name, isRequired, options }) => {
        const selectedExtra = options.find(({ selected }) => selected);
        return {
            id: `extra:${name}`,
            label: t.stringWithPrefix(name.toUpperCase(), '', name.charAt(0).toUpperCase() + name.slice(1)),
            active: typeof selectedExtra?.value === 'string',
            isRequired: isRequired,
            options: options.map(({ value, deepLinks }) => ({
                label: typeof value === 'string' ? t.string(value) : t.string('NONE'),
                default: value === null,
                value: JSON.stringify({
                    href: deepLinks.discover,
                    value
                })
            })),
            value: selectedExtra ? JSON.stringify({
                href: selectedExtra.deepLinks.discover,
                value: selectedExtra.value,
            }) : undefined,
            title: options.some(({ selected, value }) => selected && value === null) ?
                () => t.string(name.toUpperCase())
                : selectedExtra ? t.string(selectedExtra.value) : () => t.string(name.toUpperCase()),
            onSelect: (value) => {
                const { href } = JSON.parse(value);
                navigate(withPreserved(toPath(href), preservedQuery));
            }
        };
    });
    return [[typeSelect, catalogSelect, ...extraSelects], discover.selectable.nextPage];
};

const useSelectableInputs = (discover, preservedQuery = '') => {
    const t = useTranslate();
    const navigate = useNavigate();
    const selectableInputs = React.useMemo(() => {
        return mapSelectableInputs(discover, t, navigate, preservedQuery);
    }, [discover.selected, discover.selectable, preservedQuery]);
    return selectableInputs;
};

module.exports = useSelectableInputs;
