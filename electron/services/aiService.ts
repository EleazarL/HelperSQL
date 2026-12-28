import {
  AiConfig,
  AiQueryResponse,
  ChatTurn,
  DatabaseSchema,
  SkillLevel,
  TableMeta
} from './types';

function selectRelevantTables(
  schema: DatabaseSchema,
  userText: string,
  schemaFilter?: string,
  maxTables = 35
): TableMeta[] {
  const scoped = schemaFilter
    ? schema.tables.filter((t) => t.schema.toLowerCase() === schemaFilter.toLowerCase())
    : schema.tables;

  if (scoped.length <= maxTables) {
    return scoped;
  }

  const tokens = userText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 3);

  const scored = scoped.map((t) => {
    let score = 0;
    const tblLower = t.fullName.toLowerCase();
    const descLower = (t.description || '').toLowerCase();
    for (const tok of tokens) {
      if (t.name.toLowerCase() === tok) score += 20;
      else if (tblLower.includes(tok)) score += 10;
      if (descLower.includes(tok)) score += 5;
      for (const c of t.columns) {
        if (c.name.toLowerCase() === tok) score += 8;
        else if (c.name.toLowerCase().includes(tok)) score += 3;
      }
    }
    return { table: t, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const picked = new Map<string, TableMeta>();
  for (const item of scored.slice(0, 20)) {
    picked.set(item.table.fullName, item.table);
  }

  const initialNames = new Set(picked.keys());
  for (const fk of schema.foreignKeys) {
    if (picked.size >= maxTables) break;
    if (initialNames.has(fk.fromFullName) && !picked.has(fk.toFullName)) {
      const target = scoped.find((t) => t.fullName === fk.toFullName);
      if (target) picked.set(target.fullName, target);
    }
    if (initialNames.has(fk.toFullName) && !picked.has(fk.fromFullName)) {
      const src = scoped.find((t) => t.fullName === fk.fromFullName);
      if (src) picked.set(src.fullName, src);
    }
  }

  return Array.from(picked.values());
}

function serializeSchemaForPrompt(
  schema: DatabaseSchema,
  userText: string,
  schemaFilter?: string
): string {
  const tables = selectRelevantTables(schema, userText, schemaFilter);
  const included = new Set(tables.map((t) => t.fullName));

  const tableLines = tables.map((t) => {
    const label = schema.engine === 'sqlite' ? t.name : t.fullName;
    const cols = t.columns
      .map((c) => {
        const flags = [c.isPrimaryKey ? 'PK' : '', c.isForeignKey ? `FK->${c.fkTarget}` : '']
          .filter(Boolean)
          .join(',');
        return `${c.name}:${c.dataType}${flags ? `[${flags}]` : ''}`;
      })
      .join(', ');
    return `- ${label} (~${t.rowCount} filas)${t.description ? ` "${t.description}"` : ''}: ${cols}`;
  });

  const fkLines = schema.foreignKeys
    .filter((fk) => included.has(fk.fromFullName) && included.has(fk.toFullName))
    .map((fk) => `- ${fk.fromFullName}.${fk.fromColumn} -> ${fk.toFullName}.${fk.toColumn}`);

  const motor = schema.engine === 'sqlite' ? 'SQLite' : 'Microsoft SQL Server (T-SQL)';
  const scopeNote = schemaFilter ? ` | Esquema enfocado: ${schemaFilter}` : '';

  return [
    `Motor: ${motor} | Base de datos: ${schema.database}${scopeNote} (mostrando ${tables.length} tabla(s))`,
    'Tablas y columnas:',
    ...tableLines,
    ...(fkLines.length ? ['Relaciones FK:', ...fkLines] : [])
  ].join('\n');
}

async function callCloudLlm(
  ai: AiConfig,
  systemPrompt: string,
  messages: ChatTurn[],
  expectJson: boolean
): Promise<string> {
  if (!ai.apiKey || !ai.apiKey.trim()) {
    throw new Error('Falta configurar tu API Key de IA en Ajustes.');
  }

  if (ai.provider === 'openai') {
    const model = ai.model.trim() || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ai.apiKey.trim()}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map((m) => ({ role: m.role, content: m.content }))
        ]
      })
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`OpenAI HTTP ${res.status}: ${body.slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('OpenAI devolvió una respuesta vacía.');
    return content;
  }

  if (ai.provider === 'azure') {
    const endpoint = (ai.azureEndpoint || '').trim().replace(/\/+$/, '');
    const deployment = (ai.azureDeployment || ai.model || '').trim();
    const apiVersion = (ai.azureApiVersion || '2024-06-01').trim();
    if (!endpoint || !deployment) {
      throw new Error('Para Azure OpenAI debes configurar el Endpoint y el nombre del Deployment en Ajustes.');
    }
    const url = `${endpoint}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': ai.apiKey.trim()
      },
      body: JSON.stringify({
        temperature: 0.15,
        ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map((m) => ({ role: m.role, content: m.content }))
        ]
      })
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Azure OpenAI HTTP ${res.status}: ${body.slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('Azure OpenAI devolvió una respuesta vacía.');
    return content;
  }

  const model = ai.model.trim() || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(ai.apiKey.trim())}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
      })),
      generationConfig: {
        temperature: 0.15,
        ...(expectJson ? { responseMimeType: 'application/json' } : {})
      }
    })
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
  if (!content) throw new Error('Gemini devolvió una respuesta vacía.');
  return content;
}

function parseJsonSafely<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

