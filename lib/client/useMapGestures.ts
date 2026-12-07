"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MapTransform } from "@/lib/mapTypes";

type PointerRecord = { x: number; y: number };
type PanGesture = {
  pointerId: number;
  startX: number;
  startY: number;
  start: MapTransform;
};
type PinchGesture = {
  startDistance: number;
  startMidX: number;
  startMidY: number;
  start: MapTransform;
};

const distanceOf = (a: PointerRecord, b: PointerRecord) => Math.hypot(a.x - b.x, a.y - b.y);
const midpointOf = (a: PointerRecord, b: PointerRecord) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

const clampScale = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

export function useMapGestures({
  minScale = 1,
  maxScale = 4,
  defaultScale = 1,
  doubleTapScale = 2,
  onDoubleTap,
}: {
  minScale?: number;
  maxScale?: number;
  defaultScale?: number;
  doubleTapScale?: number;
  onDoubleTap?: () => void;
} = {}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [transform, setTransformState] = useState<MapTransform>({ scale: 1, x: 0, y: 0 });
  const [isGesturing, setIsGesturing] = useState(false);
  const transformRef = useRef(transform);
  const pointersRef = useRef(new Map<number, PointerRecord>());
  const panRef = useRef<PanGesture | null>(null);
  const pinchRef = useRef<PinchGesture | null>(null);
  const movedRef = useRef(false);
  const suppressTapRef = useRef(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const apply = useCallback(
    (next: MapTransform) => {
      const rect = stageRef.current?.getBoundingClientRect();
      const scale = clampScale(next.scale, minScale, maxScale);
      let x = next.x;
      let y = next.y;

      if (rect) {
        const maxX = (rect.width * (scale - 1)) / 2;
        const maxY = (rect.height * (scale - 1)) / 2;
        x = Math.min(Math.max(x, -maxX), maxX);
        y = Math.min(Math.max(y, -maxY), maxY);
      }

      if (Math.abs(scale - minScale) < 0.001) {
        x = 0;
        y = 0;
      }

      const value = { scale, x, y };
      transformRef.current = value;
      setTransformState(value);
    },
    [maxScale, minScale],
  );

  const zoomAt = useCallback(
    (nextScale: number, clientX?: number, clientY?: number) => {
      const rect = stageRef.current?.getBoundingClientRect();
      const current = transformRef.current;
      const scale = clampScale(nextScale, minScale, maxScale);
      const ratio = scale / current.scale;

      if (!rect) {
        apply({ scale, x: current.x, y: current.y });

        return;
      }

      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const anchorX = clientX ?? centerX;
      const anchorY = clientY ?? centerY;
      const x = anchorX - centerX - ratio * (anchorX - centerX - current.x);
      const y = anchorY - centerY - ratio * (anchorY - centerY - current.y);

      apply({ scale, x, y });
    },
    [apply, maxScale, minScale],
  );

  const reset = useCallback(
    () => apply({ scale: defaultScale, x: 0, y: 0 }),
    [apply, defaultScale],
  );

  const setTransform = useCallback((next: MapTransform) => apply(next), [apply]);

  const zoomIn = useCallback(() => zoomAt(transformRef.current.scale + 0.3), [zoomAt]);
  const zoomOut = useCallback(() => zoomAt(transformRef.current.scale - 0.3), [zoomAt]);
  const consumeMoved = useCallback(() => {
    const moved = movedRef.current;
    movedRef.current = false;

    return moved;
  }, []);
  const canReset =
    Math.abs(transform.scale - defaultScale) > 0.01 ||
    Math.abs(transform.x) > 0.5 ||
    Math.abs(transform.y) > 0.5;

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;

    if (target.closest("button, input, a")) return;

    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setIsGesturing(true);

    if (pointersRef.current.size === 1) {
      panRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        start: transformRef.current,
      };
      movedRef.current = false;
    } else if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      const mid = midpointOf(a, b);

      pinchRef.current = {
        startDistance: distanceOf(a, b),
        startMidX: mid.x,
        startMidY: mid.y,
        start: transformRef.current,
      };
      panRef.current = null;
      movedRef.current = true;
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;

    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const [a, b] = [...pointersRef.current.values()];
      const pinch = pinchRef.current;
      const nextDistance = distanceOf(a, b);

      if (!nextDistance || !pinch.startDistance) return;

      const rect = stageRef.current?.getBoundingClientRect();

      if (!rect) return;

      const mid = midpointOf(a, b);
      const scale = clampScale(
        pinch.start.scale * (nextDistance / pinch.startDistance),
        minScale,
        maxScale,
      );
      const ratio = scale / pinch.start.scale;
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const x = mid.x - centerX - ratio * (pinch.startMidX - centerX - pinch.start.x);
      const y = mid.y - centerY - ratio * (pinch.startMidY - centerY - pinch.start.y);

      apply({ scale, x, y });
      movedRef.current = true;
      suppressTapRef.current = true;

      if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic or already-released pointers cannot be captured.
        }
      }

      return;
    }

    const pan = panRef.current;

    if (!pan || pan.pointerId !== event.pointerId) return;

    const dx = event.clientX - pan.startX;
    const dy = event.clientY - pan.startY;

    if (Math.abs(dx) + Math.abs(dy) > 6) {
      movedRef.current = true;
      suppressTapRef.current = true;

      if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic or already-released pointers cannot be captured.
        }
      }
    }

    if (movedRef.current && pan.start.scale > minScale) {
      apply({ scale: pan.start.scale, x: pan.start.x + dx, y: pan.start.y + dy });
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);

    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size === 0) {
      panRef.current = null;
      setIsGesturing(false);
    }

    if (event.pointerType === "touch" && !movedRef.current) {
      const now = Date.now();
      const last = lastTapRef.current;
      const isDouble =
        last &&
        now - last.time < 320 &&
        Math.hypot(event.clientX - last.x, event.clientY - last.y) < 28;

      if (isDouble) {
        lastTapRef.current = null;
        suppressTapRef.current = true;
        onDoubleTap?.();

        if (transformRef.current.scale > defaultScale + 0.05) {
          reset();
        } else {
          zoomAt(doubleTapScale, event.clientX, event.clientY);
        }
      } else {
        lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };
      }
    }

    window.setTimeout(() => {
      suppressTapRef.current = false;

      if (movedRef.current) movedRef.current = false;
    }, 0);
  };

  useEffect(() => {
    const element = stageRef.current;

    if (!element) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0015);
      zoomAt(transformRef.current.scale * factor, event.clientX, event.clientY);
    };

    element.addEventListener("wheel", handleWheel, { passive: false });

    return () => element.removeEventListener("wheel", handleWheel);
  }, [zoomAt]);

  return {
    stageRef,
    transform,
    isGesturing,
    canReset,
    handlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerUp,
    },
    zoomIn,
    zoomOut,
    zoomAt,
    reset,
    setTransform,
    consumeMoved,
    suppressTapRef,
    movedRef,
  };
}
