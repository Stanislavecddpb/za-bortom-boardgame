import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';

export interface ZoomCaption {
  title: string;
  subtitle?: string;
  text?: string;
}

interface ZoomImgProps extends ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  caption?: ZoomCaption;
  disabled?: boolean;
}

interface PreviewPos {
  left: number;
  top: number;
  height: number;
  width: number;
}

export function computeCardPreviewPos(el: HTMLElement, hasCaption: boolean): PreviewPos {
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const height = Math.min(vh * 0.54, 440);
  const width = Math.round(height * (320 / 452));
  const captionExtra = hasCaption ? 96 : 0;
  const totalH = height + captionExtra;

  // Bottom dock -> float cleanly above the card
  const inBottomZone = r.bottom > vh * 0.7;
  let left: number;
  let top: number;

  if (inBottomZone) {
    left = Math.max(10, Math.min(r.left + r.width / 2 - width / 2, vw - width - 10));
    top = Math.max(10, r.top - totalH - 14);
  } else {
    // Side placement (like Ankh-Morpork ZoomImg) — right if room, otherwise left
    left =
      r.right + 16 + width < vw - 8
        ? r.right + 16
        : Math.max(10, r.left - 16 - width);
    top = Math.max(10, Math.min(r.top + r.height / 2 - totalH / 2, vh - totalH - 10));
  }

  return { left, top, height, width };
}

/**
 * Floating Ankh-Morpork-style card magnification preview rendered into document.body
 * via Portal so overflow-hidden/scroll containers never clip or distort the card.
 */
export function ZoomImg({ caption, disabled, onMouseEnter, onMouseLeave, onPointerDown, ...imgProps }: ZoomImgProps) {
  const [pos, setPos] = useState<PreviewPos | null>(null);

  useEffect(() => {
    if (!pos) return;
    const hide = () => setPos(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, [pos]);

  return (
    <>
      <img
        {...imgProps}
        onMouseEnter={(e) => {
          onMouseEnter?.(e);
          if (!disabled) {
            setPos(computeCardPreviewPos(e.currentTarget, Boolean(caption)));
          }
        }}
        onMouseLeave={(e) => {
          onMouseLeave?.(e);
          setPos(null);
        }}
        onPointerDown={(e) => {
          onPointerDown?.(e);
          setPos(null);
        }}
      />
      {pos &&
        createPortal(
          <div
            className="card-preview-portal"
            style={{ left: pos.left, top: pos.top, width: pos.width }}
            aria-hidden="true"
          >
            <img
              className="card-preview-img"
              src={imgProps.src}
              alt=""
              style={{ height: pos.height, width: pos.width }}
            />
            {caption && (
              <div className="card-preview-caption">
                <b>{caption.title}</b>
                {caption.subtitle && <div className="card-preview-sub">{caption.subtitle}</div>}
                {caption.text && <p>{caption.text}</p>}
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
