import {
  AiConfig,
  AiQueryResponse,
  ChatTurn,
  DatabaseSchema,
  SkillLevel,
  TableMeta
} from './types';

const AI_REQUEST_TIMEOUT_MS = 45_000;
const AI_MAX_OUTPUT_TOKENS = 1600;
const MAX_COLUMNS_PER_TABLE_IN_PROMPT = 45;
const MAX_USER_MESSAGE_CHARS = 6000;

export function redactSecrets(message: string, explicitSecret?: string): string {
  if (!message) return '';
  let clean = message;
  const secret = (explicitSecret || '').trim();
  if (secret && secret.length >= 6) {
    clean = clean.split(secret).join('[REDACTED_KEY]');
    const encoded = encodeURIComponent(secret);
    if (encoded !== secret) {
      clean = clean.split(encoded).join('[REDACTED_KEY]');
    }
  }
  // Redact common cloud API key patterns (OpenAI sk-..., Google AIza..., Bearer tokens, URL key=...)
  clean = clean
    .replace(/\bsk-[A-Za-z0-9_-]{10,}\b/g, 'sk-[REDACTED]')
    .replace(/\bAIza[0-9A-Za-z_-]{16,}\b/g, 'AIza[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{10,}/gi, '$1[REDACTED]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
  return clean;
}

export function validateAzureEndpointUrl(rawEndpoint: string): string {
  const trimmed = (rawEndpoint || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Para Azure OpenAI debes configurar el Endpoint y el nombre del Deployment en Ajustes.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('El Endpoint de Azure OpenAI no es una URL válida (ejemplo: https://mi-recurso.openai.azure.com).');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Por seguridad de tu API Key, el Endpoint de Azure OpenAI debe usar HTTPS (https://...).');
  }
  return trimmed;
}

function tokenizeUserText(userText: string): string[] {
  return userText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 3);
}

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

  const tokens = tokenizeUserText(userText);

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

export function serializeSchemaForPrompt(
  schema: DatabaseSchema,
  userText: string,
  schemaFilter?: string
): string {
  const tables = selectRelevantTables(schema, userText, schemaFilter);
  const included = new Set(tables.map((t) => t.fullName));
  const tokens = tokenizeUserText(userText);

  const tableLines = tables.map((t) => {
    const label = schema.engine === 'mysql' ? t.name : t.fullName;

    // Prioritize PKs, FKs, and user-matched columns to protect token usage on wide 200-column ERP tables
    let selectedCols = t.columns;
    let omittedCols = 0;
    if (t.columns.length > MAX_COLUMNS_PER_TABLE_IN_PROMPT) {
      const prioritized = [...t.columns].sort((a, b) => {
        const scoreCol = (col: typeof a) => {
          let s = 0;
          if (col.isPrimaryKey) s += 100;
          if (col.isForeignKey) s += 80;
          const lower = col.name.toLowerCase();
          for (const tok of tokens) {
            if (lower === tok) s += 60;
            else if (lower.includes(tok)) s += 30;
          }
          return s;
        };
        return scoreCol(b) - scoreCol(a);
      });
      selectedCols = prioritized.slice(0, MAX_COLUMNS_PER_TABLE_IN_PROMPT);
      omittedCols = t.columns.length - selectedCols.length;
    }

    const cols = selectedCols
      .map((c) => {
        const flags = [c.isPrimaryKey ? 'PK' : '', c.isForeignKey ? `FK->${c.fkTarget}` : '']
          .filter(Boolean)
          .join(',');
        return `${c.name}:${c.dataType}${flags ? `[${flags}]` : ''}`;
      })
      .join(', ');
    const shortDesc = t.description ? ` "${t.description.slice(0, 120)}"` : '';
    const extraNote = omittedCols > 0 ? ` (+${omittedCols} cols más)` : '';
    return `- ${label} (~${t.rowCount} filas)${shortDesc}: ${cols}${extraNote}`;
  });

  const fkLines = schema.foreignKeys
    .filter((fk) => included.has(fk.fromFullName) && included.has(fk.toFullName))
    .map((fk) => `- ${fk.fromFullName}.${fk.fromColumn} -> ${fk.toFullName}.${fk.toColumn}`);

  const motor =
    schema.engine === 'postgres'
      ? 'PostgreSQL (Supabase / Postgres)'
      : schema.engine === 'mysql'
      ? 'MySQL / MariaDB'
      : 'Microsoft SQL Server (T-SQL)';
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
  const apiKey = (ai.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('Falta configurar tu API Key de IA en Ajustes.');
  }

  const trimmedMessages = messages.map((m) => ({
    role: m.role,
    content: (m.content || '').slice(0, MAX_USER_MESSAGE_CHARS)
  }));

  try {
    if (ai.provider === 'openai') {
      const model = ai.model.trim() || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.15,
          max_tokens: AI_MAX_OUTPUT_TOKENS,
          ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
          messages: [{ role: 'system', content: systemPrompt }, ...trimmedMessages]
        })
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`OpenAI HTTP ${res.status}: ${redactSecrets(body.slice(0, 300), apiKey)}`);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error('OpenAI devolvió una respuesta vacía.');
      return content;
    }

    if (ai.provider === 'azure') {
      const endpoint = validateAzureEndpointUrl(ai.azureEndpoint || '');
      const deployment = (ai.azureDeployment || ai.model || '').trim();
      const apiVersion = (ai.azureApiVersion || '2024-06-01').trim();
      if (!deployment) {
        throw new Error('Para Azure OpenAI debes configurar el nombre del Deployment en Ajustes.');
      }
      const url = `${endpoint}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;
      const res = await fetch(url, {
        method: 'POST',
        signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          'api-key': apiKey
        },
        body: JSON.stringify({
          temperature: 0.15,
          max_tokens: AI_MAX_OUTPUT_TOKENS,
          ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
          messages: [{ role: 'system', content: systemPrompt }, ...trimmedMessages]
        })
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Azure OpenAI HTTP ${res.status}: ${redactSecrets(body.slice(0, 300), apiKey)}`);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error('Azure OpenAI devolvió una respuesta vacía.');
      return content;
    }

    const model = ai.model.trim() || 'gemini-2.0-flash';
    // Pass Gemini API key via x-goog-api-key header (never in URL query string)
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: trimmedMessages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }]
        })),
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
          ...(expectJson ? { responseMimeType: 'application/json' } : {})
        }
      })
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Gemini HTTP ${res.status}: ${redactSecrets(body.slice(0, 300), apiKey)}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const content = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
    if (!content) throw new Error('Gemini devolvió una respuesta vacía.');
    return content;
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new Error('La solicitud al proveedor de IA excedió el tiempo límite (45s). Verifica tu conexión.');
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new Error(redactSecrets(rawMsg, apiKey));
  }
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
    return {
      ok: false,
      error: redactSecrets(err instanceof Error ? err.message : String(err), ai.apiKey)
    };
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
  const safeUserMsg = (userMessage || '').slice(0, MAX_USER_MESSAGE_CHARS);
  const schemaContext = serializeSchemaForPrompt(schema, safeUserMsg, schemaFilter);
  const dialectRule =
    schema.engine === 'postgres'
      ? 'Genera SQL válido para PostgreSQL / Supabase (usa LIMIT 100 al final en SELECT cuando no haya agregación ni límite explícito; usa comillas dobles solo si hay mayúsculas/espacios y califica tablas con su esquema como public.tabla; NO uses TOP ni corchetes []).'
      : schema.engine === 'mysql'
      ? 'Genera SQL válido para MySQL / MariaDB (usa LIMIT 100 al final en SELECT cuando no haya agregación ni límite explícito; usa backticks `tabla` si hace falta; NO uses TOP ni dbo.).'
      : 'Genera T-SQL válido para Microsoft SQL Server (incluye TOP 100 en SELECT cuando no haya agregación ni TOP explícito, usa alias claros y nombres con esquema como dbo.Tabla).';

  const systemPrompt = `Eres HelperSQL, un asistente experto en bases de datos SQL para un gestor de sistemas.
Reglas estrictas:
1. EJECUCIÓN 100% SOLO LECTURA EN HELPERSQL:
   - Para cualquier consulta de análisis o búsqueda de datos, genera EXCLUSIVAMENTE sentencias SELECT (o WITH ... SELECT) de solo lectura.
   - EXCEPCIÓN DE REFERENCIA (SOLO COPIAR): ÚNICAMENTE cuando el usuario pregunte explícitamente CÓMO insertar, actualizar, eliminar o crear registros/objetos (ej. "¿cómo hago un INSERT...?", "dame el script para borrar/actualizar..."), SÍ puedes proporcionarle el script SQL de referencia adaptado a sus tablas y columnas reales (incluyendo buenas prácticas como WHERE específico o transacción de seguridad), pero DEBES aclararle en "message" que HelperSQL bloquea su ejecución directa y que el script es únicamente para copiarlo y ejecutarlo manualmente en su propia consola / SSMS / SQL Editor.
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
    { role: 'user', content: safeUserMsg }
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
  const safeSql = (sqlText || '').slice(0, MAX_USER_MESSAGE_CHARS);
  const systemPrompt = `Eres un tutor de SQL (T-SQL, PostgreSQL y MySQL). Explica el código SQL en español claro para nivel "${skillLevel}".
