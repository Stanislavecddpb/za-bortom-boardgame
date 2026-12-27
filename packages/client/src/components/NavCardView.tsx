import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CHARACTERS, type CharacterId, type NavigationCard } from '@zb/engine';
import { NAV_ART } from '../assets';
import { computeCardPreviewPos } from './ZoomImg';

interface NavCardViewProps {
  card: NavigationCard;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  hoverZoom?: boolean;
  onClick?: () => void;
  className?: string;
}

function formatCharList(list: CharacterId[] | 'all'): string[] {
  if (list === 'all') return ['ВСЕ!'];
  if (list.length === 0) return ['Никто'];
  return list.map((c) => CHARACTERS[c].name);
}

function NavCardFace({ card, size }: { card: NavigationCard; size: 'sm' | 'md' | 'lg' }) {
  const obNames = formatCharList(card.overboard);
  const thNames = formatCharList(card.thirst);
  const obEmpty = card.overboard !== 'all' && card.overboard.length === 0;
  const thEmpty = card.thirst !== 'all' && card.thirst.length === 0;

  return (
    <>
      <img className="nav-card-bg" src={NAV_ART.template} alt="" draggable={false} />
      <div className="nav-card-layer">
        <div className="nav-sec nav-sec-overboard">
          <div className="nav-sec-label">ЗА БОРТОМ</div>
          <div className={`nav-names ${obEmpty ? 'none' : ''} ${card.overboard === 'all' ? 'all' : ''}`}>
            {obNames.map((n, i) => (
              <span key={i}>{n}</span>
            ))}
          </div>
        </div>

        <div className="nav-sec-mid">
          {card.seagull === 1 && (
            <div className="nav-gull nav-gull-plus" title="+1 Чайка (ближе к суше)">
              <img src={NAV_ART.seagull} alt="+1 Чайка" draggable={false} />
              <span>+1</span>
            </div>
          )}
          {card.seagull === -1 && (
            <div className="nav-gull nav-gull-minus" title="−1 Чайка (уносит в море)">
              <img src={NAV_ART.seagullCrossed} alt="−1 Чайка" draggable={false} />
              <span>−1</span>
            </div>
          )}
          {card.seagull === 0 && <div className="nav-title-ribbon">{card.title}</div>}
        </div>

        <div className="nav-sec nav-sec-thirst">
          <div className="nav-sec-label">ЖАЖДА</div>
          <div className="nav-thirst-row">
            <div className="nav-icon-slot">
              {card.thirstFighters && (
                <img
                  src={NAV_ART.fight}
                  alt="Дравшиеся испытывают жажду"
                  title="Все, кто сегодня дрался, испытывают жажду"
                  draggable={false}
                />
              )}
            </div>
            <div className={`nav-names ${thEmpty ? 'none' : ''} ${card.thirst === 'all' ? 'all' : ''}`}>
              {thNames.map((n, i) => (
                <span key={i}>{n}</span>
              ))}
            </div>
            <div className="nav-icon-slot">
              {card.thirstRowers && (
                <img
                  src={NAV_ART.oars}
                  alt="Гребшие испытывают жажду"
                  title="Все, кто сегодня грёб, испытывают жажду"
                  draggable={false}
                />
              )}
            </div>
          </div>
        </div>
      </div>
      {size === 'lg' && card.seagull !== 0 && (
        <div className="nav-bottom-title">{card.title}</div>
      )}
    </>
  );
}

/**
 * Authentic Russian Navigation card rendered atop the original Magellan ocean/desert template
 * with optional floating hover zoom preview!
 */
export function NavCardView({
  card,
  size = 'md',
  selected,
  hoverZoom = false,
  onClick,
  className = '',
}: NavCardViewProps) {
  const [previewPos, setPreviewPos] = useState<{ left: number; top: number } | null>(null);

  return (
    <>
      <div
        className={`nav-card nav-card-${size} ${selected ? 'selected' : ''} ${onClick ? 'clickable' : ''} ${className}`}
        onClick={onClick}
        onMouseEnter={(e) => {
          if (hoverZoom && size !== 'lg') {
            const p = computeCardPreviewPos(e.currentTarget, false);
            setPreviewPos({ left: p.left, top: p.top });
          }
        }}
        onMouseLeave={() => setPreviewPos(null)}
        onPointerDown={() => setPreviewPos(null)}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={
          onClick
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onClick();
                }
              }
            : undefined
        }
        aria-label={`Карта навигации: ${card.title}`}
      >
        <NavCardFace card={card} size={size} />
      </div>

      {previewPos &&
        createPortal(
          <div
            className="card-preview-portal"
            style={{ left: previewPos.left, top: previewPos.top }}
            aria-hidden="true"
          >
            <div className="nav-card nav-card-lg">
              <NavCardFace card={card} size="lg" />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