export async function testAiConnection(ai: AiConfig): Promise<{ ok: boolean; reply?: string; error?: string }> {
  try {
    const reply = await callCloudLlm(
      ai,
      'Responde únicamente con: Conexión verificada.',
      [{ role: 'user', content: 'Hola' }],
      false
    );
    return { ok: true, reply: reply.trim().slice(0, 120) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function askSqlAssistant(
  ai: AiConfig,
  schema: DatabaseSchema,
  history: ChatTurn[],
  userMessage: string,
  skillLevel: SkillLevel,
  schemaFilter?: string
): Promise<AiQueryResponse> {
  const schemaContext = serializeSchemaForPrompt(schema, userMessage, schemaFilter);
  const dialectRule =
    schema.engine === 'sqlite'
      ? 'Genera SQL válido para SQLite (usa LIMIT 100 al final cuando no haya agregación ni límite explícito; NO uses TOP ni dbo.).'
      : 'Genera T-SQL válido para Microsoft SQL Server (incluye TOP 100 cuando no haya agregación ni TOP explícito, usa alias claros y nombres con esquema como dbo.Tabla).';

  const systemPrompt = `Eres HelperSQL, un asistente experto en bases de datos SQL para un gestor de sistemas.
Reglas estrictas:
1. SOLO LECTURA ESTRICTA: Jamás generes INSERT, UPDATE, DELETE, DROP, TRUNCATE, ALTER, CREATE, EXEC, PRAGMA ni SELECT INTO. Si el usuario pide modificar o borrar datos, explica amablemente que la aplicación es estrictamente de solo lectura por seguridad y no generes SQL de escritura.
2. Usa ÚNICAMENTE tablas y columnas que existan exactamente en el esquema proporcionado. Nunca inventes nombres.
3. Si la petición es ambigua y hay 2 o más tablas candidatas, pon "needsClarification": true, lista las tablas reales en "candidateTables" y pregunta brevemente cuál usar.
4. ${dialectRule}
5. Adapta las explicaciones al nivel "${skillLevel}" en español claro.
6. Responde SIEMPRE en JSON estricto con este formato:
{
  "message": "Respuesta breve en español",
  "needsClarification": false,
  "candidateTables": [],
  "title": "Título corto de la consulta",
  "sql": "SELECT ...;",
  "explanation": ["Paso 1...", "Paso 2..."]
}
Si no corresponde generar SQL, omite "sql" o déjalo vacío.

ESQUEMA REAL DE LA BASE DE DATOS:
${schemaContext}`;

  const turns: ChatTurn[] = [
    ...history.slice(-8),
    { role: 'user', content: userMessage }
  ];

  const raw = await callCloudLlm(ai, systemPrompt, turns, true);
  try {
    const parsed = parseJsonSafely<Partial<AiQueryResponse>>(raw);
    return {
      message: parsed.message || 'Listo, revisa la consulta generada.',
      needsClarification: Boolean(parsed.needsClarification),
      candidateTables: Array.isArray(parsed.candidateTables) ? parsed.candidateTables : [],
      sql: parsed.sql?.trim() || undefined,
      title: parsed.title?.trim() || 'Consulta SQL',
      explanation: Array.isArray(parsed.explanation) ? parsed.explanation : undefined
    };
  } catch {
    return {
      message: raw,
      needsClarification: false,
      candidateTables: []
    };
  }
}

export async function explainSqlWithAi(
  ai: AiConfig,
  sqlText: string,
  skillLevel: SkillLevel,
  objectName?: string
): Promise<string> {
  const systemPrompt = `Eres un tutor de SQL (T-SQL y SQLite). Explica el código SQL en español claro para nivel "${skillLevel}".
Organiza la explicación en:
1. Qué hace en una frase.
2. Desglose paso a paso por cláusula.
3. Consejos prácticos de rendimiento o buenas prácticas.`;

  const prompt = objectName
    ? `Explícame este objeto SQL (${objectName}):\n\n${sqlText}`
    : `Explícame esta consulta SQL paso a paso:\n\n${sqlText}`;

  return callCloudLlm(ai, systemPrompt, [{ role: 'user', content: prompt }], false);
}

export async function fixSqlErrorWithAi(
  ai: AiConfig,
  schema: DatabaseSchema,
  failedSql: string,
  sqlError: string,
  schemaFilter?: string
): Promise<AiQueryResponse> {
  const schemaContext = serializeSchemaForPrompt(schema, `${failedSql} ${sqlError}`, schemaFilter);
  const dialect = schema.engine === 'sqlite' ? 'SQLite' : 'Microsoft SQL Server (T-SQL)';
  const systemPrompt = `Eres un experto en ${dialect}. Corrige la consulta de SOLO LECTURA que falló basándote en el error exacto y el esquema real.
Responde en JSON estricto:
{
  "message": "Por qué falló y cómo se corrigió",
  "needsClarification": false,
  "candidateTables": [],
  "title": "Consulta corregida",
  "sql": "SELECT ...;",
  "explanation": ["Corrección aplicada..."]
}

ESQUEMA REAL:
${schemaContext}`;

  const raw = await callCloudLlm(
    ai,
    systemPrompt,
    [
      {
        role: 'user',
        content: `Consulta que falló:\n${failedSql}\n\nError del motor SQL:\n${sqlError}`
      }
    ],
    true
  );

  const parsed = parseJsonSafely<Partial<AiQueryResponse>>(raw);
  return {
    message: parsed.message || 'Propuesta de corrección:',
    needsClarification: false,
    candidateTables: [],
    sql: parsed.sql?.trim() || undefined,
    title: parsed.title?.trim() || 'Consulta corregida',
    explanation: Array.isArray(parsed.explanation) ? parsed.explanation : undefined
  };
}
