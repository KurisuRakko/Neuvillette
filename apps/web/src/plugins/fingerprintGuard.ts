/**
 * FingerprintGuardPlugin — 对代理页面注入轻量级浏览器指纹对抗脚本。
 *
 * 现代反自动化系统常利用 Canvas / WebGL / AudioContext 等 API 做浏览器指纹识别。
 * 本插件通过在代理页面上下文中注入微量噪声来扰动指纹，同时尽力不影响正常的
 * 图形渲染、音频播放等功能。
 *
 * 关键设计约束（兼顾兼容性）：
 *   - Canvas: 仅对小尺寸画布（< 100×100，典型的指纹探测尺寸）添加噪声
 *   - WebGL: 不再修改 RENDERER/VENDOR（后缀太容易检测，且破坏真实 WebGL 应用）
 *   - Audio: 扰动幅度极小（1e-9 量级），完全听不见
 *   - toBlob: 保持同步语义，不再通过 Image 异步往返
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";
import { matchSiteProfile } from "../siteProfiles";

function createFingerprintGuardScript(): string {
  return `
(function () {
  if (window.__neuvilletteFingerprintGuardInstalled) return;
  window.__neuvilletteFingerprintGuardInstalled = true;

  // 使用 per-frame session 随机种子，避免跨源关联。
  var sessionSeed = Math.floor(Math.random() * 0xffffffff);

  function seededRandom() {
    sessionSeed = (sessionSeed * 1103515245 + 12345) & 0x7fffffff;
    return sessionSeed / 0x7fffffff;
  }

  // ---- Canvas 指纹对抗 ----
  // 仅对小画布（< 100×100）添加指纹噪声。
  // 指纹探测通常使用离屏小画布；真实应用（图片编辑、图表等）使用大画布，
  // 不应受到干扰。
  var FINGERPRINT_CANVAS_SIZE_THRESHOLD = 100;

  function isFingerprintCanvas(canvas) {
    return canvas.width > 0 && canvas.height > 0 &&
           canvas.width <= FINGERPRINT_CANVAS_SIZE_THRESHOLD &&
           canvas.height <= FINGERPRINT_CANVAS_SIZE_THRESHOLD;
  }

  // 仅覆盖 2D context 的 toDataURL / toBlob。
  // WebGL canvas 不做扰动，避免破坏 3D 应用。
  var origToDataURL = HTMLCanvasElement.prototype.toDataURL;
  var origToBlob = HTMLCanvasElement.prototype.toBlob;

  HTMLCanvasElement.prototype.toDataURL = function () {
    if (!isFingerprintCanvas(this)) {
      return origToDataURL.apply(this, arguments);
    }
    var ctx = this.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      try {
        var imageData = ctx.getImageData(0, 0, this.width, this.height);
        var data = imageData.data;
        // 仅修改 1-2 个像素的 alpha 最低位，肉眼完全不可见
        var modCount = Math.min(2, this.width * this.height);
        for (var i = 0; i < modCount; i++) {
          var idx = Math.floor(seededRandom() * (this.width * this.height)) * 4;
          if (idx + 3 < data.length) {
            data[idx + 3] = (data[idx + 3] & 0xfe) | (seededRandom() > 0.5 ? 1 : 0);
          }
        }
        ctx.putImageData(imageData, 0, 0);
      } catch (_) {
        // getImageData 可能因跨域限制失败，静默跳过。
      }
    }
    return origToDataURL.apply(this, arguments);
  };

  HTMLCanvasElement.prototype.toBlob = function (callback) {
    if (!isFingerprintCanvas(this)) {
      return origToBlob.apply(this, arguments);
    }
    // 对小画布走加噪 toDataURL 再回导 toBlob；
    // 对大画布直接透传，不改变异步/同步语义。
    var type = arguments[1];
    var quality = arguments[2];
    // 先加噪，再转 blob，保持 toBlob 的异步回调语义不变
    HTMLCanvasElement.prototype.toDataURL.call(this, type, quality);
    return origToBlob.apply(this, arguments);
  };

  // ---- AudioContext 指纹对抗 ----
  // 对频率数据最低有效位添加 ±1 抖动，幅度在可听阈值以下。
  try {
    var OrigAudioContext = window.AudioContext || window.webkitAudioContext;
    if (OrigAudioContext && OrigAudioContext.prototype) {
      var AnalyserProto = Object.getPrototypeOf(
        (new OrigAudioContext()).createAnalyser()
      );

      if (AnalyserProto) {
        var origGetFreq = AnalyserProto.getByteFrequencyData;
        var origGetByteTime = AnalyserProto.getByteTimeDomainData;

        if (origGetFreq) {
          AnalyserProto.getByteFrequencyData = function (array) {
            origGetFreq.call(this, array);
            // 仅修改非零非边界值的 LSB
            for (var i = 0; i < array.length; i++) {
              if (array[i] > 1 && array[i] < 254) {
                array[i] += seededRandom() > 0.5 ? 1 : -1;
              }
            }
          };
        }

        if (origGetByteTime) {
          AnalyserProto.getByteTimeDomainData = function (array) {
            origGetByteTime.call(this, array);
            for (var i = 0; i < array.length; i++) {
              if (array[i] > 1 && array[i] < 254) {
                array[i] += seededRandom() > 0.5 ? 1 : -1;
              }
            }
          };
        }
      }
    }
  } catch (_) {
    // AudioContext 可能不可用，静默跳过。
  }

  // 注意：不再修改 WebGL RENDERER/VENDOR。
  // 之前的后缀方式（_gl_xxxx）极容易被指纹脚本检测为篡改标记，
  // 反而成为独特的指纹特征。WebGL 指纹对抗的收益远小于破坏风险。
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function shouldInstallFingerprintGuard(hostname: string): boolean {
  const profile = matchSiteProfile(hostname);
  return profile?.runtimeHints?.disableFingerprintGuard !== true;
}

export function createFingerprintGuardPlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const guardScript = createFingerprintGuardScript();

  return new (class FingerprintGuardPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-fingerprint-guard", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;
        if (!shouldInstallFingerprintGuard(context.client.url.hostname)) return;

        const script = context.window.document.createElement("script");
        script.textContent = guardScript;
        context.window.document.head?.append(script);
        script.remove();
      });
    }
  })();
}
