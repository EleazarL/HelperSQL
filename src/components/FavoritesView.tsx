import React, { useState } from 'react';
import { Copy, History, Star, Trash2 } from 'lucide-react';
import { AppSettings } from '../types';

interface FavoritesViewProps {
  settings: AppSettings;
  onToggleFavorite: (title: string, sql: string) => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({ settings, onToggleFavorite }) => {
  const [tab, setTab] = useState<'favorites' | 'audit'>('favorites');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copySql = async (id: string, sql: string) => {
    await navigator.clipboard.writeText(sql).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1300);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto p-3 space-y-3 text-xs bg-slate-950">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="flex gap-1.5">
          <button
            onClick={() => setTab('favorites')}
            className={`px-3 py-1.5 rounded-md font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'favorites'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-900 border border-slate-800 text-slate-300'
            }`}
          >
            <Star className="w-3.5 h-3.5" />
            Favoritos ({settings.favorites.length})
          </button>
          <button
            onClick={() => setTab('audit')}
            className={`px-3 py-1.5 rounded-md font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'audit'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-900 border border-slate-800 text-slate-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Auditoría local ({settings.auditLog.length})
          </button>
        </div>
      </div>

      {tab === 'favorites' ? (
        settings.favorites.length === 0 ? (
          <div className="p-6 text-center text-slate-400">
            Aún no tienes consultas favoritas. Pulsa <strong>Favorito</strong> en cualquier query del chat.
          </div>
        ) : (
          <div className="space-y-2.5">
            {settings.favorites.map((fav) => (
              <div key={fav.id} className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-100">{fav.title}</div>
                    <div className="text-slate-500">
                      {fav.database} · {new Date(fav.savedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => copySql(fav.id, fav.sql)}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedId === fav.id ? 'Copiado' : 'Copiar'}
                    </button>
                    <button
                      onClick={() => onToggleFavorite(fav.title, fav.sql)}
                      className="p-1.5 rounded bg-slate-800 hover:bg-rose-600/30 text-slate-400 hover:text-rose-300 cursor-pointer"
                      title="Quitar de favoritos"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <pre className="p-2.5 rounded bg-slate-950 border border-slate-800 font-mono text-slate-200 overflow-x-auto whitespace-pre">
                  {fav.sql}
                </pre>
              </div>
            ))}
          </div>
        )
      ) : settings.auditLog.length === 0 ? (
        <div className="p-6 text-center text-slate-400">
          Todavía no se ha ejecutado ninguna consulta en SQL Server.
        </div>
      ) : (
        <div className="space-y-2">
          {settings.auditLog.map((item) => (
            <div key={item.id} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">
                  {new Date(item.timestamp).toLocaleString()} · <strong className="text-slate-200">{item.database}</strong>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-medium ${
                    item.status === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : item.status === 'blocked'
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {item.status === 'ok'
                    ? `✓ ${item.rowCount ?? 0} filas`
                    : item.status === 'blocked'
                    ? '⛔ Bloqueado'
                    : '✕ Error'}
                </span>
              </div>
              <pre className="p-2 rounded bg-slate-950 font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap">
                {item.sql}
              </pre>
              {item.error && <div className="text-rose-400">{item.error}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
