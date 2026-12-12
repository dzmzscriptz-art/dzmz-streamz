// Actor search, from Wikidata (the free, open database behind Wikipedia - no key needed).
// Finds actors by name (a first name is enough) and lists every movie and show they are in,
// each with its IMDb id so it opens like any other title in the app.

export type Person = { id: string, name: string, description: string | null, photo: string | null };
export type Credit = { id: string, type: 'movie' | 'series', name: string, year: number | null, poster: string };

const API = 'https://www.wikidata.org/w/api.php';
const SPARQL = 'https://query.wikidata.org/sparql';

// jobs that count: actor, film / TV / voice / stage actor, comedian, character actor, model-actor
const ACTOR_JOBS = new Set(['Q33999', 'Q10800557', 'Q10798782', 'Q2405480', 'Q2259451', 'Q245068', 'Q948329', 'Q4610556']);
// TV series, miniseries, animated / anime / web series, TV program
const SERIES = new Set(['Q5398426', 'Q1259759', 'Q581714', 'Q526877', 'Q63952888', 'Q117467246', 'Q15416', 'Q1366112', 'Q7724161']);
// episodes, seasons, albums, singles, music videos: not something to open
const NOT_TITLES = new Set(['Q21191270', 'Q3464665', 'Q70990126', 'Q482994', 'Q134556', 'Q193977']);

const getJson = async (url: string) => {
    const response = await fetch(url, { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Wikidata answered ${response.status}`);
    return response.json();
};

const commonsPhoto = (file: unknown) => (typeof file === 'string' && file ?
    `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, '_'))}?width=240`
    :
    null);

const peopleCache = new Map<string, Person[]>();
const personById = new Map<string, Person>();

const toPerson = (id: string, entity: any): Person | null => {
    const name = entity?.labels?.en?.value;
    if (typeof name !== 'string') return null;
    return {
        id,
        name,
        description: typeof entity?.descriptions?.en?.value === 'string' ? entity.descriptions.en.value : null,
        photo: commonsPhoto(entity?.claims?.P18?.[0]?.mainsnak?.datavalue?.value),
    };
};

// one person by their Wikidata id (used when coming back to an open actor)
export const getPerson = async (id: string): Promise<Person | null> => {
    if (!/^Q\d+$/.test(id)) return null;
    const known = personById.get(id);
    if (known) return known;
    const entities = await getJson(`${API}?action=wbgetentities&ids=${id}&props=claims|labels|descriptions&languages=en&format=json&origin=*`);
    const person = toPerson(id, entities?.entities?.[id]);
    if (person) personById.set(id, person);
    return person;
};

export const searchPeople = async (query: string): Promise<Person[]> => {
    const text = query.trim();
    if (text.length < 2) return [];
    const cached = peopleCache.get(text.toLowerCase());
    if (cached) return cached;
    // 1) full search for actors only (better-known people first): "mark" -> Mark Wahlberg, Mark Ruffalo...
    // 2) quick name lookup, which also finds the start of a name ("wahl" -> Wahlberg)
    const actorsOnly = `${text} haswbstatement:${Array.from(ACTOR_JOBS).map((job) => `P106=${job}`).join('|')}`;
    const [full, quick] = await Promise.all([
        getJson(`${API}?action=query&list=search&srsearch=${encodeURIComponent(actorsOnly)}&srlimit=30&srnamespace=0&format=json&origin=*`).catch(() => null),
        getJson(`${API}?action=wbsearchentities&search=${encodeURIComponent(text)}&language=en&uselang=en&type=item&limit=20&format=json&origin=*`).catch(() => null),
    ]);
    const ids: string[] = [];
    const add = (id: unknown) => {
        if (typeof id === 'string' && /^Q\d+$/.test(id) && !ids.includes(id)) ids.push(id);
    };
    (Array.isArray(full?.query?.search) ? full.query.search : []).forEach((item: any) => add(item?.title));
    (Array.isArray(quick?.search) ? quick.search : []).forEach((item: any) => add(item?.id));
    if (ids.length === 0) return [];
    // details for up to 50 at once
    const entities = await getJson(`${API}?action=wbgetentities&ids=${ids.slice(0, 50).join('|')}&props=claims|labels|descriptions&languages=en&format=json&origin=*`);
    const people: Person[] = [];
    ids.forEach((id) => {
        const entity = entities?.entities?.[id];
        const claims = entity?.claims ?? {};
        const isHuman = (claims.P31 ?? []).some((claim: any) => claim?.mainsnak?.datavalue?.value?.id === 'Q5');
        const jobs: string[] = (claims.P106 ?? []).map((claim: any) => claim?.mainsnak?.datavalue?.value?.id).filter(Boolean);
        if (!isHuman || !jobs.some((job) => ACTOR_JOBS.has(job))) return;
        const person = toPerson(id, entity);
        if (!person) return;
        personById.set(id, person);
        people.push(person);
    });
    const result = people.slice(0, 20);
    peopleCache.set(text.toLowerCase(), result);
    return result;
};

const creditsCache = new Map<string, Credit[]>();

// every movie and show the person acted in (also voice roles), newest first
export const personCredits = async (personId: string): Promise<Credit[]> => {
    if (!/^Q\d+$/.test(personId)) return [];
    const cached = creditsCache.get(personId);
    if (cached) return cached;
    const query = `SELECT ?item ?imdb (MIN(?d) AS ?date) (SAMPLE(?l) AS ?name) (GROUP_CONCAT(DISTINCT STR(?inst); separator=" ") AS ?kinds) WHERE {
  { ?item wdt:P161 wd:${personId} } UNION { ?item wdt:P725 wd:${personId} }
  ?item wdt:P345 ?imdb . FILTER(STRSTARTS(?imdb, "tt"))
  OPTIONAL { ?item wdt:P31 ?inst }
  OPTIONAL { ?item wdt:P577 ?d }
  OPTIONAL { ?item wdt:P580 ?d }
  OPTIONAL { ?item rdfs:label ?l FILTER(LANG(?l) = "en") }
} GROUP BY ?item ?imdb`;
    const json = await getJson(`${SPARQL}?format=json&query=${encodeURIComponent(query)}`);
    const rows: any[] = Array.isArray(json?.results?.bindings) ? json.results.bindings : [];
    const seen = new Set<string>();
    const credits: Credit[] = [];
    rows.forEach((row) => {
        const id = row?.imdb?.value;
        if (typeof id !== 'string' || !/^tt\d+$/.test(id) || seen.has(id)) return;
        const kinds = String(row?.kinds?.value ?? '').split(' ').map((uri) => uri.split('/').pop() || '');
        if (kinds.some((kind) => NOT_TITLES.has(kind))) return;
        seen.add(id);
        const year = typeof row?.date?.value === 'string' ? Number(row.date.value.slice(0, 4)) : NaN;
        credits.push({
            id,
            type: kinds.some((kind) => SERIES.has(kind)) ? 'series' : 'movie',
            name: typeof row?.name?.value === 'string' ? row.name.value : id,
            year: Number.isFinite(year) && year > 1880 ? year : null,
            poster: `https://images.metahub.space/poster/medium/${id}/img`,
        });
    });
    credits.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    creditsCache.set(personId, credits);
    return credits;
};
