import React from 'react';
import { CheckCircle2, HelpCircle, Star, X } from 'lucide-react';
import { SQL_GLOSSARY } from '../data/glossary';

interface KeywordModalProps {
  keyword: string | null;
  isFavorite: boolean;
  onToggleFavorite: (recipeKey: string) => void;
  onClose: () => void;
}

export const KeywordModal: React.FC<KeywordModalProps> = ({
  keyword,
  isFavorite,
  onToggleFavorite,
  onClose
}) => {
  if (!keyword) return null;
  const upper = keyword.toUpperCase();
  const entry = SQL_GLOSSARY[upper];
  if (!entry) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-panel border border-line-strong rounded-lg shadow-workbench overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-rail border-b border-line-subtle flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <HelpCircle className="w-4 h-4 text-copper-400 shrink-0" />
            <span className="font-mono font-bold text-sm text-copper-400 truncate">{upper}</span>
            <span className="px-1.5 py-0.5 rounded bg-code border border-line-subtle text-ink-muted font-mono text-[10px] shrink-0">
              {entry.category}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => onToggleFavorite(upper)}
              title={isFavorite ? 'Quitar de Mis favoritos' : 'Guardar en Mis favoritos'}
              className={`p-1 rounded border cursor-pointer transition-colors ${
                isFavorite
                  ? 'bg-copper-500/15 border-copper-500/40 text-copper-400'
                  : 'border-transparent text-ink-muted hover:bg-hover hover:text-copper-300'
              }`}
            >
              <Star className={`w-4 h-4 ${isFavorite ? 'fill-copper-400' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-1 rounded hover:bg-hover text-ink-muted hover:text-ink-primary cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="font-semibold text-ink-primary">{entry.recipeTitle}</div>
          <p className="text-ink-secondary leading-relaxed">{entry.principiante}</p>

          <div className="p-3 rounded-md bg-code border border-line-subtle">
            <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted mb-1.5">
              Ejemplo SQL / T-SQL
            </div>
            <pre className="font-mono text-xs text-ink-primary whitespace-pre-wrap overflow-x-auto leading-relaxed">
              {entry.example}
            </pre>
          </div>

          <div className="p-2.5 rounded-md bg-copper-500/10 border border-copper-500/30 text-copper-300 leading-relaxed">
            {entry.tip}
          </div>
        </div>

        <div className="px-4 py-2.5 bg-rail border-t border-line-subtle flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-jade-400 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Recetario SQL libre
          </span>
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-md bg-copper-500 hover:bg-copper-400 text-canvas font-semibold cursor-pointer transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
