import { validateSqlAgainstSchema } from './schemaGrounding';
import { analyzeSqlSemantics } from './sqlSemanticCheck';
import {
  AiConfig,
  AiModelOption,
  AiModelsResult,
  AiQueryResponse,
  ChatTurn,
  DatabaseSchema,
  SkillLevel,
  TableMeta
} from './types';

const AI_REQUEST_TIMEOUT_MS = 45_000;
const AI_MODELS_TIMEOUT_MS = 18_000;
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

export function filterOpenAiChatModels(ids: string[]): AiModelOption[] {
  const excluded = /embedding|whisper|tts|dall-e|moderation|realtime|audio|transcribe|image|sora|babbage|davinci|omni-moderation/i;
  const included = /^(?:gpt-|o[134](?:-|$)|chatgpt-)/i;

  const unique = Array.from(new Set(ids.map((s) => (s || '').trim()).filter(Boolean))).filter(
    (id) => included.test(id) && !excluded.test(id)
  );

  const priority = (id: string): number => {
    if (/^gpt-4\.1-mini$/i.test(id)) return 100;
    if (/^gpt-4\.1$/i.test(id)) return 95;
    if (/^gpt-4o-mini$/i.test(id)) return 90;
    if (/^gpt-4o$/i.test(id)) return 85;
    if (/^o4-mini/i.test(id)) return 80;
    if (/^o3-mini/i.test(id)) return 75;
    if (/^gpt-5/i.test(id)) return 105;
    return 10;
  };

  unique.sort((a, b) => priority(b) - priority(a) || a.localeCompare(b));
  return unique.map((id) => ({ id, label: id }));
}

