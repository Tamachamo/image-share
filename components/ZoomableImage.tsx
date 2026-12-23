'use client';

import { useState, useRef, useEffect } from 'react';

type Props = {
  images: string[];
  alt: string;
};

export default function ZoomableImage({ images, alt }: Props) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const total = images.length;
  const currentSrc = images[currentIndex] || images[0];

  const goPrev = () => setCurrentIndex((i) => Math.max(0, i - 1));
  const goNext = () => setCurrentIndex((i) => Math.min(total - 1, i + 1));

  // PC: 左右キーで画像切替
  useEffect(() => {
    if (total <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [total]);

  // ズーム＆パン＆スワイプ制御（画像切替ごとにズームをリセット）
  useEffect(() => {
    const container = containerRef.current;
    const img = imgRef.current;
    if (!container || !img) return;

    let scale = 1;
    let x = 0;
    let y = 0;
    let isDragging = false;
    let startX = 0;
    let startY = 0;

    // 1本指スワイプ切替用
    let swipeStartX = 0;
    let swipeStartY = 0;
    let isSwiping = false;

    // ピンチ用
    let pinchDist = 0;
    let pinchStartScale = 1;
    let pinchStartX = 0;
    let pinchStartY = 0;
    let pinchMidX = 0;
    let pinchMidY = 0;

    let lastTap = 0;
    let rafId: number | null = null;

    // 初期状態にリセット
    img.style.transition = 'none';
    img.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
    img.style.cursor = 'zoom-in';

    const clampScale = (s: number) => Math.min(Math.max(s, 1), 5);

    const scheduleRender = (animate = false) => {
      if (animate) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        img.style.transition = 'transform 0.18s cubic-bezier(0.2, 0, 0, 1)';
        img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
        img.style.cursor = scale > 1 ? 'grab' : 'zoom-in';
        return;
      }

      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        img.style.transition = 'none';
        img.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
      });
    };

    const reset = () => {
      scale = 1;
      x = 0;
      y = 0;
      scheduleRender(true);
    };

    const toggleZoom = (clientX: number, clientY: number) => {
      if (scale > 1) {
        reset();
      } else {
        const rect = container.getBoundingClientRect();
        const cx = clientX - (rect.left + rect.width / 2);
        const cy = clientY - (rect.top + rect.height / 2);
        scale = 2.5;
        x = -cx * (scale - 1);
        y = -cy * (scale - 1);
        scheduleRender(true);
      }
    };

    const isButtonTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement && Boolean(target.closest('button'));

    // --- スマホ: タッチイベント ---
    const onTouchStart = (e: TouchEvent) => {
      if (isButtonTarget(e.target)) return;

      if (e.touches.length === 2) {
        e.preventDefault();
        isDragging = false;
        isSwiping = false;
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        pinchDist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
        pinchStartScale = scale;
        pinchStartX = x;
        pinchStartY = y;
        const rect = container.getBoundingClientRect();
        pinchMidX = (t1.clientX + t2.clientX) / 2 - (rect.left + rect.width / 2);
        pinchMidY = (t1.clientY + t2.clientY) / 2 - (rect.top + rect.height / 2);
      } else if (e.touches.length === 1) {
        const now = Date.now();
        if (now - lastTap < 280) {
          e.preventDefault();
          isSwiping = false;
          toggleZoom(e.touches[0].clientX, e.touches[0].clientY);
          lastTap = 0;
          return;
        }
        lastTap = now;

        if (scale > 1.02) {
          isDragging = true;
          isSwiping = false;
          startX = e.touches[0].clientX - x;
          startY = e.touches[0].clientY - y;
        } else if (total > 1) {
          isSwiping = true;
          swipeStartX = e.touches[0].clientX;
          swipeStartY = e.touches[0].clientY;
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchDist > 0) {
        e.preventDefault();
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
        const nextScale = clampScale(pinchStartScale * (dist / pinchDist));

        if (nextScale === 1) {
          scale = 1;
          x = 0;
          y = 0;
        } else {
          const rect = container.getBoundingClientRect();
          const curMidX = (t1.clientX + t2.clientX) / 2 - (rect.left + rect.width / 2);
          const curMidY = (t1.clientY + t2.clientY) / 2 - (rect.top + rect.height / 2);
          const ratio = nextScale / pinchStartScale;

          scale = nextScale;
          x = curMidX - (pinchMidX - pinchStartX) * ratio;
          y = curMidY - (pinchMidY - pinchStartY) * ratio;
        }
        scheduleRender(false);
      } else if (e.touches.length === 1 && isDragging && scale > 1.02) {
        e.preventDefault();
        x = e.touches[0].clientX - startX;
        y = e.touches[0].clientY - startY;
        scheduleRender(false);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (isSwiping && e.changedTouches.length === 1 && scale <= 1.02) {
        const dx = e.changedTouches[0].clientX - swipeStartX;
        const dy = e.changedTouches[0].clientY - swipeStartY;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx < 0) {
            setCurrentIndex((i) => Math.min(total - 1, i + 1));
          } else {
            setCurrentIndex((i) => Math.max(0, i - 1));
          }
        }
      }
      isSwiping = false;

      if (e.touches.length < 2) pinchDist = 0;
      if (e.touches.length === 0) {
        isDragging = false;
        if (scale <= 1.02) reset();
      } else if (e.touches.length === 1 && scale > 1.02) {
        isDragging = true;
        startX = e.touches[0].clientX - x;
        startY = e.touches[0].clientY - y;
      }
    };

    // --- PC: ホイール＆ドラッグ ---
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const prevScale = scale;
      const nextScale = clampScale(scale * (e.deltaY < 0 ? 1.15 : 0.87));
      if (nextScale === 1) {
        scale = 1;
        x = 0;
        y = 0;
      } else {
        const rect = container.getBoundingClientRect();
        const cx = e.clientX - (rect.left + rect.width / 2);
        const cy = e.clientY - (rect.top + rect.height / 2);
        const ratio = nextScale / prevScale;
        scale = nextScale;
        x = cx - (cx - x) * ratio;
        y = cy - (cy - y) * ratio;
      }
      img.style.cursor = scale > 1 ? 'grab' : 'zoom-in';
      scheduleRender(false);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (isButtonTarget(e.target) || scale <= 1) return;
      e.preventDefault();
      isDragging = true;
      startX = e.clientX - x;
      startY = e.clientY - y;
      img.style.cursor = 'grabbing';
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDragging || scale <= 1) return;
      x = e.clientX - startX;
      y = e.clientY - startY;
      scheduleRender(false);
    };

    const onMouseUp = () => {
      if (!isDragging) return;
      isDragging = false;
      img.style.cursor = scale > 1 ? 'grab' : 'zoom-in';
    };

    const onDblClick = (e: MouseEvent) => {
      if (isButtonTarget(e.target)) return;
      toggleZoom(e.clientX, e.clientY);
    };

    container.addEventListener('touchstart', onTouchStart, { passive: false });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: false });
    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    container.addEventListener('dblclick', onDblClick);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('dblclick', onDblClick);
    };
  }, [currentIndex, total]);

  const navBtnStyle: React.CSSProperties = {
    position: 'fixed',
    top: '50%',
    transform: 'translateY(-50%)',
    width: '40px',
    height: '40px',
    borderRadius: '9999px',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    color: '#fff',
    border: '1px solid rgba(255, 255, 255, 0.25)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '22px',
    fontWeight: 'bold',
    cursor: 'pointer',
    zIndex: 60,
    backdropFilter: 'blur(6px)',
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100dvh',
        backgroundColor: '#222',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        key={currentSrc}
        src={currentSrc}
        alt={`${alt} ${total > 1 ? `(${currentIndex + 1}/${total})` : ''}`}
        draggable={false}
        style={{
          maxWidth: '100%',
          maxHeight: '100%',
          width: 'auto',
          height: 'auto',
          display: 'block',
          objectFit: 'contain',
          transform: 'translate3d(0px, 0px, 0) scale(1)',
          willChange: 'transform',
          cursor: 'zoom-in',
        }}
      />

      {total > 1 && (
        <>
          {currentIndex > 0 && (
            <button
              type="button"
              onClick={goPrev}
              aria-label="前の画像"
              style={{ ...navBtnStyle, left: '12px' }}
            >
              ‹
            </button>
          )}

          {currentIndex < total - 1 && (
            <button
              type="button"
              onClick={goNext}
              aria-label="次の画像"
              style={{ ...navBtnStyle, right: '12px' }}
            >
              ›
            </button>
          )}

          <div
            style={{
              position: 'fixed',
              bottom: '16px',
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: 'rgba(0, 0, 0, 0.6)',
              color: '#fff',
              padding: '4px 12px',
              borderRadius: '9999px',
              fontSize: '12px',
              fontFamily: 'monospace',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              backdropFilter: 'blur(6px)',
              zIndex: 60,
              pointerEvents: 'none',
            }}
          >
            {currentIndex + 1} / {total}
          </div>
        </>
      )}
    </div>
  );
}
