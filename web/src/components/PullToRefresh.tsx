import { useEffect, useRef, useState, type ReactNode } from "react";
import { PULL_THRESHOLD, pullDistance } from "../pullToRefresh";

type Props = {
  onRefresh: () => void | Promise<unknown>;
  children: ReactNode;
};

/**
 * スクロール領域そのものを描画しつつ、Twitter / Google のような「下スワイプで再読み込み」を足す。
 * touchmove を preventDefault したいので、passive な React 合成イベントではなく
 * 非 passive の addEventListener を直接使う。
 */
export function PullToRefresh({ onRefresh, children }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let startY: number | null = null;
    let distance = 0;
    let busy = false;

    const cancel = () => {
      startY = null;
      distance = 0;
      setPull(0);
    };

    const handleStart = (e: TouchEvent) => {
      // 一番上にいるときだけ引っ張り更新にする。途中なら通常のスクロール。
      if (busy || e.touches.length !== 1 || el.scrollTop > 0) return;
      startY = e.touches[0].clientY;
      distance = 0;
    };

    const handleMove = (e: TouchEvent) => {
      if (startY === null) return;
      const dy = e.touches[0].clientY - startY;
      if (dy <= 0) {
        cancel(); // 上に戻したらジェスチャを手放して通常スクロールに返す
        return;
      }
      e.preventDefault(); // ブラウザ側のオーバースクロール／更新を抑止
      distance = pullDistance(dy);
      setPull(distance);
    };

    const handleEnd = async () => {
      if (startY === null) return;
      const triggered = distance >= PULL_THRESHOLD;
      startY = null;
      distance = 0;
      if (!triggered) {
        setPull(0);
        return;
      }
      busy = true;
      setPull(PULL_THRESHOLD); // 読み込み中はインジケータを出したままにする
      setRefreshing(true);
      try {
        await onRefreshRef.current();
      } finally {
        busy = false;
        setRefreshing(false);
        setPull(0);
      }
    };

    el.addEventListener("touchstart", handleStart, { passive: true });
    el.addEventListener("touchmove", handleMove, { passive: false });
    el.addEventListener("touchend", handleEnd);
    el.addEventListener("touchcancel", cancel);
    return () => {
      el.removeEventListener("touchstart", handleStart);
      el.removeEventListener("touchmove", handleMove);
      el.removeEventListener("touchend", handleEnd);
      el.removeEventListener("touchcancel", cancel);
    };
  }, []);

  const progress = Math.min(pull / PULL_THRESHOLD, 1);

  return (
    <div className="scroll" ref={scrollRef}>
      {(pull > 0 || refreshing) && (
        <div
          className="ptr"
          style={{ transform: `translate(-50%, ${pull}px)`, opacity: progress }}
          aria-hidden="true"
        >
          <span
            className={`ptr-icon${refreshing ? " spinning" : ""}`}
            style={refreshing ? undefined : { transform: `rotate(${progress * 270}deg)` }}
          >
            ↻
          </span>
        </div>
      )}
      {children}
    </div>
  );
}
