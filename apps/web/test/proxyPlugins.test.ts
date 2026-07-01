import { describe, expect, it, vi } from "vitest";
import { createChromeApiStubsScript } from "../src/plugins/chromeApiStubs";
import { createDomSanitizerScript } from "../src/plugins/domSanitizer";
import { createDynamicContentScript } from "../src/plugins/dynamicContent";
import { shouldInstallFingerprintGuard } from "../src/plugins/fingerprintGuard";
import { createReducedMotionScript } from "../src/plugins/reducedMotionPlugin";
import {
  bridgeSameOriginLinkClick,
  bridgeSameOriginGetFormSubmit,
  createDuckDuckGoSearchBridgeScript,
  createReportIssueBridgeScript
} from "../src/plugins/scriptInjector";

type ScriptEnvironment = {
  window: Record<string, unknown>;
  document: Record<string, unknown>;
  navigator: Record<string, unknown>;
  history: Record<string, unknown>;
  XMLHttpRequest: typeof FakeXMLHttpRequest;
  MutationObserver: typeof FakeMutationObserver;
  console: Pick<Console, "info" | "warn">;
  DOMException: typeof globalThis.DOMException;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
};

class FakeXMLHttpRequest {
  open(): string {
    return "open";
  }
}

class FakeMutationObserver {
  observe(): void {}
}

class FakeFormData {
  constructor(private readonly form: { fields?: Array<[string, string]> }) {}

  forEach(callback: (value: string, key: string) => void): void {
    for (const [key, value] of this.form.fields || []) {
      callback(value, key);
    }
  }
}

function createDocumentStub(): Record<string, unknown> {
  return {
    readyState: "complete",
    head: {},
    querySelectorAll: () => [],
    addEventListener: () => undefined
  };
}

function createScriptEnvironment(): ScriptEnvironment {
  return {
    window: {
      open: () => null,
      addEventListener: () => undefined
    },
    document: createDocumentStub(),
    navigator: {},
    history: {
      pushState: () => undefined,
      replaceState: () => undefined
    },
    XMLHttpRequest: FakeXMLHttpRequest,
    MutationObserver: FakeMutationObserver,
    console: {
      info: () => undefined,
      warn: () => undefined
    },
    DOMException: globalThis.DOMException,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout
  };
}

function runInjectedScript(script: string, env: ScriptEnvironment): void {
  const execute = Function(
    "window",
    "document",
    "navigator",
    "history",
    "XMLHttpRequest",
    "MutationObserver",
    "console",
    "DOMException",
    "setTimeout",
    "clearTimeout",
    script
  );

  execute(
    env.window,
    env.document,
    env.navigator,
    env.history,
    env.XMLHttpRequest,
    env.MutationObserver,
    env.console,
    env.DOMException,
    env.setTimeout,
    env.clearTimeout
  );
}

