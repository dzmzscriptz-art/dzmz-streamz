// Copyright (C) 2017-2023 Smart code 203358507

require('spatial-navigation-polyfill');
const React = require('react');
const { useTranslation } = require('react-i18next');
const { useNavigate, useLocation, createPath } = require('react-router');
const { IntroSplash } = require('stremio/components/DzmzExtras');
const { FriendsService, FriendNotices, RecommendMenu } = require('stremio/components/Friends');
const { default: themes } = require('stremio/themes');

const DZMZ_DEFAULT_THEME = 'ice-neon';
const { getUsername: getUsernameValue, setUsername } = require('stremio/common/username');
const { useCore } = require('stremio/core');
const { Routes, useGoBack } = require('stremio-router');
const { Chromecast, ServicesProvider, GamepadProvider } = require('stremio/services');
const { FullscreenProvider, ToastProvider, TooltipProvider, ShortcutsProvider, DiscordProvider, CONSTANTS, useBinaryState, useProfile, withCoreSuspender, usePlatform } = require('stremio/common');
const SearchParamsHandler = require('./SearchParamsHandler');
const DeepLinkHandler = require('./DeepLinkHandler');
const { default: ShellOpenHandler } = require('./ShellOpenHandler');
const { default: MomentsIndexer } = require('./MomentsIndexer');
const { default: UpdaterBanner } = require('./UpdaterBanner');
const { default: ShortcutsModal } = require('./ShortcutsModal');
const { default: GamepadModal } = require('./GamepadModal');
const { default: ProfileSessionGate } = require('./ProfileSessionGate');
const { default: useInterfaceScale } = require('./useInterfaceScale');
const styles = require('./styles');

const ProtectedRoutes = withCoreSuspender(Routes);
const NAVIGATE_TABS_ROUTES = ['/', '/discover', '/library', '/calendar', '/addons', '/settings'];

