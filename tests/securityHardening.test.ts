import { describe, expect, it } from 'vitest';
import {
  buildOpenAiChatPayload,
  filterGeminiGenerateModels,
  filterOpenAiChatModels,
  listAiModels,
  redactSecrets,
  serializeSchemaForPrompt,
  validateAzureEndpointUrl
} from '../electron/services/aiService';
import { checkReadOnlySqlLexical, sanitizeCsvCell } from '../electron/services/sqlLexicalCheck';
import { DatabaseSchema } from '../electron/services/types';
import {
  isValidPeHeader,
  parseSha256Sums,
  validateTrustedChecksumUrl,
  validateTrustedUpdateDownload
} from '../electron/services/updateSecurity';

describe('Protección de tokens, API Keys y presupuesto de prompt (aiService)', () => {
  it('redacta API Keys explícitas y patrones de tokens (OpenAI, Gemini, Bearer, query key)', () => {
    const myAzureKey = 'az_secret_998877665544';
    const rawError =
      `Error HTTP 401 con clave ${myAzureKey}, sk-proj-AbCdEfGhIjKlMnOpQrSt1234, ` +
      `AIzaSyD-9876543210abcdefghijk, Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload y ?key=SecretoUrl123&alt=json`;

    const cleaned = redactSecrets(rawError, myAzureKey);
    expect(cleaned).not.toContain(myAzureKey);
    expect(cleaned).not.toContain('sk-proj-AbCdEfGhIjKlMnOpQrSt1234');
    expect(cleaned).not.toContain('AIzaSyD-9876543210abcdefghijk');
    expect(cleaned).not.toContain('eyJhbGciOiJIUzI1NiJ9.payload');
    expect(cleaned).not.toContain('SecretoUrl123');
    expect(cleaned).toContain('[REDACTED_KEY]');
  });

  it('exige HTTPS obligatorio en el Endpoint corporativo de Azure OpenAI', () => {
    expect(validateAzureEndpointUrl('https://mi-empresa.openai.azure.com/')).toBe(
      'https://mi-empresa.openai.azure.com'
    );
    expect(() => validateAzureEndpointUrl('http://mi-empresa.openai.azure.com')).toThrow(/HTTPS/);
    expect(() => validateAzureEndpointUrl('no-es-url')).toThrow(/URL válida/);
  });

  it('filtra modelos de chat válidos (OpenAI/Gemini), usa max_completion_tokens en GPT-5/o-series y bloquea sin token', async () => {
    const oai = filterOpenAiChatModels([
      'text-embedding-3-small',
      'whisper-1',
      'dall-e-3',
      'gpt-4o-mini',
      'gpt-4.1-mini',
      'o4-mini'
    ]);
    expect(oai.map((m) => m.id)).toEqual(['gpt-4.1-mini', 'gpt-4o-mini', 'o4-mini']);

    const gpt5Payload = buildOpenAiChatPayload('gpt-5.4-mini', 'sys', [{ role: 'user', content: 'hi' }], false);
    expect(gpt5Payload).toHaveProperty('max_completion_tokens', 4096);
    expect(gpt5Payload).not.toHaveProperty('max_tokens');
    expect(gpt5Payload).not.toHaveProperty('temperature');

    const gpt4oPayload = buildOpenAiChatPayload('gpt-4o-mini', 'sys', [{ role: 'user', content: 'hi' }], true);
    expect(gpt4oPayload).toHaveProperty('max_completion_tokens', 1600);
    expect(gpt4oPayload).toHaveProperty('temperature', 0.15);

    const gem = filterGeminiGenerateModels([
      { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] }
    ]);
    expect(gem.map((m) => m.id)).toEqual(['gemini-2.5-flash', 'gemini-2.0-flash']);

    const emptyDeepSeek = await listAiModels({ provider: 'deepseek', apiKey: '', model: '' });
    expect(emptyDeepSeek.ok).toBe(false);
    expect(emptyDeepSeek.models).toEqual([]);
  });

  it('limita columnas en tablas ERP muy anchas priorizando PK, FK y términos consultados', () => {
    const manyColumns = Array.from({ length: 120 }, (_, i) => ({
      name: i === 0 ? 'PedidoID' : i === 1 ? 'ClienteID' : i === 95 ? 'MontoTotalFactura' : `CampoExtra_${i}`,
      dataType: 'NVARCHAR(50)',
      maxLength: 50,
      nullable: true,
      isPrimaryKey: i === 0,
      isForeignKey: i === 1,
      ...(i === 1 ? { fkTarget: 'dbo.Clientes.ClienteID' } : {})
    }));

    const bigSchema: DatabaseSchema = {
      connectionId: 'c1',
      engine: 'sqlserver',
      server: 'localhost',
      database: 'ERP_Grande',
      schemas: ['dbo'],
      loadedAt: new Date().toISOString(),
      tables: [
        {
          schema: 'dbo',
          name: 'Pedidos',
          fullName: 'dbo.Pedidos',
          rowCount: 50000,
          sizeMB: 120,
          columns: manyColumns,
          indexes: []
        }
      ],
      foreignKeys: [],
      routines: []
    };

    const prompt = serializeSchemaForPrompt(bigSchema, 'Muéstrame el MontoTotalFactura por pedido');
    expect(prompt).toContain('PedidoID:NVARCHAR(50)[PK]');
    expect(prompt).toContain('ClienteID:NVARCHAR(50)[FK->dbo.Clientes.ClienteID]');
    expect(prompt).toContain('MontoTotalFactura:NVARCHAR(50)');
    expect(prompt).toContain('(+75 cols más)');
  });
});

