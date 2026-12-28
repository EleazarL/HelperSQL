import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Copy, Flame, HelpCircle, Search, Star, Trash2 } from 'lucide-react';
import { RECIPE_CATEGORIES, RecipeCategory, SQL_GLOSSARY } from '../data/glossary';
import { AppSettings } from '../types';

interface LearnViewProps {
  settings: AppSettings;
  onOpenKeyword: (kw: string) => void;
  onToggleFavoriteRecipe: (recipeKey: string) => void;
  onRemoveCustomFavorite: (title: string, sql: string) => void;
}

type FilterTab = 'favoritos' | 'populares' | 'todos' | RecipeCategory;

export const LearnView: React.FC<LearnViewProps> = ({
  settings,
  onOpenKeyword,
  onToggleFavoriteRecipe,
  onRemoveCustomFavorite
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<FilterTab>('populares');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const favRecipeSet = useMemo(
    () => new Set((settings.favoriteRecipes || []).map((k) => k.toUpperCase())),
    [settings.favoriteRecipes]
  );

  const totalFavoritesCount = favRecipeSet.size + settings.favorites.length;

  const normText = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const entries = useMemo(() => {
    const q = normText(search);

    return Object.entries(SQL_GLOSSARY).filter(([kw, item]) => {
      if (category === 'favoritos' && !favRecipeSet.has(kw.toUpperCase())) return false;
      if (category === 'populares' && !item.popular) return false;
      if (
        category !== 'favoritos' &&
        category !== 'populares' &&
        category !== 'todos' &&
        item.category !== category
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = normText(
        [kw, item.category, item.recipeTitle, item.tags.join(' '), item.principiante, item.intermedio, item.example].join(
          ' '
        )
      );
      return haystack.includes(q);
    });
  }, [search, category, favRecipeSet]);

  const customFavorites = useMemo(() => {
    if (category !== 'favoritos' && category !== 'todos') return [];
    const q = normText(search);
    if (!q) return settings.favorites;
    return settings.favorites.filter((f) =>
      normText(`${f.title} ${f.sql} ${f.database}`).includes(q)
    );
  }, [settings.favorites, category, search]);

  const handleCopy = async (key: string, code: string) => {
    await navigator.clipboard.writeText(code).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1300);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 p-2.5 sm:p-3 space-y-2.5 text-xs bg-slate-950">
      {/* Header (Free standalone Recetario — no DB required, no skill level) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 shrink-0">
        <div className="min-w-0">
          <h2 className="font-semibold text-sm text-slate-100 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="truncate">Recetario SQL / T-SQL</span>
          </h2>
          <p className="text-slate-400 truncate">
            Recetas libres clasificadas por tipo · marca tus favoritas con ⭐
          </p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 focus-within:border-sky-500 rounded-lg px-2.5 py-1.5 shrink-0">
        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            if (e.target.value.trim() && category === 'populares') {
              setCategory('todos');
            }
          }}
          placeholder="Buscar receta: duplicados, JOIN, últimos 30 días, NULL, ROW_NUMBER..."
          className="flex-1 bg-transparent text-slate-100 placeholder-slate-500 focus:outline-none min-w-0"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            className="text-slate-400 hover:text-slate-200 px-1 cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>

      {/* Category Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-1 shrink-0">
        <button
          onClick={() => setCategory('favoritos')}
          className={`px-2.5 py-1 rounded-full font-medium inline-flex items-center gap-1 cursor-pointer ${
            category === 'favoritos'
              ? 'bg-amber-500/20 border border-amber-400/60 text-amber-300'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:border-slate-600'
          }`}
        >
          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
          Mis favoritos ({totalFavoritesCount})
        </button>
        <button
          onClick={() => setCategory('populares')}
          className={`px-2.5 py-1 rounded-full font-medium inline-flex items-center gap-1 cursor-pointer ${
            category === 'populares'
              ? 'bg-sky-600 text-white'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:border-slate-600'
          }`}
        >
          <Flame className="w-3 h-3 text-orange-400" />
          Más populares
        </button>
        <button
          onClick={() => setCategory('todos')}
          className={`px-2.5 py-1 rounded-full font-medium cursor-pointer ${
            category === 'todos'
              ? 'bg-sky-600 text-white'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:border-slate-600'
          }`}
        >
          Todos ({Object.keys(SQL_GLOSSARY).length})
        </button>
        {RECIPE_CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`px-2.5 py-1 rounded-full font-medium cursor-pointer ${
              category === cat
                ? 'bg-sky-600 text-white'
                : 'bg-slate-900 border border-slate-800 text-slate-300 hover:border-slate-600'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Recipe Cards */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-0.5">
        {entries.length === 0 && customFavorites.length === 0 ? (
          <div className="p-6 text-center text-slate-400 space-y-1">
            {category === 'favoritos' && !search ? (
              <>
                <p className="text-slate-300 font-medium">Aún no tienes recetas favoritas.</p>
                <p>Pulsa la estrella ⭐ en cualquier receta del recetario (o en una consulta del chat) para tenerla aquí a la mano.</p>
              </>
            ) : (
              <p>
                No encontré recetas para &quot;{search}&quot;. Prueba con otra palabra (ej. <code>JOIN</code>,{' '}
                <code>fecha</code>, <code>duplicados</code>).
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {/* Custom SQL recipes saved from chat */}
            {customFavorites.map((fav) => (
              <div
                key={fav.id}
                className="p-3 rounded-xl bg-slate-900 border border-amber-500/30 hover:border-amber-400/50 transition-colors flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-medium">
                        Mi receta guardada
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] truncate max-w-[140px]">
                        {fav.database}
                      </span>
                    </div>
                    <div className="font-medium text-slate-100 mt-1 truncate">{fav.title}</div>
                  </div>
                  <button
                    onClick={() => onRemoveCustomFavorite(fav.title, fav.sql)}
                    title="Quitar de favoritos"
                    className="p-1 rounded bg-slate-800 hover:bg-rose-500/20 text-amber-400 hover:text-rose-400 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="relative rounded-lg bg-slate-950 border border-slate-800 overflow-hidden mt-auto">
                  <pre className="p-2.5 pr-16 font-mono text-[11px] text-sky-100 overflow-x-auto leading-relaxed whitespace-pre">
                    {fav.sql}
                  </pre>
                  <button
                    onClick={() => handleCopy(fav.id, fav.sql)}
                    className="absolute top-1.5 right-1.5 px-2 py-1 rounded bg-slate-800/90 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 text-[11px] cursor-pointer"
                  >
                    {copiedKey === fav.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Listo
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copiar
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}

            {/* Built-in SQL / T-SQL Recipes */}
            {entries.map(([kw, item]) => {
              const isFav = favRecipeSet.has(kw.toUpperCase());
              return (
                <div
                  key={kw}
                  className="p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-sky-500/40 transition-colors flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-sky-400 text-sm">{kw}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">
                          {item.category}
                        </span>
                      </div>
                      <div className="font-medium text-slate-200 mt-0.5">{item.recipeTitle}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => onToggleFavoriteRecipe(kw)}
                        title={isFav ? 'Quitar de Mis favoritos' : 'Agregar a Mis favoritos'}
                        className={`p-1 rounded cursor-pointer transition-colors ${
                          isFav
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-amber-300'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                      </button>
                      <button
                        onClick={() => onOpenKeyword(kw)}
                        title="Ver consejo y detalle"
                        className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-slate-400 leading-relaxed">{item.principiante}</p>

                  <div className="relative rounded-lg bg-slate-950 border border-slate-800 overflow-hidden mt-auto">
                    <pre className="p-2.5 pr-16 font-mono text-[11px] text-sky-100 overflow-x-auto leading-relaxed whitespace-pre">
                      {item.example}
                    </pre>
                    <button
                      onClick={() => handleCopy(kw, item.example)}
                      className="absolute top-1.5 right-1.5 px-2 py-1 rounded bg-slate-800/90 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 text-[11px] cursor-pointer"
                    >
                      {copiedKey === kw ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          Listo
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copiar
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