export function filterGeminiGenerateModels(
  rawModels: Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[] }>
): AiModelOption[] {
  const excluded = /embedding|aqa|imagen|veo|learnlm|vision-001|bisheng/i;
  const seen = new Set<string>();
  const out: AiModelOption[] = [];

  for (const m of rawModels) {
    const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
    if (!methods.includes('generateContent')) continue;
    const id = (m.name || '').replace(/^models\//i, '').trim();
    if (!id || excluded.test(id) || seen.has(id)) continue;
    seen.add(id);
    const label = m.displayName && m.displayName.trim() !== id ? `${id} (${m.displayName.trim()})` : id;
    out.push({ id, label });
  }

  const priority = (id: string): number => {
    if (/^gemini-2\.5-flash$/i.test(id)) return 100;
    if (/^gemini-2\.5-pro$/i.test(id)) return 95;
    if (/^gemini-2\.0-flash$/i.test(id)) return 90;
    if (/^gemini-2\.5/i.test(id)) return 85;
    if (/^gemini-2\.0/i.test(id)) return 80;
    if (/^gemini-1\.5-flash/i.test(id)) return 60;
    return 10;
  };

  out.sort((a, b) => priority(b.id) - priority(a.id) || a.id.localeCompare(b.id));
  return out;
}

export async function listAiModels(ai: AiConfig): Promise<AiModelsResult> {
  const apiKey = (ai.apiKey || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      models: [],
      error: 'Ingresa tu API Key para consultar los modelos disponibles de tu token.'
    };
  }

  try {
    if (ai.provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        signal: AbortSignal.timeout(AI_MODELS_TIMEOUT_MS),
        headers: { Authorization: `Bearer ${apiKey}` }
      });
      if (!res.ok) {
        const body = await res.text();
        return {
          ok: false,
          models: [],
          error: `OpenAI HTTP ${res.status}: ${redactSecrets(body.slice(0, 260), apiKey)}`
        };
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      const allIds = (data.data || []).map((m) => m.id || '').filter(Boolean);
      const filtered = filterOpenAiChatModels(allIds);
      const models =
        filtered.length > 0
          ? filtered
          : Array.from(new Set(allIds))
              .sort()
              .slice(0, 40)
              .map((id) => ({ id, label: id }));
      if (models.length === 0) {
        return {
          ok: false,
          models: [],
          error: 'Tu token de OpenAI no devolvió modelos compatibles disponibles.'
        };
      }
      return { ok: true, models };
    }

    if (ai.provider === 'deepseek') {
      const res = await fetch('https://api.deepseek.com/models', {
        method: 'GET',
        signal: AbortSignal.timeout(AI_MODELS_TIMEOUT_MS),
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`
        }
      });
      if (!res.ok) {
        const body = await res.text();
        return {
          ok: false,
          models: [],
          error: `DeepSeek HTTP ${res.status}: ${redactSecrets(body.slice(0, 260), apiKey)}`
        };
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      const ids = Array.from(
        new Set((data.data || []).map((m) => (m.id || '').trim()).filter(Boolean))
      );
      ids.sort((a, b) => {
        if (a === 'deepseek-chat') return -1;
        if (b === 'deepseek-chat') return 1;
        return a.localeCompare(b);
      });
      if (ids.length === 0) {
        return {
          ok: false,
          models: [],
          error: 'Tu token de DeepSeek no devolvió modelos disponibles.'
        };
      }
      return {
        ok: true,
        models: ids.map((id) => ({ id, label: id }))
      };
    }

    if (ai.provider === 'gemini') {
      // Pass Gemini API key via x-goog-api-key header (never in URL query string)
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
        {
          method: 'GET',
          signal: AbortSignal.timeout(AI_MODELS_TIMEOUT_MS),
          headers: { 'x-goog-api-key': apiKey }
        }
      );
      if (!res.ok) {
        const body = await res.text();
        return {
          ok: false,
          models: [],
          error: `Gemini HTTP ${res.status}: ${redactSecrets(body.slice(0, 260), apiKey)}`
        };
      }
      const data = (await res.json()) as {
        models?: Array<{
          name?: string;
          displayName?: string;
          supportedGenerationMethods?: string[];
        }>;
      };
      const models = filterGeminiGenerateModels(data.models || []);
      if (models.length === 0) {
        return {
          ok: false,
          models: [],
          error: 'Tu token de Google Gemini no devolvió modelos compatibles con generación de texto.'
        };
      }
      return { ok: true, models };
    }

    // Azure OpenAI: try listing deployments via data-plane endpoint; if Azure blocks listing
    // on this resource, allow manual deployment input once HTTPS endpoint + API key are present.
    const endpoint = validateAzureEndpointUrl(ai.azureEndpoint || '');
    const apiVersion = (ai.azureApiVersion || '2024-06-01').trim();
    const res = await fetch(
      `${endpoint}/openai/deployments?api-version=${encodeURIComponent(apiVersion)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(AI_MODELS_TIMEOUT_MS),
        headers: { 'api-key': apiKey }
      }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        data?: Array<{ id?: string; model?: string }>;
        value?: Array<{ name?: string; id?: string; model?: string }>;
      };
      const items: Array<{ id?: string; name?: string; model?: string }> =
        data.data || data.value || [];
      const models = items
        .map((d) => {
          const id = (d.id || d.name || '').trim();
          const m = d.model ? ` (${d.model})` : '';
          return id ? { id, label: `${id}${m}` } : null;
        })
        .filter((x): x is AiModelOption => Boolean(x));
      if (models.length > 0) {
        return { ok: true, models };
      }
    }
    if (res.status === 401) {
      return {
        ok: false,
        models: [],
        error: 'Azure OpenAI rechazó tu API Key (HTTP 401). Verifica la clave y el Endpoint.'
      };
    }
    return {
      ok: true,
      models: [],
      allowManualDeployment: true
    };
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      return {
        ok: false,
        models: [],
        error: 'Tiempo de espera agotado al consultar los modelos del proveedor.'
      };
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      models: [],
      error: redactSecrets(rawMsg, apiKey)
    };
  }
}

export function isReasoningOrGpt5Model(model: string): boolean {
  return /^(?:gpt-5|o[134](?:-|$))/i.test((model || '').trim());
}

export function buildOpenAiChatPayload(
  model: string,
  systemPrompt: string,
  messages: ChatTurn[],
  expectJson: boolean,
  options?: { includeModelField?: boolean; useMaxCompletionTokens?: boolean }
): Record<string, unknown> {
  const isModern = isReasoningOrGpt5Model(model);
  const useCompletionTokens = options?.useMaxCompletionTokens ?? true;
  const tokenBudget = isModern ? 4096 : AI_MAX_OUTPUT_TOKENS;
  const payload: Record<string, unknown> = {
    ...(options?.includeModelField === false ? {} : { model }),
    ...(isModern ? {} : { temperature: 0.15 }),
    ...(useCompletionTokens
      ? { max_completion_tokens: tokenBudget }
      : { max_tokens: tokenBudget }),
    ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
    messages: [{ role: 'system', content: systemPrompt }, ...messages]
  };
  return payload;
}

