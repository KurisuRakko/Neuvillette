/**
 * useProxyInit — 代理初始化 hook，从 App.tsx 提取（原约 90 行 useEffect）。
 *
 * 优化点：
 *   - 动态 import createScramjetFrame（未登录首屏不解析代理运行时代码）
 *   - 优先使用 /api/session 已下发的 transportToken，避免额外请求往返
 *   - 注册性能 mark：proxy-ready
 *   - 多标签支持：返回 createTabFrameRef，Controller 就绪后可用于创建新标签帧
 *
 * 此 hook 只管理异步初始化流程；failureNotice/message 等状态仍由 App.tsx 控制，
 * 通过回调更新，因为导航预检和消息监听等路径也会设置这些状态。
 */
import { useEffect, useRef } from "react";
import type { CompatibilityIssue } from "../compatibility";
import { initializationFailedNotice, type ProxyFailureNotice } from "../proxyFailure";
import { purgeWhenUserChanges } from "../storage";
import type { SessionResponse } from "../types";
import type { AdvancedCompatibilityPreferences } from "../uiPreferences";
import type { NeuvilletteScramjetFrame } from "../scramjet";
import { getSharedController } from "../multiFrameController";

export type ProxyStatus = "idle" | "loading" | "ready" | "error";
const PROXY_INIT_GRACE_MS = 12_000;

export type FrameRef = React.RefObject<NeuvilletteScramjetFrame | null>;

export type CreateTabFrameFn = (
  container: HTMLElement,
  onUrlChange: (url: string) => void,
  onError?: (message: string, issue?: CompatibilityIssue) => void,
  onNavigate?: (url: string) => void
) => NeuvilletteScramjetFrame;

export type ProxyInitCallbacks = {
  session: SessionResponse | null;
  frameHostRef: React.RefObject<HTMLDivElement | null>;
  initialTarget: string;
  advancedCompatibility: AdvancedCompatibilityPreferences;
  onUrlChange: (url: string) => void;
  onStage: (stage: string) => void;
  onError: (message: string, issue?: CompatibilityIssue) => void;
  onInitTimeout?: () => void;
  onNavigate: (url: string) => void;
  onFrameReady: (frame: Awaited<
    ReturnType<typeof import("../scramjet").createScramjetFrame>
  >) => Promise<void>;
  setProxyStatus: (status: ProxyStatus) => void;
  setFailureNotice: (notice: ProxyFailureNotice | null) => void;
  setMessage: (msg: string) => void;
};

export type ProxyInitResult = {
  frameRef: FrameRef;
  /** 在所有一次性启动完成后可用的帧工厂（用于创建额外的标签页 iframe） */
  createTabFrameRef: React.RefObject<CreateTabFrameFn | null>;
};

export function useProxyInit(callbacks: ProxyInitCallbacks): ProxyInitResult {
  const {
    session,
    frameHostRef,
    initialTarget,
    advancedCompatibility,
    onUrlChange,
    onStage,
    onError,
    onInitTimeout,
    onNavigate,
    onFrameReady,
    setProxyStatus,
    setFailureNotice,
    setMessage,
  } = callbacks;

  const frameRef = useRef<NeuvilletteScramjetFrame | null>(null);
  const createTabFrameRef = useRef<CreateTabFrameFn | null>(null);

  useEffect(() => {
    if (!session?.authenticated || !session.user || !frameHostRef.current) {
      return;
    }

    let active = true;
    let initTimeout: number | null = null;
    const clearInitTimeout = () => {
      if (initTimeout === null) return;
      window.clearTimeout(initTimeout);
      initTimeout = null;
    };

    setProxyStatus("loading");
    setMessage("");
    setFailureNotice(null);
    initTimeout = window.setTimeout(() => {
      if (!active || frameRef.current) return;
      // 初始化可能卡在第三方代理运行时内部；先释放 UI，后台继续等待完成。
      setMessage("代理还在准备中，主页可以先输入搜索内容");
      onInitTimeout?.();
    }, PROXY_INIT_GRACE_MS);

    // 在 effect 作用域捕获模块引用，供 .then() 闭包使用
    let moduleCreateFrameForTab: typeof import("../scramjet").createFrameForTab;

    // 动态导入代理模块：未登录首屏不解析 Scramjet/Bare 的 JavaScript
    Promise.all([
      import("../scramjet"),
      import("../scramjetTransport"),
    ])
      .then(async ([
        { createScramjetFrame, createFrameForTab },
        { setCachedTransportToken },
      ]) => {
        moduleCreateFrameForTab = createFrameForTab;

        if (!active || !frameHostRef.current) return null;

        // 优先使用 session 已下发的 transport token，省去单独请求
        if (session.transportToken) {
          setCachedTransportToken(session.transportToken);
        }

        await purgeWhenUserChanges(session.user!.id);
        if (!active || !frameHostRef.current) return null;

        return createScramjetFrame(
          frameHostRef.current,
          onUrlChange,
          onStage,
          onError,
          onNavigate,
          advancedCompatibility,
        );
      })
      .then(async (frame) => {
        if (!active || !frame) return;
        clearInitTimeout();
        frameRef.current = frame;
        performance.mark("proxy-ready");
        setProxyStatus("ready");
        setMessage("");
        setFailureNotice(null);

        // 暴露帧工厂：后续标签页可直接创建新 iframe 而不重新初始化 Controller。
        createTabFrameRef.current = (
          container,
          tabOnUrlChange,
          tabOnError?,
          tabOnNavigate?
        ) => {
          return moduleCreateFrameForTab(
            container,
            getSharedController(),
            tabOnUrlChange,
            tabOnError,
            tabOnNavigate,
            advancedCompatibility,
          );
        };

        await onFrameReady(frame);
      })
      .catch((error: unknown) => {
        if (!active) return;
        clearInitTimeout();
        setProxyStatus("error");
        setFailureNotice(
          initializationFailedNotice(
            error instanceof Error ? error.message : "代理初始化失败",
          ),
        );
      });

    return () => {
      active = false;
      clearInitTimeout();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.authenticated, session?.user?.id, session?.transportToken, initialTarget]);

  return { frameRef, createTabFrameRef };
}
