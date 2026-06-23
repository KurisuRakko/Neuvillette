import { createShellUrlForTarget, decodeProxyPathTarget } from "./proxyUi";

const RECOVERY_MESSAGE_TYPE = "neuvillette:navigate";

type LocationLike = {
  origin: string;
  pathname: string;
};

type HistoryLike = {
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
};

type ParentWindowLike = {
  postMessage(message: unknown, targetOrigin: string): void;
};

type WindowLike = {
  parent: unknown;
  self: unknown;
};

export type ProxyFallbackRecoveryResult =
  | {
      kind: "none";
      shouldRenderApp: true;
    }
  | {
      kind: "top-level";
      shellUrl: string;
      shouldRenderApp: true;
      target: string;
    }
  | {
      kind: "iframe";
      shouldRenderApp: false;
      target: string;
    };

export type ProxyFallbackRecoveryOptions = {
  history: HistoryLike;
  isEmbedded: boolean;
  location: LocationLike;
  parentWindow: ParentWindowLike;
};

export function isEmbeddedWindow(win: WindowLike = window): boolean {
  try {
    return win.parent !== win.self;
  } catch {
    return true;
  }
}

export function describeProxyFallbackRecovery(
  location: LocationLike,
  isEmbedded: boolean
): ProxyFallbackRecoveryResult {
  const target = decodeProxyPathTarget(location.pathname);
  if (!target) {
    return { kind: "none", shouldRenderApp: true };
  }

  if (isEmbedded) {
    return {
      kind: "iframe",
      shouldRenderApp: false,
      target
    };
  }

  return {
    kind: "top-level",
    shellUrl: createShellUrlForTarget(target),
    shouldRenderApp: true,
    target
  };
}

export function recoverProxyFallbackNavigation(
  options: ProxyFallbackRecoveryOptions = {
    history: window.history,
    isEmbedded: isEmbeddedWindow(window),
    location: window.location,
    parentWindow: window.parent
  }
): ProxyFallbackRecoveryResult {
  const recovery = describeProxyFallbackRecovery(
    options.location,
    options.isEmbedded
  );

  if (recovery.kind === "top-level") {
    options.history.replaceState(null, "", recovery.shellUrl);
  }

  if (recovery.kind === "iframe") {
    try {
      options.parentWindow.postMessage(
        {
          type: RECOVERY_MESSAGE_TYPE,
          url: recovery.target
        },
        options.location.origin
      );
    } catch {
      // iframe fallback 只是恢复通道；postMessage 失败时保持轻量恢复页即可。
    }
  }

  return recovery;
}

export function renderProxyFallbackRecoveryPage(root: HTMLElement): void {
  root.innerHTML = `
    <main class="proxy-fallback-recovery" aria-live="polite">
      <h1>代理正在恢复</h1>
      <p>正在回到正常代理入口，请稍候。</p>
    </main>
  `;
}
