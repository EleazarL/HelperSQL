import { SkillLevel } from '../types';

export interface GlossaryEntry {
  principiante: string;
  intermedio: string;
  experto: string;
  example: string;
  tip: string;
}

export const SQL_GLOSSARY: Record<string, GlossaryEntry> = {
  SELECT: {
    principiante:
      'Elige qué columnas quieres ver en tu resultado, igual que seleccionar columnas específicas en Excel.',
    intermedio: 'Define la lista de columnas, alias o expresiones calculadas que devuelve la consulta.',
    experto:
      'Fase de proyección lógica (evaluada tras FROM, WHERE, GROUP BY y HAVING). Evita SELECT * para aprovechar índices covering.',
    example: 'SELECT TOP 100 ColumnaA, ColumnaB\nFROM dbo.MiTabla;',
    tip: 'Especifica solo las columnas que necesitas para obtener respuestas más rápidas.'
  },
  TOP: {
    principiante:
      'Limita cuántas filas te devuelve SQL Server (por ejemplo, TOP 100) para no traer millones de registros de golpe.',
    intermedio:
      'Restringe el número de filas retornadas en T-SQL. Úsalo junto con ORDER BY para resultados predecibles.',
    experto:
      'Genera un operador Top en el plan de ejecución; con un índice ordenado compatible evita un Sort completo.',
    example: 'SELECT TOP 20 *\nFROM dbo.Ventas\nORDER BY Fecha DESC;',
    tip: 'Ideal para explorar tablas grandes en producción sin afectar el rendimiento.'
  },
  DISTINCT: {
    principiante: 'Elimina filas repetidas y te muestra solo valores únicos.',
    intermedio: 'Deduplica la combinación de todas las columnas proyectadas en el SELECT.',
    experto:
      'Introduce un Sort o Hash Match (Aggregate) en el plan; úsalo solo cuando realmente existan duplicados esperados.',
    example: 'SELECT DISTINCT Ciudad\nFROM dbo.Clientes;',
    tip: 'Si ves duplicados inesperados tras un JOIN, revisa primero la condición ON antes de poner DISTINCT.'
  },
  FROM: {
    principiante: 'Indica de qué tabla principal vas a leer los datos.',
    intermedio: 'Define el conjunto base de datos y permite darle un alias corto (ej. AS p).',
    experto:
      'Primera fase de evaluación lógica. Incluye siempre el esquema (dbo.) para reutilizar planes en caché.',
    example: 'FROM dbo.Productos AS p',
    tip: 'Usar alias cortos como "p" o "c" hace mucho más legible cualquier consulta con JOIN.'
  },
  'INNER JOIN': {
    principiante:
      'Une dos tablas usando una columna en común y devuelve únicamente las filas que tienen coincidencia en AMBAS tablas.',
    intermedio:
      'Combina registros de dos tablas según el predicado ON; descarta filas sin correspondencia.',
    experto:
      'El optimizador escoge Nested Loops, Merge Join o Hash Match según cardinalidad e índices disponibles.',
    example: 'FROM dbo.Productos p\nINNER JOIN dbo.Inventario i\n  ON p.ProductoID = i.ProductoID',
    tip: 'Si necesitas conservar filas aunque no existan en la segunda tabla, usa LEFT JOIN.'
  },
  'LEFT JOIN': {
    principiante:
      'Une dos tablas manteniendo TODAS las filas de la primera tabla; si no hay coincidencia en la segunda, muestra NULL.',
    intermedio:
      'Outer join izquierdo: conserva el universo izquierdo y rellena con NULL donde no hay match.',
    experto:
      'Filtrar columnas de la tabla derecha en el WHERE (salvo IS NULL) convierte implícitamente el LEFT JOIN en INNER JOIN.',
    example: 'FROM dbo.Clientes c\nLEFT JOIN dbo.Ventas v\n  ON c.ClienteID = v.ClienteID',
    tip: 'Muy útil para encontrar registros "sin relación" agregando WHERE v.ID IS NULL.'
  },
  'RIGHT JOIN': {
    principiante:
      'Igual que LEFT JOIN pero conserva todas las filas de la tabla derecha.',
    intermedio: 'Outer join derecho: preserva todas las filas de la segunda tabla.',
    experto: 'Por legibilidad, la mayoría de equipos prefieren reescribirlo como LEFT JOIN invirtiendo el orden.',
    example: 'FROM dbo.Ventas v\nRIGHT JOIN dbo.Clientes c\n  ON v.ClienteID = c.ClienteID',
    tip: 'Generalmente resulta más fácil leer tus queries usando LEFT JOIN.'
  },
  ON: {
    principiante: 'Indica exactamente qué columna de una tabla se conecta con qué columna de la otra.',
    intermedio: 'Predicado de enlace dentro de una cláusula JOIN (usualmente PK = FK).',
    experto: 'Se evalúa durante la operación de join, antes del filtro WHERE.',
    example: 'INNER JOIN dbo.Categorias c\n  ON p.CategoriaID = c.CategoriaID',
    tip: 'Usa /relaciones para que SQL Copilot descubra la condición ON exacta de tu base de datos.'
  },
  WHERE: {
    principiante: 'Filtra los resultados para quedarte solo con las filas que cumplen tu condición.',
    intermedio: 'Aplica predicados de filtrado fila por fila antes de agrupar o proyectar.',
    experto:
      'Mantén predicados SARGables (no apliques funciones sobre columnas indexadas) para permitir Index Seek.',
    example: "WHERE Estatus = 'Activo' AND Fecha >= '2026-01-01'",
    tip: 'Puedes combinar múltiples condiciones con AND y OR usando paréntesis.'
  },
  LIKE: {
    principiante:
      'Busca texto parecido usando % como comodín (ej. "%Dell%" encuentra cualquier texto que contenga Dell).',
    intermedio: 'Coincidencia de patrones con % (0 o más caracteres) y _ (1 carácter exacto).',
    experto:
      "Un comodín inicial ('%texto') impide Index Seek en B-Tree; prefijos ('texto%') sí pueden usar índice.",
    example: "WHERE Nombre LIKE '%Laptop%'",
    tip: 'En la mayoría de instalaciones de SQL Server (intercalación CI), LIKE ignora mayúsculas y minúsculas.'
  },
  IN: {
    principiante: 'Comprueba si un valor coincide con alguno de una lista (más corto que escribir muchos OR).',
    intermedio: 'Evalúa pertenencia a una lista fija de literales o a una subconsulta.',
    experto: 'Internamente se expande a predicados OR o un Semi Join cuando recibe una subconsulta.',
    example: "WHERE Estatus IN ('Pagada', 'Enviada')",
    tip: 'Evita NOT IN cuando la subconsulta pueda devolver NULL; usa NOT EXISTS en su lugar.'
  },
  BETWEEN: {
    principiante: 'Filtra valores dentro de un rango (incluyendo el valor inicial y el final).',
    intermedio: 'Equivale a columna >= inicio AND columna <= fin.',
    experto:
      'Con columnas DATETIME/DATETIME2, prefiere >= inicio AND < diaSiguiente para no perder registros con hora.',
    example: "WHERE Precio BETWEEN 100 AND 500",
    tip: 'Para fechas con hora, usar >= y < suele evitar errores al final del día.'
  },
  'GROUP BY': {
    principiante: 'Agrupa filas iguales (por ejemplo, por Cliente o por Mes) para calcular sumas o conteos por grupo.',
    intermedio: 'Consolida filas por claves de agrupación para aplicar agregados (SUM, COUNT, AVG).',
    experto:
      'Toda columna no agregada en SELECT debe aparecer en GROUP BY. El motor usa Stream Aggregate o Hash Match.',
    example: 'SELECT CategoriaID, COUNT(*) AS Total\nFROM dbo.Productos\nGROUP BY CategoriaID;',
    tip: 'Si usas SUM() o COUNT() junto a un nombre, necesitas GROUP BY por ese nombre.'
  },
  HAVING: {
    principiante: 'Es como un WHERE, pero aplicado DESPUÉS de agrupar (por ejemplo: clientes con más de 5 compras).',
    intermedio: 'Filtra grupos producidos por GROUP BY usando resultados de funciones agregadas.',
    experto: 'Filtra filas individuales siempre en WHERE y deja HAVING exclusivamente para predicados agregados.',
    example: 'GROUP BY ClienteID\nHAVING COUNT(*) > 5;',
    tip: 'WHERE filtra filas antes de sumar; HAVING filtra los grupos ya sumados.'
  },
  'ORDER BY': {
    principiante: 'Ordena la tabla resultante de menor a mayor (ASC) o de mayor a menor (DESC).',
    intermedio: 'Define el orden de presentación final. Sin ORDER BY, SQL Server no garantiza un orden fijo.',
    experto: 'Se evalúa al final; ordenar grandes conjuntos sin índice genera un operador Sort en TempDB.',
    example: 'ORDER BY FechaVenta DESC;',
    tip: 'ASC = ascendente (A-Z, 1-10). DESC = descendente (Z-A, 10-1).'
  },
  SUM: {
    principiante: 'Suma todos los valores numéricos de una columna.',
    intermedio: 'Función agregada que totaliza valores no nulos por grupo.',
    experto: 'Ignora NULL; usa ISNULL(SUM(col), 0) si necesitas 0 cuando no haya filas.',
    example: 'SELECT SUM(Total) AS VentaTotal\nFROM dbo.Ventas;',
    tip: 'Agrégale AS NombreColumna para que el resultado tenga encabezado claro.'
  },
  COUNT: {
    principiante: 'Cuenta cuántas filas existen en total o por cada grupo.',
    intermedio: 'COUNT(*) cuenta todas las filas; COUNT(col) cuenta solo donde col no es NULL.',
    experto: 'COUNT(DISTINCT col) calcula valores únicos pero requiere ordenamiento o tabla hash.',
    example: 'SELECT COUNT(*) AS TotalRegistros\nFROM dbo.Clientes;',
    tip: 'Usa COUNT(*) para contar filas rápidamente.'
  },
  AVG: {
    principiante: 'Calcula el promedio numérico de una columna.',
    intermedio: 'Media aritmética de los valores no nulos.',
    experto: 'Cuidado con divisiones enteras: convierte a DECIMAL si la columna es INT y necesitas decimales.',
    example: 'SELECT AVG(Precio) AS PrecioPromedio\nFROM dbo.Productos;',
    tip: 'Ignora valores NULL automáticamente.'
  },
  CASE: {
    principiante: 'Permite poner etiquetas condicionales ("SI pasa esto, muestra A; si no, muestra B").',
    intermedio: 'Expresión condicional evaluada secuencialmente (CASE WHEN ... THEN ... ELSE ... END).',
    experto: 'Cortocircuita en la primera condición verdadera (salvo optimizaciones con agregados).',
    example: "CASE WHEN Stock = 0 THEN 'Agotado' ELSE 'Disponible' END AS Estado",
    tip: 'No olvides cerrar siempre con la palabra END.'
  },
  WITH: {
    principiante: 'Crea una "tabla temporal en memoria" (CTE) al principio del query para dividir una consulta compleja en pasos claros.',
    intermedio: 'Common Table Expression (CTE): subconsulta con nombre reutilizable dentro de la consulta.',
    experto: 'En SQL Server un CTE no se materializa automáticamente; se expande en el plan de ejecución.',
    example: 'WITH Resumen AS (\n  SELECT ClienteID, SUM(Total) AS Monto\n  FROM dbo.Ventas\n  GROUP BY ClienteID\n)\nSELECT TOP 10 * FROM Resumen ORDER BY Monto DESC;',
    tip: 'Excelente para hacer legibles consultas largas sin crear tablas reales.'
  }
};

export const SORTED_GLOSSARY_KEYS = Object.keys(SQL_GLOSSARY).sort((a, b) => b.length - a.length);

export function getGlossaryExplanation(keyword: string, level: SkillLevel): GlossaryEntry | undefined {
  return SQL_GLOSSARY[keyword.toUpperCase()];
}
