import { useState } from 'react';
import { MEMO_PAGES } from '../assets';

export function MemoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [page, setPage] = useState(0);
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Памятка игрока">
      <div className="modal-box memo-modal" onClick={(e) => e.stopPropagation()}>
        <div className="memo-header">
          <div className="memo-tabs">
            {MEMO_PAGES.map((p, idx) => (
              <button
                key={p.title}
                className={`btn small ${page === idx ? 'primary' : 'ghost'}`}
                onClick={() => setPage(idx)}
              >
                {idx + 1}. {p.title}
              </button>
            ))}
          </div>
          <button className="btn small ghost" onClick={onClose}>
            ✕ Закрыть
          </button>
        </div>
        <div className="memo-body">
          <img src={MEMO_PAGES[page].src} alt={MEMO_PAGES[page].title} />
        </div>
      </div>
    </div>
  );
}
