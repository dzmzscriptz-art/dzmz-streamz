// Copyright (C) 2017-2023 Smart code 203358507

const React = require('react');
const { createPath, useLocation } = require('react-router');
const { useCore } = require('stremio/core');
const { CONSTANTS, withCoreSuspender, useModelState, useProfile, useToast, usePlatform } = require('stremio/common');
const { default: StreamingServerUrlModal } = require('./StreamingServerUrlModal');

const DEFAULT_STREAMING_SERVER_URLS = new Set([
    new URL(CONSTANTS.DEFAULT_STREAMING_SERVER_URL).href,
    new URL('http://localhost:11470').href,
]);
const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost']);

const parse = (value) => {
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
    } catch (_) {
        return null;
    }
};

const normalize = (value) => parse(value)?.href ?? null;
const loopback = (url) => url.protocol === 'http:' && LOOPBACK_HOSTNAMES.has(url.hostname);
const map = ({ streamingServerUrls }) => ({ streamingServerUrls });

const SearchParamsHandler = () => {
    const location = useLocation();
    const core = useCore();
    const profile = useProfile();
    const toast = useToast();
    const { streamingServerUrls } = useModelState({ model: 'ctx', map: map });

    const { searchParams } = new URL(`${window.location.origin}${createPath(location)}${window.location.search}`);
    // DZMZ STREAMZ: Stremio 5 only puts the server address in the URL for its own
    // web address, so when it loads our interface we take the address it reports
    // on start-up instead. Without it every stream says "use an external player".
    const { shell } = usePlatform();
    const urlStreamingServerUrl = searchParams.getAll('streamingServerUrl').pop() ?? null;
    const shellStreamingServerUrl = shell.active ? shell.state.streamingServerUrl : null;
    // When DZMZ STREAMZ runs from this PC it always uses its own bridge to the
    // streaming server (see app_server.js); Stremio's server refuses our address
    // when contacted directly. This setting stays on this device.
    const localBridgeUrl = LOOPBACK_HOSTNAMES.has(window.location.hostname) && window.location.port === '8080' ?
        'http://127.0.0.1:11471/'
        :
        null;
    const streamingServerUrl = localBridgeUrl ?? urlStreamingServerUrl ?? shellStreamingServerUrl;
    const fromShell = localBridgeUrl !== null || (urlStreamingServerUrl === null && shellStreamingServerUrl !== null);
    const [requested, set] = React.useState(null);
    const handledStreamingServerUrlRef = React.useRef(null);

    const apply = React.useCallback((url, { save, notify }) => {
        if (save) {
            core.transport.dispatch({
                action: 'Ctx',
                args: {
                    action: 'AddServerUrl',
                    args: url,
                },
            });
        }

        core.transport.dispatch({
            action: 'Ctx',
            args: {
                action: 'UpdateSettings',
                args: {
                    ...profile.settings,
                    streamingServerUrl: url,
                },
            },
        });

        if (notify) {
            toast.show({
                type: 'success',
                title: `Using streaming server at ${url}`,
                timeout: 4000,
            });
        }
    }, [core, profile.settings, toast]);

    const onConfirm = React.useCallback(() => {
        apply(requested, { save: true, notify: false });
        set(null);
    }, [apply, requested]);

    const onCancel = React.useCallback(() => {
        set(null);
    }, []);

    React.useEffect(() => {
        if (handledStreamingServerUrlRef.current === streamingServerUrl) {
            return;
        }
        handledStreamingServerUrlRef.current = streamingServerUrl ?? null;
        set(null);

        const parsed = parse(streamingServerUrl);
        if (parsed === null) {
            return;
        }

        const normalized = parsed.href;
        const selected = parse(profile.settings.streamingServerUrl);
        if (normalized === selected?.href) {
            return;
        }

        if (loopback(parsed) && selected !== null && !loopback(selected)) {
            return;
        }

        if (DEFAULT_STREAMING_SERVER_URLS.has(normalized)) {
            apply(normalized, { save: true, notify: false });
            return;
        }

        const saved = streamingServerUrls.some(({ url }) => (
            normalize(url) === normalized
        ));
        if (saved) {
            apply(normalized, { save: false, notify: !fromShell });
            return;
        }

        if (loopback(parsed)) {
            apply(normalized, { save: true, notify: !fromShell });
            return;
        }

        set(normalized);
    }, [apply, profile.settings.streamingServerUrl, streamingServerUrl, streamingServerUrls, fromShell]);

    return requested !== null ?
        <StreamingServerUrlModal
            url={requested}
            onConfirm={onConfirm}
            onCancel={onCancel}
        />
        :
        null;
};

module.exports = withCoreSuspender(SearchParamsHandler);