async function postOpenAiCompatibleWithRetry(
  url: string,
  headers: Record<string, string>,
  initialPayload: Record<string, unknown>,
  providerLabel: string,
  apiKey: string
): Promise<string> {
  let payload: Record<string, unknown> = { ...initialPayload };

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(AI_REQUEST_TIMEOUT_MS),
      headers,
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error(`${providerLabel} devolvió una respuesta vacía.`);
      return content;
    }

    const body = await res.text();
    if (res.status === 400 && attempt === 0) {
      const nextPayload = { ...payload };
      let adjusted = false;

      if (/max_completion_tokens/i.test(body) && 'max_tokens' in nextPayload) {
        nextPayload.max_completion_tokens = nextPayload.max_tokens;
        delete nextPayload.max_tokens;
        adjusted = true;
      } else if (/max_tokens/i.test(body) && 'max_completion_tokens' in nextPayload) {
        nextPayload.max_tokens = nextPayload.max_completion_tokens;
        delete nextPayload.max_completion_tokens;
        adjusted = true;
      }

      if (/temperature/i.test(body) && 'temperature' in nextPayload) {
        delete nextPayload.temperature;
        adjusted = true;
      }

      if (/response_format/i.test(body) && 'response_format' in nextPayload) {
        delete nextPayload.response_format;
        adjusted = true;
      }

      if (adjusted) {
        payload = nextPayload;
        continue;
      }
    }

    throw new Error(`${providerLabel} HTTP ${res.status}: ${redactSecrets(body.slice(0, 300), apiKey)}`);
  }

  throw new Error(`${providerLabel} no devolvió una respuesta válida.`);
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
      const model = (ai.model || '').trim();
      if (!model) {
        throw new Error('Selecciona un modelo de OpenAI cargado desde tu API Key en Ajustes.');
      }
      const payload = buildOpenAiChatPayload(model, systemPrompt, trimmedMessages, expectJson, {
        includeModelField: true,
        useMaxCompletionTokens: true
      });
      return await postOpenAiCompatibleWithRetry(
        'https://api.openai.com/v1/chat/completions',
        {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        payload,
        'OpenAI',
        apiKey
      );
    }

    if (ai.provider === 'deepseek') {
      const model = (ai.model || '').trim();
      if (!model) {
        throw new Error('Selecciona un modelo de DeepSeek cargado desde tu API Key en Ajustes.');
      }
      const isReasoner = /reasoner/i.test(model);
      const payload: Record<string, unknown> = {
        model,
        ...(isReasoner ? {} : { temperature: 0.15 }),
        max_tokens: isReasoner ? 4096 : AI_MAX_OUTPUT_TOKENS,
        ...(expectJson && !isReasoner ? { response_format: { type: 'json_object' } } : {}),
        messages: [{ role: 'system', content: systemPrompt }, ...trimmedMessages]
      };
      return await postOpenAiCompatibleWithRetry(
        'https://api.deepseek.com/chat/completions',
        {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        payload,
        'DeepSeek',
        apiKey
      );
    }

    if (ai.provider === 'azure') {
      const endpoint = validateAzureEndpointUrl(ai.azureEndpoint || '');
      const deployment = (ai.azureDeployment || ai.model || '').trim();
      const apiVersion = (ai.azureApiVersion || '2024-06-01').trim();
      if (!deployment) {
        throw new Error('Para Azure OpenAI debes configurar el nombre del Deployment en Ajustes.');
      }
      const url = `${endpoint}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;
      const payload = buildOpenAiChatPayload(deployment, systemPrompt, trimmedMessages, expectJson, {
        includeModelField: false,
        useMaxCompletionTokens: isReasoningOrGpt5Model(deployment)
      });
      return await postOpenAiCompatibleWithRetry(
        url,
        {
          'Content-Type': 'application/json',
          'api-key': apiKey
        },
        payload,
        'Azure OpenAI',
        apiKey
      );
    }

    const model = (ai.model || '').trim();
    if (!model) {
      throw new Error('Selecciona un modelo de Google Gemini cargado desde tu API Key en Ajustes.');
    }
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

function normalizeBriefExplanation(items: unknown, maxItems = 4): string[] | undefined {
  if (!Array.isArray(items)) return undefined;
  const cleaned = items
    .map((item) => (typeof item === 'string' ? item.replace(/\s+/g, ' ').trim() : ''))
    .filter(Boolean)
    .slice(0, maxItems)
    .map((line) => (line.length > 220 ? `${line.slice(0, 217).trimEnd()}...` : line));
  return cleaned.length > 0 ? cleaned : undefined;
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
2. CERO ALUCINACIONES: Usa ÚNICAMENTE tablas y columnas que existan exactamente en el ESQUEMA REAL proporcionado. Nunca inventes nombres ni supongas columnas que no aparezcan en el esquema.
3. EXACTITUD SEMÁNTICA EN LEFT JOIN, FILTROS Y AGREGACIONES:
   - Si debes conservar filas principales sin coincidencias (ej. clientes sin pedidos con LEFT JOIN) Y ADEMÁS filtrar una tabla relacionada (ej. excluir productos discontinuados), JAMÁS pongas el filtro solo en el ON de un LEFT JOIN mientras haces SUM/AVG/COUNT sobre una tabla previa (eso solo deja la tabla derecha en NULL y sigue sumando las filas excluidas), ni pongas ese filtro en WHERE sobre la tabla derecha (eso elimina las filas principales sin coincidencias).
   - Patrón obligatorio en ese caso: pre-filtra y agrupa el detalle en un CTE (usando INNER JOIN + WHERE) y haz LEFT JOIN desde la tabla principal hacia ese CTE con COALESCE(..., 0), O condiciona explícitamente cada agregación con SUM(CASE WHEN <condición_válida> THEN <expresión> ELSE 0 END).
   - Con LEFT JOIN + GROUP BY nunca uses COUNT(*) para contar hijos; usa COUNT(tabla_hija.columna_pk) para que sin coincidencias devuelva 0.
4. Si la petición es ambigua y hay 2 o más tablas candidatas, pon "needsClarification": true, lista las tablas reales en "candidateTables" y pregunta brevemente cuál usar.
5. ${dialectRule}
6. EXPLICACIÓN BREVE Y SUPUESTOS CLAROS (nivel "${skillLevel}", español claro):
   - "message": 1 sola frase corta y directa (máximo 1-2 líneas) indicando qué devuelve la consulta. Sin relleno.
   - "explanation": máximo 3 o 4 viñetas MUY CORTAS (1 sola línea por viñeta). Incluye siempre en 1 viñeta los supuestos clave aplicados (ej. conservación de registros sin pedidos en 0, exclusión aplicada o criterio de desempate).
7. Responde SIEMPRE en JSON estricto con este formato:
{
  "message": "Frase breve en español",
  "needsClarification": false,
  "candidateTables": [],
  "title": "Título corto de la consulta",
  "sql": "SELECT ...;",
  "explanation": ["Consulta X y excluye Y.", "Conserva clientes sin pedidos con monto 0.", "Ordena top N con desempate por ID."]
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
    let parsed = parseJsonSafely<Partial<AiQueryResponse>>(raw);
    let sql = parsed.sql?.trim() || undefined;
    let grounding = sql ? validateSqlAgainstSchema(sql, schema) : null;
    let semantics = sql ? analyzeSqlSemantics(sql, schema) : null;

    // 1 silent self-correction retry if the LLM hallucinated a table/column OR committed a semantic JOIN/aggregation error
    const hasSchemaError = Boolean(sql && grounding && !grounding.verified);
    const hasSemanticError = Boolean(sql && semantics && !semantics.passed);

    if (sql && (hasSchemaError || hasSemanticError)) {
      const feedbackParts: string[] = [];
      if (hasSchemaError && grounding) {
        feedbackParts.push(
          `CORRECCIÓN DE NOMBRES: Tu SQL incluyó referencias que NO existen en el esquema real (${grounding.unverifiedRefs.join(', ')}). Usa ÚNICAMENTE tablas y columnas exactas del ESQUEMA REAL.`
        );
      }
      if (hasSemanticError && semantics) {
        feedbackParts.push(...semantics.issues.map((iss) => iss.retryHint));
      }

      const retryTurns: ChatTurn[] = [
        ...turns,
        { role: 'assistant', content: raw.slice(0, MAX_USER_MESSAGE_CHARS) },
        {
          role: 'user',
          content:
            `${feedbackParts.join('\n\n')}\n\n` +
            `Reescribe el SQL corrigiendo lo anterior y responde con el mismo JSON estricto ("message" en 1 frase corta y "explanation" en máximo 3-4 viñetas de 1 línea indicando supuestos clave).`
        }
      ];
      try {
        const retryRaw = await callCloudLlm(ai, systemPrompt, retryTurns, true);
        const retryParsed = parseJsonSafely<Partial<AiQueryResponse>>(retryRaw);
        const retrySql = retryParsed.sql?.trim() || undefined;
        if (retrySql) {
          parsed = retryParsed;
          sql = retrySql;
          grounding = validateSqlAgainstSchema(retrySql, schema);
          semantics = analyzeSqlSemantics(retrySql, schema);
        }
      } catch {
        // Keep initial response with unverifiedRefs / semanticWarnings flags so UI alerts the user
      }
    }

    return {
      message: parsed.message?.trim() || 'Listo, revisa la consulta generada.',
      needsClarification: Boolean(parsed.needsClarification),
      candidateTables: Array.isArray(parsed.candidateTables) ? parsed.candidateTables : [],
      sql,
      title: parsed.title?.trim() || 'Consulta SQL',
      explanation: normalizeBriefExplanation(parsed.explanation, 4),
      schemaVerified: grounding ? grounding.verified : undefined,
      unverifiedRefs: grounding && !grounding.verified ? grounding.unverifiedRefs : undefined,
      semanticWarnings:
        semantics && !semantics.passed ? semantics.issues.map((i) => i.summary) : undefined,
      assumptions: semantics && semantics.assumptions.length > 0 ? semantics.assumptions : undefined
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
  const systemPrompt = `Eres HelperSQL. Explica código SQL en español claro y muy sencillo (nivel "${skillLevel}").
Reglas de brevedad OBLIGATORIAS:
- Primera línea: 1 frase directa que diga qué hace la consulta.
- Debajo: máximo 3 o 4 viñetas muy cortas (1 sola línea por viñeta) con los puntos clave (tablas, filtros/agregaciones y supuestos como conservación de filas sin coincidencias en LEFT JOIN o criterio de desempate).
- NO escribas introducciones largas, ni párrafos extensos, ni despedidas.`;

  const prompt = objectName
    ? `Resume brevemente este objeto SQL (${objectName}):\n\n${safeSql}`
    : `Resume brevemente qué hace esta consulta SQL:\n\n${safeSql}`;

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
  const systemPrompt = `Eres un experto en ${dialect}. Corrige la consulta de SOLO LECTURA (SELECT) que falló basándote en el error exacto y el esquema real. Jamás devuelvas sentencias de escritura, nunca inventes tablas/columnas y respeta la semántica de LEFT JOIN + agregaciones (usa CASE WHEN o CTE pre-filtrado para no sobreestimar SUM ni eliminar filas sin coincidencias).
Responde en JSON estricto y MUY BREVE:
{
  "message": "1 frase corta explicando qué falló y cómo se corrigió",
  "needsClarification": false,
  "candidateTables": [],
  "title": "Consulta corregida",
  "sql": "SELECT ...;",
  "explanation": ["Corrección breve 1", "Supuesto o filtro preservado"]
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
  const fixedSql = parsed.sql?.trim() || undefined;
  const grounding = fixedSql ? validateSqlAgainstSchema(fixedSql, schema) : null;
  const semantics = fixedSql ? analyzeSqlSemantics(fixedSql, schema) : null;

  return {
    message: parsed.message?.trim() || 'Propuesta de corrección:',
    needsClarification: false,
    candidateTables: [],
    sql: fixedSql,
    title: parsed.title?.trim() || 'Consulta corregida',
    explanation: normalizeBriefExplanation(parsed.explanation, 3),
    schemaVerified: grounding ? grounding.verified : undefined,
    unverifiedRefs: grounding && !grounding.verified ? grounding.unverifiedRefs : undefined,
    semanticWarnings:
      semantics && !semantics.passed ? semantics.issues.map((i) => i.summary) : undefined,
    assumptions: semantics && semantics.assumptions.length > 0 ? semantics.assumptions : undefined
  };
}
