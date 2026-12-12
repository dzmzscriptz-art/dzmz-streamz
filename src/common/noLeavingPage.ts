// Never show the "It seems you are leaving Stremio" page.
// Stremio 5's window sends every link outside its own short list (YouTube, Google...)
// through that page. Inside Stremio, web links are handed to this app's own server
// instead, which opens them straight in your normal browser.
// Links aimed at the page itself are turned back into the real address.

const WARNING = /^https?:\/\/(www\.)?stremio\.com\/warning\/?#(.+)$/i;
const inShell = () => Boolean((globalThis as any)?.chrome?.webview);

export const unwrapLink = (url: unknown): unknown => {
    if (typeof url !== 'string') return url;
    const match = WARNING.exec(url.trim());
    if (!match) return url;
    try {
        const real = decodeURIComponent(match[2]);
        return /^https?:\/\//i.test(real) ? real : url;
    } catch {
        return url;
    }
};

// a web link to another site (not a page of this app)
const externalWebLink = (url: unknown): string | null => {
    if (typeof url !== 'string' || !url) return null;
    try {
        const parsed = new URL(url, window.location.href);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
        if (parsed.origin === window.location.origin) return null;
        return parsed.toString();
    } catch {
        return null;
    }
};

let originalOpen: typeof window.open | null = null;

// opens through the app server; falls back to the normal way if that fails
export const openLink = (url: string) => {
    const real = unwrapLink(url) as string;
    const external = inShell() ? externalWebLink(real) : null;
    if (!external) {
        (originalOpen ?? window.open)(real, '_blank');
        return;
    }
    fetch(`${window.location.origin}/dzmz/open`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dzmz': '1' },
        body: JSON.stringify({ url: external }),
    })
        .then((response) => {
            if (!response.ok) throw new Error(String(response.status));
        })
        .catch(() => (originalOpen ?? window.open)(external, '_blank'));
};

const install = () => {
    if (typeof window === 'undefined' || (window as any).__dzmzNoLeavingPage) return;
    (window as any).__dzmzNoLeavingPage = true;

    originalOpen = window.open.bind(window);
    window.open = ((url?: string | URL, target?: string, features?: string) => {
        const plain = unwrapLink(url instanceof URL ? url.toString() : url) as string | undefined;
        if (inShell() && externalWebLink(plain)) {
            openLink(plain as string);
            return null;
        }
        return originalOpen!(plain, target, features);
    }) as typeof window.open;

    // links (<a href="...">) to other sites
    const onClick = (event: MouseEvent) => {
        if (event.defaultPrevented) return;
        const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (!anchor) return;
        const real = unwrapLink(anchor.href) as string;
        if (real !== anchor.href) anchor.href = real;
        if (inShell() && externalWebLink(real) && (event.type === 'click' ? event.button === 0 : event.button === 1)) {
            event.preventDefault();
            event.stopPropagation();
            openLink(real);
        }
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);
};

install();
