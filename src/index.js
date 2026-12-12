// Copyright (C) 2017-2023 Smart code 203358507

if (typeof process.env.SENTRY_DSN === 'string') {
    const Sentry = require('@sentry/browser');
    Sentry.init({ dsn: process.env.SENTRY_DSN });
}

const Bowser = require('bowser');
const browser = Bowser.parse(window.navigator?.userAgent || '');
if (browser?.platform?.type === 'desktop') {
    document.querySelector('meta[name="viewport"]')?.setAttribute('content', '');
}

const React = require('react');
const ReactDOM = require('react-dom/client');
const { HashRouter } = require('react-router-dom');
const i18n = require('i18next');
const { initReactI18next } = require('react-i18next');
const stremioTranslations = require('stremio-translations');
require('./common/noLeavingPage');
const App = require('./App');
const { default: WebUpdateScreen } = require('./App/WebUpdateScreen');
const { CoreProvider } = require('./core');
const { FileDropProvider, PlatformProvider } = require('./common');
const { WindowFocusedProvider } = require('./common/useRouteFocused');
const { name: os } = require('./common/Platform/device');
const { initFx } = require('./common/fx');

// DZMZ STREAMZ: show our name wherever the interface text says "Stremio"
// (links such as stremio.com are lowercase and stay untouched)
const rebrand = (value) => {
    if (typeof value === 'string') {
        return value.replace(/\bStremio\b/g, 'DZMZ STREAMZ').replace(/\bSTREMIO\b/g, 'DZMZ STREAMZ');
    }
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, rebrand(inner)]));
    }
    return value;
};

const translations = Object.fromEntries(Object.entries(stremioTranslations()).map(([key, value]) => [key, {
    translation: rebrand(value)
}]));

i18n
    .use(initReactI18next)
    .init({
        resources: translations,
        lng: 'en-US',
        fallbackLng: 'en-US',
        interpolation: {
            escapeValue: false
        }
    });

const appInfo = {
    appVersion: process.env.VERSION,
    shellVersion: null,
    platform: globalThis.chrome?.webview ? 'desktop' : 'web',
    os,
    notificationTemplates: ['prompt', 'spotlight-intro']
};

initFx();

const root = ReactDOM.createRoot(document.getElementById('app'));
root.render(
    <React.StrictMode>
        <PlatformProvider>
            <CoreProvider appInfo={appInfo}>
                <FileDropProvider>
                    <HashRouter>
                        <WindowFocusedProvider>
                            <WebUpdateScreen />
                            <App />
                        </WindowFocusedProvider>
                    </HashRouter>
                </FileDropProvider>
            </CoreProvider>
        </PlatformProvider>
    </React.StrictMode>
);
