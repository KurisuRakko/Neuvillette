/**
 * useFloatingDrag — 浮动控制按钮的拖拽状态管理。
 *
 * 从 App.tsx 提取（原 545-600 行），让主组件保持在 800 行以内。
 * 处理 pointer capture、拖拽位移、点击抑制和偏好落盘。
 */
import {
	useCallback,
	useRef,
	useState,
	type PointerEvent,
} from "react";
import {
	clampFloatingControlPosition,
	defaultFloatingControlPosition,
	readFloatingControlPositionPreference,
	writeFloatingControlPositionPreference,
	type FloatingControlPosition,
	type ViewportSize,
} from "../uiPreferences";

function viewportSize(): ViewportSize {
	return { width: window.innerWidth, height: window.innerHeight };
}

function initialFloatingPosition(): FloatingControlPosition {
	const viewport = viewportSize();
	return clampFloatingControlPosition(
		readFloatingControlPositionPreference() ||
			defaultFloatingControlPosition(viewport),
		viewport,
	);
}

type FloatingDragState = {
	pointerId: number;
	startX: number;
	startY: number;
	origin: FloatingControlPosition;
	moved: boolean;
};

export function useFloatingDrag() {
	const [floatingDragging, setFloatingDragging] = useState(false);
	const [floatingPosition, setFloatingPosition] =
		useState<FloatingControlPosition>(() => initialFloatingPosition());
	const dragRef = useRef<FloatingDragState | null>(null);
	const suppressClickRef = useRef(false);
	const latestPositionRef = useRef(floatingPosition);

	const commitPosition = useCallback((position: FloatingControlPosition) => {
		latestPositionRef.current = position;
		setFloatingPosition(position);
		writeFloatingControlPositionPreference(position);
	}, []);

	const handlePointerDown = useCallback(
		(event: PointerEvent<HTMLButtonElement>) => {
			if (event.button !== 0) return;

			event.currentTarget.setPointerCapture(event.pointerId);
			dragRef.current = {
				pointerId: event.pointerId,
				startX: event.clientX,
				startY: event.clientY,
				origin: floatingPosition,
				moved: false,
			};
			setFloatingDragging(true);
		},
		[floatingPosition],
	);

	const handlePointerMove = useCallback(
		(event: PointerEvent<HTMLButtonElement>) => {
			const dragState = dragRef.current;
			if (!dragState || dragState.pointerId !== event.pointerId) return;

			const dx = event.clientX - dragState.startX;
			const dy = event.clientY - dragState.startY;
			if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragState.moved = true;

			const nextPosition = clampFloatingControlPosition(
				{
					x: dragState.origin.x + dx,
					y: dragState.origin.y + dy,
				},
				viewportSize(),
			);
			latestPositionRef.current = nextPosition;
			setFloatingPosition(nextPosition);
		},
		[],
	);

	const handlePointerEnd = useCallback(
		(event: PointerEvent<HTMLButtonElement>) => {
			const dragState = dragRef.current;
			if (!dragState || dragState.pointerId !== event.pointerId) return;

			if (dragState.moved) suppressClickRef.current = true;
			dragRef.current = null;
			setFloatingDragging(false);

			// 拖拽结束时落盘最终位置
			commitPosition(latestPositionRef.current);

			try {
				event.currentTarget.releasePointerCapture(event.pointerId);
			} catch {
				// 指针可能已由浏览器释放，忽略即可。
			}
		},
		[commitPosition],
	);

	const consumeClickSuppression = useCallback(() => {
		if (suppressClickRef.current) {
			suppressClickRef.current = false;
			return true;
		}
		return false;
	}, []);

	const resetPosition = useCallback(() => {
		const next = defaultFloatingControlPosition(viewportSize());
		commitPosition(next);
	}, [commitPosition]);

	return {
			floatingDragging,
			floatingPosition,
			/** 立即保存当前浮动位置到 localStorage */
			commitPosition: () => commitPosition(latestPositionRef.current),
			/** 拖拽结束会触发 click；父组件消费此标记后不要展开工具栏。 */
			consumeClickSuppression,
			handlePointerDown,
			handlePointerMove,
			handlePointerEnd,
			resetPosition,
		};
}