Organiza la explicación en:
1. Qué hace en una frase.
2. Desglose paso a paso por cláusula.
3. Consejos prácticos de rendimiento o seguridad (especialmente si modifica datos).`;

  const prompt = objectName
    ? `Explícame este objeto SQL (${objectName}):\n\n${safeSql}`
    : `Explícame esta consulta SQL paso a paso:\n\n${safeSql}`;

  return callCloudLlm(ai, systemPrompt, [{ role: 'user', content: prompt }], false);
}

export async function fixSqlErrorWithAi(
  ai: AiConfig,
  schema: DatabaseSchema,
  failedSql: string,
  sqlError: string,
  schemaFilter?: string
): Promise<AiQueryResponse> {
  const safeSql = (failedSql || '').slice(0, MAX_USER_MESSAGE_CHARS);
  const safeErr = (sqlError || '').slice(0, 1500);
  const schemaContext = serializeSchemaForPrompt(schema, `${safeSql} ${safeErr}`, schemaFilter);
  const dialect =
    schema.engine === 'postgres'
      ? 'PostgreSQL / Supabase'
      : schema.engine === 'mysql'
      ? 'MySQL / MariaDB'
      : 'Microsoft SQL Server (T-SQL)';
  const systemPrompt = `Eres un experto en ${dialect}. Corrige la consulta de SOLO LECTURA (SELECT) que falló basándote en el error exacto y el esquema real. Jamás devuelvas sentencias de escritura aquí.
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
        content: `Consulta que falló:\n${safeSql}\n\nError del motor SQL:\n${safeErr}`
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
