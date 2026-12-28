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
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <HelpCircle className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="font-mono font-bold text-sm text-sky-300 truncate">{upper}</span>
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] shrink-0">
              {entry.category}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => onToggleFavorite(upper)}
              title={isFavorite ? 'Quitar de Mis favoritos' : 'Guardar en Mis favoritos'}
              className={`p-1 rounded cursor-pointer ${
                isFavorite
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-amber-300'
              }`}
            >
              <Star className={`w-4 h-4 ${isFavorite ? 'fill-amber-400' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <div className="font-semibold text-slate-200">{entry.recipeTitle}</div>
          <p className="text-slate-200 leading-relaxed">{entry.principiante}</p>

          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
            <div className="text-slate-400 font-medium mb-1">Ejemplo SQL / T-SQL:</div>
            <pre className="font-mono text-xs text-sky-200 whitespace-pre-wrap overflow-x-auto">
              {entry.example}
            </pre>
          </div>

          <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-200 leading-relaxed">
            {entry.tip}
          </div>
        </div>

        <div className="px-4 py-2.5 bg-slate-950 border-t border-slate-800 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Recetario SQL libre
          </span>
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
