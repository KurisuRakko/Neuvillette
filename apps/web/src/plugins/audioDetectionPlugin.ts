/**
 * AudioDetectionPlugin — 检测代理页面是否正在播放音频。
 *
 * 通过拦截 HTMLMediaElement 的 play/pause 事件和 AudioContext 的创建，
 * 实时上报音频播放状态给壳层，用于显示标签页的音频指示器。
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";

function createAudioDetectionScript(): string {
  return `
(function () {
  if (window.__neuvilletteAudioDetectionInstalled) return;
  window.__neuvilletteAudioDetectionInstalled = true;

  var hasAudio = false;
  var audioElements = [];
  var audioContexts = [];

  function postAudible(audible) {
    if (audible === hasAudio) return;
    hasAudio = audible;
    try {
      window.parent.postMessage({
        type: 'neuvillette:audible',
        audible: audible
      }, '*');
    } catch (_) {}
  }

  // 检查是否有任何活跃的音频
  function checkAudio() {
    var playing = false;
    for (var i = 0; i < audioElements.length; i++) {
      var el = audioElements[i];
      if (el && !el.paused && !el.muted && el.volume > 0) {
        playing = true;
        break;
      }
    }
    if (!playing) {
      for (var j = 0; j < audioContexts.length; j++) {
        var ctx = audioContexts[j];
        if (ctx && ctx.state === 'running') {
          playing = true;
          break;
        }
      }
    }
    postAudible(playing);
  }

  // 拦截 HTMLMediaElement.prototype.play
  var origPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (audioElements.indexOf(this) === -1) {
      audioElements.push(this);
    }
    var that = this;
    function onPlay() {
      that.removeEventListener('playing', onPlay);
      checkAudio();
    }
    function onPause() {
      checkAudio();
    }
    this.addEventListener('playing', onPlay, { once: true });
    this.addEventListener('pause', onPause);
    this.addEventListener('ended', onPause);
    this.addEventListener('waiting', function() {
      setTimeout(checkAudio, 1000);
    });
    return origPlay.apply(this, arguments);
  };

  // 拦截 AudioContext 构造函数
  var OrigAudioContext = window.AudioContext || window.webkitAudioContext;
  if (OrigAudioContext) {
    var AudioContextProxy = function () {
      var ctx = new OrigAudioContext(arguments.length > 0 ? arguments[0] : undefined);
      audioContexts.push(ctx);
      ctx.addEventListener('statechange', function () {
        checkAudio();
      });
      return ctx;
    };
    AudioContextProxy.prototype = OrigAudioContext.prototype;
    window.AudioContext = AudioContextProxy;
    if (window.webkitAudioContext) {
      window.webkitAudioContext = AudioContextProxy;
    }
  }

  // 定期检查（兜底）
  setInterval(checkAudio, 2000);
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function createAudioDetectionPlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const script = createAudioDetectionScript();

  return new (class AudioDetectionPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-audio-detection", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        const doc = context.window.document;
        const parent = doc.head || doc.documentElement || doc.body;
        if (!parent) return;

        const s = doc.createElement("script");
        s.textContent = script;
        parent.append(s);
        s.remove();
      });
    }
  })();
}
