// Copyright (C) 2017-2023 Smart code 203358507

const React = require('react');
const { useParams, useNavigate } = require('react-router');
const { useSearchParams } = require('react-router-dom');
const classnames = require('classnames');
const debounce = require('lodash.debounce');
const { useTranslation } = require('react-i18next');
const { default: useRouteFocused } = require('stremio/common/useRouteFocused');
const { momentStartFor, clearMomentStart } = require('stremio/common/moments');
const { useCore } = require('stremio/core');
const { useServices, useGamepad } = require('stremio/services');
const { useContentGamepadNavigation } = require('stremio/services/GamepadNavigation');
const { useSettings, useProfile, useFullscreen, useBinaryState, useToast, useStreamingServer, withCoreSuspender, usePlatform, useShortcut, getKeyboardShortcutKey, getKeyboardShortcutKeys, useDiscord, EMPTY_DISCORD_TIMESTAMPS, getPlaybackDiscordActivity, useMediaQuery } = require('stremio/common');
const { EPG_PLAYER_NOW_REFRESH_INTERVAL, getEpgTimeRange, useLiveRefresh } = require('stremio/common/EPG');
const { default: toPath } = require('stremio-router/toPath');
const { useGoBack } = require('stremio-router');
const { Transition, ContextMenu, BottomSheet } = require('stremio/components');
const { default: PlayerNavBar } = require('stremio/components/FloatingNavBar/PlayerNavBar');
const { default: Buffering } = require('./Buffering');
const VolumeChangeIndicator = require('./VolumeChangeIndicator');
const Error = require('./Error');
const ControlBar = require('./ControlBar');
const NextVideoPopup = require('./NextVideoPopup');
const { default: CreditsRec } = require('./CreditsRec');
const { default: Soundtrack } = require('./Soundtrack');
const { detectCredits, getRememberedCredits, rememberCredits } = require('stremio/common/creditsDetect');
const StatisticsMenu = require('./StatisticsMenu');
const OptionsMenu = require('./OptionsMenu');
const { default: CastDevicesMenu } = require('./CastDevicesMenu');
const SubtitlesMenu = require('./SubtitlesMenu');
const { default: LiveSyncSubtitlesModal } = require('./SubtitlesMenu/LiveSync/LiveSync');
const { default: AudioMenu } = require('./AudioMenu');
const SpeedMenu = require('./SpeedMenu');
const { default: SideDrawerButton } = require('./SideDrawerButton');
const { default: SideDrawer } = require('./SideDrawer');
const usePlayer = require('./usePlayer');
const { default: usePlayOnDevice } = require('./usePlayOnDevice');
const { default: useCastDevice } = require('./useCastDevice');
const { default: useKeyboardSeek } = require('./useKeyboardSeek');
const { default: usePlaybackSpeedHold } = require('./usePlaybackSpeedHold');
const { default: useStatistics } = require('./useStatistics');
const useVideo = require('./useVideo');
const { default: useAudio } = require('./useAudio');
const { default: useSubtitles } = require('./useSubtitles');
const styles = require('./styles');
const Video = require('./Video');
const { default: Indicator } = require('./Indicator/Indicator');
const { IntroOutroPopup } = require('./IntroOutroPopup');
const { default: BingeCountdown } = require('./BingeCountdown');
const { PlayerPartyOverlay, usePartyPlayerSync } = require('stremio/components/WatchParty');
const { default: DzmzTools } = require('./DzmzTools');
const { releaseFromStream, getParty } = require('stremio/common/watchParty');
const { EMPTY_SEGMENTS, fetchSegments, getLearnedIntro, learnIntro } = require('stremio/common/skipSegments');
const { useExtras } = require('stremio/common/extras');
const { recordWatch, recordFinished } = require('stremio/common/stats');
const { DISMISS_INTRO_TIME, MINIMUM_OUTRO_DURATION } = require('stremio/common/CONSTANTS');
const { default: useMediaSession } = require('./useMediaSession');
const screenSizes = require('stremio/common/screen-sizes.less');

const GAMEPAD_HANDLER_ID = 'player';

const CAST_DEVICES_REFRESH_INTERVAL = 5000;
const TORRENT_METADATA_TIMEOUT_MS = 5000;

const SUBTITLES_SHEET_QUERY = `(orientation: portrait) and (max-width: ${screenSizes.minimum})`;
const SUBTITLES_PANEL_QUERY = `(orientation: landscape) and (max-width: ${screenSizes.xsmall}) and (max-height: ${screenSizes['phone-landscape-size']})`;

