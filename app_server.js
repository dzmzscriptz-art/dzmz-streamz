#!/usr/bin/env node

// DZMZ STREAMZ local app server.
// Serves the production build (./build) at https://localhost:8080 using the
// trusted local certificate in ./launcher/certs (falls back to http if missing).
// Uses only Node's built-in modules, so no extra packages are needed.

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const PORT = Number(process.env.DZMZ_PORT) || 8080;
const BUILD_DIR = path.resolve(__dirname, 'build');
const CERT_FILE = path.resolve(__dirname, 'launcher', 'certs', 'localhost.pfx');
const CERT_PASSPHRASE = 'dzmz-streamz-local';

// Streaming-server bridge: Stremio's streaming server only answers web pages
// from Stremio's own web addresses, so DZMZ STREAMZ talks to it through this
// bridge, which forwards everything and adds the permission (CORS) headers.
const BRIDGE_PORT = Number(process.env.DZMZ_BRIDGE_PORT) || 11471;
const STREAMING_SERVER = new URL(process.env.DZMZ_STREAMING_SERVER || 'http://127.0.0.1:11470');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.wasm': 'application/wasm',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.txt': 'text/plain; charset=utf-8',
    '.vtt': 'text/vtt; charset=utf-8',
};

// Replaces the offline copy ("service worker") an older version left behind:
// it removes itself, clears the saved files and reloads the app, so the
// newest build always shows up right after an update.
const CLEANUP_SERVICE_WORKER = `
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
        await self.registration.unregister();
        const windows = await self.clients.matchAll({ type: 'window' });
        windows.forEach((client) => client.navigate(client.url));
    })());
});
`;

const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'cache-control': 'no-store', ...headers });
    res.end(body);
};

const resolveFile = (urlPath) => {
    let decoded;
    try {
        decoded = decodeURIComponent(urlPath.split('?')[0]);
    } catch {
        return null;
    }
    const target = path.resolve(BUILD_DIR, '.' + decoded);
    // never serve anything outside the build folder
    if (target !== BUILD_DIR && !target.startsWith(BUILD_DIR + path.sep)) {
        return null;
    }
    try {
        const stat = fs.statSync(target);
        if (stat.isDirectory()) {
            const index = path.join(target, 'index.html');
            return fs.existsSync(index) ? { file: index, stat: fs.statSync(index) } : null;
        }
        return { file: target, stat };
    } catch {
        return null;
    }
};

const handler = (req, res) => {
    if (req.method === 'POST' && (req.url || '').startsWith('/dzmz/shots/')) {
        return shotsPostHandler(req, res);
    }
    if ((req.url || '').startsWith('/dzmz/shown')) {
        let shown = false;
        try {
            shown = require('fs').existsSync(require('path').join(require('os').tmpdir(), 'dzmz-streamz-shown.txt'));
        } catch (_) {
            shown = false;
        }
        return send(res, 200, JSON.stringify({ shown }), { 'content-type': 'application/json', 'cache-control': 'no-store' });
    }
    if ((req.url || '').startsWith('/dzmz/ready') && req.method === 'POST') {
        // the page has drawn: the launcher can now show the window (no white flash)
        try {
            require('fs').writeFileSync(require('path').join(require('os').tmpdir(), 'dzmz-streamz-ready.txt'), String(Date.now()));
        } catch (_) {
            // ignore
        }
        return send(res, 204, '');
    }
    if ((req.url || '').startsWith('/dzmz/proxy?')) {
        return proxyHandler(req, res);
    }
    if ((req.url || '').startsWith('/dzmz/vault/')) {
        return vaultHandler(req, res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        return send(res, 405, 'Method not allowed');
    }

    if ((req.url || '').startsWith('/dzmz/shots/')) {
        return shotsHandler(req, res);
    }
    if ((req.url || '').startsWith('/dzmz/skip?')) {
        return skipHandler(req, res);
    }
    if ((req.url || '').startsWith('/dzmz/credits?')) {
        return creditsHandler(req, res);
    }
    if ((req.url || '').startsWith('/dzmz/releases?')) {
        return releasesHandler(req, res);
    }
    if ((req.url || '').startsWith('/dzmz/imdb-similar?')) {
        return similarHandler(req, res);
    }
    if ((req.url || '').split('?')[0] === '/dzmz/imdb-interests') {
        return loadInterests()
            .then((items) => send(res, 200, JSON.stringify(items), { 'content-type': 'application/json' }))
            .catch((error) => send(res, 502, JSON.stringify({ error: error.message }), { 'content-type': 'application/json' }));
    }
    if ((req.url || '').startsWith('/dzmz/imdb/')) {
        return imdbHandler(req, res);
    }

    if ((req.url || '').split('?')[0] === '/service-worker.js') {
        return send(res, 200, CLEANUP_SERVICE_WORKER, { 'content-type': 'text/javascript; charset=utf-8' });
    }

    const found = resolveFile(req.url || '/');
    if (found === null) {
        return send(res, 404, '<h1>404 - not found</h1>', { 'content-type': 'text/html; charset=utf-8' });
    }

    const { file, stat } = found;
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const headers = {
        'content-type': MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        // always revalidate so a rebuilt app shows up immediately
        'cache-control': 'no-cache',
        'etag': etag,
        'last-modified': stat.mtime.toUTCString(),
        'x-content-type-options': 'nosniff',
    };

    if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, headers);
        return res.end();
    }

    res.writeHead(200, { ...headers, 'content-length': stat.size });
    if (req.method === 'HEAD') {
        return res.end();
    }
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
};

// ---------------------------------------------------------------- IMDb charts
// The app can't read imdb.com directly (browsers block it), so this server
// fetches IMDb's chart pages, pulls out the list and hands it to the app as
// JSON. Results are kept for 6 hours.

const TITLE_FIELDS = 'id titleText { text } titleType { id } releaseYear { year } ratingsSummary { aggregateRating } primaryImage { url } titleGenres { genres { genre { text } } }';
const chartQuery = (chartType) => ({ query: `query { chartTitles(first: 250, chart: { chartType: ${chartType} }) { edges { node { ${TITLE_FIELDS} } } } }` });
const searchQuery = (constraints, sort) => ({
    paged: true,
    query: `query ($after: String) { advancedTitleSearch(first: 250, after: $after, constraints: ${constraints}, sort: ${sort}) { pageInfo { hasNextPage endCursor } edges { node { title { ${TITLE_FIELDS} } } } } }`,
});

