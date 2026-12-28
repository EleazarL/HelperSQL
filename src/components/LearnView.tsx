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
    <div className="flex-1 flex flex-col min-w-0 min-h-0 p-3 sm:p-4 space-y-3 text-xs bg-canvas">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line-subtle shrink-0">
        <div className="min-w-0">
          <h2 className="font-semibold text-sm text-ink-primary flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-copper-400 shrink-0" />
            <span className="truncate">Recetario Técnico SQL / T-SQL</span>
          </h2>
          <p className="text-ink-secondary truncate mt-0.5">
            Referencia rápida y recetas libres por categoría · guarda tus favoritas con estrella
          </p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-2 bg-code border border-line-strong focus-within:border-copper-500 rounded-md px-3 py-1.5 shrink-0 transition-colors">
        <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" />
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
          className="flex-1 bg-transparent text-ink-primary placeholder-ink-muted focus:outline-none min-w-0"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            className="text-ink-muted hover:text-ink-primary px-1 cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>

      {/* Category Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-1 shrink-0">
        <button
          onClick={() => setCategory('favoritos')}
          className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
            category === 'favoritos'
              ? 'bg-copper-500/15 border-copper-500/50 text-copper-300'
              : 'bg-panel border-line-subtle text-ink-secondary hover:border-line-strong hover:text-ink-primary'
          }`}
        >
          <Star className="w-3 h-3 fill-copper-400 text-copper-400" />
          Mis favoritos
          <span className="font-mono text-[10px] opacity-80">({totalFavoritesCount})</span>
        </button>
        <button
          onClick={() => setCategory('populares')}
          className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer border transition-colors ${
            category === 'populares'
              ? 'bg-copper-500 border-copper-500 text-canvas font-semibold'
              : 'bg-panel border-line-subtle text-ink-secondary hover:border-line-strong hover:text-ink-primary'
          }`}
        >
          <Flame className={`w-3 h-3 ${category === 'populares' ? 'text-canvas' : 'text-copper-400'}`} />
          Más populares
        </button>
        <button
          onClick={() => setCategory('todos')}
          className={`px-2.5 py-1 rounded-md font-medium cursor-pointer border transition-colors ${
            category === 'todos'
              ? 'bg-copper-500 border-copper-500 text-canvas font-semibold'
              : 'bg-panel border-line-subtle text-ink-secondary hover:border-line-strong hover:text-ink-primary'
          }`}
        >
          Todos ({Object.keys(SQL_GLOSSARY).length})
        </button>
        {RECIPE_CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`px-2.5 py-1 rounded-md font-medium cursor-pointer border transition-colors ${
              category === cat
                ? 'bg-copper-500 border-copper-500 text-canvas font-semibold'
                : 'bg-panel border-line-subtle text-ink-secondary hover:border-line-strong hover:text-ink-primary'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Recipe Cards */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-0.5">
        {entries.length === 0 && customFavorites.length === 0 ? (
          <div className="p-6 text-center text-ink-secondary space-y-1">
            {category === 'favoritos' && !search ? (
              <>
                <p className="text-ink-primary font-medium">Aún no tienes recetas favoritas.</p>
                <p>Pulsa la estrella en cualquier receta del recetario (o en una consulta de la consola) para guardarla aquí.</p>
              </>
            ) : (
              <p>
                No encontré recetas para &quot;{search}&quot;. Prueba con otra palabra (ej.{' '}
                <code className="text-copper-300">JOIN</code>, <code className="text-copper-300">fecha</code>,{' '}
                <code className="text-copper-300">duplicados</code>).
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {/* Custom SQL recipes saved from console */}
            {customFavorites.map((fav) => (
              <div
                key={fav.id}
                className="p-3 rounded-lg bg-panel border border-copper-500/35 hover:border-copper-500/60 transition-colors flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-copper-500/15 border border-copper-500/30 text-copper-300 font-mono text-[10px] font-medium">
                        Guardada
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-code border border-line-subtle text-ink-muted font-mono text-[10px] truncate max-w-[140px]">
                        {fav.database}
                      </span>
                    </div>
                    <div className="font-semibold text-ink-primary mt-1.5 truncate">{fav.title}</div>
                  </div>
                  <button
                    onClick={() => onRemoveCustomFavorite(fav.title, fav.sql)}
                    title="Quitar de favoritos"
                    className="p-1 rounded bg-elevated hover:bg-rose-500/20 text-copper-400 hover:text-rose-400 shrink-0 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="relative rounded-md bg-code border border-line-subtle overflow-hidden mt-auto">
                  <pre className="p-2.5 pr-16 font-mono text-[11px] text-ink-primary overflow-x-auto leading-relaxed whitespace-pre">
                    {fav.sql}
                  </pre>
                  <button
                    onClick={() => handleCopy(fav.id, fav.sql)}
                    className="absolute top-1.5 right-1.5 px-2 py-1 rounded bg-elevated hover:bg-hover border border-line-subtle text-ink-primary inline-flex items-center gap-1 text-[10px] font-medium cursor-pointer transition-colors"
                  >
                    {copiedKey === fav.id ? (
                      <>
                        <Check className="w-3 h-3 text-jade-400" />
                        Listo
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-ink-secondary" />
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
                  className="p-3 rounded-lg bg-panel border border-line-subtle hover:border-line-strong transition-colors flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-copper-400 text-sm">{kw}</span>
                        <span className="px-1.5 py-0.5 rounded bg-code border border-line-subtle text-ink-muted font-mono text-[10px]">
                          {item.category}
                        </span>
                      </div>
                      <div className="font-medium text-ink-primary mt-1">{item.recipeTitle}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => onToggleFavoriteRecipe(kw)}
                        title={isFav ? 'Quitar de Mis favoritos' : 'Agregar a Mis favoritos'}
                        className={`p-1 rounded border cursor-pointer transition-colors ${
                          isFav
                            ? 'bg-copper-500/15 border-copper-500/40 text-copper-400'
                            : 'bg-elevated border-line-subtle hover:bg-hover text-ink-muted hover:text-copper-300'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-copper-400' : ''}`} />
                      </button>
                      <button
                        onClick={() => onOpenKeyword(kw)}
                        title="Ver consejo y detalle"
                        className="p-1 rounded bg-elevated border border-line-subtle hover:bg-hover text-ink-secondary hover:text-copper-300 cursor-pointer transition-colors"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-ink-secondary leading-relaxed">{item.principiante}</p>

                  <div className="relative rounded-md bg-code border border-line-subtle overflow-hidden mt-auto">
                    <pre className="p-2.5 pr-16 font-mono text-[11px] text-ink-primary overflow-x-auto leading-relaxed whitespace-pre">
                      {item.example}
                    </pre>
                    <button
                      onClick={() => handleCopy(kw, item.example)}
                      className="absolute top-1.5 right-1.5 px-2 py-1 rounded bg-elevated hover:bg-hover border border-line-subtle text-ink-primary inline-flex items-center gap-1 text-[10px] font-medium cursor-pointer transition-colors"
                    >
                      {copiedKey === kw ? (
                        <>
                          <Check className="w-3 h-3 text-jade-400" />
                          Listo
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-ink-secondary" />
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