describe("proxy injected plugins", () => {
  it("skips fingerprint guard for AO3 legacy pages only", () => {
    expect(shouldInstallFingerprintGuard("archiveofourown.org")).toBe(false);
    expect(shouldInstallFingerprintGuard("www.archiveofourown.org")).toBe(false);
    expect(shouldInstallFingerprintGuard("www.youtube.com")).toBe(true);
    expect(shouldInstallFingerprintGuard("example.com")).toBe(true);
  });

  it("does not crash when target context has no serviceWorker API", () => {
    const env = createScriptEnvironment();

    expect(() => runInjectedScript(createDomSanitizerScript(), env)).not.toThrow();
    expect(env.navigator).not.toHaveProperty("serviceWorker");
  });

  it("forces reduced motion inside rendered proxy pages", () => {
    const appended: Array<{ id?: string; textContent?: string }> = [];
    const documentStub = {
      readyState: "complete",
      head: {
        appendChild: (node: { id?: string; textContent?: string }) => {
          appended.push(node);
          return node;
        }
      },
      createElement: () => ({ id: "", textContent: "" }),
      getElementById: () => null,
      addEventListener: () => undefined
    };
    const env = createScriptEnvironment();
    env.document = documentStub;

    runInjectedScript(createReducedMotionScript(), env);

    const matchMedia = env.window.matchMedia as (query: string) => {
      matches: boolean;
      media: string;
    };
    expect(matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);
    expect(matchMedia("(prefers-reduced-motion: no-preference)").matches).toBe(false);
    expect(appended[0]?.id).toBe("__neuvillette_reduced_motion");
    expect(appended[0]?.textContent).toContain("animation-duration:0.01ms");
  });

  it("keeps Chrome API stubs parseable after template escaping", () => {
    expect(() => Function(createChromeApiStubsScript())).not.toThrow();
  });

  it("posts navigation messages to the captured parent after escape windows are masked", () => {
    const parentWindow = { postMessage: vi.fn() };
    const env = createScriptEnvironment();
    env.window.parent = parentWindow;
    env.window.top = parentWindow;

    runInjectedScript(createDomSanitizerScript(), env);

    expect(env.window.parent).toBe(env.window);
    expect(typeof env.window.__neuvillettePostMessage).toBe("function");

    const stub = (env.window.open as (url: string) => unknown)(
      "https://example.com/search?q=neuvillette"
    ) as { closed: boolean };

    expect(stub.closed).toBe(true);
    expect(parentWindow.postMessage).toHaveBeenCalledWith(
      {
        type: "neuvillette:navigate",
        url: "https://example.com/search?q=neuvillette"
      },
      "*"
    );
  });

  it("can leave popup navigation behavior untouched for compatibility testing", () => {
    const parentWindow = { postMessage: vi.fn() };
    const nativeOpen = vi.fn(() => null);
    const env = createScriptEnvironment();
    env.window.open = nativeOpen;
    env.window.parent = parentWindow;

    runInjectedScript(
      createDomSanitizerScript({ popupNavigationGuard: false }),
      env
    );

    expect(env.window.parent).toBe(parentWindow);
    expect((env.window.open as (url: string) => unknown)("https://example.com/"))
      .toBeNull();
    expect(nativeOpen).toHaveBeenCalledWith("https://example.com/");
    expect(parentWindow.postMessage).not.toHaveBeenCalled();
  });

  it("can hide serviceWorker from target pages while keeping the proxy boundary", () => {
    const env = createScriptEnvironment();
    env.navigator.serviceWorker = {
      register: vi.fn()
    };

    runInjectedScript(
      createDomSanitizerScript({ serviceWorkerMode: "strict-hide" }),
      env
    );

    expect(env.navigator.serviceWorker).toBeUndefined();
  });

  it("bridges DuckDuckGo form submits to canonical Lite navigation", () => {
    let submitHandler:
      | ((event: {
          target: unknown;
          preventDefault: () => void;
          stopPropagation: () => void;
        }) => void)
      | null = null;
    const postMessage = vi.fn();
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const env = createScriptEnvironment();
    env.window.location = { hostname: "lite.duckduckgo.com" };
    env.window.__neuvillettePostMessage = postMessage;
    env.document.addEventListener = (type: string, handler: unknown) => {
      if (type === "submit") {
        submitHandler = handler as typeof submitHandler;
      }
    };

    runInjectedScript(createDuckDuckGoSearchBridgeScript(), env);
    submitHandler?.({
      target: {
        tagName: "FORM",
        querySelector: () => ({ value: "  youtube music  " })
      },
      preventDefault,
      stopPropagation
    });

    expect(preventDefault).toHaveBeenCalled();
    expect(stopPropagation).toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith({
      type: "neuvillette:navigate",
      url: "https://lite.duckduckgo.com/lite/?q=youtube+music"
    });
  });

  it("bridges DuckDuckGo submits when the iframe location is the proxy host", () => {
    let submitHandler:
      | ((event: {
          target: unknown;
          preventDefault: () => void;
          stopPropagation: () => void;
        }) => void)
      | null = null;
    const postMessage = vi.fn();
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const env = createScriptEnvironment();
    env.window.location = {
      hostname: "127.0.0.1",
      href: "http://127.0.0.1:8799/proxy/session/target"
    };
    env.window.__neuvilletteTargetHostname = "lite.duckduckgo.com";
    env.window.__neuvillettePostMessage = postMessage;
    env.document.addEventListener = (type: string, handler: unknown) => {
      if (type === "submit") {
        submitHandler = handler as typeof submitHandler;
      }
    };

    runInjectedScript(createDuckDuckGoSearchBridgeScript(), env);
    submitHandler?.({
      target: {
        tagName: "FORM",
        action: "https://lite.duckduckgo.com/lite/",
        querySelector: () => ({ value: "  openai  " })
      },
      preventDefault,
      stopPropagation
    });

    expect(preventDefault).toHaveBeenCalled();
    expect(stopPropagation).toHaveBeenCalled();
    expect(postMessage).toHaveBeenCalledWith({
      type: "neuvillette:navigate",
      url: "https://lite.duckduckgo.com/lite/?q=openai"
    });
  });

  it("leaves empty DuckDuckGo searches on their native form path", () => {
    let submitHandler:
      | ((event: {
          target: unknown;
          preventDefault: () => void;
          stopPropagation: () => void;
        }) => void)
      | null = null;
    const postMessage = vi.fn();
    const preventDefault = vi.fn();
    const env = createScriptEnvironment();
    env.window.location = { hostname: "lite.duckduckgo.com" };
    env.window.__neuvillettePostMessage = postMessage;
    env.document.addEventListener = (type: string, handler: unknown) => {
      if (type === "submit") {
        submitHandler = handler as typeof submitHandler;
      }
    };

    runInjectedScript(createDuckDuckGoSearchBridgeScript(), env);
    submitHandler?.({
      target: {
        tagName: "FORM",
        querySelector: () => ({ value: "   " })
      },
      preventDefault,
      stopPropagation: () => undefined
    });

    expect(preventDefault).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("bridges AO3 same-origin links through shell navigation", () => {
    const onNavigate = vi.fn();
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();

    bridgeSameOriginLinkClick(
      {
        target: {
          tagName: "A",
          getAttribute: (name: string) => name === "href" ? "/media" : null
        },
        button: 0,
        preventDefault,
        stopPropagation
      } as unknown as Event,
      "https://archiveofourown.org/",
      "http://127.0.0.1:5175",
      onNavigate
    );

    expect(preventDefault).toHaveBeenCalled();
    expect(stopPropagation).toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalledWith("https://archiveofourown.org/media");
  });

  it("bridges AO3 links when only the resolved href property is available", () => {
    const onNavigate = vi.fn();
    const preventDefault = vi.fn();

    bridgeSameOriginLinkClick(
      {
        target: {
          tagName: "A",
          href: "https://archiveofourown.org/media"
        },
        button: 0,
        preventDefault,
        stopPropagation: () => undefined
      } as unknown as Event,
      "https://archiveofourown.org/",
      "http://127.0.0.1:5175",
      onNavigate
    );

    expect(preventDefault).toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalledWith("https://archiveofourown.org/media");
  });

  it("leaves same-page AO3 anchors and external links on their native path", () => {
    const onNavigate = vi.fn();
    const preventDefault = vi.fn();

    for (const href of ["#main", "https://transformativeworks.org/"]) {
      bridgeSameOriginLinkClick(
        {
          target: {
            tagName: "A",
            getAttribute: (name: string) => name === "href" ? href : null
          },
          button: 0,
          preventDefault,
          stopPropagation: () => undefined
        } as unknown as Event,
        "https://archiveofourown.org/",
        "http://127.0.0.1:5175",
        onNavigate
      );
    }

    expect(preventDefault).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("bridges AO3 same-origin GET forms through shell navigation", () => {
    const onNavigate = vi.fn();
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const form = {
      tagName: "FORM",
      method: "get",
      action: "http://127.0.0.1:5175/works/search",
      fields: [["work_search[query]", "test"]],
      getAttribute: (name: string) => {
        if (name === "method") return "get";
        if (name === "action") return "";
        return null;
      },
      ownerDocument: {
        defaultView: {
          FormData: FakeFormData as unknown as typeof FormData
        }
      }
    };

    bridgeSameOriginGetFormSubmit(
      {
        target: form,
        preventDefault,
        stopPropagation
      } as unknown as Event,
      "https://archiveofourown.org/",
      "http://127.0.0.1:5175",
      onNavigate
    );

    expect(preventDefault).toHaveBeenCalled();
    expect(stopPropagation).toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalledWith(
      "https://archiveofourown.org/works/search?work_search%5Bquery%5D=test"
    );
  });

  it("keeps AO3 POST forms on the native path", () => {
    const onNavigate = vi.fn();
    const preventDefault = vi.fn();

    bridgeSameOriginGetFormSubmit(
      {
        target: {
          tagName: "FORM",
          method: "post",
          getAttribute: (name: string) => name === "method" ? "post" : null
        },
        preventDefault,
        stopPropagation: () => undefined
      } as unknown as Event,
      "https://archiveofourown.org/users/login",
      "http://127.0.0.1:5175",
      onNavigate
    );

    expect(preventDefault).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("leaves Scramjet-owned network APIs untouched", () => {
    const env = createScriptEnvironment();
    const fetch = () => Promise.resolve(new Response());
    const WebSocket = function WebSocketStub() {};
    const EventSource = function EventSourceStub() {};
    const originalOpen = env.XMLHttpRequest.prototype.open;

    env.window.fetch = fetch;
    env.window.WebSocket = WebSocket;
    env.window.EventSource = EventSource;

    runInjectedScript(createDynamicContentScript(), env);

    expect(env.window.fetch).toBe(fetch);
    expect(env.window.WebSocket).toBe(WebSocket);
    expect(env.window.EventSource).toBe(EventSource);
    expect(env.XMLHttpRequest.prototype.open).toBe(originalOpen);
  });

  it("keeps the direct compatibility issue bridge when it already exists", () => {
    const env = createScriptEnvironment();
    const directBridge = vi.fn();
    env.window.__neuvilletteReportIssue = directBridge;
    env.window.parent = { postMessage: vi.fn() };

    runInjectedScript(createReportIssueBridgeScript(), env);
    (env.window.__neuvilletteReportIssue as (issue: unknown) => void)({
      kind: "media_limit",
      message: "video failed"
    });

    expect(env.window.__neuvilletteReportIssue).toBe(directBridge);
    expect(directBridge).toHaveBeenCalledWith({
      kind: "media_limit",
      message: "video failed"
    });
    expect((env.window.parent as { postMessage: ReturnType<typeof vi.fn> }).postMessage)
      .not.toHaveBeenCalled();
  });

  it("falls back to parent postMessage for compatibility issue reports", () => {
    const env = createScriptEnvironment();
    const postMessage = vi.fn();
    env.window.parent = { postMessage };
    env.window.location = { href: "https://www.youtube.com/watch?v=test" };

    runInjectedScript(createReportIssueBridgeScript(), env);
    (env.window.__neuvilletteReportIssue as (issue: unknown) => void)({
      kind: "media_limit",
      message: "video failed"
    });

    expect(postMessage).toHaveBeenCalledWith(
      {
        type: "neuvillette:compat-issue",
        kind: "media_limit",
        message: "video failed",
        url: "https://www.youtube.com/watch?v=test"
      },
      "*"
    );
  });
});
