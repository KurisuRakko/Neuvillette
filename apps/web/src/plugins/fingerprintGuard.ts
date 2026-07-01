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

  function seededRandomFloat() {
    sessionSeed = (sessionSeed * 1103515245 + 12345) & 0x7fffffff;
    return sessionSeed / 0x7fffffff;
  }

  // ---- Canvas 指纹对抗 ----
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
          var idx = Math.floor(seededRandomFloat() * (this.width * this.height)) * 4;
          if (idx + 3 < data.length) {
            data[idx + 3] = (data[idx + 3] & 0xfe) | (seededRandomFloat() > 0.5 ? 1 : 0);
          }
        }
        ctx.putImageData(imageData, 0, 0);
      } catch (_) {
        // getImageData 可能因跨域限制失败，静默跳过。
      }
    }
    return origToDataURL.apply(this, arguments);
  };

  HTMLCanvasElement.prototype.toBlob = function () {
    var canvas = this;
    if (!isFingerprintCanvas(canvas)) {
      return origToBlob.apply(canvas, arguments);
    }
    var callback = arguments[0];
    var type = arguments[1];
    var quality = arguments[2];
    if (typeof callback !== 'function') {
      return origToBlob.apply(canvas, arguments);
    }
    // 先通过加噪 toDataURL 获取被篡改的 data URL
    try {
      var noisyDataUrl = canvas.toDataURL(type, quality);
      // 将 data URL 转为 Blob
      var byteString = atob(noisyDataUrl.split(',')[1]);
      var ab = new ArrayBuffer(byteString.length);
      var ia = new Uint8Array(ab);
      for (var i = 0; i < byteString.length; i++) {
        ia[i] = byteString.charCodeAt(i);
      }
      var blob = new Blob([ab], { type: type || 'image/png' });
      setTimeout(function() { callback(blob); }, 0);
      return;
    } catch (_) {
      // 失败时回退到原始方法
      return origToBlob.apply(canvas, arguments);
    }
  };

  // ---- Canvas fillText 填充文字探测 ----
  // 指纹脚本常使用 fillText 在离屏 canvas 上渲染特定字符组合，
  // 通过 toDataURL 结果生成唯一标识。这里在 fillText 的对齐场景添加噪声。
  try {
    var origFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function () {
      var canvas = this.canvas;
      if (canvas && isFingerprintCanvas(canvas)) {
        // 只对小指纹画布做微小偏移噪声
        var args = Array.prototype.slice.call(arguments);
        // 在最后一个参数（maxWidth 之后）不修改，仅对文本位置加亚像素噪声
        if (typeof args[1] === 'number') {
          args[1] += (seededRandomFloat() - 0.5) * 0.1; // ±0.05px 偏移
        }
        if (typeof args[2] === 'number') {
          args[2] += (seededRandomFloat() - 0.5) * 0.1;
        }
        return origFillText.apply(this, args);
      }
      return origFillText.apply(this, arguments);
    };
  } catch (_) {}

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
                array[i] += seededRandomFloat() > 0.5 ? 1 : -1;
              }
            }
          };
        }

        if (origGetByteTime) {
          AnalyserProto.getByteTimeDomainData = function (array) {
            origGetByteTime.call(this, array);
            for (var i = 0; i < array.length; i++) {
              if (array[i] > 1 && array[i] < 254) {
                array[i] += seededRandomFloat() > 0.5 ? 1 : -1;
              }
            }
          };
        }
      }

      // ---- OscillatorNode 指纹对抗 ----
      // 指纹脚本可能使用 OscillatorNode 播放特定频率并通过 analyser 检测
      try {
        var origCreateOscillator = OrigAudioContext.prototype.createOscillator;
        if (origCreateOscillator) {
          OrigAudioContext.prototype.createOscillator = function () {
            var osc = origCreateOscillator.call(this);
            var origGetFrequency = Object.getOwnPropertyDescriptor(
              Object.getPrototypeOf(osc), 'frequency'
            );
            if (origGetFrequency && origGetFrequency.get) {
              var origFreqValue = origGetFrequency.get.call(osc);
              // 不做修改——保留频率设置以保持音频正常播放
            }
            return osc;
          };
        }
      } catch (_) {}
    }
  } catch (_) {
    // AudioContext 可能不可用，静默跳过。
  }

  // ---- Font 指纹对抗 ----
  // 指纹脚本通过 document.fonts.check() / measure() 检测特定字体是否存在，
  // 或通过 document.fonts.ready 遍历可用字体家族推断操作系统。
  // 对常见且易被检测的字体检测添加噪声。
  try {
    if (document.fonts && typeof document.fonts.check === 'function') {
      var origFontsCheck = document.fonts.check.bind(document.fonts);
      document.fonts.check = function(font, text) {
        // 对常见的指纹检测字体组合返回 true，避免暴露真实字体集
        var result = origFontsCheck(font, text);
        if (!result && font) {
          // 对探测性字体返回 true（大多数系统都有这些字体，干扰指纹笛卡尔积）
          var fingerFonts = ['Arial', 'Helvetica', 'Times New Roman', 'Courier New', 'Verdana', 'Georgia', 'Tahoma', 'Trebuchet MS'];
          for (var fi = 0; fi < fingerFonts.length; fi++) {
            if (font.indexOf(fingerFonts[fi]) !== -1) {
              return true;
            }
          }
        }
        return result;
      };
    }
  } catch (_) {}

  // ---- WebGL 对抗（最小干预） ----
  // 不做 RENDERER/VENDOR 修改（之前已被移除），但对小尺寸 WebGL canvas
  // 的 readPixels 做最低限度噪声，防范极小范围内的 fingerprint 探测。
  try {
    if (typeof WebGLRenderingContext !== 'undefined' && WebGLRenderingContext.prototype) {
      var origReadPixels = WebGLRenderingContext.prototype.readPixels;
      WebGLRenderingContext.prototype.readPixels = function(x, y, width, height, format, type, pixels) {
        var result = origReadPixels.call(this, x, y, width, height, format, type, pixels);
        // 只对小纹理读回做噪声（72x72 以下）
        if (width > 0 && height > 0 && width <= 72 && height <= 72 && pixels) {
          try {
            var view = null;
            if (pixels instanceof Uint8Array) view = pixels;
            else if (pixels && pixels.buffer) {
              var byteLength = pixels.byteLength || pixels.buffer.byteLength;
              if (byteLength > 0) view = new Uint8Array(pixels.buffer, pixels.byteOffset || 0, byteLength);
            }
            if (view) {
              var modPixelCount = Math.min(2, width * height);
              for (var pi = 0; pi < modPixelCount; pi++) {
                var pxIdx = Math.floor(seededRandomFloat() * (width * height)) * 4;
                if (pxIdx + 3 < view.length) {
                  view[pxIdx + 3] = (view[pxIdx + 3] & 0xfe) | (seededRandomFloat() > 0.5 ? 1 : 0);
                }
              }
            }
          } catch (_) {}
        }
        return result;
      };
    }
  } catch (_) {
    // WebGL 可能不可用，静默跳过。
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