const IMDB_CHARTS = {
    'top': { path: '/chart/top/', type: 'movie', graphql: chartQuery('TOP_RATED_MOVIES') },
    'toptv': { path: '/chart/toptv/', type: 'series', graphql: chartQuery('TOP_RATED_TV_SHOWS') },
    'moviemeter': { path: '/chart/moviemeter/', type: 'movie', graphql: chartQuery('MOST_POPULAR_MOVIES') },
    'tvmeter': { path: '/chart/tvmeter/', type: 'series', graphql: chartQuery('MOST_POPULAR_TV_SHOWS') },
    'boxoffice': { path: '/chart/boxoffice/', type: 'movie', graphql: { query: `query { boxOfficeWeekendChart(limit: 10) { entries { title { ${TITLE_FIELDS} } } } }` } },
    'top-english-movies': { path: '/chart/top-english-movies/', type: 'movie', graphql: chartQuery('TOP_RATED_ENGLISH_MOVIES') },
    'bottom': { path: '/chart/bottom/', type: 'movie', graphql: chartQuery('LOWEST_RATED_MOVIES') },
    'top1000': {
        type: 'movie',
        graphql: searchQuery('{ rankedTitleListConstraint: { allRankedTitleLists: [{ rankedTitleListType: TOP_RATED_MOVIES, rankRange: { max: 1000 } }] } }', '{ sortBy: USER_RATING, sortOrder: DESC }'),
        paths: [1, 251, 501, 751].map((start) => `/search/title/?groups=top_1000&sort=user_rating,desc&count=250&start=${start}`),
    },
    'mostvoted-movies': {
        type: 'movie',
        graphql: searchQuery('{ titleTypeConstraint: { anyTitleTypeIds: ["movie"] } }', '{ sortBy: USER_RATING_COUNT, sortOrder: DESC }'),
        paths: [1, 251, 501, 751].map((start) => `/search/title/?title_type=feature&sort=num_votes,desc&count=250&start=${start}`),
    },
    'mostvoted-series': {
        type: 'series',
        graphql: searchQuery('{ titleTypeConstraint: { anyTitleTypeIds: ["tvSeries", "tvMiniSeries"] } }', '{ sortBy: USER_RATING_COUNT, sortOrder: DESC }'),
        paths: [1, 251, 501, 751].map((start) => `/search/title/?title_type=tv_series,tv_miniseries&sort=num_votes,desc&count=250&start=${start}`),
    },
};
// IMDb's genres and sub-genres ("interests"), as lists made on request:
//   genre-movie-Action, genre-series-Sci-Fi, interest-movie-in0000001 ...
// most popular first, up to 1000 titles
const IMDB_GENRES = [
    'Action', 'Adult', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family',
    'Fantasy', 'Film-Noir', 'Game-Show', 'History', 'Horror', 'Music', 'Musical', 'Mystery', 'News', 'Reality-TV',
    'Romance', 'Sci-Fi', 'Short', 'Sport', 'Talk-Show', 'Thriller', 'War', 'Western',
];
const dynamicChart = (name) => {
    const graphqlTypes = (type) => (type === 'series' ? '["tvSeries", "tvMiniSeries"]' : '["movie"]');
    const webTypes = (type) => (type === 'series' ? 'tv_series,tv_miniseries' : 'feature');
    const popular = '{ sortBy: POPULARITY, sortOrder: ASC }';
    let match = name.match(/^genre-(movie|series)-([A-Za-z-]+)$/);
    if (match && IMDB_GENRES.includes(match[2])) {
        const [, type, genre] = match;
        const adult = genre === 'Adult';
        return {
            type,
            graphql: searchQuery(`{ genreConstraint: { allGenreIds: ["${genre}"] }, titleTypeConstraint: { anyTitleTypeIds: ${graphqlTypes(type)} }${adult ? ', explicitContentConstraint: { explicitContentFilter: INCLUDE_ADULT }' : ''} }`, popular),
            paths: [1, 251].map((start) => `/search/title/?genres=${genre.toLowerCase()}&title_type=${webTypes(type)}&sort=moviemeter,asc&count=250&start=${start}${adult ? '&adult=include' : ''}`),
            cinemeta: adult ? null : [type, 'top', 300, genre],
        };
    }
    match = name.match(/^interest-(movie|series)-(in\d{7})$/);
    if (match) {
        const [, type, interest] = match;
        return {
            type,
            graphql: searchQuery(`{ interestConstraint: { allInterestIds: ["${interest}"] }, titleTypeConstraint: { anyTitleTypeIds: ${graphqlTypes(type)} } }`, popular),
            paths: [1, 251].map((start) => `/search/title/?interests=${interest}&title_type=${webTypes(type)}&sort=moviemeter,asc&count=250&start=${start}`),
        };
    }
    return null;
};

// the list of IMDb sub-genres (Heist, Slasher Horror, Superhero, K-Drama, ...), from imdb.com/interest/all
const INTERESTS_CACHE_MS = 24 * 60 * 60 * 1000;
let interestsCache = null;
const loadInterests = async () => {
    if (interestsCache && Date.now() - interestsCache.at < INTERESTS_CACHE_MS) return interestsCache.items;
    const html = await fetchText('https://www.imdb.com/interest/all/');
    const found = new Map();
    const add = (id, name) => {
        if (typeof name !== 'string') return;
        const clean = name.replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ').trim();
        if (/^in\d{7}$/.test(id) && clean.length > 1 && clean.length < 60 && !found.has(id)) found.set(id, clean);
    };
    const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (next) {
        try {
            const walk = (node, depth) => {
                if (!node || typeof node !== 'object' || depth > 40) return;
                if (Array.isArray(node)) return node.forEach((child) => walk(child, depth + 1));
                if (typeof node.id === 'string' && /^in\d{7}$/.test(node.id)) {
                    const text = (node.primaryText && node.primaryText.text) || (node.name && (node.name.text || node.name)) || node.text || (node.titleText && node.titleText.text);
                    add(node.id, text);
                }
                Object.values(node).forEach((child) => walk(child, depth + 1));
            };
            walk(JSON.parse(next[1]), 0);
        } catch (_) {
            // fall back to the links below
        }
    }
    const links = /href="\/interest\/(in\d{7})\/?[^"]*"[^>]*>(?:\s*<[^>]+>)*\s*([^<]{2,60}?)\s*</g;
    let link;
    while ((link = links.exec(html)) !== null) add(link[1], link[2]);
    const mainGenres = new Set(IMDB_GENRES.map((genre) => genre.toLowerCase()));
    const items = [...found.entries()]
        .map(([id, name]) => ({ id, name }))
        .filter(({ name }) => !mainGenres.has(name.toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name));
    if (items.length === 0) throw new Error('no sub-genres found on IMDb');
    interestsCache = { at: Date.now(), items };
    return items;
};

// "More like this" for one title (IMDb's own suggestions), used after a movie ends
const similarCache = new Map();
const similarHandler = async (req, res) => {
    const json = (status, body) => send(res, status, JSON.stringify(body), { 'content-type': 'application/json' });
    const id = new URL(req.url, 'http://localhost').searchParams.get('id') || '';
    if (!/^tt\d{5,10}$/.test(id)) return json(400, { error: 'bad id' });
    const cached = similarCache.get(id);
    if (cached && Date.now() - cached.at < 24 * 60 * 60 * 1000) return json(200, cached.items);
    try {
        const result = await postGraphql({ query: `query { title(id: "${id}") { moreLikeThisTitles(first: 24) { edges { node { ${TITLE_FIELDS} } } } } }` });
        const items = [];
        collectTitles(result && result.data, (titleId, data) => {
            if (titleId !== id && !items.some((item) => item.id === titleId)) items.push({ id: titleId, ...data, type: data.type || 'movie' });
        });
        if (items.length === 0) return json(502, { error: 'IMDb had no suggestions' });
        similarCache.set(id, { at: Date.now(), items });
        return json(200, items);
    } catch (error) {
        return json(502, { error: error && error.message ? error.message : String(error) });
    }
};

