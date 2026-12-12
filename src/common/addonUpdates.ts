import { createLocalStore } from './localStore';

// Keeps installed add-ons up to date: now and then each add-on's manifest is read again from
// its own address, and when the add-on has a newer version it is upgraded like the
// "Update" button in its details would. Add-ons that need setting up again, protected/official
// ones, and updates that newly ask for your watch activity are left for you to do by hand.

export type UpdateLog = { at: number, checked: number, updated: { name: string, from: string, to: string }[], failed: number };
const logStore = createLocalStore<UpdateLog | null>('dzmz-addon-updates', null);
export const useAddonUpdateLog = logStore.use;

const WATCH_ACTIVITY = ['player', 'library'];
const watchesActivity = (manifest: any) => Array.isArray(manifest?.resources) && manifest.resources.some((resource: any) => WATCH_ACTIVITY.includes(typeof resource === 'string' ? resource : resource?.name));

// same content no matter the key order
const stable = (value: any): string => {
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
    return JSON.stringify(value);
};

const getJson = async (url: string) => {
    try {
        const response = await fetch(url, { cache: 'no-store' });
        if (response.ok) return await response.json();
    } catch {
        // blocked by the browser: try through the app server below
    }
    const response = await fetch(`${window.location.origin}/dzmz/proxy?url=${encodeURIComponent(url)}`, { headers: { 'x-dzmz': '1' }, cache: 'no-store' });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
};

let running = false;
export const checkAddonUpdates = async (addons: any[], dispatch: (action: any) => void) => {
    if (running) return;
    running = true;
    const log: UpdateLog = { at: Date.now(), checked: 0, updated: [], failed: 0 };
    try {
        for (const local of Array.isArray(addons) ? addons : []) {
            const url = typeof local?.transportUrl === 'string' ? local.transportUrl : '';
            if (!/^https?:\/\//i.test(url) || !local.manifest || local.flags?.protected || local.flags?.official) continue;
            log.checked++;
            try {
                const manifest = await getJson(url);
                if (!manifest || typeof manifest !== 'object' || manifest.id !== local.manifest.id) continue;
                if (manifest.behaviorHints?.configurationRequired) continue;
                if (stable(manifest) === stable(local.manifest)) continue;
                // a new permission to see what you watch: leave it for you to approve
                if (watchesActivity(manifest) && !watchesActivity(local.manifest)) continue;
                dispatch({ action: 'Ctx', args: { action: 'UpgradeAddon', args: { transportUrl: url, manifest, flags: local.flags } } });
                log.updated.push({ name: String(manifest.name || local.manifest.name || 'Add-on'), from: String(local.manifest.version || '?'), to: String(manifest.version || '?') });
            } catch {
                log.failed++;
            }
        }
    } finally {
        running = false;
        logStore.set(log);
    }
    return log;
};
