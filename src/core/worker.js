// DZMZ STREAMZ: the core's background worker, with one addition.
// When a request to an add-on fails in the browser ("Failed to fetch": an overloaded or
// rate-limiting add-on server, or one that leaves out the browser's permission headers on an
// error), it is tried once more through the DZMZ app server on this PC, which is not bound by
// those browser rules. Successful requests are untouched.
/* eslint-disable no-restricted-globals */
const originalFetch = self.fetch.bind(self);

self.fetch = async (input, init) => {
    try {
        return await originalFetch(input, init);
    } catch (error) {
        let url = '';
        let method = 'GET';
        try {
            url = typeof input === 'string' ? input : (input && input.url) || String(input);
            method = (init && init.method) || (input && input.method) || 'GET';
        } catch (_) {
            throw error;
        }
        const own = self.location.origin;
        if (method.toUpperCase() !== 'GET' || !/^https?:\/\//i.test(url) || url.startsWith(own) || /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/i.test(url)) {
            throw error;
        }
        try {
            const response = await originalFetch(`${own}/dzmz/proxy?url=${encodeURIComponent(url)}`, { headers: { 'x-dzmz': '1' } });
            if (response.status === 599) throw error;
            return response;
        } catch (_) {
            throw error;
        }
    }
};

require('@stremio/stremio-core-web/worker.js');
