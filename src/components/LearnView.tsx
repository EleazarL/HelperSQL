import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Copy, HelpCircle, Search, Star } from 'lucide-react';
import { RECIPE_CATEGORIES, RecipeCategory, SQL_GLOSSARY } from '../data/glossary';
import { AppSettings, SkillLevel } from '../types';

interface LearnViewProps {
  settings: AppSettings;
  onOpenKeyword: (kw: string) => void;
  onChangeSkillLevel: (level: SkillLevel) => void;
}

type FilterTab = 'populares' | 'todos' | RecipeCategory;

export const LearnView: React.FC<LearnViewProps> = ({
  settings,
  onOpenKeyword,
  onChangeSkillLevel
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<FilterTab>('populares');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const entries = useMemo(() => {
    const q = search
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    return Object.entries(SQL_GLOSSARY).filter(([kw, item]) => {
      if (category === 'populares' && !item.popular) return false;
      if (category !== 'populares' && category !== 'todos' && item.category !== category) return false;
      if (!q) return true;
      const haystack = [
        kw,
        item.category,
        item.recipeTitle,
        item.tags.join(' '),
        item[settings.skillLevel],
        item.example
      ]
        .join(' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return haystack.includes(q);
    });
  }, [search, category, settings.skillLevel]);

  const handleCopy = async (kw: string, code: string) => {
    await navigator.clipboard.writeText(code).catch(() => {});
    setCopiedKey(kw);
    setTimeout(() => setCopiedKey(null), 1300);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 p-2.5 sm:p-3 space-y-2.5 text-xs bg-slate-950">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 shrink-0">
        <div className="min-w-0">
          <h2 className="font-semibold text-sm text-slate-100 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="truncate">Recetario SQL / T-SQL</span>
          </h2>
          <p className="text-slate-400 truncate">
            Busca recetas listas para usar clasificadas por tipo
          </p>
        </div>
        <select
          value={settings.skillLevel}
          onChange={(e) => onChangeSkillLevel(e.target.value as SkillLevel)}
          className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 focus:outline-none cursor-pointer"
        >
          <option value="principiante">Nivel: Principiante</option>
          <option value="intermedio">Nivel: Intermedio</option>
          <option value="experto">Nivel: Experto</option>
        </select>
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
          onClick={() => setCategory('populares')}
          className={`px-2.5 py-1 rounded-full font-medium inline-flex items-center gap-1 cursor-pointer ${
            category === 'populares'
              ? 'bg-amber-500/20 border border-amber-400/60 text-amber-300'
              : 'bg-slate-900 border border-slate-800 text-slate-300 hover:border-slate-600'
          }`}
        >
          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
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
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
        {entries.length === 0 ? (
          <div className="p-6 text-center text-slate-400">
            No encontré recetas para &quot;{search}&quot;. Prueba con otra palabra (ej. <code>JOIN</code>,{' '}
            <code>fecha</code>, <code>duplicados</code>).
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {entries.map(([kw, item]) => (
              <div
                key={kw}
                className="p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-sky-500/40 transition-colors flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-sky-400 text-sm">{kw}</span>
                      {item.popular && <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />}
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">
                        {item.category}
                      </span>
                    </div>
                    <div className="font-medium text-slate-200 mt-0.5">{item.recipeTitle}</div>
                  </div>
                  <button
                    onClick={() => onOpenKeyword(kw)}
                    title="Ver explicación detallada"
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 shrink-0 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-slate-400 leading-relaxed">{item[settings.skillLevel]}</p>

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
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
