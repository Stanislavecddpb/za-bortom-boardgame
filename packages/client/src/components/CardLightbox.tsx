import type { NavigationCard } from '@zb/engine';
import { NavCardView } from './NavCardView';

export interface LightboxItem {
  title: string;
  subtitle?: string;
  description: string;
  image?: string;
  navCard?: NavigationCard;
}

export function CardLightbox({
  item,
  onClose,
}: {
  item: LightboxItem | null;
  onClose: () => void;
}) {
  if (!item) return null;
  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-box lightbox-box" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-visual">
          {item.navCard ? (
            <NavCardView card={item.navCard} size="lg" />
          ) : (
            item.image && <img src={item.image} alt={item.title} className="lightbox-img" />
          )}
        </div>
        <div className="lightbox-info">
          <h2>{item.title}</h2>
          {item.subtitle && <div className="lightbox-sub">{item.subtitle}</div>}
          <p className="lightbox-desc">{item.description}</p>
          <button className="btn primary" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
