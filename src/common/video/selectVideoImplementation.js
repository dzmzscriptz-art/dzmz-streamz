// DZMZ STREAMZ copy of @stremio/stremio-video's selectVideoImplementation (see webpack.config.js)
var ChromecastSenderVideo = require('@stremio/stremio-video/src/ChromecastSenderVideo');
var ShellVideo = require('@stremio/stremio-video/src/ShellVideo');
var HTMLVideo = require('@stremio/stremio-video/src/HTMLVideo');
var TizenVideo = require('@stremio/stremio-video/src/TizenVideo');
var TitanVideo = require('@stremio/stremio-video/src/TitanVideo');
var VidaaVideo = require('@stremio/stremio-video/src/VidaaVideo');
var WebOsVideo = require('@stremio/stremio-video/src/WebOsVideo');
var YouTubeVideo = require('@stremio/stremio-video/src/YouTubeVideo');
var YouTubeIFrameVideo = require('@stremio/stremio-video/src/YouTubeIFrameVideo');
var withStreamingServer = require('@stremio/stremio-video/src/withStreamingServer');
var withHTMLSubtitles = require('@stremio/stremio-video/src/withHTMLSubtitles');
var withVideoParams = require('@stremio/stremio-video/src/withVideoParams');

function selectVideoImplementation(commandArgs, options) {
    if (!commandArgs.stream || typeof commandArgs.stream.externalUrl === 'string') {
        return null;
    }

    if (options.chromecastTransport && options.chromecastTransport.getCastState() === cast.framework.CastState.CONNECTED) {
        return ChromecastSenderVideo;
    }

    if (typeof commandArgs.stream.ytId === 'string') {
        if (commandArgs.platform === 'Tizen') {
            return withVideoParams(withHTMLSubtitles(YouTubeIFrameVideo));
        }

        if (commandArgs.platform === 'webOS') {
            return withVideoParams(withHTMLSubtitles(YouTubeIFrameVideo));
        }

        return withVideoParams(withHTMLSubtitles(YouTubeVideo));
    }

    if (options.shellTransport) {
        // DZMZ STREAMZ: its own program has no streaming server, so direct links
        // (TorBox, AIOStreams...) go straight to the built-in player
        if (typeof commandArgs.streamingServerURL !== 'string' && typeof commandArgs.stream.url === 'string') {
            return withVideoParams(withHTMLSubtitles(ShellVideo));
        }
        return withStreamingServer(withHTMLSubtitles(ShellVideo));
    }

    if (typeof commandArgs.streamingServerURL === 'string') {
        if (commandArgs.platform === 'Tizen') {
            return withStreamingServer(withHTMLSubtitles(TizenVideo));
        }
        if (commandArgs.platform === 'webOS') {
            return withStreamingServer(withHTMLSubtitles(WebOsVideo));
        }
        if (commandArgs.platform === 'Titan' || commandArgs.platform === 'NetTV') {
            return withStreamingServer(withHTMLSubtitles(TitanVideo));
        }
        if (commandArgs.platform === 'Vidaa') {
            return withStreamingServer(withHTMLSubtitles(VidaaVideo));
        }
        return withStreamingServer(withHTMLSubtitles(HTMLVideo));
    }

    if (typeof commandArgs.stream.url === 'string') {
        if (commandArgs.platform === 'Tizen') {
            return withVideoParams(withHTMLSubtitles(TizenVideo));
        }
        if (commandArgs.platform === 'webOS') {
            return withVideoParams(withHTMLSubtitles(WebOsVideo));
        }
        if (commandArgs.platform === 'Titan' || commandArgs.platform === 'NetTV') {
            return withVideoParams(withHTMLSubtitles(TitanVideo));
        }
        if (commandArgs.platform === 'Vidaa') {
            return withVideoParams(withHTMLSubtitles(VidaaVideo));
        }
        return withVideoParams(withHTMLSubtitles(HTMLVideo));
    }

    return null;
}

module.exports = selectVideoImplementation;
