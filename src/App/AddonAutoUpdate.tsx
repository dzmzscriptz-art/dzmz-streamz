import { useEffect, useRef } from 'react';
import { useCore } from 'stremio/core';
import { useProfile } from 'stremio/common';
import { useExtras } from 'stremio/common/extras';
import { checkAddonUpdates } from 'stremio/common/addonUpdates';

const FIRST_CHECK_MS = 25 * 1000;
const EVERY_MS = 6 * 60 * 60 * 1000;

// checks installed add-ons for updates a little after start, then every 6 hours
const AddonAutoUpdate = () => {
    const core = useCore();
    const profile: any = useProfile();
    const on = useExtras().addonAutoUpdate !== false;
    const addonsRef = useRef<any[]>([]);
    addonsRef.current = Array.isArray(profile?.addons) ? profile.addons : [];
    useEffect(() => {
        if (!on) return undefined;
        const run = () => {
            if (addonsRef.current.length > 0) checkAddonUpdates(addonsRef.current, (action) => core.transport.dispatch(action)).catch(() => undefined);
        };
        const first = window.setTimeout(run, FIRST_CHECK_MS);
        const timer = window.setInterval(run, EVERY_MS);
        return () => {
            window.clearTimeout(first);
            window.clearInterval(timer);
        };
    }, [on]);
    return null;
};

export default AddonAutoUpdate;
