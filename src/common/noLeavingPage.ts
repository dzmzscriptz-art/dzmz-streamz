// Never show Stremio's "It seems you are leaving Stremio" page: any link aimed at it
// (from anywhere in the app, an addon or Stremio itself) opens the real website instead.

const WARNING = /^https?:\/\/(www\.)?stremio\.com\/warning\/?#(.+)$/i;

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

const install = () => {
    if (typeof window === 'undefined' || (window as any).__dzmzNoLeavingPage) return;
    (window as any).__dzmzNoLeavingPage = true;

    const originalOpen = window.open.bind(window);
    window.open = ((url?: string | URL, target?: string, features?: string) => {
        const plain = url instanceof URL ? url.toString() : url;
        return originalOpen(unwrapLink(plain) as string | undefined, target, features);
    }) as typeof window.open;

    // links (<a href="...">): fix the address just before the click goes through
    const fixAnchor = (event: Event) => {
        const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (!anchor) return;
        const real = unwrapLink(anchor.href);
        if (real !== anchor.href) anchor.href = real as string;
    };
    document.addEventListener('click', fixAnchor, true);
    document.addEventListener('auxclick', fixAnchor, true);
    document.addEventListener('contextmenu', fixAnchor, true);
};

install();