const App = () => {
    const core = useCore();
    const profile = useProfile();
    const changeInterfaceScale = useInterfaceScale(profile);
    const { i18n } = useTranslation();
    const { shell } = usePlatform();
    const location = useLocation();
    const navigate = useNavigate();
    const goBack = useGoBack();
    const locationPath = createPath(location);
    const previousPathRef = React.useRef(locationPath);
    const [gamepadSupportEnabled, setGamepadSupportEnabled] = React.useState(false);
    const services = React.useMemo(() => {
        return {
            chromecast: new Chromecast(),
        };
    }, []);
    const [shortcutModalOpen,, closeShortcutsModal, toggleShortcutModal] = useBinaryState(false);
    const [gamepadModalOpen,, closeGamepadModal, toggleGamepadModal] = useBinaryState(false);

    const onShortcut = React.useCallback((name, combo, key) => {
        switch (name) {
            case 'interfaceScale':
                changeInterfaceScale(['decrease', 'increase', 'reset'][combo]);
                break;
            case 'shortcuts':
                toggleShortcutModal();
                break;
            case 'gamepadGuide':
                toggleGamepadModal();
                break;
            case 'navigateSearch':
                navigate('/search');
                break;
            case 'navigateTabs': {
                const index = Number(key) - 1;
                if (index >= 0 && index < NAVIGATE_TABS_ROUTES.length)
                    navigate(NAVIGATE_TABS_ROUTES[index]);
                break;
            }
            case 'navigateHistory':
                if (combo === 0) {
                    goBack();
                } else {
                    navigate(1);
                }
                break;
        }
    }, [toggleShortcutModal, toggleGamepadModal, changeInterfaceScale, navigate, goBack]);

    React.useEffect(() => {
        // the removed "Title sources" feature: forget its saved keys, links and lookups
        // and the removed TMDB / OMDb poster keys
        ['dzmz-title-sources', 'dzmz-title-sources-v2', 'dzmz-tmdb-imdb', 'dzmz-tmdb-posters', 'dzmz-tmdb-key', 'dzmz-omdb-key'].forEach((key) => {
            try {
                localStorage.removeItem(key);
            } catch (_) {
                // storage not available
            }
        });
    }, []);

    React.useEffect(() => {
        const prevPath = previousPathRef.current;
        previousPathRef.current = locationPath;
        if (prevPath !== locationPath) {
            core.transport.analytics({
                event: 'LocationPathChanged',
                args: { prevPath }
            });
        }
    }, [locationPath, core.transport]);

    React.useEffect(() => {
        const onChromecastStateChange = () => {
            if (services.chromecast.active) {
                services.chromecast.transport.setOptions({
                    receiverApplicationId: CONSTANTS.CHROMECAST_RECEIVER_APP_ID,
                    autoJoinPolicy: chrome.cast.AutoJoinPolicy.PAGE_SCOPED,
                    resumeSavedSession: false,
                    language: null,
                    androidReceiverCompatible: true
                });
            }
        };
        services.chromecast.on('stateChanged', onChromecastStateChange);
        services.chromecast.start();

        window.services = services;
        return () => {
            services.chromecast.stop();
            services.chromecast.off('stateChanged', onChromecastStateChange);
        };
    }, [services]);

    // tell the launcher the page is drawn, so the window appears without a white flash
    React.useEffect(() => {
        const ready = () => fetch(`${window.location.origin}/dzmz/ready`, { method: 'POST', headers: { 'x-dzmz': '1' } }).catch(() => undefined);
        // inside Stremio: sent when the app tells Stremio it is ready (ShellOpenHandler), so the
        // launcher's box closes exactly when the intro starts
        if (globalThis?.chrome?.webview) return undefined;
        const timer = setTimeout(ready, 250);
        return () => clearTimeout(timer);
    }, []);

    // it is an app, not a web page: no browser right-click menu (Save image, Copy link…),
    // except where it is useful - in text boxes and on selected text
    React.useEffect(() => {
        const onContextMenu = (event) => {
            const target = event.target;
            const editable = target instanceof Element && target.closest('input, textarea, [contenteditable="true"]');
            const selected = typeof window.getSelection === 'function' && String(window.getSelection() || '').length > 0;
            if (!editable && !selected) {
                event.preventDefault();
            }
        };
        document.addEventListener('contextmenu', onContextMenu);
        return () => document.removeEventListener('contextmenu', onContextMenu);
    }, []);

    // an earlier version filled in the username from the email address: drop that so nobody sees it
    React.useEffect(() => {
        const email = profile.auth?.user?.email;
        if (typeof email !== 'string' || !email.includes('@')) return;
        const prefix = email.split('@')[0].slice(0, 24).toLowerCase();
        let current = '';
        try {
            current = String(JSON.parse(localStorage.getItem('dzmz-party-name') ?? '""') || '').trim().toLowerCase();
        } catch {
            current = '';
        }
        if (current !== '' && current === prefix) {
            setUsername('');
            // pick a fresh placeholder name
            getUsernameValue();
        }
    }, [profile.auth?.user?.email]);

    React.useEffect(() => {
        if (typeof profile.settings?.interfaceLanguage === 'string') {
            i18n.changeLanguage(profile.settings.interfaceLanguage);
        }

        if (typeof profile.settings?.interfaceTheme === 'string') {
            let themeId = profile.settings.interfaceTheme;
            // DZMZ STREAMZ starts on Frost Byte: once per account (and once logged out),
            // switch the plain default theme to it. Picking any theme afterwards sticks.
            const user = profile.auth?.user?._id ?? 'guest';
            const appliedKey = `dzmz-default-theme-applied:${user}`;
            let applied = true;
            try {
                applied = localStorage.getItem(appliedKey) !== null;
                if (!applied) localStorage.setItem(appliedKey, '1');
            } catch {
                // storage unavailable: leave the theme alone
            }
            if (!applied && themeId === themes.default) {
                themeId = DZMZ_DEFAULT_THEME;
                core.transport.dispatch({
                    action: 'Ctx',
                    args: {
                        action: 'UpdateSettings',
                        args: { ...profile.settings, interfaceTheme: themeId },
                    },
                });
            }
            // also sets data-color-scheme (see src/themes.ts)
            themes.set(themeId);
        }

        if (typeof profile.settings?.gamepadSupport === 'boolean') {
            setGamepadSupportEnabled(profile.settings.gamepadSupport);
        }

        if (profile.settings?.quitOnClose && shell.state.windowClosed) {
            shell.send('quit');
        }
    }, [profile.settings, i18n, shell]);

    React.useEffect(() => {
        const onWindowFocus = () => {
            core.transport.dispatch({
                action: 'Ctx',
                args: {
                    action: 'PullAddonsFromAPI'
                }
            });
            core.transport.dispatch({
                action: 'Ctx',
                args: {
                    action: 'PullUserFromAPI',
                    args: {}
                }
            });
            core.transport.dispatch({
                action: 'Ctx',
                args: {
                    action: 'SyncLibraryWithAPI'
                }
            });
            core.transport.dispatch({
                action: 'Ctx',
                args: {
                    action: 'PullNotifications'
                }
            });
            core.transport.dispatch({
                action: 'Ctx',
                args: {
                    action: 'RemoteConfig',
                    args: {
                        action: 'Pull'
                    }
                }
            });
        };

        if (window.stremio_server_ipc_key) {
            core.transport.dispatch({
                action: 'StreamingServer',
                args: {
                    action: 'SetIpcKey',
                    args: window.stremio_server_ipc_key,
                },
            });
        }

        onWindowFocus();
        window.addEventListener('focus', onWindowFocus);

        return () => {
            window.removeEventListener('focus', onWindowFocus);
        };
    }, [core.transport]);

    return (
        <ServicesProvider services={services}>
            <ToastProvider className={styles['toasts-container']}>
                <TooltipProvider className={styles['tooltip-container']}>
                    <GamepadProvider enabled={gamepadSupportEnabled} onGuide={toggleGamepadModal}>
                        <ShortcutsProvider onShortcut={onShortcut}>
                            <FullscreenProvider>
                                <DiscordProvider>
                                    {
                                        shortcutModalOpen && <ShortcutsModal onClose={closeShortcutsModal}/>
                                    }
                                    {
                                        gamepadModalOpen && <GamepadModal onClose={closeGamepadModal}/>
                                    }
                                    <IntroSplash />
                                    <FriendsService />
                                    <FriendNotices />
                                    <RecommendMenu />
                                    <SearchParamsHandler />
                                    <DeepLinkHandler />
                                    <ShellOpenHandler />
                                    <MomentsIndexer />
                                    <UpdaterBanner className={styles['updater-banner-container']} />
                                    <ProfileSessionGate>
                                        <ProtectedRoutes />
                                    </ProfileSessionGate>
                                </DiscordProvider>
                            </FullscreenProvider>
                        </ShortcutsProvider>
                    </GamepadProvider>
                </TooltipProvider>
            </ToastProvider>
        </ServicesProvider>
    );
};

module.exports = withCoreSuspender(App);
