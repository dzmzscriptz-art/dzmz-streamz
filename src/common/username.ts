import { createLocalStore } from './localStore';

// The name friends and watch parties see. Chosen in Settings -> Profile.
// Never taken from the Stremio account, so nobody sees anyone's email.
const store = createLocalStore<string>('dzmz-party-name', '');

export const USERNAME_MAX = 24;
export const cleanUsername = (name: string) => name.replace(/[\u0000-\u001f]/g, '').slice(0, USERNAME_MAX);

export const useUsername = store.use;
export const setUsername = (name: string) => store.set(cleanUsername(name));

// a placeholder name until one is picked, e.g. "Streamer 4821"
export const getUsername = () => {
    let name = store.get().trim();
    if (!name) {
        name = `Streamer ${Math.floor(1000 + Math.random() * 9000)}`;
        store.set(name);
    }
    return name;
};

export const subscribeUsername = store.subscribe;