// "In theaters" and "Coming soon" (top bar button), from IMDb
const releasesCache = new Map();
const RELEASE_FIELDS = `${TITLE_FIELDS} releaseDate { day month year }`;
const isoDay = (offsetDays) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
// finds every title with its release date, in order
const collectReleases = (root, type) => {
    const items = [];
    const seen = new Set();
    collectTitles(root, (id, data) => {
        if (seen.has(id)) return;
        seen.add(id);
        items.push({ id, ...data, type: data.type || type, released: null });
    });
    const dates = new Map();
    const walk = (node, depth) => {
        if (!node || typeof node !== 'object' || depth > 40) return;
        if (Array.isArray(node)) return node.forEach((child) => walk(child, depth + 1));
        if (typeof node.id === 'string' && /^tt\d+$/.test(node.id) && node.releaseDate && node.releaseDate.year) {
            const { year, month, day } = node.releaseDate;
            dates.set(node.id, [year, month ? String(month).padStart(2, '0') : null, month && day ? String(day).padStart(2, '0') : null].filter(Boolean).join('-'));
        }
        Object.values(node).forEach((child) => walk(child, depth + 1));
    };
    walk(root, 0);
    items.forEach((item) => {
        item.released = dates.get(item.id) || null;
    });
    return items;
};
const releaseSearch = (start, end, types, first) => `query { advancedTitleSearch(first: ${first}, constraints: { releaseDateConstraint: { releaseDateRange: { start: "${start}", end: "${end}" } }, titleTypeConstraint: { anyTitleTypeIds: ${JSON.stringify(types)} } }, sort: { sortBy: POPULARITY, sortOrder: ASC }) { edges { node { title { ${RELEASE_FIELDS} } } } } }`;
const loadReleases = async (kind) => {
    if (kind === 'theaters') {
        const [boxOffice, recent] = await Promise.allSettled([
            postGraphql({ query: `query { boxOfficeWeekendChart(limit: 10) { entries { title { ${RELEASE_FIELDS} } } } }` }),
            postGraphql({ query: releaseSearch(isoDay(-42), isoDay(0), ['movie'], 60) }),
        ]);
        const top = boxOffice.status === 'fulfilled' ? collectReleases(boxOffice.value && boxOffice.value.data, 'movie') : [];
        const ids = new Set(top.map((item) => item.id));
        const fresh = recent.status === 'fulfilled' ? collectReleases(recent.value && recent.value.data, 'movie').filter((item) => !ids.has(item.id) && item.poster) : [];
        if (top.length === 0 && fresh.length === 0) {
            const reason = [boxOffice, recent].map((result) => result.status === 'rejected' && result.reason && result.reason.message).filter(Boolean)[0];
            throw new Error(reason || 'IMDb had nothing');
        }
        return { boxOffice: top, recent: fresh };
    }
    let soon = [];
    try {
        const json = await postGraphql({ query: releaseSearch(isoDay(1), isoDay(365), ['movie', 'tvSeries', 'tvMiniSeries'], 120) });
        soon = collectReleases(json && json.data, 'movie');
    } catch (error) {
        // fall back to IMDb's release calendar page
        const html = await fetchText('https://www.imdb.com/calendar/?region=US');
        const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        if (!next) throw error;
        soon = collectReleases(JSON.parse(next[1]), 'movie');
    }
    const today = isoDay(0);
    // the most talked-about upcoming titles, then by date
    soon = soon.filter((item) => item.poster && (!item.released || (item.released.length === 10 ? item.released > today : item.released >= today.slice(0, item.released.length)))).slice(0, 80);
    soon.sort((a, b) => (a.released || '9999').localeCompare(b.released || '9999'));
    if (soon.length === 0) throw new Error('IMDb had nothing coming soon');
    return { soon };
};
const releasesHandler = async (req, res) => {
    const json = (status, body) => send(res, status, JSON.stringify(body), { 'content-type': 'application/json' });
    const kind = new URL(req.url, 'http://localhost').searchParams.get('kind') === 'soon' ? 'soon' : 'theaters';
    const cached = releasesCache.get(kind);
    if (cached && Date.now() - cached.at < 3 * 60 * 60 * 1000) return json(200, cached.data);
    try {
        const data = await loadReleases(kind);
        releasesCache.set(kind, { at: Date.now(), data });
        return json(200, data);
    } catch (error) {
        if (cached) return json(200, cached.data);
        return json(502, { error: error && error.message ? error.message : String(error) });
    }
};

const IMDB_CACHE_MS = 6 * 60 * 60 * 1000;
const imdbCache = new Map();

const fetchText = (url, redirects = 3) => new Promise((resolve, reject) => {
    const request = https.get(url, {
        headers: {
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'accept-language': 'en-US,en;q=0.9',
        },
        timeout: 20000,
    }, (response) => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location && redirects > 0) {
            response.resume();
            return resolve(fetchText(new URL(response.headers.location, url).toString(), redirects - 1));
        }
        if (response.statusCode !== 200) {
            response.resume();
            return reject(new Error(`IMDb answered ${response.statusCode}`));
        }
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
            body += chunk;
        });
        response.on('end', () => resolve(body));
    });
    request.on('timeout', () => request.destroy(new Error('IMDb took too long')));
    request.on('error', reject);
});

// IMDb's public GraphQL service (what IMDb's own site and apps use)
const postGraphql = (body) => new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const request = https.request('https://api.graphql.imdb.com/', {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'content-length': Buffer.byteLength(payload),
            'accept': 'application/json',
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'x-imdb-user-country': 'US',
            'x-imdb-user-language': 'en-US',
            'origin': 'https://www.imdb.com',
            'referer': 'https://www.imdb.com/',
        },
        timeout: 20000,
    }, (response) => {
        let text = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
            text += chunk;
        });
        response.on('end', () => {
            let json = null;
            try {
                json = JSON.parse(text);
            } catch (_) {
                return reject(new Error(`IMDb data service answered ${response.statusCode}`));
            }
            if (json && Array.isArray(json.errors) && json.errors.length > 0 && !json.data) {
                return reject(new Error(`IMDb data service: ${json.errors[0].message || 'error'}`));
            }
            resolve(json);
        });
    });
    request.on('timeout', () => request.destroy(new Error('IMDb took too long')));
    request.on('error', reject);
    request.end(payload);
});

const findPageInfo = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 10) return null;
    if (node.pageInfo && typeof node.pageInfo === 'object') return node.pageInfo;
    for (const child of Object.values(node)) {
        const found = findPageInfo(child, depth + 1);
        if (found) return found;
    }
    return null;
};

const loadFromGraphql = async (chart) => {
    const collector = createCollector(chart.type);
    let after = null;
    for (let page = 0; page < (chart.graphql.paged ? 4 : 1); page++) {
        const json = await postGraphql({ query: chart.graphql.query, variables: after ? { after } : {} });
        const before = collector.items().length;
        collectTitles(json && json.data, collector.upsert);
        const info = findPageInfo(json && json.data);
        if (!info || !info.hasNextPage || !info.endCursor || collector.items().length === before) break;
        after = info.endCursor;
    }
    return collector.items();
};

const asList = (value) => Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];