const Player = () => {
    const { stream, streamTransportUrl, metaTransportUrl, type, id, videoId } = useParams();
    const urlParams = React.useMemo(() => ({
        stream,
        streamTransportUrl,
        metaTransportUrl,
        type,
        id,
        videoId
    }), [stream, streamTransportUrl, metaTransportUrl, type, id, videoId]);
    const [queryParams] = useSearchParams();
    const navigate = useNavigate();
    const goBack = useGoBack();
    const { t } = useTranslation();
    const services = useServices();
    const core = useCore();
    const gamepad = useGamepad();
    const forceTranscoding = React.useMemo(() => {
        return queryParams.has('forceTranscoding');
    }, [queryParams]);
    const profile = useProfile();
    const [player, videoParamsChanged, streamStateChanged, timeChanged, seek, pausedChanged, ended, nextVideo, syncSubtitles] = usePlayer(urlParams);
    const [settings] = useSettings();
    const extras = useExtras();
    const streamingServer = useStreamingServer();
    const isTorrent = typeof player.selected?.stream.infoHash === 'string' ||
        player.selected?.stream.url?.startsWith('magnet:') === true;
    const streamingServerOffline = streamingServer.settings?.type === 'Err';
    const video = useVideo();
    const videoLoading = video.state.buffering || !video.state.loaded;
    // DZMZ: the picked moment was used: later plays start normally again
    React.useEffect(() => {
        if (video.state.loaded) clearMomentStart();
    }, [video.state.loaded]);
    const loadingStatisticsEnabled = settings.playerLoadingStatistics === true;
    const statistics = useStatistics(player, streamingServer, loadingStatisticsEnabled && videoLoading ? 1000 : 5000);
    const routeFocused = useRouteFocused();
    const platform = usePlatform();
    const toast = useToast();
    const discord = useDiscord();
    const discordTimestamps = React.useRef(EMPTY_DISCORD_TIMESTAMPS);

    const [seeking, setSeeking] = React.useState(false);

    const [casting, setCasting] = React.useState(() => {
        return services.chromecast.active && services.chromecast.transport.getCastState() === cast.framework.CastState.CONNECTED;
    });
    const playbackDevices = React.useMemo(() => streamingServer.playbackDevices !== null && streamingServer.playbackDevices.type === 'Ready' ? streamingServer.playbackDevices.content : [], [streamingServer]);

    const playerRef = React.useRef(null);
    const bufferingRef = React.useRef();
    const errorRef = React.useRef();

    const [immersed, setImmersed] = React.useState(true);
    const [skipIntroOutroType, setSkipIntroOutroType] = React.useState('intro');
    const setImmersedDebounced = React.useCallback(debounce(setImmersed, 3000), []);
    const barPressed = React.useRef(false);
    const [fullscreen, , , toggleFullscreen, , setVideoElement] = useFullscreen();

    React.useEffect(() => {
        const el = video.containerRef.current?.querySelector('video');
        setVideoElement(el || null);
        return () => setVideoElement(null);
    }, [video.state.manifest]);

    const [optionsMenuOpen, , closeOptionsMenu, toggleOptionsMenu] = useBinaryState(false);
    const [subtitlesMenuOpen, , closeSubtitlesMenu, toggleSubtitlesMenu] = useBinaryState(false);
    const subtitlesSheet = useMediaQuery(SUBTITLES_SHEET_QUERY);
    const subtitlesPanel = useMediaQuery(SUBTITLES_PANEL_QUERY);
    const subtitlesRaised = subtitlesSheet && subtitlesMenuOpen;
    const [liveSyncMenuOpen, openLiveSyncMenu, closeLiveSyncMenu] = useBinaryState(false);
    const [audioMenuOpen, , closeAudioMenu, toggleAudioMenu] = useBinaryState(false);
    const [speedMenuOpen, , closeSpeedMenu, toggleSpeedMenu] = useBinaryState(false);
    const [statisticsMenuOpen, openStatisticsMenu, closeStatisticsMenu, toggleStatisticsMenu] = useBinaryState(false);
    const [castDevicesMenuOpen, , closeCastDevicesMenu, toggleCastDevicesMenu] = useBinaryState(false);
    const metaItemContent = player.metaItem !== null && player.metaItem.type === 'Ready' ? player.metaItem.content : null;

    const isEpg = (player.live ?? null) !== null;
    // DZMZ Binge mode: skips intros, then a short countdown to the next episode
    const bingeOn = extras.binge && !isEpg;
    const currentEpgVideo = player.live?.currentProgram ?? null;
    const upcomingVideo = isEpg ? player.live?.nextProgram ?? null : player.nextVideo;
    const epgNow = useLiveRefresh('Player', 'player', isEpg, EPG_PLAYER_NOW_REFRESH_INTERVAL);
    const livePlayback = isEpg || video.state.live !== null;
    const seekStart = livePlayback ? video.state.live?.start : 0;
    const seekEnd = livePlayback ? video.state.live?.end : video.state.duration;
    const canSeek = Number.isFinite(seekStart) && Number.isFinite(seekEnd) && seekEnd > seekStart && Number.isFinite(video.state.time);
    const [introOutroPopupOpen, openIntroOutroPopup, closeIntroOutroPopup] = useBinaryState(false);
    const [nextVideoPopupDismissal, setNextVideoPopupDismissal] = React.useState(null);
    const nextVideoPopupDismissed = nextVideoPopupDismissal !== null && nextVideoPopupDismissal.stream === video.state.stream &&
        (!isEpg || nextVideoPopupDismissal.programId === currentEpgVideo?.id);
    const outro = Number.isFinite(player.introOutro?.outro) && Number.isFinite(video.state.duration) &&
        player.introOutro.outro > 0 && video.state.duration - player.introOutro.outro >= MINIMUM_OUTRO_DURATION ?
        player.introOutro.outro : null;
    const liveEpgRange = currentEpgVideo === null ? null : getEpgTimeRange(currentEpgVideo);
    const nextVideoRemainingTime = isEpg ?
        liveEpgRange === null ? null : liveEpgRange.endTime - epgNow
        :
        video.state.time === null || video.state.duration === null ? null : video.state.duration - video.state.time;
    const nextVideoPopupOpen = upcomingVideo !== null && !bingeOn &&
        !nextVideoPopupDismissed && settings.bingeWatching && settings.nextVideoNotificationDuration > 0 &&
        ((outro !== null && video.state.time !== null && video.state.time >= outro) ||
            (nextVideoRemainingTime !== null && nextVideoRemainingTime > 0 &&
                nextVideoRemainingTime <= settings.nextVideoNotificationDuration));
    const [sideDrawerOpen, , closeSideDrawer, toggleSideDrawer] = useBinaryState(false);
    const [buttonsMenuOpen, , closeButtonsMenu, toggleButtonsMenu] = useBinaryState(false);

    const menusOpen = React.useMemo(() => {
        return optionsMenuOpen || subtitlesMenuOpen || liveSyncMenuOpen || audioMenuOpen || speedMenuOpen || statisticsMenuOpen || castDevicesMenuOpen || sideDrawerOpen || buttonsMenuOpen || nextVideoPopupOpen;
    }, [optionsMenuOpen, subtitlesMenuOpen, liveSyncMenuOpen, audioMenuOpen, speedMenuOpen, statisticsMenuOpen, castDevicesMenuOpen, sideDrawerOpen, buttonsMenuOpen, nextVideoPopupOpen]);

    const closeMenus = React.useCallback(() => {
        closeOptionsMenu();
        closeSubtitlesMenu();
        closeLiveSyncMenu();
        closeAudioMenu();
        closeSpeedMenu();
        closeStatisticsMenu();
        closeCastDevicesMenu();
        closeSideDrawer();
        closeButtonsMenu();
    }, []);

    const castDevices = React.useMemo(() => {
        return playbackDevices
            .filter(({ type }) => type === 'chromecast' || type === 'tv')
            .sort((a, b) => a.type === b.type ? 0 : a.type === 'chromecast' ? -1 : 1);
    }, [playbackDevices]);
    const [castDevicesSearching, setCastDevicesSearching] = React.useState(false);
    const castDevicesLoading = platform.shell.active && (castDevicesSearching || (streamingServer.playbackDevices !== null && streamingServer.playbackDevices.type === 'Loading'));
    const { streamingUrl: castStreamingUrl } = usePlayOnDevice(player.selected?.stream ?? null);
    const shellCastSupported = platform.shell.active && castStreamingUrl !== null;
    const refreshCastDevices = React.useCallback(() => {
        if (platform.shell.active) {
            core.transport.dispatch({
                action: 'StreamingServer',
                args: {
                    action: 'RefreshPlaybackDevices',
                }
            });
        }
    }, [platform.shell.active]);
    React.useEffect(() => {
        if (castDevicesMenuOpen && platform.shell.active) {
            setCastDevicesSearching(true);
            refreshCastDevices();
            const interval = setInterval(refreshCastDevices, CAST_DEVICES_REFRESH_INTERVAL);
            const timeout = setTimeout(() => setCastDevicesSearching(false), CAST_DEVICES_REFRESH_INTERVAL);
            return () => {
                clearInterval(interval);
                clearTimeout(timeout);
                setCastDevicesSearching(false);
            };
        }
    }, [castDevicesMenuOpen, refreshCastDevices]);

    const onAudioTrackSelected = useAudio({
        player,
        video,
        settings,
        streamStateChanged,
    });

    const {
        streamSubtitles,
        allSubtitleTracks,
        extraSubtitleTracks,
        selectedExtraSubtitleTrackId,
        subtitlesMenuProps,
        liveSyncMenuProps,
        subtitlesLoading,
    } = useSubtitles({
        player,
        video,
        settings,
        addons: profile.addons,
        hasPremium: profile.hasPremium,
        streamStateChanged,
        syncSubtitles,
        menusOpen,
        closeMenus,
        closeSubtitlesMenu,
        toggleSubtitlesMenu,
        closeButtonsMenu,
        openLiveSyncMenu,
    });

    const playingOnExternalDevice = React.useRef(false);
    const skipIntroPopupDismissed = React.useRef(false);
    const { castToDevice, stopBeforeLocalPlay, isCasting } = useCastDevice(castStreamingUrl, streamingServer.casting, video, playingOnExternalDevice);
    const onCastDeviceSelected = (deviceId) => {
        castToDevice(deviceId);
        closeCastDevicesMenu();
    };
    const [error, setError] = React.useState(null);

    const VIDEO_SCALES = ['contain', 'cover', 'fill'];
    const VIDEO_SCALE_LABELS = { contain: t('PLAYER_SCALE_FIT'), cover: t('PLAYER_SCALE_CROP'), fill: t('PLAYER_SCALE_STRETCH') };

    const {
        start: startPlaybackSpeedHold,
        finish: finishPlaybackSpeedHold,
        cancel: cancelPlaybackSpeedHold,
        isActive: isPlaybackSpeedHoldActive,
        consumeClick: consumePlaybackSpeedHoldClick,
    } = usePlaybackSpeedHold(routeFocused && !menusOpen, video.state.stream, video.state.playbackSpeed, video.setPlaybackSpeed);
    const detailsHold = React.useRef(null);
    const controlBarRef = React.useRef(null);

    const HOLD_DELAY = 400;

    const handleNextVideoNavigation = React.useCallback((deepLinks, bingeWatching, ended) => {
        if (ended) {
            if (bingeWatching) {
                if (deepLinks.player) {
                    navigate(toPath(deepLinks.player), { replace: true });
                } else if (deepLinks.metaDetailsStreams) {
                    navigate(toPath(deepLinks.metaDetailsStreams), { replace: true });
                }
            } else {
                goBack();
            }

        } else {
            if (deepLinks.player) {
                navigate(toPath(deepLinks.player), { replace: true });
            } else if (deepLinks.metaDetailsStreams) {
                navigate(toPath(deepLinks.metaDetailsStreams), { replace: true });
            }
        }
    }, [navigate, goBack]);

    const onEnded = React.useCallback(() => {
        ended();

        if (isEpg) {
            return;
        }

        if (player.nextVideo !== null) {
            nextVideo();

            const deepLinks = player.nextVideo.deepLinks;
            handleNextVideoNavigation(deepLinks, profile.settings.bingeWatching, true);
        } else {
            goBack();
        }
    }, [isEpg, player.nextVideo, profile.settings.bingeWatching, handleNextVideoNavigation, ended, nextVideo, goBack]);

    const onError = React.useCallback((error) => {
        console.error('Player', error);
        if (error.critical) {
            setError(error);
        } else {
            toast.show({
                type: 'error',
                title: t('ERROR'),
                message: t('PLAYER_VIDEO_ERROR_' + error.code, { defaultValue: error.message }),
                timeout: 3000
            });
        }
    }, [t, toast]);

    const onPlayRequested = React.useCallback(() => {
        setSeeking(false);
        if (stopBeforeLocalPlay()) return;
        playingOnExternalDevice.current = false;
        video.setPaused(false);
    }, []);

    const onPlayRequestedDebounced = React.useCallback(debounce(onPlayRequested, 200), []);

    const onPauseRequested = React.useCallback(() => {
        video.setPaused(true);
    }, []);

    const onPauseRequestedDebounced = React.useCallback(debounce(onPauseRequested, 200), []);
    const onMuteRequested = React.useCallback(() => {
        video.setMuted(true);
    }, []);

    const onUnmuteRequested = React.useCallback(() => {
        video.setMuted(false);
    }, []);

    const onVolumeChangeRequested = React.useCallback((volume) => {
        video.setVolume(volume);
    }, []);

    const commitSeek = React.useCallback((time) => {
        if (!canSeek) {
            return;
        }
        const target = Math.max(seekStart, Math.min(seekEnd, time));
        video.setTime(target);
        seek(target, video.state.duration, video.state.manifest?.name);
    }, [canSeek, seekStart, seekEnd, video.state.duration, video.state.manifest]);
    const {
        time: keyboardSeekTime,
        seekBy: seekByKeyboard,
        seekTo: onSeekRequested,
        cancel: cancelKeyboardSeek,
        flush: flushKeyboardSeek,
        release: releaseKeyboardSeek,
    } = useKeyboardSeek({
        time: video.state.time,
        duration: seekEnd,
        minimum: seekStart,
        onSeek: commitSeek,
        setSeeking,
    });
    const onKeyboardSeekRequested = React.useCallback((offset) => {
        if (!canSeek) {
            return;
        }
        setImmersedDebounced.cancel();
        setImmersed(false);
        seekByKeyboard(offset);
    }, [canSeek, seekByKeyboard]);
    const overlayHidden = React.useMemo(() => {
        return keyboardSeekTime === null && immersed && !casting && video.state.paused !== null && !video.state.paused && !menusOpen;
    }, [keyboardSeekTime, immersed, casting, video.state.paused, menusOpen]);

    React.useEffect(() => {
        if (!video.state.manifest?.props.includes('subtitlesOffsetMinimum')) {
            return;
        }

        const videoContainerElement = video.containerRef.current;
        const controlBarElement = controlBarRef.current;
        if (!videoContainerElement || !controlBarElement) {
            return;
        }

        const updateSubtitlesOffsetMinimum = () => {
            const videoHeight = videoContainerElement.getBoundingClientRect().height;
            const controlBarHeight = overlayHidden || subtitlesRaised ? 0 : controlBarElement.getBoundingClientRect().height;
            const offsetMinimum = videoHeight > 0 ? Math.ceil(controlBarHeight / videoHeight * 100) : 0;
            video.setSubtitlesOffsetMinimum(offsetMinimum);
        };

        updateSubtitlesOffsetMinimum();

        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateSubtitlesOffsetMinimum);
            return () => window.removeEventListener('resize', updateSubtitlesOffsetMinimum);
        }

        const resizeObserver = new ResizeObserver(updateSubtitlesOffsetMinimum);
        resizeObserver.observe(videoContainerElement);
        resizeObserver.observe(controlBarElement);
        return () => resizeObserver.disconnect();
    }, [overlayHidden, subtitlesRaised, video.state.manifest, video.setSubtitlesOffsetMinimum]);

    const onPlaybackSpeedChanged = React.useCallback((speed) => {
        video.setPlaybackSpeed(speed);
        streamStateChanged({ playbackSpeed: speed });
    }, [video.setPlaybackSpeed, streamStateChanged]);

    const onVideoScaleChanged = React.useCallback(() => {
        const currentScale = video.state.videoScale || 'contain';
        const currentIndex = VIDEO_SCALES.indexOf(currentScale);
        const nextScale = VIDEO_SCALES[(currentIndex + 1) % VIDEO_SCALES.length];
        video.setVideoScale(nextScale);
        streamStateChanged({ videoScale: nextScale });
    }, [video.state.videoScale, video.setVideoScale, streamStateChanged]);

    const onDismissNextVideoPopup = React.useCallback(() => {
        setNextVideoPopupDismissal({ stream: video.state.stream, programId: currentEpgVideo?.id });
    }, [video.state.stream, currentEpgVideo?.id]);

    const onIntroOutroButtonClicked = React.useCallback(() => {
        skipIntroOutroType === 'intro' ?
            onSeekRequested(player.introOutro.intro.to)
            : onSeekRequested(video.state.duration);
        if (skipIntroOutroType === 'outro') onDismissNextVideoPopup();
        closeIntroOutroPopup();
    }, [skipIntroOutroType, player.introOutro, video.state.duration, onSeekRequested, onDismissNextVideoPopup, closeIntroOutroPopup]);

    const onDismissIntroOutroPopup = React.useCallback(() => {
        closeIntroOutroPopup();
        if (skipIntroOutroType === 'intro') {
            skipIntroPopupDismissed.current = true;
        } else {
            onDismissNextVideoPopup();
        }
    }, [skipIntroOutroType, onDismissNextVideoPopup, closeIntroOutroPopup]);

    const onNextVideoRequested = React.useCallback(() => {
        if (isEpg) {
            return;
        }

        if (player.nextVideo !== null) {
            closeIntroOutroPopup();
            cancelKeyboardSeek();
            nextVideo();

            const deepLinks = player.nextVideo.deepLinks;
            handleNextVideoNavigation(deepLinks, profile.settings.bingeWatching, false);
        }
    }, [player.nextVideo, isEpg, handleNextVideoNavigation, profile.settings, cancelKeyboardSeek, nextVideo]);

    const onVideoClick = React.useCallback(() => {
        if (video.state.paused !== null && !consumePlaybackSpeedHoldClick()) {
            if (video.state.paused) {
                onPlayRequestedDebounced();
            } else {
                onPauseRequestedDebounced();
            }
        }
    }, [video.state.paused, consumePlaybackSpeedHoldClick, onPlayRequestedDebounced, onPauseRequestedDebounced]);

    const onVideoDoubleClick = React.useCallback(() => {
        onPlayRequestedDebounced.cancel();
        onPauseRequestedDebounced.cancel();
        toggleFullscreen();
    }, [toggleFullscreen]);

    const onContainerMouseDown = React.useCallback((event) => {
        if (!event.nativeEvent.optionsMenuClosePrevented) {
            closeOptionsMenu();
        }
        if (!subtitlesSheet && !event.nativeEvent.subtitlesMenuClosePrevented) {
            closeSubtitlesMenu();
        }
        if (!event.nativeEvent.liveSyncMenuClosePrevented) {
            closeLiveSyncMenu();
        }
        if (!event.nativeEvent.audioMenuClosePrevented) {
            closeAudioMenu();
        }
        if (!event.nativeEvent.speedMenuClosePrevented) {
            closeSpeedMenu();
        }
        if (!event.nativeEvent.statisticsMenuClosePrevented) {
            closeStatisticsMenu();
        }
        if (!event.nativeEvent.castDevicesMenuClosePrevented) {
            closeCastDevicesMenu();
        }

        closeSideDrawer();
    }, [subtitlesSheet]);

    const onContainerMouseMove = React.useCallback(() => {
        setImmersed(false);
        if (!barPressed.current) {
            setImmersedDebounced(true);
        }
    }, []);

    const onContainerMouseLeave = React.useCallback(() => {
        setImmersedDebounced.cancel();
        setImmersed(true);
    }, []);

    const onBarMouseDown = React.useCallback((event) => {
        if (event.button !== 0) return;

        barPressed.current = true;
        setImmersedDebounced.cancel();
        setImmersed(false);
    }, []);

    const onPlayPause = React.useCallback(() => {
        if (!menusOpen && !nextVideoPopupOpen && video.state.paused !== null) {
            if (video.state.paused) {
                onPlayRequested();
                setSeeking(false);
            } else {
                onPauseRequested();
            }
        }
    }, [menusOpen, nextVideoPopupOpen, video.state.paused]);

    const onSeekPrev = React.useCallback((event) => {
        if (canSeek && !menusOpen && !nextVideoPopupOpen && video.state.time !== null) {
            const seekDuration = event?.shiftKey ? settings.seekShortTimeDuration : settings.seekTimeDuration;
            const seekTime = video.state.time - seekDuration;
            setSeeking(true);
            onSeekRequested(Math.max(seekTime, 0));
        }
    }, [canSeek, menusOpen, nextVideoPopupOpen, video.state.time]);

    const onSeekNext = React.useCallback((event) => {
        if (canSeek && !menusOpen && !nextVideoPopupOpen && video.state.time !== null) {
            const seekDuration = event?.shiftKey ? settings.seekShortTimeDuration : settings.seekTimeDuration;
            setSeeking(true);
            onSeekRequested(video.state.time + seekDuration);
        }
    }, [canSeek, menusOpen, nextVideoPopupOpen, video.state.time]);

    const onVolumeUp = React.useCallback(() => {
        if (!menusOpen && !nextVideoPopupOpen && video.state.volume !== null) {
            onVolumeChangeRequested(Math.min(video.state.volume + 5, 200));
        }
    }, [menusOpen, nextVideoPopupOpen, video.state.volume]);

    const onVolumeDown = React.useCallback(() => {
        if (!menusOpen && !nextVideoPopupOpen && video.state.volume !== null) {
            onVolumeChangeRequested(Math.max(video.state.volume - 5, 0));
        }
    }, [menusOpen, nextVideoPopupOpen, video.state.volume]);

    const onGamepadSeekAndVol = React.useCallback((axis) => {
        switch(axis) {
            case 'left': {
                onSeekPrev();
                break;
            }
            case 'right': {
                onSeekNext();
                break;
            }
            case 'up': {
                onVolumeUp();
                break;
            }
            case 'down': {
                onVolumeDown();
                break;
            }
        }
    }, [onSeekPrev, onSeekNext, onVolumeUp, onVolumeDown]);

    useContentGamepadNavigation(playerRef, GAMEPAD_HANDLER_ID);

    React.useEffect(() => {
        gamepad?.on('buttonX', GAMEPAD_HANDLER_ID, onPlayPause);
        gamepad?.on('analogRight', GAMEPAD_HANDLER_ID, onGamepadSeekAndVol);

        return () => {
            gamepad?.off('buttonX', GAMEPAD_HANDLER_ID);
            gamepad?.off('analogRight', GAMEPAD_HANDLER_ID);
        };
    }, [onPlayPause, onGamepadSeekAndVol]);

    const [torrentMetadataTimedOutFor, setTorrentMetadataTimedOutFor] = React.useState(null);
    const torrentMetadataTimedOut = torrentMetadataTimedOutFor === player.selected;
    const waitingForTorrentEpisode = !torrentMetadataTimedOut && player.metaItem?.type === 'Loading' &&
        !casting && streamingServer.baseUrl !== null &&
        player.selected?.streamRequest?.path?.type === 'series' &&
        typeof player.selected.stream.infoHash === 'string' &&
        (player.selected.stream.fileIdx === null || typeof player.selected.stream.fileIdx === 'undefined') &&
        !player.selected.stream.fileMustInclude?.length;

    React.useEffect(() => {
        if (!waitingForTorrentEpisode) return;
        const timeout = setTimeout(() => setTorrentMetadataTimedOutFor(player.selected), TORRENT_METADATA_TIMEOUT_MS);
        return () => clearTimeout(timeout);
    }, [player.selected, waitingForTorrentEpisode]);

    React.useEffect(() => {
        setError(null);
        cancelKeyboardSeek();
        video.unload();

        if (player.selected && player.stream?.type === 'Ready' && streamingServer.settings?.type !== 'Loading' && !waitingForTorrentEpisode) {
            video.load({
                stream: {
                    ...player.stream.content,
                    subtitles: streamSubtitles
                },
                autoplay: true,
                // DZMZ: picked a moment in search -> start right there
                time: momentStartFor(player.selected.streamRequest?.path?.id) ?? (!isEpg && player.libraryItem !== null &&
                    player.selected.streamRequest !== null &&
                    player.selected.streamRequest.path !== null &&
                    player.libraryItem.state.video_id === player.selected.streamRequest.path.id ?
                    player.libraryItem.state.timeOffset
                    :
                    0),
                forceTranscoding: forceTranscoding || casting,
                maxAudioChannels: settings.surroundSound ? 32 : 2,
                audioPassthrough: platform.shell.capabilities.audioPassthrough ? settings.audioPassthrough : undefined,
                hardwareDecoding: settings.hardwareDecoding,
                assSubtitlesStyling: settings.assSubtitlesStyling,
                gpuVideoProcessing: settings.gpuVideoProcessing && platform.shell.capabilities.gpuVideoProcessing,
                videoMode: settings.videoMode,
                platform: platform.name,
                streamingServerURL: streamingServer.baseUrl ?
                    casting ?
                        streamingServer.baseUrl
                        :
                        streamingServer.selected.transportUrl
                    :
                    null,
                seriesInfo: torrentMetadataTimedOut ? null : player.seriesInfo,
                mediaTitle: player.title,
            }, {
                chromecastTransport: services.chromecast.active ? services.chromecast.transport : null,
                shellTransport: platform.shell.active ? platform.shell : null,
            });
        }
    }, [streamingServer.baseUrl, player.selected, player.stream, streamSubtitles, forceTranscoding, casting, cancelKeyboardSeek, waitingForTorrentEpisode]);

    React.useEffect(() => {
        !seeking && timeChanged(video.state.time, video.state.duration, video.state.manifest?.name);
    }, [video.state.time, video.state.duration, video.state.manifest, seeking]);

    React.useEffect(() => {
        if (playingOnExternalDevice.current && video.state.paused === false) {
            onPauseRequested();
        } else if (video.state.paused !== null) {
            pausedChanged(video.state.paused);
        }
    }, [video.state.paused]);

    React.useEffect(() => {
        videoParamsChanged(video.state.videoParams);
    }, [video.state.videoParams]);

    React.useEffect(() => {
        if (video.state.time !== null && video.state.duration !== null && player.introOutro !== null && player.seriesInfo !== null) {
            const from = player.introOutro?.intro?.from;
            const to = player.introOutro?.intro?.to;
            const time = video.state.time;

            if (!skipIntroPopupDismissed.current && from !== null && (time >= from && time < to && time < (from + DISMISS_INTRO_TIME))) {
                setSkipIntroOutroType('intro');
                openIntroOutroPopup();
            } else if (from !== null && (time > (from + DISMISS_INTRO_TIME) && time < outro)) {
                closeIntroOutroPopup();
            } else if (outro !== null && time >= outro) {
                if (!settings.bingeWatching || player.nextVideo === null) {
                    if (!nextVideoPopupDismissed) {
                        setSkipIntroOutroType('outro');
                        openIntroOutroPopup();
                    }
                }
            } else {
                closeIntroOutroPopup();
            }
        } else {
            closeIntroOutroPopup();
        }
    }, [player.nextVideo, player.seriesInfo, video.state.time, video.state.duration, player.introOutro, outro, settings.bingeWatching, nextVideoPopupDismissed, openIntroOutroPopup, closeIntroOutroPopup]);

    // ---------------- DZMZ: watch stats ----------------
    // watch party: share and follow play/pause/seeking (only the title and position are shared, never the stream)
    const partyWatching = React.useMemo(() => {
        if (metaItemContent === null || isEpg) {
            return null;
        }

        return {
            type: metaItemContent.type,
            id: metaItemContent.id,
            videoId: typeof videoId === 'string' ? videoId : null,
            title: typeof player.title === 'string' && player.title.length > 0 ? player.title : metaItemContent.name,
            poster: metaItemContent.poster ?? null,
            release: releaseFromStream(player.selected?.stream ?? null),
        };
    }, [metaItemContent, isEpg, videoId, player.title, player.selected]);
    usePartyPlayerSync(video, partyWatching);
    const statsTitle = React.useMemo(() => {
        if (metaItemContent === null || isEpg) {
            return null;
        }

        return {
            id: metaItemContent.id,
            type: metaItemContent.type,
            name: metaItemContent.name,
            poster: metaItemContent.poster ?? null,
            genres: (metaItemContent.links ?? []).filter((link) => link.category === 'Genres').map((link) => link.name),
        };
    }, [metaItemContent, isEpg]);
    const statsLastTimeRef = React.useRef(null);
    const statsPendingRef = React.useRef(0);
    React.useEffect(() => {
        const time = video.state.time;
        const last = statsLastTimeRef.current;
        statsLastTimeRef.current = time;
        if (statsTitle === null || time === null || video.state.paused !== false) {
            return;
        }

        if (last !== null && time > last && time - last < 10000) {
            statsPendingRef.current += (time - last) / 1000;
        }
        if (statsPendingRef.current >= 15) {
            recordWatch(statsTitle, statsPendingRef.current);
            statsPendingRef.current = 0;
        }
        if (video.state.duration !== null && video.state.duration > 0 && time / video.state.duration >= 0.9) {
            recordFinished(statsTitle, videoId ?? statsTitle.id);
        }
    }, [video.state.time]);
    React.useEffect(() => () => {
        if (statsTitle !== null && statsPendingRef.current >= 1) {
            recordWatch(statsTitle, statsPendingRef.current);
        }
        statsPendingRef.current = 0;
    }, [statsTitle]);

    // ---------------- DZMZ: skip intros / recaps, find the credits ----------------
    const skipMetaId = !isEpg && player.seriesInfo !== null ? metaItemContent?.id ?? null : null;
    const skipSeason = player.seriesInfo?.season ?? null;
    const skipEpisode = player.seriesInfo?.episode ?? null;
    const skipDurationMinute = video.state.duration !== null ? Math.round(video.state.duration / 60000) : null;
    const [dbSegments, setDbSegments] = React.useState(EMPTY_SEGMENTS);
    React.useEffect(() => {
        setDbSegments(EMPTY_SEGMENTS);
        if (skipMetaId === null || skipDurationMinute === null) {
            return;
        }

        let cancelled = false;
        fetchSegments(skipMetaId, skipSeason, skipEpisode, video.state.duration).then((segments) => {
            if (!cancelled) setDbSegments(segments);
        });
        return () => {
            cancelled = true;
        };
    }, [skipMetaId, skipSeason, skipEpisode, skipDurationMinute]);

    const skipPlan = React.useMemo(() => {
        const stremioIntro = player.introOutro?.intro;
        let intro = null;
        let introSource = null;
        if (stremioIntro && Number.isFinite(stremioIntro.from) && Number.isFinite(stremioIntro.to) && stremioIntro.to > stremioIntro.from) {
            intro = { start: stremioIntro.from, end: stremioIntro.to };
            introSource = 'stremio';
        } else if (dbSegments.intro.length > 0) {
            intro = dbSegments.intro[0];
            introSource = 'database';
        } else if (skipMetaId !== null) {
            intro = getLearnedIntro(skipMetaId, skipSeason);
            introSource = intro ? 'learned' : null;
        }
        const recap = dbSegments.recap.length > 0 ? dbSegments.recap[0] : null;
        const dbCredits = dbSegments.credits.find((segment) => video.state.duration === null || segment.start > video.state.duration * 0.6);
        const creditsStart = outro !== null ? outro : dbCredits ? dbCredits.start : null;
        return { intro, introSource, recap, creditsStart };
    }, [player.introOutro, dbSegments, skipMetaId, skipSeason, outro, video.state.duration]);

    // ---------------- DZMZ: end-credits suggestion for movies ----------------
    // at the credits the picture shrinks to the top right and a movie like this one is suggested
    const creditsMovie = !isEpg && player.seriesInfo === null && metaItemContent?.type === 'movie' && typeof metaItemContent?.id === 'string' && /^tt\d+$/.test(metaItemContent.id) ?
        metaItemContent : null;
    const [movieCredits, setMovieCredits] = React.useState(null);
    React.useEffect(() => {
        setMovieCredits(null);
        if (creditsMovie === null || skipDurationMinute === null || extras.creditsRec === false) return;
        let cancelled = false;
        fetchSegments(creditsMovie.id, null, null, video.state.duration).then((segments) => {
            if (cancelled) return;
            const found = segments.credits.find((segment) => video.state.duration === null || segment.start > video.state.duration * 0.6);
            setMovieCredits(found ? found.start : null);
        });
        return () => {
            cancelled = true;
        };
    }, [creditsMovie && creditsMovie.id, skipDurationMinute, extras.creditsRec]);
    // found by looking at the picture and the subtitles (from halfway through the movie, in the
    // background), remembered per movie so a rewatch knows right away
    const [detectedCredits, setDetectedCredits] = React.useState(null);
    const creditsDetectKey = creditsMovie !== null && video.state.duration !== null ? `${creditsMovie.id}|${Math.round(video.state.duration / 60000)}` : null;
    React.useEffect(() => {
        setDetectedCredits(creditsMovie !== null && video.state.duration !== null ? getRememberedCredits(creditsMovie.id, video.state.duration) : null);
    }, [creditsDetectKey]);
    const creditsDetectStarted = React.useRef(null);
    const pastHalf = video.state.time !== null && video.state.duration !== null && video.state.time >= video.state.duration * 0.5;
    React.useEffect(() => {
        if (creditsMovie === null || video.state.duration === null || video.state.duration < 40 * 60 * 1000 || extras.creditsRec === false) return;
        if (!pastHalf || movieCredits !== null || detectedCredits !== null || creditsDetectStarted.current === creditsDetectKey) return;
        creditsDetectStarted.current = creditsDetectKey;
        const stream = video.state.stream ?? player.selected?.stream ?? null;
        const streamUrl = stream && typeof stream.url === 'string' && /^https?:/i.test(stream.url) ?
            stream.url
            : stream && typeof stream.infoHash === 'string' ?
                `http://127.0.0.1:11470/${stream.infoHash.toLowerCase()}/${Number.isInteger(stream.fileIdx) ? stream.fileIdx : -1}`
                : null;
        const movieId = creditsMovie.id;
        const duration = video.state.duration;
        detectCredits({ streamUrl, durationMs: duration, subtitles: extraSubtitleTracks ?? [] }).then((start) => {
            if (start === null) return;
            rememberCredits(movieId, duration, start);
            setDetectedCredits(start);
        });
    }, [creditsDetectKey, pastHalf, movieCredits, detectedCredits, extras.creditsRec]);
    // credits database first, then what was found, then a guess: the last 4% (3 to 5 minutes)
    const creditsAt = creditsMovie !== null && video.state.duration !== null && video.state.duration > 40 * 60 * 1000 ?
        (movieCredits ?? detectedCredits ?? (outro !== null ? outro : video.state.duration - Math.min(5 * 60000, Math.max(3 * 60000, video.state.duration * 0.04))))
        : null;
    const [creditsDismissedFor, setCreditsDismissedFor] = React.useState(null);
    const creditsKey = creditsMovie !== null ? `${creditsMovie.id}|${video.state.stream?.url ?? video.state.stream?.infoHash ?? ''}` : null;
    const creditsRecOpen = extras.creditsRec !== false && creditsAt !== null && creditsKey !== creditsDismissedFor &&
        video.state.time !== null && video.state.time >= creditsAt && video.state.time < video.state.duration - 1500 && error === null;
    const inShell = Boolean(globalThis?.chrome?.webview);
    React.useEffect(() => {
        if (!inShell) return undefined;
        // Stremio's own player draws the picture behind the page: ask it to shrink and move it
        const mpvSet = (name, value) => {
            try {
                globalThis.chrome.webview.postMessage(JSON.stringify({ id: 0, type: 6, args: ['mpv-set-prop', [name, value]] }));
            } catch (_) {
                // not in Stremio
            }
        };
        if (creditsRecOpen) {
            mpvSet('video-zoom', Math.log2(0.34));
            mpvSet('video-align-x', 1);
            mpvSet('video-align-y', -1);
        } else {
            mpvSet('video-zoom', 0);
            mpvSet('video-align-x', 0);
            mpvSet('video-align-y', 0);
        }
        return undefined;
    }, [creditsRecOpen, inShell]);
    React.useEffect(() => () => {
        // leaving the player: the picture back to normal
        if (!globalThis?.chrome?.webview) return;
        ['video-zoom', 'video-align-x', 'video-align-y'].forEach((name) => {
            try {
                globalThis.chrome.webview.postMessage(JSON.stringify({ id: 0, type: 6, args: ['mpv-set-prop', [name, 0]] }));
            } catch (_) {
                // not in Stremio
            }
        });
    }, []);
    const dismissCreditsRec = React.useCallback(() => setCreditsDismissedFor(creditsKey), [creditsKey]);
    const watchCreditsRec = React.useCallback((id) => {
        setCreditsDismissedFor(creditsKey);
        window.location.hash = `#/metadetails/movie/${encodeURIComponent(id)}`;
    }, [creditsKey]);

    // intro skipping is part of binge mode: only when binge mode is on and this switch too
    const autoSkip = bingeOn && extras.skipIntro;
    const autoSeekAtRef = React.useRef(0);
    // jump straight there (not through the keyboard-seek preview, which can drop a jump while the video settles)
    const jumpTo = React.useCallback((time) => {
        autoSeekAtRef.current = Date.now();
        if (canSeek) {
            commitSeek(time);
        } else {
            video.setTime(time);
        }
    }, [canSeek, commitSeek]);
    // per stream: how many times each part was skipped and when (to retry if the jump did not land)
    const skippedRef = React.useRef({ stream: null, tries: {} });
    const [skipNotice, setSkipNotice] = React.useState(null);
    const activeSkip = React.useMemo(() => {
        const time = video.state.time;
        if (time === null) return null;
        const pieces = [['recap', skipPlan.recap], ['intro', skipPlan.intro]];
        for (const [name, segment] of pieces) {
            if (!segment) continue;
            const end = segment.end ?? video.state.duration;
            if (end !== null && time >= segment.start && time < end - 1500) return { name, end, start: segment.start };
        }
        return null;
    }, [video.state.time, video.state.duration, skipPlan]);
    React.useEffect(() => {
        if (skippedRef.current.stream !== video.state.stream) {
            skippedRef.current = { stream: video.state.stream, tries: {} };
        }
        if (!autoSkip || activeSkip === null || video.state.time === null) {
            return;
        }

        const tries = skippedRef.current.tries[activeSkip.name] ?? { count: 0, at: 0, back: video.state.time, undone: false };
        if (tries.undone) return;
        // still inside the part: first try, or the last jump did not land after 2.5 s (max 4 tries)
        if (tries.count >= 4 || (tries.count > 0 && Date.now() - tries.at < 2500)) return;
        skippedRef.current.tries[activeSkip.name] = { ...tries, count: tries.count + 1, at: Date.now() };
        jumpTo(activeSkip.end);
        if (tries.count === 0) {
            setSkipNotice({ name: activeSkip.name, label: activeSkip.name === 'intro' ? 'Skipped the intro' : 'Skipped the recap', back: tries.back, id: Date.now() });
        }
    }, [autoSkip, activeSkip, video.state.stream, video.state.time]);
    React.useEffect(() => {
        if (skipNotice === null) return;
        const timeout = setTimeout(() => setSkipNotice(null), 4000);
        return () => clearTimeout(timeout);
    }, [skipNotice]);
    const onSkipNow = React.useCallback(() => {
        if (activeSkip === null) return;
        jumpTo(activeSkip.end);
    }, [activeSkip, jumpTo]);
    const onSkipUndo = React.useCallback(() => {
        if (skipNotice === null) return;
        const tries = skippedRef.current.tries[skipNotice.name];
        if (tries) tries.undone = true;
        jumpTo(Math.max(0, skipNotice.back - 1000));
        setSkipNotice(null);
    }, [skipNotice, jumpTo]);

    // learn: when there is no intro data and you jump ahead early in an episode, later episodes of the season skip the same part
    const lastTimeRef = React.useRef({ time: null, at: 0 });
    React.useEffect(() => {
        const time = video.state.time;
        const previous = lastTimeRef.current;
        lastTimeRef.current = { time, at: Date.now() };
        if (time === null || previous.time === null || skipMetaId === null) return;
        if (skipPlan.introSource === 'stremio' || skipPlan.introSource === 'database') return;
        if (Date.now() - autoSeekAtRef.current < 4000 || getParty().status === 'connected') return;
        const jump = time - previous.time;
        if (jump > 15000 && jump < 240000 && previous.time < 15 * 60000 && Date.now() - previous.at < 2500) {
            learnIntro(skipMetaId, skipSeason, previous.time, time);
        }
    }, [video.state.time]);

    // ---------------- DZMZ: binge mode ----------------
    const bingeCancelledRef = React.useRef(null);
    const [bingeCountdown, setBingeCountdown] = React.useState(null);
    React.useEffect(() => {
        setBingeCountdown(null);
    }, [video.state.stream]);
    React.useEffect(() => {
        if (!bingeOn || video.state.time === null) {
            return;
        }

        // intros and recaps are skipped above; here: start the next episode when the credits roll
        const time = video.state.time;
        const creditsStart = skipPlan.creditsStart !== null ? skipPlan.creditsStart :
            video.state.duration !== null && video.state.duration > 60000 ? video.state.duration - 30000 : null;
        if (player.nextVideo !== null && creditsStart !== null && time >= creditsStart && bingeCountdown === null &&
            bingeCancelledRef.current !== video.state.stream) {
            setBingeCountdown(Math.max(1, extras.bingeCountdown || 5));
        }
    }, [bingeOn, video.state.time, video.state.duration, video.state.stream, skipPlan, player.nextVideo, bingeCountdown, extras.bingeCountdown]);
    React.useEffect(() => {
        if (bingeCountdown === null) {
            return;
        }

        const timeout = setTimeout(() => {
            if (bingeCountdown <= 1) {
                setBingeCountdown(null);
                onNextVideoRequested();
            } else {
                setBingeCountdown(bingeCountdown - 1);
            }
        }, 1000);
        return () => clearTimeout(timeout);
    }, [bingeCountdown]);
    const onBingePlayNow = React.useCallback(() => {
        setBingeCountdown(null);
        onNextVideoRequested();
    }, [onNextVideoRequested]);
    const onBingeCancel = React.useCallback(() => {
        bingeCancelledRef.current = video.state.stream;
        setBingeCountdown(null);
    }, [video.state.stream]);

    React.useEffect(() => {
        skipIntroPopupDismissed.current = false;
        if (!isCasting()) playingOnExternalDevice.current = false;
    }, [video.state.stream, isCasting]);

    React.useEffect(() => {
        if (video.state.stream === null || !video.state.manifest?.props.includes('videoScale')) {
            return;
        }

        video.setVideoScale(player.streamState?.videoScale ?? 'contain');
    }, [player.streamState?.videoScale, video.state.manifest, video.state.stream, video.setVideoScale]);

    React.useEffect(() => {
        if (video.state.manifest?.props.includes('mediaTitle')) {
            video.setMediaTitle(player.title);
        }
    }, [player.title, video.state.manifest, video.setMediaTitle]);

    React.useEffect(() => {
        const speed = player.streamState?.playbackSpeed;
        if (video.state.stream === null || !video.state.manifest?.props.includes('playbackSpeed') || typeof speed !== 'number') {
            return;
        }

        video.setPlaybackSpeed(speed);
    }, [player.streamState?.playbackSpeed, video.state.manifest, video.state.stream, video.setPlaybackSpeed]);

    React.useEffect(() => {
        if (!Array.isArray(video.state.audioTracks) || video.state.audioTracks.length === 0) {
            closeAudioMenu();
        }
    }, [video.state.audioTracks]);

    React.useEffect(() => {
        if (video.state.playbackSpeed === null) {
            closeSpeedMenu();
        }
    }, [video.state.playbackSpeed]);

    React.useEffect(() => {
        const toastFilter = (item) => item?.dataset?.type === 'CoreEvent';
        toast.addFilter(toastFilter);
        const onCastStateChange = () => {
            setCasting(services.chromecast.active && services.chromecast.transport.getCastState() === cast.framework.CastState.CONNECTED);
        };
        const onChromecastServiceStateChange = () => {
            onCastStateChange();
            if (services.chromecast.active) {
                services.chromecast.transport.on(
                    cast.framework.CastContextEventType.CAST_STATE_CHANGED,
                    onCastStateChange
                );
            }
        };
        const onCoreEvent = (name) => {
            if (name === 'PlayingOnDevice') {
                playingOnExternalDevice.current = true;
                onPauseRequested();
            }
        };
        services.chromecast.on('stateChanged', onChromecastServiceStateChange);
        core.on('event', onCoreEvent);
        onChromecastServiceStateChange();
        return () => {
            toast.removeFilter(toastFilter);
            services.chromecast.off('stateChanged', onChromecastServiceStateChange);
            core.off('event', onCoreEvent);
            if (services.chromecast.active) {
                services.chromecast.transport.off(
                    cast.framework.CastContextEventType.CAST_STATE_CHANGED,
                    onCastStateChange
                );
            }
        };
    }, []);

    React.useEffect(() => {
        if (settings.pauseOnMinimize && (platform.shell.state.windowClosed || platform.shell.state.windowHidden)) {
            onPauseRequested();
        }
    }, [settings.pauseOnMinimize, platform.shell.state.windowClosed, platform.shell.state.windowHidden]);

    React.useEffect(() => {
        if (video.state.stream === null || typeof player?.title !== 'string') {
            discordTimestamps.current = EMPTY_DISCORD_TIMESTAMPS;
            discord.setActivity(null);
            return;
        }

        const { activity, timestamps } = getPlaybackDiscordActivity({
            title: player.title,
            image: metaItemContent?.poster || metaItemContent?.background || null,
            paused: video.state.paused,
            time: video.state.time,
            duration: video.state.duration,
            timestamps: discordTimestamps.current,
        });

        discordTimestamps.current = timestamps;
        discord.setActivity(activity);
    }, [discord.setActivity, player?.title, metaItemContent, video.state.duration, video.state.paused, video.state.stream, video.state.time]);

    React.useEffect(() => {
        return () => {
            discord.setActivity(null);
        };
    }, [discord.setActivity]);

    useMediaSession(video.state, player, fullscreen, onPlayRequested, onPauseRequested, onNextVideoRequested);

    React.useEffect(() => {
        const onMediaKey = (action) => {
            switch (action) {
                case 'play-pause':
                    if (video.state.paused !== null) {
                        video.state.paused ? onPlayRequested() : onPauseRequested();
                    }
                    break;
                case 'play':
                    onPlayRequested();
                    break;
                case 'pause':
                    onPauseRequested();
                    break;
                case 'next-track':
                    if (!isEpg && player.nextVideo !== null) {
                        video.setTime(0);
                        onNextVideoRequested();
                    }
                    break;
            }
        };
        platform.shell.on('media-key', onMediaKey);
        return () => platform.shell.off('media-key', onMediaKey);
    }, [isEpg, video.state.paused, player.nextVideo, onPlayRequested, onPauseRequested, onNextVideoRequested]);

    useShortcut('seekForward', React.useCallback((combo) => {
        const seekDuration = combo === 1 ? settings.seekShortTimeDuration : settings.seekTimeDuration;
        onKeyboardSeekRequested(seekDuration);
    }, [settings.seekShortTimeDuration, settings.seekTimeDuration, onKeyboardSeekRequested]), !menusOpen && canSeek);

    useShortcut('seekBackward', React.useCallback((combo) => {
        const seekDuration = combo === 1 ? settings.seekShortTimeDuration : settings.seekTimeDuration;
        onKeyboardSeekRequested(-seekDuration);
    }, [settings.seekShortTimeDuration, settings.seekTimeDuration, onKeyboardSeekRequested]), !menusOpen && canSeek);

    useShortcut('mute', React.useCallback(() => {
        video.state.muted === true ? onUnmuteRequested() : onMuteRequested();
    }, [onMuteRequested, onUnmuteRequested, video.state.muted]), !menusOpen);

    useShortcut('volume', React.useCallback((combo) => {
        if (video.state.volume !== null) {
            const volume = combo === 0 ? Math.min(video.state.volume + 5, 200) : Math.max(video.state.volume - 5, 0);
            onVolumeChangeRequested(volume);
        }
    }, [onVolumeChangeRequested, video.state.volume]), !menusOpen);

    useShortcut('audioMenu', React.useCallback(() => {
        closeMenus();
        if (video.state?.audioTracks?.length > 0) {
            toggleAudioMenu();
        }
    }, [closeMenus, video.state?.audioTracks?.length, toggleAudioMenu]));

    useShortcut('infoMenu', React.useCallback(() => {
        closeMenus();
        if (player.metaItem?.type === 'Ready') {
            toggleSideDrawer();
        }
    }, [closeMenus, player.metaItem?.type, toggleSideDrawer]));

    useShortcut('speedMenu', React.useCallback(() => {
        closeMenus();
        if (video.state.playbackSpeed !== null) {
            toggleSpeedMenu();
        }
    }, [closeMenus, video.state.playbackSpeed, toggleSpeedMenu]));

    useShortcut('speed', React.useCallback((combo) => {
        if (video.state.playbackSpeed !== null) {
            const speed = combo === 0 ? Math.max(video.state.playbackSpeed - 0.25, 0.25) : Math.min(video.state.playbackSpeed + 0.25, 2);
            onPlaybackSpeedChanged(speed);
        }
    }, [video.state.playbackSpeed, onPlaybackSpeedChanged]), !menusOpen);

    useShortcut('videoScale', onVideoScaleChanged, !menusOpen && video.state.videoScale !== null);

    const selectedStream = player.selected?.stream;
    const statisticsMenuAvailable = streamingServer?.statistics?.type !== 'Err'
        && typeof selectedStream?.infoHash === 'string';

    const finishDetailsHold = React.useCallback(() => {
        const hold = detailsHold.current;
        if (hold === null) return null;

        detailsHold.current = null;
        if (hold.phase === 'pending') {
            clearTimeout(hold.timer);
        } else {
            closeStatisticsMenu();
        }
        return hold.phase;
    }, [closeStatisticsMenu]);

    const releaseDetailsHold = React.useCallback(() => {
        if (finishDetailsHold() !== 'pending') return;

        closeMenus();
        if (statisticsMenuAvailable) {
            toggleStatisticsMenu();
        }
    }, [finishDetailsHold, closeMenus, statisticsMenuAvailable, toggleStatisticsMenu]);

    useShortcut('statisticsMenu', React.useCallback(() => {
        if (detailsHold.current !== null || isPlaybackSpeedHoldActive()) return;

        const hold = { phase: 'pending', timer: null };
        hold.timer = setTimeout(() => {
            hold.phase = 'held';
            hold.timer = null;
            if (statisticsMenuAvailable) {
                closeMenus();
                openStatisticsMenu();
            }
        }, HOLD_DELAY);
        detailsHold.current = hold;
    }, [statisticsMenuAvailable, closeMenus, openStatisticsMenu, isPlaybackSpeedHoldActive]), routeFocused);

    useShortcut('playNext', React.useCallback(() => {
        closeMenus();
        if (!isEpg && player.nextVideo !== null) {
            nextVideo();
            const deepLinks = player.nextVideo.deepLinks;
            handleNextVideoNavigation(deepLinks, false, false);
        }
    }, [isEpg, closeMenus, player.nextVideo, nextVideo, handleNextVideoNavigation]));

    useShortcut('exit', React.useCallback(() => {
        closeMenus();
        // When escExitFullscreen is enabled, FullscreenProvider handles the first
        // Escape press by leaving fullscreen. Only skip navigating back in that case,
        // otherwise Escape would never exit the player in windowed mode.
        if (settings.escExitFullscreen && fullscreen) {
            return;
        }
        goBack();
    }, [closeMenus, settings.escExitFullscreen, fullscreen, goBack]));

    React.useLayoutEffect(() => {
        if (!routeFocused) {
            finishDetailsHold();
        }

        const onKeyDown = (e) => {
            const keyboardKey = getKeyboardShortcutKey(e);
            if (keyboardKey !== 'Space' || e.repeat) return;
            if (menusOpen || detailsHold.current !== null || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

            startPlaybackSpeedHold('keyboard');
        };

        const onKeyUp = (e) => {
            const keyboardKeys = getKeyboardShortcutKeys(e);

            if (keyboardKeys.includes('KeyD') || keyboardKeys.includes('D')) {
                releaseDetailsHold();
                return;
            }

            if (!keyboardKeys.includes('Space') && !keyboardKeys.includes('ArrowRight') && !keyboardKeys.includes('ArrowLeft')) return;
            if (e.ctrlKey || e.metaKey || e.altKey || (e.shiftKey && keyboardKeys.includes('Space'))) {
                if (keyboardKeys.includes('Space')) finishPlaybackSpeedHold('keyboard');
                return;
            }

            if (keyboardKeys.includes('ArrowRight') || keyboardKeys.includes('ArrowLeft')) {
                releaseKeyboardSeek();
                setImmersed(false);
                setImmersedDebounced(true);
                return;
            }
            if (keyboardKeys.includes('Space')) {
                const phase = finishPlaybackSpeedHold('keyboard');
                if (phase === 'pending' && !menusOpen && video.state.paused !== null) {
                    if (video.state.paused) {
                        onPlayRequested();
                        setSeeking(false);
                    } else {
                        onPauseRequested();
                    }
                }
            }
        };

        const onWheel = ({ deltaY }) => {
            if (menusOpen || video.state.volume === null) return;

            if (deltaY > 0) {
                onVolumeChangeRequested(Math.max(video.state.volume - 5, 0));
            } else {
                if (video.state.volume < 100) {
                    onVolumeChangeRequested(Math.min(video.state.volume + 5, 100));
                }
            }
        };

        const onMouseDownHold = (e) => {
            if (e.button !== 0) return; // left mouse button only
            if (menusOpen || detailsHold.current !== null) return;
            if (controlBarRef.current && controlBarRef.current.contains(e.target)) return;

            startPlaybackSpeedHold('pointer');
        };

        const onMouseUp = (e) => {
            if (e.button !== 0) return;

            finishPlaybackSpeedHold('pointer');
        };

        const onBlur = () => {
            cancelPlaybackSpeedHold();
            finishDetailsHold();
            flushKeyboardSeek();
            setImmersed(false);
            setImmersedDebounced(true);
        };

        if (routeFocused) {
            window.addEventListener('keyup', onKeyUp);
            window.addEventListener('keydown', onKeyDown);
            window.addEventListener('wheel', onWheel);
            window.addEventListener('mousedown', onMouseDownHold);
            window.addEventListener('mouseup', onMouseUp);
            window.addEventListener('blur', onBlur);
        } else {
            cancelKeyboardSeek();
        }
        return () => {
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('wheel', onWheel);
            window.removeEventListener('mousedown', onMouseDownHold);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('blur', onBlur);
        };
    }, [routeFocused, menusOpen, video.state.volume, video.state.paused, finishDetailsHold, releaseDetailsHold, cancelKeyboardSeek, flushKeyboardSeek, releaseKeyboardSeek, startPlaybackSpeedHold, finishPlaybackSpeedHold, cancelPlaybackSpeedHold]);

    React.useEffect(() => {
        video.events.on('error', onError);
        video.events.on('ended', onEnded);

        return () => {
            video.events.off('error', onError);
            video.events.off('ended', onEnded);
        };
    }, [onEnded, onError]);

    React.useEffect(() => {
        const onBarMouseUp = () => {
            if (!barPressed.current) return;

            barPressed.current = false;
            setImmersedDebounced(true);
        };

        window.addEventListener('mouseup', onBarMouseUp);
        window.addEventListener('blur', onBarMouseUp);
        return () => {
            window.removeEventListener('mouseup', onBarMouseUp);
            window.removeEventListener('blur', onBarMouseUp);
        };
    }, []);

    React.useLayoutEffect(() => {
        return () => {
            clearTimeout(detailsHold.current?.timer);
            setImmersedDebounced.cancel();
            onPlayRequestedDebounced.cancel();
            onPauseRequestedDebounced.cancel();
        };
    }, []);

    return (
        <div ref={playerRef} className={classnames(styles['player-container'], { [styles['overlayHidden']]: overlayHidden })}
            onMouseDown={onContainerMouseDown}
            onMouseMove={onContainerMouseMove}
            onMouseOver={onContainerMouseMove}
            onMouseLeave={onContainerMouseLeave}>
            <Video
                ref={video.containerRef}
                className={classnames(styles['layer'], styles['video-layer'], { [styles['raised']]: subtitlesRaised, [styles['credits-mini']]: creditsRecOpen && !inShell })}
                onClick={onVideoClick}
                onDoubleClick={onVideoDoubleClick}
            />
            {
                !video.state.loaded ?
                    <div className={classnames(styles['layer'], styles['background-layer'])}>
                        <img className={styles['image']} src={metaItemContent?.background} />
                    </div>
                    :
                    null
            }
            {
                videoLoading && !error ?
                    <Buffering
                        ref={bufferingRef}
                        className={classnames(styles['layer'], styles['buffering-layer'])}
                        logo={metaItemContent?.logo}
                        progress={statistics.progress}
                        statistics={loadingStatisticsEnabled && statisticsMenuAvailable && statistics.infoHash !== null ? statistics : null}
                    />
                    :
                    null
            }
            {
                error !== null ?
                    <Error
                        ref={errorRef}
                        className={classnames(styles['layer'], styles['error-layer'])}
                        stream={video.state.stream}
                        {...error}
                        message={isTorrent && streamingServerOffline
                            ? t('SETTINGS_SERVER_UNAVAILABLE')
                            : t('PLAYER_VIDEO_ERROR_' + error.code, { defaultValue: error.message })}
                    />
                    :
                    null
            }
            {
                menusOpen ?
                    <div className={styles['layer']} />
                    :
                    null
            }
            {
                video.state.volume !== null && overlayHidden ?
                    <VolumeChangeIndicator
                        muted={video.state.muted}
                        volume={video.state.volume}
                    />
                    :
                    null
            }
            <ContextMenu on={[video.containerRef, bufferingRef, errorRef]} autoClose>
                <OptionsMenu
                    className={classnames(styles['layer'], styles['menu-layer'])}
                    stream={player?.selected?.stream}
                    playbackDevices={playbackDevices}
                    extraSubtitlesTracks={extraSubtitleTracks}
                    selectedExtraSubtitlesTrackId={selectedExtraSubtitleTrackId}
                />
            </ContextMenu>
            <PlayerNavBar
                className={classnames(styles['layer'], styles['nav-bar-layer'])}
                title={player.title !== null ? player.title : ''}
                hdrInfo={video.state.hdrInfo}
                showClock={settings.showClockInPlayer}
                onMouseDown={onBarMouseDown}
            />
            {
                player.metaItem?.type === 'Ready' ?
                    <SideDrawerButton
                        className={classnames(styles['layer'], styles['side-drawer-button-layer'], { [styles['hidden']]: sideDrawerOpen })}
                        onClick={toggleSideDrawer}
                    />
                    :
                    null
            }
            <ControlBar
                ref={controlBarRef}
                className={classnames(styles['layer'], styles['control-bar-layer'])}
                paused={video.state.paused}
                time={keyboardSeekTime ?? video.state.time}
                duration={video.state.duration}
                buffered={video.state.buffered}
                volume={video.state.volume}
                muted={video.state.muted}
                playbackSpeed={video.state.playbackSpeed}
                subtitlesTracks={allSubtitleTracks}
                subtitlesLoading={subtitlesLoading}
                audioTracks={video.state.audioTracks}
                metaItem={player.metaItem}
                nextVideo={isEpg ? null : player.nextVideo}
                stream={player.selected !== null ? player.selected.stream : null}
                introOutro={player?.introOutro}
                statisticsAvailable={statisticsMenuAvailable}
                onPlayRequested={onPlayRequested}
                onPauseRequested={onPauseRequested}
                onNextVideoRequested={onNextVideoRequested}
                onMuteRequested={onMuteRequested}
                onUnmuteRequested={onUnmuteRequested}
                onVolumeChangeRequested={onVolumeChangeRequested}
                onSeekRequested={onSeekRequested}
                onToggleOptionsMenu={toggleOptionsMenu}
                shellCastSupported={shellCastSupported}
                onToggleCastDevicesMenu={toggleCastDevicesMenu}
                onToggleSubtitlesMenu={toggleSubtitlesMenu}
                onToggleAudioMenu={toggleAudioMenu}
                onToggleSpeedMenu={toggleSpeedMenu}
                videoScale={video.state.videoScale}
                videoScaleLabel={VIDEO_SCALE_LABELS[video.state.videoScale || 'contain']}
                live={livePlayback}
                liveTiming={video.state.live}
                seekable={canSeek}
                buffering={video.state.buffering || !video.state.loaded}
                onVideoScaleChanged={onVideoScaleChanged}
                onToggleStatisticsMenu={toggleStatisticsMenu}
                onToggleSideDrawer={toggleSideDrawer}
                buttonsMenuOpen={buttonsMenuOpen}
                onToggleButtonsMenu={toggleButtonsMenu}
                onMouseDown={onBarMouseDown}
                onTouchEnd={onContainerMouseLeave}
            />
            <Indicator
                className={classnames(styles['layer'], styles['indicator-layer'])}
                videoState={video.state}
                disabled={subtitlesMenuOpen || speedMenuOpen}
            />
            {
                nextVideoPopupOpen ?
                    <NextVideoPopup
                        className={classnames(styles['layer'], styles['menu-layer'])}
                        metaItem={metaItemContent}
                        nextVideo={upcomingVideo}
                        isEpg={isEpg}
                        onDismiss={onDismissNextVideoPopup}
                        onNextVideoRequested={isEpg ? undefined : onNextVideoRequested}
                    />
                    :
                    null
            }
            {
                creditsRecOpen && creditsMovie !== null ?
                    <CreditsRec
                        movie={{
                            id: creditsMovie.id,
                            name: creditsMovie.name,
                            genres: Array.isArray(creditsMovie.genres) ? creditsMovie.genres : [],
                            year: typeof creditsMovie.releaseInfo === 'string' ? creditsMovie.releaseInfo.slice(0, 4) : null,
                        }}
                        onWatch={watchCreditsRec}
                        onDismiss={dismissCreditsRec}
                    />
                    :
                    null
            }
            <PlayerPartyOverlay controlsHidden={overlayHidden} />
            {
                !isEpg && !creditsRecOpen && extras.soundtrack !== false ?
                    <Soundtrack
                        name={metaItemContent?.name ?? null}
                        year={typeof metaItemContent?.releaseInfo === 'string' ? metaItemContent.releaseInfo.slice(0, 4) : null}
                        season={player.seriesInfo?.season ?? null}
                        paused={video.state.paused === true}
                        controlsHidden={overlayHidden}
                    />
                    :
                    null
            }
            <DzmzTools
                video={video}
                stream={player.selected?.stream ?? null}
                title={partyWatching?.title ?? metaItemContent?.name ?? ''}
                metaType={metaItemContent?.type ?? null}
                metaId={metaItemContent?.id ?? null}
                controlsHidden={overlayHidden}
            />
            {
                bingeOn && bingeCountdown !== null ?
                    <BingeCountdown
                        seconds={bingeCountdown}
                        total={Math.max(1, extras.bingeCountdown || 5)}
                        title={player.nextVideo?.title ?? player.nextVideo?.name ?? null}
                        onPlayNow={onBingePlayNow}
                        onCancel={onBingeCancel}
                    />
                    :
                    null
            }
            {
                skipNotice !== null ?
                    <div key={skipNotice.id} className={styles['dzmz-skip-notice']}>
                        <span>⏭ {skipNotice.label}</span>
                        <button type={'button'} onClick={onSkipUndo}>Undo</button>
                    </div>
                    :
                    !autoSkip && activeSkip !== null && !(introOutroPopupOpen && !bingeOn) ?
                        <button type={'button'} className={styles['dzmz-skip-button']} onClick={onSkipNow}>
                            ⏭ {activeSkip.name === 'intro' ? 'Skip intro' : 'Skip recap'}
                        </button>
                        :
                        null
            }
            {
                introOutroPopupOpen && !bingeOn && !autoSkip ?
                    <IntroOutroPopup
                        className={classnames(styles['layer'], styles['intro-outro-layer'])}
                        onClick={onIntroOutroButtonClicked}
                        onDismiss={onDismissIntroOutroPopup}
                        type={skipIntroOutroType}
                    />
                    :
                    null
            }
            <Transition when={statisticsMenuOpen} name={'fade'}>
                <StatisticsMenu
                    className={classnames(styles['layer'], styles['menu-layer'])}
                    {...statistics}
                />
            </Transition>
            <Transition when={castDevicesMenuOpen} name={'fade'}>
                <CastDevicesMenu
                    className={classnames(styles['layer'], styles['menu-layer'])}
                    devices={castDevices}
                    loading={castDevicesLoading}
                    onDeviceSelected={onCastDeviceSelected}
                />
            </Transition>
            <Transition when={sideDrawerOpen} name={'slide-left'}>
                <SideDrawer
                    className={classnames(styles['layer'], styles['side-drawer-layer'])}
                    metaItem={metaItemContent}
                    seriesInfo={player.seriesInfo}
                    isEpg={isEpg}
                    closeSideDrawer={closeSideDrawer}
                    selected={player.selected?.streamRequest?.path?.id}
                />
            </Transition>
            <Transition when={subtitlesMenuOpen && !subtitlesSheet} name={subtitlesPanel ? 'slide-left' : 'fade'}>
                <SubtitlesMenu
                    className={classnames(styles['layer'], subtitlesPanel ? styles['side-drawer-layer'] : styles['menu-layer'])}
                    layout={subtitlesPanel ? 'panel' : null}
                    onClose={closeSubtitlesMenu}
                    {...subtitlesMenuProps}
                />
            </Transition>
            <BottomSheet
                className={styles['subtitles-sheet']}
                title={t('SUBTITLES')}
                show={subtitlesMenuOpen && subtitlesSheet}
                onCloseRequest={closeSubtitlesMenu}
                closeOnContentClick={false}
            >
                <SubtitlesMenu layout={'sheet'} {...subtitlesMenuProps} />
            </BottomSheet>
            <Transition when={audioMenuOpen} name={'fade'}>
                <AudioMenu
                    className={classnames(styles['layer'], styles['menu-layer'])}
                    audioTracks={video.state.audioTracks}
                    selectedAudioTrackId={video.state.selectedAudioTrackId}
                    onAudioTrackSelected={onAudioTrackSelected}
                />
            </Transition>
            <Transition when={speedMenuOpen} name={'fade'}>
                <SpeedMenu
                    className={classnames(styles['layer'], styles['menu-layer'])}
                    playbackSpeed={video.state.playbackSpeed}
                    onPlaybackSpeedChanged={onPlaybackSpeedChanged}
                />
            </Transition>
            <Transition when={optionsMenuOpen} name={'fade'}>
                <OptionsMenu
                    className={classnames(styles['layer'], styles['menu-layer'])}
                    stream={player.selected?.stream}
                    playbackDevices={playbackDevices}
                    extraSubtitlesTracks={extraSubtitleTracks}
                    selectedExtraSubtitlesTrackId={selectedExtraSubtitleTrackId}
                />
            </Transition>
            <Transition when={liveSyncMenuOpen} name={'fade'}>
                <LiveSyncSubtitlesModal
                    {...liveSyncMenuProps}
                    onClose={closeLiveSyncMenu}
                />
            </Transition>
        </div>
    );
};

const PlayerFallback = () => (
    <div className={classnames(styles['player-container'])} />
);

module.exports = withCoreSuspender(Player, PlayerFallback);
