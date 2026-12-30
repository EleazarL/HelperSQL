import { SkillLevel } from '../types';

export type RecipeCategory =
  | 'Consultas'
  | 'Filtros'
  | 'Uniones'
  | 'Agregación'
  | 'Orden y Paginación'
  | 'Ventana'
  | 'Fechas y Texto'
  | 'Lógica y CTEs';

export interface GlossaryEntry {
  category: RecipeCategory;
  popular?: boolean;
  recipeTitle: string;
  tags: string[];
  principiante: string;
  intermedio: string;
  experto: string;
  example: string;
  tip: string;
}

export const RECIPE_CATEGORIES: RecipeCategory[] = [
  'Consultas',
  'Filtros',
  'Uniones',
  'Agregación',
  'Orden y Paginación',
  'Ventana',
  'Fechas y Texto',
  'Lógica y CTEs'
];

export const SQL_GLOSSARY: Record<string, GlossaryEntry> = {
  SELECT: {
    category: 'Consultas',
    popular: true,
    recipeTitle: 'Elegir columnas específicas con alias',
    tags: ['columnas', 'basico', 'leer', 'alias'],
    principiante:
      'Elige qué columnas quieres ver en tu resultado, igual que seleccionar columnas específicas en Excel.',
    intermedio: 'Define la lista de columnas, alias o expresiones calculadas que devuelve la consulta.',
    experto:
      'Fase de proyección lógica (evaluada tras FROM, WHERE, GROUP BY y HAVING). Evita SELECT * para aprovechar índices covering.',
    example: 'SELECT TOP 100\n  p.SKU,\n  p.Nombre AS Producto,\n  p.Precio\nFROM dbo.Productos AS p;',
    tip: 'Especifica solo las columnas que necesitas en lugar de usar SELECT *.'
  },
  TOP: {
    category: 'Consultas',
    popular: true,
    recipeTitle: 'Traer solo los primeros N registros (T-SQL)',
    tags: ['limite', 'primeros', 'muestra', 'rendimiento', 'limit'],
    principiante:
      'Limita cuántas filas te devuelve SQL Server (por ejemplo, TOP 50) para no cargar millones de registros.',
    intermedio:
      'Restringe el número de filas retornadas en T-SQL. Úsalo junto con ORDER BY para resultados predecibles.',
    experto:
      'Genera un operador Top en el plan; con un índice ordenado compatible evita un Sort completo (Top N Sort).',
    example: 'SELECT TOP 20 Nombre, Precio\nFROM dbo.Productos\nORDER BY Precio DESC;',
    tip: 'En PostgreSQL y MySQL el equivalente es LIMIT 20 al final de la consulta.'
  },
  DISTINCT: {
    category: 'Consultas',
    popular: true,
    recipeTitle: 'Obtener valores únicos sin repetidos',
    tags: ['unicos', 'duplicados', 'sin repetir'],
    principiante: 'Elimina filas repetidas y te muestra solo valores únicos.',
    intermedio: 'Deduplica la combinación completa de columnas proyectadas en el SELECT.',
    experto: 'Introduce un Sort o Hash Match (Aggregate); úsalo solo cuando existan duplicados esperados.',
    example: 'SELECT DISTINCT Ciudad\nFROM dbo.Clientes\nORDER BY Ciudad;',
    tip: 'Si aparecen duplicados tras un JOIN, revisa primero tu condición ON antes de añadir DISTINCT.'
  },
  FROM: {
    category: 'Consultas',
    recipeTitle: 'Indicar tabla principal y alias',
    tags: ['tabla', 'origen', 'alias'],
    principiante: 'Indica de qué tabla principal vas a leer los datos.',
    intermedio: 'Define la fuente base y permite asignarle un alias corto (ej. AS p).',
    experto: 'Primera fase de evaluación lógica. Incluye el esquema (dbo.) para reutilizar planes en caché.',
    example: 'SELECT p.Nombre\nFROM dbo.Productos AS p;',
    tip: 'Usar alias cortos como "p" o "v" hace tus consultas mucho más fáciles de leer.'
  },
  WHERE: {
    category: 'Filtros',
    popular: true,
    recipeTitle: 'Filtrar filas por una o varias condiciones',
    tags: ['filtrar', 'condicion', 'and', 'or', 'buscar'],
    principiante: 'Filtra los resultados para quedarte solo con las filas que cumplen tu condición.',
    intermedio: 'Aplica predicados de filtrado fila por fila antes de agrupar o proyectar.',
    experto: 'Mantén predicados SARGables (no envuelvas columnas indexadas en funciones) para lograr Index Seek.',
    example: "SELECT TOP 100 *\nFROM dbo.Ventas\nWHERE Estatus = 'Pagada'\n  AND Total >= 1000;",
    tip: 'Usa paréntesis siempre que combines AND y OR en el mismo WHERE.'
  },
  LIKE: {
    category: 'Filtros',
    popular: true,
    recipeTitle: 'Buscar texto parcial con comodines (%)',
    tags: ['texto', 'contiene', 'buscar', 'patron'],
    principiante:
      'Busca texto parecido usando % como comodín ("%Dell%" encuentra cualquier registro que contenga Dell).',
    intermedio: 'Coincidencia de patrones con % (0 o más letras) y _ (1 carácter exacto).',
    experto: "Un comodín al inicio ('%texto') impide Index Seek; un prefijo ('texto%') sí aprovecha el índice.",
    example: "SELECT TOP 50 SKU, Nombre\nFROM dbo.Productos\nWHERE Nombre LIKE '%Laptop%';",
    tip: "Usa 'A%' para lo que empieza con A, y '%A' para lo que termina en A."
  },
  IN: {
    category: 'Filtros',
    popular: true,
    recipeTitle: 'Filtrar contra una lista de valores',
    tags: ['lista', 'varios', 'valores', 'filtro'],
    principiante: 'Comprueba si un valor coincide con alguno de una lista (más limpio que varios OR).',
    intermedio: 'Evalúa pertenencia a una lista fija de literales o a una subconsulta.',
    experto: 'Evita NOT IN con subconsultas que puedan devolver NULL; usa NOT EXISTS en su lugar.',
    example: "SELECT TOP 100 VentaID, Estatus, Total\nFROM dbo.Ventas\nWHERE Estatus IN ('Pagada', 'Enviada');",
    tip: 'Mucho más legible que escribir Estatus = A OR Estatus = B OR Estatus = C.'
  },
  BETWEEN: {
    category: 'Filtros',
    recipeTitle: 'Filtrar por rango numérico o de fechas',
    tags: ['rango', 'fechas', 'desde', 'hasta', 'entre'],
    principiante: 'Filtra valores dentro de un rango (incluyendo ambos extremos).',
    intermedio: 'Equivale a columna >= inicio AND columna <= fin.',
    experto: 'Para DATETIME con horas, prefiere >= inicio AND < diaSiguiente para no perder registros al final del día.',
    example: "SELECT TOP 100 *\nFROM dbo.Ventas\nWHERE FechaVenta >= '2026-01-01'\n  AND FechaVenta < '2026-02-01';",
    tip: 'Con precios o enteros BETWEEN es perfecto; con fechas con hora usa >= y <.'
  },
  COALESCE: {
    category: 'Filtros',
    popular: true,
    recipeTitle: 'Reemplazar valores NULL por un valor por defecto',
    tags: ['null', 'isnull', 'vacio', 'defecto', 'nulos'],
    principiante: 'Si una columna viene vacía (NULL), muestra el valor alternativo que tú elijas (como 0 o "Sin dato").',
    intermedio: 'Devuelve el primer argumento no nulo de la lista. Estándar ANSI (funciona en SQL Server, PostgreSQL y MySQL).',
    experto: 'A diferencia de ISNULL (solo 2 argumentos y toma el tipo del primero), COALESCE acepta N argumentos y usa precedencia de tipos.',
    example: "SELECT\n  Nombre,\n  COALESCE(Email, 'Sin correo') AS Email,\n  COALESCE(Stock, 0) AS Stock\nFROM dbo.Clientes;",
    tip: 'Para filtrar nulos usa WHERE Columna IS NULL (nunca = NULL).'
  },
  EXISTS: {
    category: 'Filtros',
    recipeTitle: 'Verificar si existe relación en otra tabla',
    tags: ['subconsulta', 'existe', 'not exists', 'sin registros'],
    principiante: 'Comprueba rápidamente si un registro tiene (o no tiene) registros relacionados en otra tabla.',
    intermedio: 'Semi-join booleano que se detiene en cuanto encuentra la primera coincidencia.',
    experto: 'NOT EXISTS es más seguro que NOT IN frente a valores NULL y suele generar Anti Semi Join óptimo.',
    example: 'SELECT c.ClienteID, c.Nombre\nFROM dbo.Clientes c\nWHERE NOT EXISTS (\n  SELECT 1 FROM dbo.Ventas v\n  WHERE v.ClienteID = c.ClienteID\n);',
    tip: 'Ideal para encontrar "clientes sin compras" o "productos sin ventas".'
  },
  'INNER JOIN': {
    category: 'Uniones',
    popular: true,
    recipeTitle: 'Unir dos tablas por coincidencia exacta',
    tags: ['unir', 'join', 'relacion', 'llave', 'fk'],
    principiante:
      'Une dos tablas usando una columna en común y devuelve solo las filas que existen en AMBAS tablas.',
    intermedio: 'Combina registros de dos tablas según la condición ON; descarta filas sin pareja.',
    experto: 'El optimizador elige Nested Loops, Merge Join o Hash Match según cardinalidad e índices.',
    example: 'SELECT TOP 100 p.Nombre, i.Stock\nFROM dbo.Productos p\nINNER JOIN dbo.Inventario i\n  ON p.ProductoID = i.ProductoID;',
    tip: 'Si un producto no tiene fila en Inventario no saldrá; para verlo igual usa LEFT JOIN.'
  },
  'LEFT JOIN': {
    category: 'Uniones',
    popular: true,
    recipeTitle: 'Unir conservando todos los registros de la tabla base',
    tags: ['unir', 'join', 'izquierda', 'sin coincidencia', 'null'],
    principiante:
      'Mantiene TODAS las filas de la primera tabla; si no hay coincidencia en la segunda, rellena con NULL.',
    intermedio: 'Outer join izquierdo: preserva el universo izquierdo completo.',
    experto: 'Filtrar la tabla derecha en el WHERE (salvo IS NULL) convierte el LEFT JOIN en INNER JOIN.',
    example: 'SELECT c.Nombre, v.VentaID\nFROM dbo.Clientes c\nLEFT JOIN dbo.Ventas v\n  ON c.ClienteID = v.ClienteID\nWHERE v.VentaID IS NULL;',
    tip: 'Con WHERE derecha.ID IS NULL encuentras registros huérfanos o sin actividad.'
  },
  'RIGHT JOIN': {
    category: 'Uniones',
    recipeTitle: 'Conservar todas las filas de la tabla derecha',
    tags: ['unir', 'join', 'derecha'],
    principiante: 'Igual que LEFT JOIN pero conserva todas las filas de la tabla de la derecha.',
    intermedio: 'Outer join derecho: preserva todas las filas de la segunda tabla.',
    experto: 'Por legibilidad suele reescribirse como LEFT JOIN invirtiendo el orden de las tablas.',
    example: 'SELECT c.Nombre, v.VentaID\nFROM dbo.Ventas v\nRIGHT JOIN dbo.Clientes c\n  ON v.ClienteID = c.ClienteID;',
    tip: 'En el día a día casi siempre conviene usar LEFT JOIN.'
  },
  ON: {
    category: 'Uniones',
    recipeTitle: 'Conectar llave primaria con llave foránea',
    tags: ['join', 'fk', 'pk', 'relacion'],
    principiante: 'Indica qué columna de una tabla se empareja con qué columna de la otra.',
    intermedio: 'Predicado de enlace dentro de un JOIN (normalmente PK = FK).',
    experto: 'Se evalúa durante la operación de join, antes del filtro WHERE.',
    example: 'INNER JOIN dbo.Categorias c\n  ON p.CategoriaID = c.CategoriaID',
    tip: 'Usa /relaciones para que HelperSQL encuentre la condición ON exacta en tu base.'
  },
  'GROUP BY': {
    category: 'Agregación',
    popular: true,
    recipeTitle: 'Agrupar filas para calcular totales por categoría o cliente',
    tags: ['agrupar', 'resumen', 'totales', 'por cliente', 'por mes'],
    principiante: 'Agrupa filas iguales (ej. por Cliente) para sumar, contar o promediar cada grupo.',
    intermedio: 'Consolida registros por claves de agrupación para aplicar SUM, COUNT, AVG, MIN o MAX.',
    experto: 'Toda columna no agregada del SELECT debe figurar en GROUP BY.',
    example: 'SELECT c.Nombre, COUNT(v.VentaID) AS Compras, SUM(v.Total) AS Total\nFROM dbo.Clientes c\nINNER JOIN dbo.Ventas v ON c.ClienteID = v.ClienteID\nGROUP BY c.Nombre\nORDER BY Total DESC;',
    tip: 'Piensa en GROUP BY como una Tabla Dinámica de Excel.'
  },
  HAVING: {
    category: 'Agregación',
    popular: true,
    recipeTitle: 'Encontrar duplicados o filtrar grupos ya sumados',
    tags: ['duplicados', 'repetidos', 'filtrar grupos', 'count'],
    principiante: 'Es como un WHERE pero aplicado DESPUÉS de agrupar (ideal para hallar duplicados con COUNT(*) > 1).',
    intermedio: 'Filtra grupos producidos por GROUP BY usando resultados agregados.',
    experto: 'Deja los filtros de filas individuales en WHERE y usa HAVING solo para predicados agregados.',
    example: '-- Receta: encontrar correos duplicados\nSELECT Email, COUNT(*) AS Repeticiones\nFROM dbo.Clientes\nGROUP BY Email\nHAVING COUNT(*) > 1;',
    tip: 'Esta receta con GROUP BY + HAVING COUNT(*) > 1 es la más usada para detectar duplicados.'
  },
  SUM: {
    category: 'Agregación',
    recipeTitle: 'Sumar importes o cantidades',
    tags: ['sumar', 'total', 'dinero', 'importe'],
    principiante: 'Suma todos los valores numéricos de una columna.',
    intermedio: 'Función agregada que acumula valores no nulos por grupo.',
    experto: 'Ignora NULL; usa COALESCE(SUM(col), 0) para garantizar 0 si no hay filas.',
    example: 'SELECT COALESCE(SUM(Total), 0) AS VentaTotal\nFROM dbo.Ventas;',
    tip: 'Combínalo con GROUP BY para obtener subtotales.'
  },
  COUNT: {
    category: 'Agregación',
    recipeTitle: 'Contar registros totales o únicos',
    tags: ['contar', 'cantidad', 'filas', 'unicos'],
    principiante: 'Cuenta cuántas filas existen en total o por cada grupo.',
    intermedio: 'COUNT(*) cuenta todas las filas; COUNT(col) ignora NULL; COUNT(DISTINCT col) cuenta valores únicos.',
    experto: 'En tablas enormes de SQL Server, consultar sys.dm_db_partition_stats da conteo instantáneo sin escanear la tabla.',
    example: 'SELECT COUNT(*) AS TotalVentas,\n       COUNT(DISTINCT ClienteID) AS ClientesUnicos\nFROM dbo.Ventas;',
    tip: 'COUNT(*) es el estándar rápido para contar filas.'
  },
  AVG: {
    category: 'Agregación',
    recipeTitle: 'Calcular promedio, mínimo y máximo',
    tags: ['promedio', 'media', 'min', 'max', 'estadisticas'],
    principiante: 'Calcula el promedio numérico de una columna (puedes acompañarlo de MIN y MAX).',
    intermedio: 'Media aritmética de valores no nulos.',
    experto: 'Si la columna es INT, convierte a DECIMAL (CAST(col AS DECIMAL(10,2))) para no truncar decimales.',
    example: 'SELECT\n  AVG(Precio) AS Promedio,\n  MIN(Precio) AS MasBarato,\n  MAX(Precio) AS MasCaro\nFROM dbo.Productos;',
    tip: 'Ignora automáticamente los valores NULL.'
  },
  STRING_AGG: {
    category: 'Agregación',
    recipeTitle: 'Concatenar varios textos en una sola celda (SQL Server 2017+)',
    tags: ['concatenar', 'lista', 'coma', 'agrupar texto', 'group_concat'],
    principiante: 'Junta varios valores de texto de un grupo separados por coma en una sola fila.',
    intermedio: 'Agrega cadenas de un grupo con un separador; admite WITHIN GROUP (ORDER BY ...).',
    experto: 'En PostgreSQL también existe STRING_AGG(col, \', \'); en MySQL el equivalente es GROUP_CONCAT(col SEPARATOR \', \').',
    example: "SELECT\n  c.NombreCategoria,\n  STRING_AGG(p.Nombre, ', ') AS Productos\nFROM dbo.Categorias c\nINNER JOIN dbo.Productos p ON c.CategoriaID = p.CategoriaID\nGROUP BY c.NombreCategoria;",
    tip: 'Súper útil para reportes compactos sin repetir filas.'
  },
  'ORDER BY': {
    category: 'Orden y Paginación',
    popular: true,
    recipeTitle: 'Ordenar resultados ascendente o descendente',
    tags: ['ordenar', 'asc', 'desc', 'mayor', 'menor'],
    principiante: 'Ordena el resultado de menor a mayor (ASC) o de mayor a menor (DESC).',
    intermedio: 'Define el orden final de presentación; puedes ordenar por múltiples columnas.',
    experto: 'Sin ORDER BY, SQL Server no garantiza ningún orden específico de salida.',
    example: 'SELECT TOP 50 Nombre, Precio\nFROM dbo.Productos\nORDER BY Precio DESC, Nombre ASC;',
    tip: 'DESC = mayor a menor / más reciente primero. ASC = menor a mayor / A-Z.'
  },
  OFFSET: {
    category: 'Orden y Paginación',
    recipeTitle: 'Paginar resultados (saltar N filas y traer M)',
    tags: ['paginacion', 'pagina', 'fetch', 'saltar'],
    principiante: 'Te permite pedir la "página 2" o "página 3" de una tabla grande sin traer todo desde el inicio.',
    intermedio: 'En T-SQL se usa ORDER BY ... OFFSET n ROWS FETCH NEXT m ROWS ONLY.',
    experto: 'Para paginación profunda (offsets muy grandes), el patrón keyset (WHERE ID > @ultimoID) rinde mucho mejor.',
    example: '-- Página 2 (20 filas por página)\nSELECT ProductoID, Nombre, Precio\nFROM dbo.Productos\nORDER BY ProductoID\nOFFSET 20 ROWS FETCH NEXT 20 ROWS ONLY;',
    tip: 'En PostgreSQL y MySQL se escribe simplemente LIMIT 20 OFFSET 20.'
  },
  'ROW_NUMBER': {
    category: 'Ventana',
    popular: true,
    recipeTitle: 'Obtener el registro más reciente por cada grupo (Top 1 por cliente)',
    tags: ['ranking', 'ultimo', 'reciente', 'partition by', 'over', 'ventana', 'top 1'],
    principiante: 'Numera las filas 1, 2, 3 dentro de cada grupo (por ejemplo, las compras de cada cliente) para quedarte solo con la #1 más reciente.',
    intermedio: 'Función de ventana que asigna un entero secuencial único por cada partición ordenada.',
    experto: 'Combinada con un CTE (rn = 1) resuelve el clásico problema Top-N-per-group sin subconsultas correlacionadas.',
    example: '-- Receta: última venta de cada cliente\nWITH Ultima AS (\n  SELECT ClienteID, VentaID, FechaVenta, Total,\n    ROW_NUMBER() OVER (\n      PARTITION BY ClienteID\n      ORDER BY FechaVenta DESC\n    ) AS rn\n  FROM dbo.Ventas\n)\nSELECT ClienteID, VentaID, FechaVenta, Total\nFROM Ultima\nWHERE rn = 1;',
    tip: 'Es una de las recetas favoritas de cualquier gestor SQL.'
  },
  RANK: {
    category: 'Ventana',
    recipeTitle: 'Crear un ranking manejando empates (RANK / DENSE_RANK)',
    tags: ['ranking', 'top', 'empates', 'dense_rank', 'over'],
    principiante: 'Asigna posiciones (1°, 2°, 3°) permitiendo empates cuando dos filas tienen el mismo valor.',
    intermedio: 'RANK() salta posiciones tras empate (1,1,3); DENSE_RANK() no salta (1,1,2).',
    experto: 'Evalúa sobre la cláusula OVER (PARTITION BY ... ORDER BY ...) sin colapsar filas como GROUP BY.',
    example: 'SELECT TOP 20\n  Nombre, Precio,\n  DENSE_RANK() OVER (ORDER BY Precio DESC) AS Posicion\nFROM dbo.Productos;',
    tip: 'Usa DENSE_RANK() cuando quieras posiciones consecutivas sin saltos.'
  },
  DATEDIFF: {
    category: 'Fechas y Texto',
    popular: true,
    recipeTitle: 'Filtrar últimos 30 días o calcular días entre fechas',
    tags: ['fechas', 'dias', 'hoy', 'getdate', 'dateadd', 'mes'],
    principiante: 'Calcula cuántos días, meses o años pasaron entre dos fechas (y DATEADD suma o resta días a hoy).',
    intermedio: 'DATEADD(DAY, -30, GETDATE()) calcula hace 30 días; DATEDIFF(DAY, inicio, fin) mide diferencia.',
    experto: 'Para aprovechar índices en columnas de fecha, aplica DATEADD sobre GETDATE() en lugar de DATEDIFF sobre la columna.',
    example: '-- Receta: ventas de los últimos 30 días (T-SQL)\nSELECT TOP 100 VentaID, FechaVenta, Total\nFROM dbo.Ventas\nWHERE FechaVenta >= DATEADD(DAY, -30, GETDATE())\nORDER BY FechaVenta DESC;',
    tip: 'En PostgreSQL usa NOW() - INTERVAL \'30 days\'; en MySQL usa NOW() - INTERVAL 30 DAY.'
  },
  CAST: {
    category: 'Fechas y Texto',
    recipeTitle: 'Convertir tipos de datos (texto, fecha, decimal)',
    tags: ['convert', 'tipo', 'fecha', 'numero', 'decimal', 'formato'],
    principiante: 'Cambia un dato de un tipo a otro (por ejemplo, quitar la hora de una fecha convirtiéndola a DATE).',
    intermedio: 'CAST(expr AS tipo) es estándar ANSI; TRY_CAST devuelve NULL en lugar de error si la conversión falla.',
    experto: 'TRY_CAST / TRY_CONVERT evitan fallos en datos sucios; evita envolver columnas filtradas del WHERE.',
    example: 'SELECT TOP 50\n  VentaID,\n  CAST(FechaVenta AS DATE) AS SoloFecha,\n  TRY_CAST(Total AS DECIMAL(12, 2)) AS TotalSeguro\nFROM dbo.Ventas;',
    tip: 'Prefiere TRY_CAST cuando conviertas texto a número o fecha.'
  },
  CASE: {
    category: 'Lógica y CTEs',
    popular: true,
    recipeTitle: 'Clasificar filas con etiquetas condicionales (SI / SINO)',
    tags: ['if', 'condicional', 'etiqueta', 'semaforo', 'when'],
    principiante: 'Crea una columna calculada con reglas: "SI pasa esto, pon A; SI NO, pon B".',
    intermedio: 'Expresión condicional evaluada en orden: CASE WHEN ... THEN ... ELSE ... END.',
    experto: 'Muy útil dentro de SUM(CASE WHEN ... THEN 1 ELSE 0 END) para conteos condicionales (pivote rápido).',
    example: "SELECT\n  Nombre,\n  Stock,\n  CASE\n    WHEN Stock = 0 THEN 'Agotado'\n    WHEN Stock < 10 THEN 'Stock bajo'\n    ELSE 'Disponible'\n  END AS EstadoStock\nFROM dbo.Inventario;",
    tip: 'Recuerda siempre cerrar con END AS NombreColumna.'
  },
  WITH: {
    category: 'Lógica y CTEs',
    popular: true,
    recipeTitle: 'Dividir una consulta compleja en pasos claros (CTE)',
    tags: ['cte', 'temporal', 'subconsulta', 'pasos', 'legible'],
    principiante: 'Crea una tabla temporal en memoria al inicio de tu consulta para resolver problemas en 2 pasos ordenados.',
    intermedio: 'Common Table Expression (CTE): subconsulta con nombre reutilizable dentro de un solo SELECT.',
    experto: 'En SQL Server un CTE no se materializa automáticamente; mejora claridad sin requerir permisos de tablas temporales.',
    example: 'WITH ResumenCliente AS (\n  SELECT ClienteID, SUM(Total) AS Monto\n  FROM dbo.Ventas\n  GROUP BY ClienteID\n)\nSELECT TOP 10 c.Nombre, r.Monto\nFROM ResumenCliente r\nINNER JOIN dbo.Clientes c ON c.ClienteID = r.ClienteID\nORDER BY r.Monto DESC;',
    tip: 'Ideal para evitar subconsultas anidadas difíciles de leer.'
  },
  UNION: {
    category: 'Lógica y CTEs',
    recipeTitle: 'Unir verticalmente resultados de dos consultas',
    tags: ['combinar', 'juntar', 'union all', 'apilar'],
    principiante: 'Apila el resultado de dos consultas con las mismas columnas una debajo de la otra.',
    intermedio: 'UNION elimina duplicados; UNION ALL conserva todas las filas y es mucho más rápido.',
    experto: 'Prefiere siempre UNION ALL salvo que necesites deduplicación explícita (evita Sort/Hash extra).',
    example: "SELECT Nombre, Email, 'Cliente' AS Tipo FROM dbo.Clientes\nUNION ALL\nSELECT NombreProveedor, Email, 'Proveedor' AS Tipo FROM dbo.Proveedores;",
    tip: 'Ambas consultas deben tener el mismo número de columnas y tipos compatibles.'
  }
};

export const SORTED_GLOSSARY_KEYS = Object.keys(SQL_GLOSSARY).sort((a, b) => b.length - a.length);

export function getGlossaryExplanation(keyword: string, _level: SkillLevel): GlossaryEntry | undefined {
  return SQL_GLOSSARY[keyword.toUpperCase()];
}