// finds every title object (id "tt…" + titleText) in IMDb data, in order
const collectTitles = (root, upsert) => {
    const walk = (node, depth) => {
        if (!node || typeof node !== 'object' || depth > 40) return;
        if (Array.isArray(node)) {
            node.forEach((child) => walk(child, depth + 1));
            return;
        }
        if (typeof node.id === 'string' && /^tt\d+$/.test(node.id) && node.titleText && typeof node.titleText.text === 'string') {
            const typeId = node.titleType && typeof node.titleType.id === 'string' ? node.titleType.id : '';
            upsert(node.id, {
                name: node.titleText.text,
                type: /tv(Series|MiniSeries)/i.test(typeId) ? 'series' : null,
                poster: node.primaryImage && typeof node.primaryImage.url === 'string' ? node.primaryImage.url : null,
                year: node.releaseYear && node.releaseYear.year ? String(node.releaseYear.year) : null,
                rating: node.ratingsSummary && node.ratingsSummary.aggregateRating ? String(node.ratingsSummary.aggregateRating) : null,
                genres: node.titleGenres && Array.isArray(node.titleGenres.genres) ?
                    node.titleGenres.genres.map((g) => g && g.genre && g.genre.text).filter((g) => typeof g === 'string')
                    :
                    [],
            });
        }
        Object.values(node).forEach((child) => walk(child, depth + 1));
    };
    walk(root, 0);
};

const createCollector = (defaultType) => {
    const byId = new Map();
    const order = [];
    const upsert = (id, data) => {
        if (!/^tt\d+$/.test(id)) return;
        if (!byId.has(id)) {
            byId.set(id, { id, type: defaultType, name: null, poster: null, year: null, rating: null, genres: [] });
            order.push(id);
        }
        const entry = byId.get(id);
        Object.entries(data).forEach(([key, value]) => {
            if (value === null || value === undefined || (Array.isArray(value) && value.length === 0)) return;
            if (entry[key] === null || (Array.isArray(entry[key]) && entry[key].length === 0)) entry[key] = value;
        });
    };
    return { upsert, items: () => order.map((id) => byId.get(id)) };
};

// pulls title entries out of the page's embedded data, in page order
const parseImdbChart = (html, defaultType) => {
    const byId = new Map();
    const order = [];
    const upsert = (id, data) => {
        if (!/^tt\d+$/.test(id)) return;
        if (!byId.has(id)) {
            byId.set(id, { id, type: defaultType, name: null, poster: null, year: null, rating: null, genres: [] });
            order.push(id);
        }
        const entry = byId.get(id);
        Object.entries(data).forEach(([key, value]) => {
            if (value === null || value === undefined || (Array.isArray(value) && value.length === 0)) return;
            if (entry[key] === null || (Array.isArray(entry[key]) && entry[key].length === 0)) entry[key] = value;
        });
    };

    // 1. structured data for search engines (ItemList)
    const ldBlocks = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g) || [];
    ldBlocks.forEach((block) => {
        try {
            const json = JSON.parse(block.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
            asList(json).forEach((doc) => {
                asList(doc && doc.itemListElement).forEach((element) => {
                    const item = element && (element.item || element);
                    const match = item && typeof item.url === 'string' && item.url.match(/title\/(tt\d+)/);
                    if (!match) return;
                    const genres = typeof item.genre === 'string' ? item.genre.split(',').map((g) => g.trim()) : asList(item.genre).filter((g) => typeof g === 'string');
                    upsert(match[1], {
                        name: typeof item.name === 'string' ? item.name : null,
                        poster: typeof item.image === 'string' ? item.image : null,
                        rating: item.aggregateRating && item.aggregateRating.ratingValue ? String(item.aggregateRating.ratingValue) : null,
                        genres,
                    });
                });
            });
        } catch (_) {
            // ignore broken blocks
        }
    });

    // 2. the page's own app data (has years and genres)
    const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (next) {
        try {
            collectTitles(JSON.parse(next[1]), upsert);
        } catch (_) {
            // ignore
        }
    }

    // 3. last resort: title links in page order
    if (order.length === 0) {
        const seen = new Set();
        (html.match(/\/title\/(tt\d+)/g) || []).forEach((link) => {
            const id = link.slice(7);
            if (!seen.has(id)) {
                seen.add(id);
                upsert(id, {});
            }
        });
    }

    return order.map((id) => byId.get(id));
};

// last resort: Cinemeta's own lists (IMDb data, ranked by IMDb rating or popularity)
const CINEMETA_FALLBACK = {
    'top': ['movie', 'imdbRating', 250],
    'toptv': ['series', 'imdbRating', 250],
    'top-english-movies': ['movie', 'imdbRating', 250],
    'top1000': ['movie', 'imdbRating', 1000],
    'moviemeter': ['movie', 'top', 100],
    'tvmeter': ['series', 'top', 100],
    'boxoffice': ['movie', 'top', 20],
    'mostvoted-movies': ['movie', 'top', 1000],
    'mostvoted-series': ['series', 'top', 1000],
};

const loadFromCinemeta = async (name, chart) => {
    const plan = CINEMETA_FALLBACK[name] || (chart && chart.cinemeta);
    if (!plan) return [];
    const [type, catalog, limit, genre] = plan;
    const items = [];
    const seen = new Set();
    while (items.length < limit) {
        const extras = [genre ? `genre=${encodeURIComponent(genre)}` : null, items.length > 0 ? `skip=${items.length}` : null].filter(Boolean);
        const extra = extras.length > 0 ? `/${extras.join('&')}` : '';
        const json = JSON.parse(await fetchText(`https://v3-cinemeta.strem.io/catalog/${type}/${catalog}${extra}.json`));
        const metas = json && Array.isArray(json.metas) ? json.metas : [];
        const fresh = metas.filter((meta) => meta && /^tt\d+$/.test(meta.id) && !seen.has(meta.id));
        if (fresh.length === 0) break;
        fresh.forEach((meta) => {
            seen.add(meta.id);
            items.push({
                id: meta.id,
                type,
                name: meta.name || null,
                poster: meta.poster || null,
                year: typeof meta.releaseInfo === 'string' ? (meta.releaseInfo.match(/\d{4}/) || [null])[0] : (meta.year ? String(meta.year) : null),
                rating: meta.imdbRating ? String(meta.imdbRating) : null,
                genres: Array.isArray(meta.genres) ? meta.genres : (Array.isArray(meta.genre) ? meta.genre : []),
            });
        });
    }
    return items.slice(0, limit);
};

// ---------- screenshots / GIF frames ----------
// The desktop player (mpv) saves frames into a temp folder; the app reads them back from here.
const SHOTS_DIR = require('path').join(require('os').tmpdir(), 'dzmz-streamz-shots');
const shotsHandler = (req, res) => {
    const fsMod = require('fs');
    const pathMod = require('path');
    const url = new URL(req.url, 'http://localhost');
    const json = (status, body) => send(res, status, JSON.stringify(body), { 'content-type': 'application/json', 'cache-control': 'no-store' });
    if (url.pathname === '/dzmz/shots/dir') {
        try {
            fsMod.mkdirSync(SHOTS_DIR, { recursive: true });
            // tidy frames older than an hour
            fsMod.readdirSync(SHOTS_DIR).forEach((name) => {
                const file = pathMod.join(SHOTS_DIR, name);
                try {
                    if (Date.now() - fsMod.statSync(file).mtimeMs > 3600 * 1000) fsMod.unlinkSync(file);
                } catch (_) {
                    // in use
                }
            });
        } catch (_) {
            return json(500, { error: 'no temp folder' });
        }
        return json(200, { dir: SHOTS_DIR, sep: pathMod.sep });
    }
    if (url.pathname === '/dzmz/shots/file') {
        const name = url.searchParams.get('name') || '';
        if (!/^[a-z0-9-]{1,64}\.(jpg|png)$/i.test(name)) return json(400, { error: 'bad name' });
        const file = pathMod.join(SHOTS_DIR, name);
        let data;
        try {
            data = fsMod.readFileSync(file);
        } catch (_) {
            return json(404, { error: 'not ready' });
        }
        // mpv may still be writing: wait until the file stops growing
        if (data.length < 1024) return json(404, { error: 'not ready' });
        if (url.searchParams.get('delete') === '1') {
            try {
                fsMod.unlinkSync(file);
            } catch (_) {
                // ignore
            }
        }
        return send(res, 200, data, { 'content-type': name.endsWith('.png') ? 'image/png' : 'image/jpeg', 'cache-control': 'no-store' });
    }
    return json(404, { error: 'unknown' });
};

