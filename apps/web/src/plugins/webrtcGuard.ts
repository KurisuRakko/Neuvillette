/**
 * WebRTCGuardPlugin — 拦截代理页面中的 WebRTC API，防止真实 IP 泄露。
 *
 * WebRTC 可以通过 STUN/TURN 服务器泄露用户的真实 IP 地址，
 * 即使在代理后面。本插件禁用 RTCPeerConnection 和相关 API，
 * 同时提供合理的错误消息，避免站点因 WebRTC 不可用而崩溃。
 *
 * 拦截的 API：
 *   - RTCPeerConnection (以及 webkitRTCPeerConnection / mozRTCPeerConnection)
 *   - RTCDataChannel (通过 RTCPeerConnection 创建)
 *   - MediaDevices.getUserMedia (可选：摄像头/麦克风在代理中通常不可用)
 *
 * 注意：不拦截 getUserMedia，因为某些站点仅用它做音视频通话（非 WebRTC 数据传输）。
 */
import type * as ControllerExports from "@mercuryworkshop/scramjet-controller";
import type { Frame } from "@mercuryworkshop/scramjet-controller";

function createWebRTCGuardScript(): string {
  return `
(function () {
  if (window.__neuvilletteWebRTCGuardInstalled) return;
  window.__neuvilletteWebRTCGuardInstalled = true;

  var WEBRTC_DISABLED_MESSAGE = 'WebRTC is disabled in proxy context to prevent IP leaks';

  // 空实现的 RTCPeerConnection stub —— 防止站点因 RTCPeerConnection 不存在而走异常分支
  function createDisabledRTCPeerConnection() {
    var stub = function () {
      throw new DOMException(WEBRTC_DISABLED_MESSAGE, 'NotAllowedError');
    };
    stub.prototype.createOffer = function () {
      return Promise.reject(new DOMException(WEBRTC_DISABLED_MESSAGE, 'NotAllowedError'));
    };
    stub.prototype.createAnswer = function () {
      return Promise.reject(new DOMException(WEBRTC_DISABLED_MESSAGE, 'NotAllowedError'));
    };
    stub.prototype.setLocalDescription = function () {
      return Promise.reject(new DOMException(WEBRTC_DISABLED_MESSAGE, 'NotAllowedError'));
    };
    stub.prototype.setRemoteDescription = function () {
      return Promise.reject(new DOMException(WEBRTC_DISABLED_MESSAGE, 'NotAllowedError'));
    };
    stub.prototype.addIceCandidate = function () {
      return Promise.reject(new DOMException(WEBRTC_DISABLED_MESSAGE, 'NotAllowedError'));
    };
    stub.prototype.close = function () {};
    stub.prototype.getStats = function () {
      return Promise.reject(new DOMException(WEBRTC_DISABLED_MESSAGE, 'NotAllowedError'));
    };
    stub.prototype.getSenders = function () { return []; };
    stub.prototype.getReceivers = function () { return []; };
    stub.prototype.getTransceivers = function () { return []; };
    stub.prototype.addTrack = function () {};
    stub.prototype.removeTrack = function () {};
    stub.prototype.createDataChannel = function () {
      throw new DOMException(WEBRTC_DISABLED_MESSAGE, 'NotAllowedError');
    };
    stub.prototype.addEventListener = function () {};
    stub.prototype.removeEventListener = function () {};
    Object.defineProperty(stub.prototype, 'connectionState', { get: function () { return 'closed'; } });
    Object.defineProperty(stub.prototype, 'iceConnectionState', { get: function () { return 'closed'; } });
    Object.defineProperty(stub.prototype, 'signalingState', { get: function () { return 'closed'; } });
    Object.defineProperty(stub.prototype, 'localDescription', { get: function () { return null; } });
    Object.defineProperty(stub.prototype, 'remoteDescription', { get: function () { return null; } });
    return stub;
  }

  var DisabledRTCPeerConnection = createDisabledRTCPeerConnection();

  try {
    window.RTCPeerConnection = DisabledRTCPeerConnection;
    if (window.webkitRTCPeerConnection) {
      window.webkitRTCPeerConnection = DisabledRTCPeerConnection;
    }
    if (window.mozRTCPeerConnection) {
      window.mozRTCPeerConnection = DisabledRTCPeerConnection;
    }
  } catch (_) {
    // 某些浏览器可能不允许重定义
  }

  console.info('[Neuvillette] WebRTC disabled to prevent IP leaks');
})();
`.trim();
}

type ManagedPluginConstructor = Pick<
  typeof ControllerExports,
  "ManagedPlugin"
>["ManagedPlugin"];

export function createWebRTCGuardPlugin(
  ManagedPlugin: ManagedPluginConstructor,
): ControllerExports.ManagedPlugin {
  const guardScript = createWebRTCGuardScript();

  return new (class WebRTCGuardPlugin extends ManagedPlugin {
    constructor() {
      super("neuvillette-webrtc-guard", []);
    }

    install(frame: Frame): void {
      this.tap(frame.hooks.init.post, (context) => {
        if (!context?.isTopLevel) return;

        const script = context.window.document.createElement("script");
        script.textContent = guardScript;
        context.window.document.head?.append(script);
        script.remove();
      });
    }
  })();
}
