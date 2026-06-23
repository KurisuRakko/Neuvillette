/**
 * useProxyInit — 代理初始化 hook，从 App.tsx 提取（原约 90 行 useEffect）。
 *
 * 优化点：
 *   - 动态 import createScramjetFrame（未登录首屏不解析代理运行时代码）
 *   - 优先使用 /api/session 已下发的 transportToken，避免额外请求往返
 *   - 注册性能 mark：proxy-ready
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

export type ProxyStatus = "idle" | "loading" | "ready" | "error";

export type ProxyInitCallbacks = {
	session: SessionResponse | null;
	frameHostRef: React.RefObject<HTMLDivElement | null>;
	initialTarget: string;
	advancedCompatibility: AdvancedCompatibilityPreferences;
	onUrlChange: (url: string) => void;
	onStage: (stage: string) => void;
	onError: (message: string, issue?: CompatibilityIssue) => void;
	onNavigate: (url: string) => void;
	onFrameReady: (frame: Awaited<
		ReturnType<typeof import("../scramjet").createScramjetFrame>
	>) => Promise<void>;
	setProxyStatus: (status: ProxyStatus) => void;
	setFailureNotice: (notice: ProxyFailureNotice | null) => void;
	setMessage: (msg: string) => void;
};

export function useProxyInit(callbacks: ProxyInitCallbacks) {
	const {
		session,
		frameHostRef,
		initialTarget,
		advancedCompatibility,
		onUrlChange,
		onStage,
		onError,
		onNavigate,
		onFrameReady,
		setProxyStatus,
		setFailureNotice,
		setMessage,
	} = callbacks;

	const frameRef = useRef<Awaited<
		ReturnType<typeof import("../scramjet").createScramjetFrame>
	> | null>(null);

	useEffect(() => {
		if (!session?.authenticated || !session.user || !frameHostRef.current) {
			return;
		}

		let active = true;
		setProxyStatus("loading");
		setMessage("");
		setFailureNotice(null);

		// 动态导入代理模块：未登录首屏不解析 Scramjet/Bare 的 JavaScript
		Promise.all([
			import("../scramjet"),
			import("../scramjetTransport"),
		])
			.then(async ([
				{ createScramjetFrame },
				{ setCachedTransportToken },
			]) => {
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
				frameRef.current = frame;
				performance.mark("proxy-ready");
				setProxyStatus("ready");
				setMessage("");
				setFailureNotice(null);
				await onFrameReady(frame);
			})
			.catch((error: unknown) => {
				if (!active) return;
				setProxyStatus("error");
				setFailureNotice(
					initializationFailedNotice(
						error instanceof Error ? error.message : "代理初始化失败",
					),
				);
			});

		return () => {
			active = false;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [session?.authenticated, session?.user?.id, session?.transportToken, initialTarget]);

	return frameRef;
}