// saving screenshots/GIFs into Pictures\DZMZ STREAMZ (the app window cannot do normal downloads)
const picturesDir = () => {
    const fsMod = require('fs');
    const pathMod = require('path');
    const home = require('os').homedir();
    const candidates = [pathMod.join(home, 'OneDrive', 'Pictures'), pathMod.join(home, 'Pictures'), home];
    const base = candidates.find((dir) => {
        try {
            return fsMod.statSync(dir).isDirectory();
        } catch (_) {
            return false;
        }
    }) || home;
    return pathMod.join(base, 'DZMZ STREAMZ');
};

const readBody = (req, limit) => new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
        size += chunk.length;
        if (size > limit) {
            reject(new Error('too big'));
            req.destroy();
            return;
        }
        chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
});

const shotsPostHandler = async (req, res) => {
    const fsMod = require('fs');
    const pathMod = require('path');
    const json = (status, body) => send(res, status, JSON.stringify(body), { 'content-type': 'application/json' });
    // only the app itself (a custom header means other websites cannot send this)
    if (req.headers['x-dzmz'] !== '1') return json(403, { error: 'forbidden' });
    const url = new URL(req.url, 'http://localhost');
    let body;
    try {
        body = JSON.parse(await readBody(req, 16 * 1024 * 1024));
    } catch (_) {
        return json(400, { error: 'bad request' });
    }
    if (url.pathname === '/dzmz/shots/save') {
        const match = typeof body.data === 'string' ? body.data.match(/^data:image\/(jpeg|png|gif);base64,([A-Za-z0-9+/=]+)$/) : null;
        if (!match) return json(400, { error: 'not an image' });
        const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
        const base = String(body.name || 'DZMZ STREAMZ').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^A-Za-z0-9 _.-]+/g, '').trim().slice(0, 80) || 'DZMZ STREAMZ';
        const dir = picturesDir();
        try {
            fsMod.mkdirSync(dir, { recursive: true });
            let file = pathMod.join(dir, `${base}.${extension}`);
            for (let n = 2; fsMod.existsSync(file) && n < 1000; n++) file = pathMod.join(dir, `${base} (${n}).${extension}`);
            fsMod.writeFileSync(file, Buffer.from(match[2], 'base64'));
            return json(200, { path: file, folder: dir });
        } catch (error) {
            return json(500, { error: String(error && error.message || error) });
        }
    }
    if (url.pathname === '/dzmz/shots/open') {
        const target = typeof body.path === 'string' ? body.path : '';
        const dir = picturesDir();
        // only ever open our own folder
        if (!target.startsWith(dir)) return json(400, { error: 'not ours' });
        try {
            require('child_process').spawn('explorer.exe', [`/select,${target}`], { detached: true, stdio: 'ignore' }).unref();
        } catch (_) {
            // not on Windows
        }
        return json(200, { ok: true });
    }
    return json(404, { error: 'unknown' });
};

// ---------- grabbing frames with ffmpeg (ships with Stremio 5) ----------
let ffmpegPath = null;
const findFfmpeg = () => {
    if (ffmpegPath) return ffmpegPath;
    const fsMod = require('fs');
    const pathMod = require('path');
    const local = process.env.LOCALAPPDATA || pathMod.join(require('os').homedir(), 'AppData', 'Local');
    const candidates = [
        process.env.FFMPEG_BIN,
        pathMod.join(local, 'Programs', 'Stremio', 'ffmpeg.exe'),
        pathMod.join(local, 'Programs', 'LNV', 'Stremio-5', 'ffmpeg.exe'),
        pathMod.join(process.env.ProgramFiles || 'C:\\Program Files', 'Stremio', 'ffmpeg.exe'),
    ].filter(Boolean);
    ffmpegPath = candidates.find((file) => {
        try {
            return fsMod.statSync(file).isFile();
        } catch (_) {
            return false;
        }
    }) || 'ffmpeg';
    return ffmpegPath;
};

