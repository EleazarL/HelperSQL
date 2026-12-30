import { DbEngine, ForeignKeyMeta, RelationPathResult, RelationStep, TableMeta } from './types';

function resolveTableName(tables: TableMeta[], query: string): TableMeta | undefined {
  const q = query.trim().toLowerCase().replace(/^\[|\]$|^"|"$/g, '');
  return (
    tables.find((t) => t.fullName.toLowerCase() === q) ||
    tables.find((t) => t.name.toLowerCase() === q) ||
    tables.find((t) => t.fullName.toLowerCase().includes(q))
  );
}

function makeAlias(tableName: string, used: Set<string>): string {
  const clean = tableName.replace(/[^a-zA-Z0-9]/g, '');
  let candidate = (clean[0] || 't').toLowerCase();
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  candidate = clean.slice(0, 2).toLowerCase();
  if (!used.has(candidate)) {
    used.add(candidate);
    return candidate;
  }
  let idx = 2;
  while (used.has(`${candidate}${idx}`)) idx++;
  const finalAlias = `${candidate}${idx}`;
  used.add(finalAlias);
  return finalAlias;
}

export function buildJoinSql(
  startFullName: string,
  edges: RelationStep[],
  engine: DbEngine = 'sqlserver'
): string {
  const aliases = new Map<string, string>();
  const used = new Set<string>();

  const getAlias = (fullName: string) => {
    const existing = aliases.get(fullName);
    if (existing) return existing;
    const shortName = fullName.includes('.') ? fullName.split('.')[1] : fullName;
    const alias = makeAlias(shortName, used);
    aliases.set(fullName, alias);
    return alias;
  };

  const formatTable = (fullName: string) => {
    const [schema, table] = fullName.includes('.') ? fullName.split('.') : ['dbo', fullName];
    if (engine === 'postgres') {
      return `"${schema}"."${table}"`;
    }
    if (engine === 'mysql') {
      return `\`${table}\``;
    }
    return `[${schema}].[${table}]`;
  };

  const formatCol = (col: string) => {
    if (engine === 'postgres') return `"${col}"`;
    if (engine === 'mysql') return `\`${col}\``;
    return `[${col}]`;
  };

  const a0 = getAlias(startFullName);
  const usesLimit = engine === 'postgres' || engine === 'mysql';
  const lines = usesLimit
    ? [`SELECT ${a0}.*`, `FROM ${formatTable(startFullName)} AS ${a0}`]
    : [`SELECT TOP 100 ${a0}.*`, `FROM ${formatTable(startFullName)} AS ${a0}`];

  for (const edge of edges) {
    const aFrom = getAlias(edge.from);
    const aTo = getAlias(edge.to);
    const fk = edge.fk;
    const leftCol = fk.fromFullName === edge.from ? formatCol(fk.fromColumn) : formatCol(fk.toColumn);
    const rightCol = fk.fromFullName === edge.from ? formatCol(fk.toColumn) : formatCol(fk.fromColumn);
    lines.push(`INNER JOIN ${formatTable(edge.to)} AS ${aTo} ON ${aFrom}.${leftCol} = ${aTo}.${rightCol}`);
  }

  if (usesLimit) {
    lines.push('LIMIT 100');
  }

  return `${lines.join('\n')};`;
}

export function findRelationPath(
  tables: TableMeta[],
  foreignKeys: ForeignKeyMeta[],
  tableAInput: string,
  tableBInput: string,
  engine: DbEngine = 'sqlserver'
): RelationPathResult {
  const tableA = resolveTableName(tables, tableAInput);
  const tableB = resolveTableName(tables, tableBInput);

  if (!tableA || !tableB) {
    return { found: false, path: [], edges: [] };
  }

  if (tableA.fullName === tableB.fullName) {
    return { same: true, found: true, path: [tableA.fullName], edges: [] };
  }

  const adj = new Map<string, Array<{ next: string; fk: ForeignKeyMeta }>>();
  for (const t of tables) adj.set(t.fullName, []);
  for (const fk of foreignKeys) {
    adj.get(fk.fromFullName)?.push({ next: fk.toFullName, fk });
    adj.get(fk.toFullName)?.push({ next: fk.fromFullName, fk });
  }

  const queue: Array<{ current: string; edges: RelationStep[] }> = [
    { current: tableA.fullName, edges: [] }
  ];
  const visited = new Set<string>([tableA.fullName]);

  while (queue.length > 0) {
    const item = queue.shift()!;
    for (const neighbor of adj.get(item.current) || []) {
      if (visited.has(neighbor.next)) continue;
      const nextEdges: RelationStep[] = [
        ...item.edges,
        { from: item.current, to: neighbor.next, fk: neighbor.fk }
      ];
      if (neighbor.next === tableB.fullName) {
        const path = [tableA.fullName, ...nextEdges.map((e) => e.to)];
        return {
          found: true,
          path,
          edges: nextEdges,
          joinSql: buildJoinSql(tableA.fullName, nextEdges, engine)
        };
      }
      visited.add(neighbor.next);
      queue.push({ current: neighbor.next, edges: nextEdges });
    }
  }

  return { found: false, path: [], edges: [] };
}