describe('Clasificador UI Solo-Copiar vs Ejecutable y sanitización CSV', () => {
  it('marca scripts INSERT/UPDATE/DELETE de referencia como NO ejecutables en HelperSQL', () => {
    expect(checkReadOnlySqlLexical('SELECT TOP 10 * FROM dbo.Clientes;').allowed).toBe(true);
    expect(
      checkReadOnlySqlLexical("INSERT INTO dbo.Clientes (Nombre) VALUES ('Nuevo');").allowed
    ).toBe(false);
    expect(
      checkReadOnlySqlLexical('BEGIN TRAN;\nDELETE FROM dbo.Clientes WHERE Id = 5;\nCOMMIT;').allowed
    ).toBe(false);
  });

  it('neutraliza inyección de fórmulas en exportación CSV sin alterar números negativos', () => {
    expect(sanitizeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(sanitizeCsvCell('+SUM(A1:A5)')).toBe("'+SUM(A1:A5)");
    expect(sanitizeCsvCell('@IMPORTXML(...)')).toBe("'@IMPORTXML(...)");
    expect(sanitizeCsvCell('-comando')).toBe("'-comando");
    expect(sanitizeCsvCell(-42.75)).toBe('-42.75');
    expect(sanitizeCsvCell('-150.25')).toBe('-150.25');
    expect(sanitizeCsvCell('Ventas normales')).toBe('Ventas normales');
  });
});

describe('Validación estricta de descargas del actualizador (validateTrustedUpdateDownload)', () => {
  it('permite únicamente binarios .exe por HTTPS desde el repositorio oficial o CDN de GitHub', () => {
    const validRepo = validateTrustedUpdateDownload(
      'https://github.com/EleazarL/HelperSQL/releases/download/v1.4.33/HelperSQL-Setup-1.4.33.exe',
      'HelperSQL-Setup-1.4.33.exe'
    );
    expect(validRepo.ok).toBe(true);
    expect(validRepo.safeAssetName).toBe('HelperSQL-Setup-1.4.33.exe');

    const validCdn = validateTrustedUpdateDownload(
      'https://objects.githubusercontent.com/github-production-release-asset/12345',
      '..\\..\\HelperSQL-Setup-1.4.33.exe'
    );
    expect(validCdn.ok).toBe(true);
    expect(validCdn.safeAssetName).toBe('HelperSQL-Setup-1.4.33.exe');
  });

  it('bloquea HTTP sin cifrar, dominios externos, otros repositorios y extensiones no .exe', () => {
    expect(
      validateTrustedUpdateDownload(
        'http://github.com/EleazarL/HelperSQL/releases/download/v1.4.33/HelperSQL-Setup.exe',
        'HelperSQL-Setup.exe'
      ).ok
    ).toBe(false);

    expect(
      validateTrustedUpdateDownload(
        'https://evil.example.com/EleazarL/HelperSQL/releases/download/v1/HelperSQL-Setup.exe',
        'HelperSQL-Setup.exe'
      ).ok
    ).toBe(false);

    expect(
      validateTrustedUpdateDownload(
        'https://github.com/OtroUsuario/OtroRepo/releases/download/v1/HelperSQL-Setup.exe',
        'HelperSQL-Setup.exe'
      ).ok
    ).toBe(false);

    expect(
      validateTrustedUpdateDownload(
        'https://github.com/EleazarL/HelperSQL/releases/download/v1.4.33/script.bat',
        'script.bat'
      ).ok
    ).toBe(false);
  });

  it('valida URLs de SHA256SUMS.txt, parsea hashes SHA-256 y verifica encabezado PE (MZ)', () => {
    expect(
      validateTrustedChecksumUrl(
        'https://github.com/EleazarL/HelperSQL/releases/download/v1.5.0-beta.39/SHA256SUMS.txt'
      ).ok
    ).toBe(true);
    expect(
      validateTrustedChecksumUrl(
        'https://github.com/EleazarL/HelperSQL/releases/download/v1.5.0-beta.39/otro.txt'
      ).ok
    ).toBe(false);
    expect(validateTrustedChecksumUrl('https://evil.example.com/SHA256SUMS.txt').ok).toBe(false);

    const sampleManifest = [
      'A'.repeat(64) + '  HelperSQL-Setup-1.5.0-beta.39.exe',
      'b'.repeat(64) + ' *HelperSQL-Portable-1.5.0-beta.39.exe'
    ].join('\n');

    expect(parseSha256Sums(sampleManifest, 'HelperSQL-Setup-1.5.0-beta.39.exe')).toBe('a'.repeat(64));
    expect(parseSha256Sums(sampleManifest, 'HelperSQL-Portable-1.5.0-beta.39.exe')).toBe('b'.repeat(64));
    expect(parseSha256Sums(sampleManifest, 'NoExiste.exe')).toBeNull();

    expect(isValidPeHeader(Buffer.from([0x4d, 0x5a, 0x90, 0x00]))).toBe(true);
    expect(isValidPeHeader(Buffer.from('<html>Error 502</html>', 'utf8'))).toBe(false);
    expect(isValidPeHeader(Buffer.alloc(0))).toBe(false);
  });
});