const runFfmpeg = (args, timeoutMs) => new Promise((resolve, reject) => {
    const pathMod = require('path');
    const bin = findFfmpeg();
    let errors = '';
    let child;
    try {
        child = require('child_process').spawn(bin, args, {
            cwd: bin === 'ffmpeg' ? undefined : pathMod.dirname(bin),
            windowsHide: true,
            stdio: ['ignore', 'ignore', 'pipe'],
        });
    } catch (error) {
        return reject(error);
    }
    const timer = setTimeout(() => {
        child.kill();
        reject(new Error('Grabbing the picture took too long'));
    }, timeoutMs);
    child.stderr.on('data', (chunk) => {
        errors = (errors + chunk).slice(-2000);
    });
    child.on('error', (error) => {
        clearTimeout(timer);
        reject(error.code === 'ENOENT' ? new Error('ffmpeg was not found (it comes with Stremio 5)') : error);
    });
    child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg failed: ${errors.trim().split('\n').pop() || code}`));
    });
});

// ---------- finding where a movie's end credits start, by looking at the picture ----------
// Tiny frames (64x36) from the last part of the movie: credits are mostly dark with little
// colour (white text on black). The start is where that begins and keeps going to the end.
const CREDITS_W = 64;
const CREDITS_H = 36;
const grabTinyFrame = (url, seconds) => new Promise((resolve) => {
    const pathMod = require('path');
    const bin = findFfmpeg();
    let child;
    const chunks = [];
    try {
        child = require('child_process').spawn(bin, [
            '-hide_banner', '-loglevel', 'error', '-nostdin',
            '-ss', seconds.toFixed(2), '-i', url,
            '-frames:v', '1', '-an', '-sn',
            '-vf', `scale=${CREDITS_W}:${CREDITS_H}`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1',
        ], { cwd: bin === 'ffmpeg' ? undefined : pathMod.dirname(bin), windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (_) {
        return resolve(null);
    }
    const timer = setTimeout(() => child.kill(), 20000);
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('error', () => {
        clearTimeout(timer);
        resolve(null);
    });
    child.on('close', () => {
        clearTimeout(timer);
        const frame = Buffer.concat(chunks);
        resolve(frame.length >= CREDITS_W * CREDITS_H * 3 ? frame : null);
    });
});
const creditsLike = (frame) => {
    const pixels = CREDITS_W * CREDITS_H;
    let dark = 0;
    let colour = 0;
    for (let index = 0; index < pixels; index++) {
        const r = frame[index * 3];
        const g = frame[index * 3 + 1];
        const b = frame[index * 3 + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luma < 40) dark++;
        colour += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    }
    return dark / pixels >= 0.72 && colour / pixels < 0.12;
};
const runLimitedServer = async (jobs, limit) => {
    const results = new Array(jobs.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, async () => {
        while (next < jobs.length) {
            const index = next++;
            results[index] = await jobs[index]();
        }
    }));
    return results;
};
const creditsCache = new Map();
const findCreditsStart = async (url, durationSec) => {
    const from = Math.max(durationSec * 0.7, durationSec - 25 * 60);
    const to = durationSec - 8;
    const times = [];
    for (let t = from; t <= to; t += 12) times.push(t);
    const looks = await runLimitedServer(times.map((t) => async () => {
        const frame = await grabTinyFrame(url, t);
        return frame === null ? null : creditsLike(frame);
    }), 4);
    const known = looks.filter((value) => value !== null).length;
    if (known < times.length * 0.5) throw new Error('could not read enough of the video');
    // the earliest point from which almost every frame to the end looks like credits: at least
    // 85%, and never more than ~25 seconds in a row of normal movie picture (a dark scene
    // shortly before the credits must not count as the start)
    let like = 0;
    let total = 0;
    let streak = 0;
    let worstStreak = 0;
    let start = -1;
    for (let index = times.length - 1; index >= 0; index--) {
        if (looks[index] === null) continue;
        total++;
        if (looks[index]) {
            like++;
            streak = 0;
        } else {
            streak++;
            worstStreak = Math.max(worstStreak, streak);
        }
        if (worstStreak > 2) break;
        if (looks[index] && like / total >= 0.85 && (times[times.length - 1] - times[index]) >= 45) start = index;
    }
    if (start < 0) return null;
    // narrow it down between the last movie-looking frame and the first credits-looking one
    let low = start > 0 ? times[start - 1] : times[start] - 12;
    let high = times[start];
    const fine = [];
    for (let t = low + 3; t < high; t += 3) fine.push(t);
    const fineLooks = await runLimitedServer(fine.map((t) => () => grabTinyFrame(url, t).then((frame) => frame !== null && creditsLike(frame))), 4);
    const firstFine = fineLooks.findIndex(Boolean);
    if (firstFine >= 0) high = fine[firstFine];
    return Math.round(high * 1000);
};
const creditsHandler = async (req, res) => {
    const json = (status, body) => send(res, status, JSON.stringify(body), { 'content-type': 'application/json' });
    if (req.headers['x-dzmz'] !== '1') return json(403, { error: 'forbidden' });
    const params = new URL(req.url, 'http://localhost').searchParams;
    const url = params.get('url') || '';
    const durationMs = Number(params.get('duration'));
    if (!/^https?:\/\//i.test(url) || !Number.isFinite(durationMs) || durationMs < 20 * 60 * 1000) return json(400, { error: 'bad request' });
    const key = `${url}|${Math.round(durationMs / 1000)}`;
    let job = creditsCache.get(key);
    if (!job) {
        job = findCreditsStart(url, durationMs / 1000);
        creditsCache.set(key, job);
        job.catch(() => creditsCache.delete(key));
    }
    try {
        return json(200, { start: await job });
    } catch (error) {
        return json(502, { error: error && error.message ? error.message : String(error) });
    }
};

const grabFrames = async (body) => {
    const fsMod = require('fs');
    const pathMod = require('path');
    let url = typeof body.url === 'string' ? body.url : '';
    if (!url && typeof body.infoHash === 'string' && /^[a-f0-9]{40}$/i.test(body.infoHash)) {
        const fileIdx = Number.isInteger(body.fileIdx) ? body.fileIdx : -1;
        url = `http://127.0.0.1:11470/${body.infoHash.toLowerCase()}/${fileIdx}`;
    }
    if (!/^https?:\/\//i.test(url)) throw new Error('This stream cannot be captured');
    const at = Math.max(0, Number(body.at) || 0) / 1000;
    fsMod.mkdirSync(SHOTS_DIR, { recursive: true });
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const common = ['-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'http,https,tcp,tls,crypto'];
    if (body.mode === 'gif') {
        const seconds = Math.min(8, Math.max(1, Number(body.seconds) || 5));
        const start = Math.max(0, at - seconds);
        const prefix = `g-${id}`;
        await runFfmpeg([...common, '-ss', start.toFixed(3), '-t', String(seconds), '-i', url,
            '-vf', 'fps=10,scale=480:-2', '-q:v', '4', '-y', pathMod.join(SHOTS_DIR, `${prefix}-%03d.jpg`)], 90000);
        const names = fsMod.readdirSync(SHOTS_DIR).filter((name) => name.startsWith(`${prefix}-`)).sort();
        if (names.length === 0) throw new Error('No frames came out');
        return { names, start: start * 1000 };
    }
    const name = `f-${id}.jpg`;
    await runFfmpeg([...common, '-ss', at.toFixed(3), '-i', url, '-frames:v', '1', '-q:v', '2', '-y', pathMod.join(SHOTS_DIR, name)], 60000);
    return { names: [name] };
};

// ---------- second try for add-on requests the browser could not complete ----------
const proxyHandler = (req, res) => {
    if (req.method !== 'GET' || req.headers['x-dzmz'] !== '1') return send(res, 403, 'forbidden');
    let target;
    try {
        target = new URL(new URL(req.url, 'http://localhost').searchParams.get('url'));
    } catch (_) {
        return send(res, 400, 'bad url');
    }
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return send(res, 400, 'bad url');
    const go = (url, redirects) => {
        const lib = url.protocol === 'https:' ? https : require('http');
        const upstream = lib.get(url, {
            headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) DZMZ-STREAMZ', 'accept': 'application/json, */*' },
            timeout: 30000,
        }, (response) => {
            if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location && redirects > 0) {
                response.resume();
                return go(new URL(response.headers.location, url), redirects - 1);
            }
            res.writeHead(response.statusCode || 502, {
                'content-type': response.headers['content-type'] || 'application/json',
                'cache-control': 'no-store',
            });
            response.pipe(res);
        });
        upstream.on('timeout', () => upstream.destroy(new Error('timeout')));
        upstream.on('error', () => {
            if (!res.headersSent) send(res, 599, 'unreachable');
            else res.end();
        });
    };
    go(target, 4);
};

// ---------- the Vault: saved screenshots, GIFs and posters ----------
const VAULT_EXT = /\.(jpg|jpeg|png|gif|webp)$/i;
const vaultFile = (name) => {
    const pathMod = require('path');
    if (typeof name !== 'string' || name.includes('/') || name.includes('\\') || name.startsWith('.') || !VAULT_EXT.test(name)) return null;
    return pathMod.join(picturesDir(), name);
};
const cleanBase = (name) => String(name || 'DZMZ STREAMZ').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^A-Za-z0-9 _.'()-]+/g, '').trim().slice(0, 90) || 'DZMZ STREAMZ';
const writeUnique = (base, extension, buffer) => {
    const fsMod = require('fs');
    const pathMod = require('path');
    const dir = picturesDir();
    fsMod.mkdirSync(dir, { recursive: true });
    let file = pathMod.join(dir, `${base}.${extension}`);
    for (let n = 2; fsMod.existsSync(file) && n < 1000; n++) file = pathMod.join(dir, `${base} (${n}).${extension}`);
    fsMod.writeFileSync(file, buffer);
    return pathMod.basename(file);
};

const fetchBuffer = (url, redirects = 3) => new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : require('http');
    const request = lib.get(url, { headers: { 'user-agent': 'Mozilla/5.0 DZMZ-STREAMZ' }, timeout: 20000 }, (response) => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location && redirects > 0) {
            response.resume();
            return resolve(fetchBuffer(new URL(response.headers.location, url).toString(), redirects - 1));
        }
        if (response.statusCode !== 200) {
            response.resume();
            return reject(new Error(`answered ${response.statusCode}`));
        }
        const type = String(response.headers['content-type'] || '');
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
            size += chunk.length;
            if (size > 15 * 1024 * 1024) {
                request.destroy(new Error('too big'));
                return;
            }
            chunks.push(chunk);
        });
        response.on('end', () => resolve({ buffer: Buffer.concat(chunks), type }));
    });
    request.on('timeout', () => request.destroy(new Error('took too long')));
    request.on('error', reject);
});

const vaultHandler = async (req, res) => {
    const fsMod = require('fs');
    const pathMod = require('path');
    const url = new URL(req.url, 'http://localhost');
    const json = (status, body) => send(res, status, JSON.stringify(body), { 'content-type': 'application/json' });
    const action = url.pathname.replace('/dzmz/vault/', '');
    if (req.method === 'GET' && action === 'list') {
        const dir = picturesDir();
        let items = [];
        try {
            items = fsMod.readdirSync(dir)
                .filter((name) => VAULT_EXT.test(name))
                .map((name) => {
                    const stat = fsMod.statSync(pathMod.join(dir, name));
                    return { name, size: stat.size, at: stat.mtimeMs };
                })
                .sort((a, b) => b.at - a.at);
        } catch (_) {
            items = [];
        }
        return json(200, { folder: dir, items });
    }
    if (req.method === 'GET' && action === 'file') {
        const file = vaultFile(url.searchParams.get('name'));
        if (!file) return json(400, { error: 'bad name' });
        try {
            const data = fsMod.readFileSync(file);
            const extension = file.split('.').pop().toLowerCase();
            const type = extension === 'png' ? 'image/png' : extension === 'gif' ? 'image/gif' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
            return send(res, 200, data, { 'content-type': type, 'cache-control': 'max-age=3600' });
        } catch (_) {
            return json(404, { error: 'gone' });
        }
    }
    if (req.method !== 'POST') return json(405, { error: 'method' });
    if (req.headers['x-dzmz'] !== '1') return json(403, { error: 'forbidden' });
    let body;
    try {
        body = JSON.parse(await readBody(req, 16 * 1024 * 1024));
    } catch (_) {
        return json(400, { error: 'bad request' });
    }
    try {
        if (action === 'grab') {
            return json(200, await grabFrames(body));
        }
        if (action === 'add') {
            const match = typeof body.data === 'string' ? body.data.match(/^data:image\/(jpeg|png|gif);base64,([A-Za-z0-9+/=]+)$/) : null;
            if (!match) return json(400, { error: 'not an image' });
            const name = writeUnique(cleanBase(body.name), match[1] === 'jpeg' ? 'jpg' : match[1], Buffer.from(match[2], 'base64'));
            return json(200, { name });
        }
        if (action === 'add-url') {
            if (typeof body.url !== 'string' || !/^https?:\/\//i.test(body.url)) return json(400, { error: 'bad url' });
            const { buffer, type } = await fetchBuffer(body.url);
            const extension = /png/.test(type) ? 'png' : /gif/.test(type) ? 'gif' : /webp/.test(type) ? 'webp' : /jpe?g/.test(type) ? 'jpg' : null;
            if (!extension || buffer.length < 100) return json(400, { error: 'not an image' });
            return json(200, { name: writeUnique(cleanBase(body.name), extension, buffer) });
        }
        const file = vaultFile(body.name);
        if (!file || !fsMod.existsSync(file)) return json(404, { error: 'gone' });
        if (action === 'delete') {
            fsMod.unlinkSync(file);
            return json(200, { ok: true });
        }
        if (action === 'show') {
            require('child_process').spawn('explorer.exe', [`/select,${file}`], { detached: true, stdio: 'ignore' }).unref();
            return json(200, { ok: true });
        }
        if (action === 'saveas') {
            // the normal Windows "Save as" window, starting on the Desktop
            const extension = file.split('.').pop().toLowerCase();
            const script = [
                'Add-Type -AssemblyName System.Windows.Forms',
                '$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; WindowState = "Minimized" }',
                '$dialog = New-Object System.Windows.Forms.SaveFileDialog',
                '$dialog.FileName = $env:DZMZ_NAME',
                '$dialog.Filter = $env:DZMZ_FILTER',
                '$dialog.InitialDirectory = [Environment]::GetFolderPath("Desktop")',
                'if ($dialog.ShowDialog($owner) -eq "OK") { Write-Output $dialog.FileName }',
            ].join('; ');
            const chosen = await new Promise((resolve) => {
                let out = '';
                const child = require('child_process').spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', script], {
                    windowsHide: true,
                    env: { ...process.env, DZMZ_NAME: pathMod.basename(file), DZMZ_FILTER: `${extension.toUpperCase()} image|*.${extension}|All files|*.*` },
                });
                child.stdout.on('data', (chunk) => {
                    out += chunk;
                });
                child.on('close', () => resolve(out.trim()));
                child.on('error', () => resolve(''));
            });
            if (!chosen) return json(200, { cancelled: true });
            fsMod.copyFileSync(file, chosen);
            return json(200, { path: chosen });
        }
        return json(404, { error: 'unknown' });
    } catch (error) {
        return json(500, { error: String(error && error.message || error) });
    }
};

// ---------- intro / recap / credits times ----------
// Asks the free community databases TheIntroDB and IntroDB (no keys needed) and answers
// in one shape, all in milliseconds: { intro: [{start, end}], recap: [...], credits: [...] }.
// end null = runs to the end of the video.
const skipCache = new Map();
const SKIP_CACHE_MS = 12 * 3600 * 1000;

const getJson = async (url) => JSON.parse(await fetchText(url));

const toSegments = (list) => (Array.isArray(list) ? list : [])
    .map((entry) => ({
        start: typeof entry.start_ms === 'number' ? entry.start_ms : 0,
        end: typeof entry.end_ms === 'number' ? entry.end_ms : null,
    }))
    .filter((entry) => entry.end === null || entry.end > entry.start);

const fromIntroDbApp = (body) => {
    const pick = (value) => {
        if (!value || typeof value !== 'object') return [];
        const start = typeof value.start_sec === 'number' ? value.start_sec * 1000 : (typeof value.start_ms === 'number' ? value.start_ms : null);
        const end = typeof value.end_sec === 'number' ? value.end_sec * 1000 : (typeof value.end_ms === 'number' ? value.end_ms : null);
        return start !== null && end !== null && end > start ? [{ start, end }] : [];
    };
    return {
        intro: pick(body && (body.intro || body)),
        recap: pick(body && body.recap),
        credits: pick(body && (body.outro || body.credits)),
    };
};

const skipHandler = async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const imdb = url.searchParams.get('imdb') || '';
    const season = Number(url.searchParams.get('season'));
    const episode = Number(url.searchParams.get('episode'));
    const duration = Number(url.searchParams.get('duration'));
    const json = (status, body) => send(res, status, JSON.stringify(body), { 'content-type': 'application/json' });
    if (!/^tt\d{5,9}$/.test(imdb)) return json(400, { error: 'imdb id needed' });
    const isEpisode = Number.isInteger(season) && Number.isInteger(episode) && season >= 0 && episode >= 0 && url.searchParams.has('season');
    const key = `${imdb}:${isEpisode ? `${season}:${episode}` : 'movie'}:${Math.round((duration || 0) / 60000)}`;
    const cached = skipCache.get(key);
    if (cached && Date.now() - cached.at < SKIP_CACHE_MS) return json(200, cached.body);

    const result = { intro: [], recap: [], credits: [], source: null };
    try {
        const query = new URLSearchParams({ imdb_id: imdb });
        if (isEpisode) {
            query.set('season', String(season));
            query.set('episode', String(episode));
        }
        if (duration > 300000) query.set('duration_ms', String(Math.round(duration)));
        const body = await getJson(`https://api.theintrodb.org/v4/media?${query}`);
        result.intro = toSegments(body.intro);
        result.recap = toSegments(body.recap);
        result.credits = toSegments(body.credits);
        if (result.intro.length + result.recap.length + result.credits.length > 0) result.source = 'TheIntroDB';
    } catch (_) {
        // not in TheIntroDB (or unreachable)
    }
    if (result.intro.length === 0 && isEpisode) {
        try {
            const body = await getJson(`https://api.introdb.app/segments?imdb_id=${imdb}&season=${season}&episode=${episode}`);
            const other = fromIntroDbApp(body);
            if (other.intro.length > 0) {
                result.intro = other.intro;
                if (result.recap.length === 0) result.recap = other.recap;
                if (result.credits.length === 0) result.credits = other.credits;
                result.source = result.source ? `${result.source} + IntroDB` : 'IntroDB';
            }
        } catch (_) {
            // not in IntroDB either
        }
    }
    skipCache.set(key, { at: Date.now(), body: result });
    return json(200, result);
};

const imdbHandler = async (req, res) => {
    const name = decodeURIComponent((req.url || '').split('?')[0].replace(/^\/dzmz\/imdb\//, '').replace(/\/$/, ''));
    const chart = IMDB_CHARTS[name] || dynamicChart(name);
    if (!chart) {
        return send(res, 404, JSON.stringify({ error: 'Unknown chart' }), { 'content-type': 'application/json' });
    }
    const cached = imdbCache.get(name);
    if (cached && Date.now() - cached.at < IMDB_CACHE_MS) {
        return send(res, 200, JSON.stringify(cached.items), { 'content-type': 'application/json', 'x-dzmz-source': cached.source || 'IMDb' });
    }
    let graphqlError = null;
    try {
        const items = await loadFromGraphql(chart);
        if (items.length > 0) {
            imdbCache.set(name, { at: Date.now(), items, source: 'IMDb' });
            return send(res, 200, JSON.stringify(items), { 'content-type': 'application/json', 'x-dzmz-source': 'IMDb' });
        }
    } catch (error) {
        graphqlError = error;
    }
    try {
        const items = [];
        const seen = new Set();
        for (const chartPath of chart.paths || [chart.path]) {
            const page = parseImdbChart(await fetchText(`https://www.imdb.com${chartPath}`), chart.type);
            const fresh = page.filter((item) => !seen.has(item.id));
            fresh.forEach((item) => {
                seen.add(item.id);
                items.push(item);
            });
            // IMDb ignored the page number: nothing new, stop asking
            if (fresh.length === 0) break;
        }
        if (items.length === 0) throw new Error('No titles found on the IMDb page');
        imdbCache.set(name, { at: Date.now(), items });
        send(res, 200, JSON.stringify(items), { 'content-type': 'application/json' });
    } catch (error) {
        if (cached) return send(res, 200, JSON.stringify(cached.items), { 'content-type': 'application/json' });
        try {
            const items = await loadFromCinemeta(name, chart);
            if (items.length > 0) {
                imdbCache.set(name, { at: Date.now() - IMDB_CACHE_MS + 30 * 60 * 1000, items, source: 'Cinemeta backup' });
                return send(res, 200, JSON.stringify(items), { 'content-type': 'application/json', 'x-dzmz-source': 'Cinemeta backup' });
            }
        } catch (_) {
            // fall through to the error
        }
        const reasons = [graphqlError && graphqlError.message, error && error.message].filter(Boolean).join(' / ');
        send(res, 502, JSON.stringify({ error: reasons || 'could not load the list' }), { 'content-type': 'application/json' });
    }
};

const corsHeaders = (req) => ({
    'access-control-allow-origin': req.headers.origin || '*',
    'access-control-allow-methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
    'access-control-allow-headers': req.headers['access-control-request-headers'] || '*',
    'access-control-allow-private-network': 'true',
    'access-control-expose-headers': '*',
    'access-control-max-age': '600',
    'vary': 'origin',
});

const bridgeHandler = (req, res) => {
    if (req.method === 'OPTIONS') {
        res.writeHead(204, corsHeaders(req));
        return res.end();
    }

    const headers = { ...req.headers, host: STREAMING_SERVER.host };
    // the streaming server should see a plain local request
    delete headers.origin;
    delete headers.referer;

    const upstream = http.request({
        protocol: STREAMING_SERVER.protocol,
        hostname: STREAMING_SERVER.hostname,
        port: STREAMING_SERVER.port,
        method: req.method,
        path: req.url,
        headers,
    }, (upstreamRes) => {
        const responseHeaders = { ...upstreamRes.headers };
        Object.keys(responseHeaders)
            .filter((name) => name.toLowerCase().startsWith('access-control-'))
            .forEach((name) => delete responseHeaders[name]);
        if (typeof responseHeaders.location === 'string') {
            responseHeaders.location = responseHeaders.location.replace(STREAMING_SERVER.origin, `http://127.0.0.1:${BRIDGE_PORT}`);
        }
        res.writeHead(upstreamRes.statusCode || 502, { ...responseHeaders, ...corsHeaders(req) });
        upstreamRes.pipe(res);
    });

    upstream.on('error', () => {
        if (!res.headersSent) {
            res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8', ...corsHeaders(req) });
        }
        res.end('Stremio streaming server is not running');
    });
    req.on('aborted', () => upstream.destroy());
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
};

if (!fs.existsSync(path.join(BUILD_DIR, 'index.html'))) {
    console.error('No build found. Run "pnpm build" first (the DZMZ STREAMZ launcher does this for you).');
    process.exit(1);
}

let server;
let protocol = 'https';
try {
    server = https.createServer({ pfx: fs.readFileSync(CERT_FILE), passphrase: CERT_PASSPHRASE }, handler);
} catch {
    protocol = 'http';
    server = http.createServer(handler);
}

server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is already in use.` : error);
    process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
    console.info(`DZMZ STREAMZ running at ${protocol}://localhost:${PORT}`);
});

const bridge = http.createServer(bridgeHandler);
bridge.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Bridge port ${BRIDGE_PORT} is already in use.` : error);
});
bridge.listen(BRIDGE_PORT, '127.0.0.1', () => {
    console.info(`Streaming server bridge at http://127.0.0.1:${BRIDGE_PORT} -> ${STREAMING_SERVER.origin}`);
});
