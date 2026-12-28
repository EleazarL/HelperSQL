import React from 'react';
import { Activity, Clock, Database, HardDrive, Layers, ShieldAlert } from 'lucide-react';

const PLANNED_PLUGINS = [
  {
    icon: <Activity className="w-4 h-4 text-copper-400 shrink-0" />,
    title: 'Salud y bloqueos',
    desc: 'Sesiones activas, bloqueos en vivo y esperas principales en SQL Server.'
  },
  {
    icon: <Layers className="w-4 h-4 text-copper-400 shrink-0" />,
    title: 'Índices y fragmentación',
    desc: 'Detección de índices fragmentados con sugerencias de REORGANIZE / REBUILD.'
  },
  {
    icon: <Clock className="w-4 h-4 text-copper-400 shrink-0" />,
    title: 'SQL Server Agent Jobs',
    desc: 'Monitoreo del estado y último resultado de tus tareas programadas.'
  },
  {
    icon: <ShieldAlert className="w-4 h-4 text-copper-400 shrink-0" />,
    title: 'Auditoría de respaldos',
    desc: 'Verificación de últimos backups FULL, DIFF y LOG por base de datos.'
  },
  {
    icon: <HardDrive className="w-4 h-4 text-copper-400 shrink-0" />,
    title: 'Espacio y crecimiento',
    desc: 'Tablas más pesadas en filas y MB para control de almacenamiento.'
  }
];

export const DbaView: React.FC = () => {
  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto p-3 sm:p-4 lg:p-5 bg-canvas text-xs">
      <div className="w-full max-w-5xl mx-auto my-auto space-y-4 py-4">
        <div className="p-4 sm:p-6 rounded-lg bg-panel border border-line-subtle space-y-3 text-center">
          <div className="w-11 h-11 rounded-md bg-copper-500/15 border border-copper-500/35 text-copper-400 flex items-center justify-center mx-auto">
            <Database className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <span className="inline-block px-2 py-0.5 rounded bg-copper-500/15 border border-copper-500/40 text-copper-300 font-mono text-[10px] font-semibold uppercase tracking-wider">
              Próximamente
            </span>
            <h2 className="font-semibold text-base text-ink-primary">Plugins DBA</h2>
            <p className="text-ink-secondary leading-relaxed max-w-2xl mx-auto">
              Esta sección está en preparación para futuras versiones de HelperSQL. Permitirá
              monitorear tus servidores SQL Server en modo solo lectura desde un panel dedicado.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {PLANNED_PLUGINS.map((item) => (
            <div
              key={item.title}
              className="p-3.5 rounded-lg bg-panel border border-line-subtle flex items-start gap-3"
            >
              <div className="p-2 rounded-md bg-code border border-line-subtle mt-0.5">
                {item.icon}
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-ink-primary">{item.title}</div>
                <p className="text-ink-secondary leading-relaxed mt-0.5">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
