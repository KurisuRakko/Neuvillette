import type { InjectionRule } from "./scriptInjector";

const YOUTUBE_HOST_PATTERN =
	/(^|\.)(youtube\.com|youtu\.be|googlevideo\.com|ytimg\.com|ggpht\.com)$/;

function youTubePatchScript(): string {
	return `
(function () {
  if (window.__neuvilletteYouTubePatchesInstalled) return;
  window.__neuvilletteYouTubePatchesInstalled = true;

  var reportedErrors = {};

  function seedDefaultCookies() {
    var defaults = [
      'CONSENT=YES+; path=/; max-age=31536000; SameSite=Lax',
      'SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg; path=/; max-age=31536000; SameSite=Lax',
      'PREF=hl=en&gl=US&f6=40000000; path=/; max-age=31536000; SameSite=Lax'
    ];
    for (var i = 0; i < defaults.length; i++) {
      try {
        document.cookie = defaults[i];
      } catch (_) {}
    }
  }

  function reportIssue(kind, message) {
    // 避免重复上报同一个错误类型。
    var key = kind + ':' + message;
    if (reportedErrors[key]) return;
    reportedErrors[key] = true;
    if (typeof window.__neuvilletteReportIssue === 'function') {
      window.__neuvilletteReportIssue({ kind: kind, message: message });
    }
  }

  function stringifyLogArgument(value) {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) {
      var parts = [];
      for (var i = 0; i < value.length; i++) {
        parts.push(stringifyLogArgument(value[i]));
      }
      return parts.join(' ');
    }
    if (value && typeof value.stack === 'string') return value.stack;
    if (value && typeof value.message === 'string') return value.message;
    try {
      return String(value);
    } catch (_) {
      return '';
    }
  }

  function collectLogText(args) {
    var text = '';
    for (var i = 0; i < args.length; i++) {
      text += ' ' + stringifyLogArgument(args[i]);
    }
    return text;
  }

  function isKnownYouTubeLogoJsonNoise(args) {
    var text = collectLogText(args);

    return /YOUTUBE_LOGO/.test(text) &&
      /not valid JSON|Unexpected token/i.test(text) &&
      /_deserializeValue|attributeChangedCallback|ytmainappweb|kevlar/i.test(text);
  }

  function isKnownYouTubeRemoteStorageNoise(args) {
    var text = collectLogText(args);

    if (/^\\s*CAUGHT ERROR\\s+Storage: Invalid value was encountered\\s*$/i.test(text)) {
      return true;
    }

    return /Storage: Invalid value was encountered/i.test(text) &&
      /(remote\\.js|yt-remote|yt\\.mdx\\.remote|U6\\.prototype|player_es6|base\\.js)/i.test(text);
  }

  function isKnownYouTubeOpaqueProbeNoise(args) {
    var text = collectLogText(args);

    // Scramjet 有时只能把 YouTube 播放器的已捕获探测异常呈现为 Array(n)，
    // 没有错误对象或栈。只过滤这个精确的不透明 caught-error 文案。
    return /^\\s*CAUGHT ERROR\\s+Array\\((3|15)\\)\\s*$/i.test(text);
  }

  function isKnownYouTubeRemoteJsonNoise(args) {
    var text = collectLogText(args);

    return /not valid JSON|Unexpected token/i.test(text) &&
      /youtube-desktop|yt-remote|remote\\.js|player_es6|base\\.js/i.test(text) &&
      /remote\\.js|yt\\.mdx\\.remote|Tgr|\\$NZ|g\\.M2\\.create/i.test(text);
  }

  function isKnownYouTubeCaughtNoise(args) {
    return isKnownYouTubeLogoJsonNoise(args) ||
      isKnownYouTubeRemoteStorageNoise(args) ||
      isKnownYouTubeRemoteJsonNoise(args) ||
      isKnownYouTubeOpaqueProbeNoise(args);
  }

  function installYouTubeCaughtErrorNoiseFilter() {
    if (window.console && !window.console.__neuvilletteYouTubeNoiseFilter) {
      var originalWarn = window.console.warn;
      var originalError = window.console.error;

      if (typeof originalWarn === 'function') {
        window.console.warn = function () {
          if (isKnownYouTubeCaughtNoise(arguments)) return;
          return originalWarn.apply(this, arguments);
        };
      }

      if (typeof originalError === 'function') {
        window.console.error = function () {
          if (isKnownYouTubeCaughtNoise(arguments)) return;
          return originalError.apply(this, arguments);
        };
      }

      try {
        Object.defineProperty(window.console, '__neuvilletteYouTubeNoiseFilter', {
          value: true
        });
      } catch (_) {}
    }

    if (typeof window.$scramerr !== 'function' || window.$scramerr.__neuvilletteYouTubeNoiseFilter) return;

    var originalScramError = window.$scramerr;
    function filteredScramError() {
      if (isKnownYouTubeCaughtNoise(arguments)) return;
      return originalScramError.apply(this, arguments);
    }

    try {
      Object.defineProperty(filteredScramError, '__neuvilletteYouTubeNoiseFilter', {
        value: true
      });
      window.$scramerr = filteredScramError;
    } catch (_) {}
  }

  function installStorageApiGuard() {
    var storageProto = window.Storage && window.Storage.prototype;
    if (!storageProto || storageProto.__neuvilletteYouTubeStorageApiGuard) return;

    var originalGetItem = storageProto.getItem;
    if (typeof originalGetItem === 'function') {
      storageProto.getItem = function () {
        try {
          var value = originalGetItem.apply(this, arguments);
          // 原生 Storage#getItem 缺失 key 时返回 null；Scramjet 包装偶尔会暴露 undefined，
          // YouTube 播放器会把它当作非法存储值并进入大量 caught-error 探测。
          return value === undefined ? null : value;
        } catch (error) {
          // Scramjet 代理下 Storage 方法可能被拆下调用（this 丢失），
          // 触发 TypeError: Illegal invocation。只捕这一种 receiver 错误，
          // 有效 localStorage/sessionStorage 调用走原生逻辑。
          if (/Illegal invocation/i.test(error && error.message ? error.message : String(error))) {
            return null;
          }
          throw error;
        }
      };
    }

    var originalKey = storageProto.key;
    if (typeof originalKey === 'function') {
      storageProto.key = function () {
        try {
          var value = originalKey.apply(this, arguments);
          return value === undefined ? null : value;
        } catch (error) {
          if (/Illegal invocation/i.test(error && error.message ? error.message : String(error))) {
            return null;
          }
          throw error;
        }
      };
    }

    try {
      Object.defineProperty(storageProto, '__neuvilletteYouTubeStorageApiGuard', {
        value: true
      });
    } catch (_) {}
  }

  function isFragileYouTubeVideoType(value) {
    if (typeof value !== 'string') return false;
    var type = value.toLowerCase();
    if (type.indexOf('video/') !== 0) return false;

    return /(^|[^a-z0-9])(?:av1|av01|vp8|vp9|vp09|hevc|h265|hvc1|hev1)([^a-z0-9]|$)/i.test(type);
  }

  function installVp9CodecGuard() {
    if (window.__neuvilletteYouTubeVp9CodecGuardInstalled) return;
    window.__neuvilletteYouTubeVp9CodecGuardInstalled = true;

    function patchMediaSourceCtor(MediaSourceCtor) {
      if (!MediaSourceCtor || typeof MediaSourceCtor.isTypeSupported !== 'function') return;
      if (MediaSourceCtor.isTypeSupported.__neuvilletteYouTubeVp9Guard) return;

      var originalIsTypeSupported = MediaSourceCtor.isTypeSupported;
      function safeIsTypeSupported(type) {
        // YouTube/Scramjet 下 AV1/VPx/HEVC 分片更容易触发 SABR 或解码卡死。
        // 这里只对 YouTube 的高阶视频能力探测返回不支持，推动播放器回退到 H.264/AVC。
        if (isFragileYouTubeVideoType(type)) return false;
        return originalIsTypeSupported.apply(this, arguments);
      }

      try {
        Object.defineProperty(safeIsTypeSupported, '__neuvilletteYouTubeVp9Guard', {
          value: true
        });
        MediaSourceCtor.isTypeSupported = safeIsTypeSupported;
      } catch (_) {}
    }

    patchMediaSourceCtor(window.MediaSource);
    patchMediaSourceCtor(window.WebKitMediaSource);

    var mediaProto = window.HTMLMediaElement && window.HTMLMediaElement.prototype;
    if (!mediaProto || typeof mediaProto.canPlayType !== 'function') return;
    if (mediaProto.canPlayType.__neuvilletteYouTubeVp9Guard) return;

    var originalCanPlayType = mediaProto.canPlayType;
    function safeCanPlayType(type) {
      // 与 MediaSource guard 保持一致：只禁用代理中脆弱的视频编码，音频和 H.264 继续走原生逻辑。
      if (isFragileYouTubeVideoType(type)) return '';
      try {
        return originalCanPlayType.apply(this, arguments);
      } catch (error) {
        // YouTube 的播放器探测会把 canPlayType 拆下来调用；在 Scramjet 包装后
        // 原生方法可能抛 Illegal invocation。只在这种 receiver 错误下用临时 video 补齐。
        var message = error && error.message ? error.message : String(error);
        if (/Illegal invocation/i.test(message) && document && document.createElement) {
          var fallbackVideo = document.createElement('video');
          return originalCanPlayType.apply(fallbackVideo, arguments);
        }
        throw error;
      }
    }

    try {
      Object.defineProperty(safeCanPlayType, '__neuvilletteYouTubeVp9Guard', {
        value: true
      });
      mediaProto.canPlayType = safeCanPlayType;
    } catch (_) {}
  }

  function mediaCapabilitiesResult(supported) {
    return {
      supported: supported,
      smooth: supported,
      powerEfficient: supported,
      keySystemAccess: null
    };
  }

  function installMediaCapabilitiesCodecGuard() {
    var mediaCapabilities = window.navigator && window.navigator.mediaCapabilities;
    if (!mediaCapabilities || typeof mediaCapabilities.decodingInfo !== 'function') return;
    if (mediaCapabilities.decodingInfo.__neuvilletteYouTubeCodecGuard) return;

    var originalDecodingInfo = mediaCapabilities.decodingInfo.bind(mediaCapabilities);
    function safeDecodingInfo(config) {
      var contentType = config && config.video && config.video.contentType;
      if (isFragileYouTubeVideoType(contentType)) {
        return Promise.resolve(mediaCapabilitiesResult(false));
      }
      return originalDecodingInfo(config);
    }

    try {
      Object.defineProperty(safeDecodingInfo, '__neuvilletteYouTubeCodecGuard', {
        value: true
      });
      mediaCapabilities.decodingInfo = safeDecodingInfo;
    } catch (_) {}
  }

  function installFunctionToStringGuard() {
    var functionCtor = window.Function;
    if (!functionCtor || !functionCtor.prototype) return;
    var currentToString = functionCtor.prototype.toString;
    if (currentToString && currentToString.__neuvilletteYouTubeSafeToString) return;

    var objectToString = Object.prototype.toString;

    function fallbackFunctionSource(value) {
      var name = '';
      try {
        name = value && value.name ? ' ' + value.name : '';
      } catch (_) {}
      return 'function' + name + '() { [native code] }';
    }

    function shouldUseFallbackFunctionSource(source) {
      return !source || /^\\s*function\\s+proxy\\b/.test(source);
    }

    function safeFunctionToString() {
      if (typeof this !== 'function') {
        try {
          return objectToString.call(this);
        } catch (_) {
          return '[object Object]';
        }
      }

      try {
        var source = currentToString.call(this);
        if (!shouldUseFallbackFunctionSource(source)) {
          return source;
        }
      } catch (_) {}

      return fallbackFunctionSource(this);
    }

    try {
      Object.defineProperty(safeFunctionToString, '__neuvilletteYouTubeSafeToString', {
        value: true
      });
      Object.defineProperty(functionCtor.prototype, 'toString', {
        value: safeFunctionToString,
        configurable: true,
        writable: true
      });
    } catch (_) {}
  }

  function sanitizeYouTubePlayerResponse(value) {
    if (!value || typeof value !== 'object') return value;
    var streamingData = value.streamingData;
    if (streamingData && typeof streamingData === 'object' && streamingData.serverAbrStreamingUrl) {
      // SABR 使用二进制 POST 流协议，经过代理时 googlevideo 很容易返回 403。
      // 保留 formats/adaptiveFormats，让播放器回退到普通签名媒体 URL。
      try {
        delete streamingData.serverAbrStreamingUrl;
      } catch (_) {
        streamingData.serverAbrStreamingUrl = undefined;
      }
    }
    return value;
  }

  function installPlayerResponseGuard() {
    if (window.__neuvilletteYouTubePlayerResponseGuardInstalled) return;
    window.__neuvilletteYouTubePlayerResponseGuardInstalled = true;

    try {
      var initialValue = window.ytInitialPlayerResponse;
      Object.defineProperty(window, 'ytInitialPlayerResponse', {
        configurable: true,
        get: function () {
          return initialValue;
        },
        set: function (value) {
          initialValue = sanitizeYouTubePlayerResponse(value);
        }
      });
      if (initialValue) initialValue = sanitizeYouTubePlayerResponse(initialValue);
    } catch (_) {
      try {
        window.ytInitialPlayerResponse = sanitizeYouTubePlayerResponse(window.ytInitialPlayerResponse);
      } catch (_) {}
    }

    var jsonApi = window.JSON;
    if (jsonApi && typeof jsonApi.parse === 'function' && !jsonApi.parse.__neuvilletteYouTubePlayerResponseGuard) {
      var originalParse = jsonApi.parse;
      function safeJsonParse() {
        return sanitizeYouTubePlayerResponse(originalParse.apply(this, arguments));
      }
      try {
        Object.defineProperty(safeJsonParse, '__neuvilletteYouTubePlayerResponseGuard', {
          value: true
        });
        jsonApi.parse = safeJsonParse;
      } catch (_) {}
    }

    var responseProto = window.Response && window.Response.prototype;
    if (responseProto && typeof responseProto.json === 'function' && !responseProto.json.__neuvilletteYouTubePlayerResponseGuard) {
      var originalResponseJson = responseProto.json;
      function safeResponseJson() {
        return originalResponseJson.apply(this, arguments).then(sanitizeYouTubePlayerResponse);
      }
      try {
        Object.defineProperty(safeResponseJson, '__neuvilletteYouTubePlayerResponseGuard', {
          value: true
        });
        responseProto.json = safeResponseJson;
      } catch (_) {}
    }
  }

  function installPerformanceMarkGuard() {
    if (!window.performance || typeof window.performance.mark !== 'function') return;
    if (window.performance.mark.__neuvilletteYouTubeSafeMark) return;

    var originalMark = window.performance.mark.bind(window.performance);
    function safePerformanceMark(name, options) {
      if (
        options &&
        typeof options === 'object' &&
        typeof options.startTime === 'number' &&
        options.startTime < 0
      ) {
        // YouTube 播放器会把站点时间基准带入 performance.mark；
        // Scramjet 代理上下文中该基准偶尔会变成负数。只修正这个负时间，
        // 不改写其他 Performance API 行为。
        var safeOptions = {};
        for (var key in options) {
          safeOptions[key] = options[key];
        }
        safeOptions.startTime = 0;
        return originalMark(name, safeOptions);
      }

      return originalMark.apply(window.performance, arguments);
    }

    try {
      Object.defineProperty(safePerformanceMark, '__neuvilletteYouTubeSafeMark', {
        value: true
      });
      window.performance.mark = safePerformanceMark;
    } catch (_) {}
  }

  // 监听 video 元素错误（媒体段请求失败/DRM/格式不支持）。
  function watchVideoErrors() {
    document.addEventListener('error', function (event) {
      var target = event.target;
      if (!target || target.tagName !== 'VIDEO') return;
      var error = target.error;
      if (!error) return;
      // MEDIA_ERR_SRC_NOT_SUPPORTED (4) → 格式/DRM 不支持。
      // MEDIA_ERR_DECODE (3) → 解码失败。
      if (error.code === 4) {
        reportIssue('media_limit',
          'YouTube 视频可能受 DRM 保护或使用不支持的编解码格式'
        );
      } else if (error.code === 3) {
        reportIssue('media_limit',
          'YouTube 视频解码失败，可能因媒体段请求不完整'
        );
      }
    }, true);

    // 检测 <video> 的网络状态异常。
    document.addEventListener('loadedmetadata', function (event) {
      var video = event.target;
      if (video.tagName !== 'VIDEO') return;
      // 如果 networkState 停留在 NETWORK_NO_SOURCE (3)，说明所有源都加载失败。
      setTimeout(function () {
        if (video.networkState === 3 && video.readyState === 0) {
          reportIssue('media_limit',
            'YouTube 视频源加载失败，可能受 DRM 保护或媒体段无法获取'
          );
        }
      }, 5000);
    }, true);
  }

  // 检测 streamingData 缺失（YouTube 反爬虫）。
  function checkStreamingData() {
    if (typeof window.ytInitialPlayerResponse !== 'object') return;
    var response = window.ytInitialPlayerResponse;
    if (!response) return;
    // playabilityStatus 包含错误原因。
    var status = response.playabilityStatus;
    if (status && status.status === 'ERROR') {
      var reason = status.reason || '未知错误';
      reportIssue('media_limit', 'YouTube 播放受限：' + reason);
      return;
    }
    // streamingData 缺失但状态不是 ERROR → 可能是反爬虫静默拦截。
    if (!response.streamingData && status && status.status === 'OK') {
      reportIssue('media_limit',
        'YouTube 视频缺少流媒体数据，可能被站点风控检测'
      );
    }
  }

  // ── 移动端修复 ──

  // 移动版 YouTube 播放器依赖 requestFullscreen 进入全屏播放模式。
  // 在代理 iframe 中，需把全屏请求转发到外层 iframe 元素。
  function installMobileFullscreenFix() {
    var isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (!isMobile) return;

    try {
      var origRequestFs = HTMLVideoElement.prototype.requestFullscreen;
      if (!origRequestFs) return;

      HTMLVideoElement.prototype.requestFullscreen = function () {
        try {
          if (window.frameElement && typeof window.frameElement.requestFullscreen === 'function') {
            return window.frameElement.requestFullscreen();
          }
        } catch (_) {}
        return origRequestFs.apply(this, arguments);
      };
    } catch (_) {}
  }

  // 修正导航链接：YouTube 内部的链接可能被 Scramjet 改写为代理源路径。
  function fixNavigationLinks() {
    document.addEventListener('click', function (event) {
      var link = event.target.closest('a');
      if (!link || !link.href) return;
      // 跳过 javascript: 等伪协议。
      if (!/^https?:\\/\\//i.test(link.href)) return;
      // 让 Scramjet 处理同站链接，不做额外干预。
    }, true);
  }

  installPerformanceMarkGuard();
  seedDefaultCookies();
  installStorageApiGuard();
  installVp9CodecGuard();
  installMediaCapabilitiesCodecGuard();
  installFunctionToStringGuard();
  installPlayerResponseGuard();
  installMobileFullscreenFix();
  installYouTubeCaughtErrorNoiseFilter();
  setTimeout(installYouTubeCaughtErrorNoiseFilter, 0);
  setTimeout(installYouTubeCaughtErrorNoiseFilter, 500);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      watchVideoErrors();
      checkStreamingData();
      fixNavigationLinks();
    });
  } else {
    watchVideoErrors();
    checkStreamingData();
    fixNavigationLinks();
  }
})();
`.trim();
}

export function createYouTubePatches(): InjectionRule[] {
	return [
		{
			hostPattern: YOUTUBE_HOST_PATTERN,
			script: youTubePatchScript(),
			position: "head",
			timing: "immediate",
		},
	];
}
