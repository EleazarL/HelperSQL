import React from 'react';
import { BookOpen, CheckCircle2 } from 'lucide-react';
import { SQL_GLOSSARY } from '../data/glossary';
import { AppSettings, SkillLevel } from '../types';

interface LearnViewProps {
  settings: AppSettings;
  onOpenKeyword: (kw: string) => void;
  onChangeSkillLevel: (level: SkillLevel) => void;
}

export const LearnView: React.FC<LearnViewProps> = ({
  settings,
  onOpenKeyword,
  onChangeSkillLevel
}) => {
  const allKeys = Object.keys(SQL_GLOSSARY);
  const learnedSet = new Set(settings.learnedKeywords.map((k) => k.toUpperCase()));
  const pct = allKeys.length ? Math.round((learnedSet.size / allKeys.length) * 100) : 0;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto p-3 space-y-3 text-xs bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div>
          <h2 className="font-semibold text-sm text-slate-100 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-sky-400" />
            Lo que ya sabes en T-SQL
          </h2>
          <p className="text-slate-400">
            Cada botón <strong className="text-sky-400">?</strong> que abres en el chat se guarda aquí.
          </p>
        </div>
        <select
          value={settings.skillLevel}
          onChange={(e) => onChangeSkillLevel(e.target.value as SkillLevel)}
          className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200"
        >
          <option value="principiante">Nivel: Principiante</option>
          <option value="intermedio">Nivel: Intermedio</option>
          <option value="experto">Nivel: Experto</option>
        </select>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-slate-400">Comandos explorados</div>
          <div className="text-lg font-bold text-sky-400">
            {learnedSet.size} / {allKeys.length}
          </div>
        </div>
        <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-slate-400">Progreso</div>
          <div className="text-lg font-bold text-emerald-400">{pct}%</div>
        </div>
        <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-slate-400">Nivel actual</div>
          <div className="text-lg font-bold text-slate-100 capitalize">{settings.skillLevel}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {allKeys.map((kw) => {
          const isDone = learnedSet.has(kw);
          return (
            <button
              key={kw}
              onClick={() => onOpenKeyword(kw)}
              className={`text-left p-3 rounded-lg bg-slate-900 border cursor-pointer transition-colors space-y-1 ${
                isDone ? 'border-emerald-500/40' : 'border-slate-800 hover:border-sky-500/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-sky-400">{kw}</span>
                {isDone ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Visto
                  </span>
                ) : (
                  <span className="text-slate-500">Explorar ?</span>
                )}
              </div>
              <p className="text-slate-400 line-clamp-2">{SQL_GLOSSARY[kw][settings.skillLevel]}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
