import type { CuentaArmada, Fila } from './armar'
import { cobranzaDe } from './escribir'
import { aCentavos, aFechaAr, diaAnterior, formatoARS, normalizar } from './texto'

/** Logica de la planilla en pantalla: que se ve, que se selecciona y que se cambia. */

export type ClaveColumna = 'fecha' | 'concepto' | 'cpbte' | 'debito' | 'credito' | 'saldo' | 'categoria' | 'banco'

/** Mismos titulos y mismo orden que en el Recaudación. Agrupación no va: ya se ve en Débito y Crédito. */
export const COLUMNAS: {
  clave: ClaveColumna
  titulo: string
  ancho?: number
  importe?: true
  /** Dato secundario: va en gris. */
  tenue?: true
}[] = [
  { clave: 'fecha', titulo: 'Fecha', ancho: 92, tenue: true },
  { clave: 'concepto', titulo: 'Concepto' },
  { clave: 'cpbte', titulo: 'Nro.Cpbte.', ancho: 104, tenue: true },
  { clave: 'debito', titulo: 'Débito', ancho: 132, importe: true },
  { clave: 'credito', titulo: 'Crédito', ancho: 132, importe: true },
  { clave: 'saldo', titulo: 'Saldo', ancho: 142, importe: true, tenue: true },
  { clave: 'categoria', titulo: 'Concepto2', ancho: 206 },
  { clave: 'banco', titulo: 'Banco', ancho: 112, tenue: true },
]
/** La unica columna que se edita: el resto es lo que informo el banco. */
export const EDITABLE = COLUMNAS.findIndex((c) => c.clave === 'categoria')
export const ULTIMA = COLUMNAS.length - 1

/**
 * Una fila de la planilla, con el renglon que le toca en el Excel (null si alla no va).
 * `inicial` marca la del saldo inicial, que no es un movimiento: no se edita.
 */
export type Renglon = { fila: Fila; banco: string; n: number | null; inicial?: 'guardado' | 'calculado' }

export const SALDO_INICIAL = 'Saldo inicial'

function filaInicial(c: CuentaArmada, mes: string): Fila {
  const dia = diaAnterior(`${mes}-01`)
  return {
    id: `inicial|${c.cuenta.hoja}`,
    hoja: c.cuenta.hoja,
    dia,
    momento: dia,
    concepto: SALDO_INICIAL,
    referencia: '',
    cpbte: '',
    codigo: '',
    monto: 0,
    saldo: c.saldoInicial!,
    celdas: [],
    categoria: SALDO_INICIAL,
    estado: 'previa',
    motivo: c.sinInicial ? 'Falta: calculado con el primer movimiento' : '',
    anterior: null,
    nuevo: false,
  }
}

/** Numera como el Excel: titulos en el 1 y, si la cuenta lo lleva, el saldo inicial antes de los movimientos. */
export function renglonesDe(cuentas: CuentaArmada[], mes: string): Renglon[] {
  let n = 2
  const sola = cuentas.length === 1
  return cuentas.flatMap((c) => {
    const { formato, banco } = c.cuenta
    const r: Renglon[] = []
    // Calfpay no lo lleva, y Nacion solo en el Consolidado: se ve igual, sin numero, para que el balance cierre.
    const enExcel = formato !== 'calfpay' && !(formato === 'nacion' && sola) && c.filas.length > 0
    if (c.saldoInicial !== null)
      r.push({ fila: filaInicial(c, mes), banco, n: enExcel ? n++ : null, inicial: c.sinInicial ? 'calculado' : 'guardado' })
    for (const fila of c.filas) r.push({ fila, banco, n: n++ })
    return r
  })
}

/** Importes en centavos; null si la celda va vacia. */
export function valor({ fila: f, banco }: Renglon, c: ClaveColumna): string | number | null {
  switch (c) {
    case 'fecha':
      return f.dia
    case 'concepto':
      return [f.concepto, f.referencia].filter(Boolean).join(' ')
    case 'cpbte':
      return f.cpbte
    case 'debito':
      return f.monto < 0 ? -f.monto : null
    case 'credito':
      return f.monto > 0 ? f.monto : null
    case 'saldo':
      return f.saldo
    case 'categoria':
      return f.categoria ?? ''
    case 'banco':
      return banco
  }
}

export function texto(r: Renglon, c: ClaveColumna): string {
  const v = valor(r, c)
  if (v === null) return ''
  if (typeof v === 'number') return formatoARS(v)
  return c === 'fecha' ? aFechaAr(v) : v
}

/**
 * Conceptos que van siempre para el mismo lado. Quedan afuera los que pueden ir para los dos:
 * pases, cheques rechazados, y los que el banco a veces devuelve (Iva, Ley 25413, comisiones, sueldos).
 */
const SIGNO: Record<string, 1 | -1> = {
  cobranza: 1,
  rendimiento: 1,
  'ingresos vs': 1,
  pagos: -1,
  'debitos vs': -1,
  afip: -1,
  rct: -1,
}

/** Una Cobranza en debito o un Pago en credito: el concepto esta mal puesto. */
export const signoAlReves = (f: Fila) => {
  const s = SIGNO[normalizar(f.categoria)]
  return s !== undefined && f.monto * s < 0
}

export type Vista = 'todos' | 'revisar' | 'signo' | 'nuevos' | 'corregidos'

export const enVista: Record<Vista, (f: Fila) => boolean> = {
  todos: () => true,
  revisar: (f) => f.estado === 'revisar',
  signo: signoAlReves,
  nuevos: (f) => f.nuevo,
  corregidos: (f) => f.estado !== 'revisar' && f.anterior !== null,
}

export type Operador =
  | 'contiene'
  | 'igual'
  | 'distinto'
  | 'mayor'
  | 'mayorIgual'
  | 'menor'
  | 'menorIgual'
  | 'entre'

/** Lo escrito en el filtro de una columna, tal cual. `b` es el segundo limite de "entre". */
export type Condicion = { op: Operador; a: string; b: string }

export type Consulta = {
  vista: Vista
  buscar: string
  orden: { clave: ClaveColumna; sentido: 1 | -1 } | null
  /** Valores destildados de cada columna. */
  ocultos: Partial<Record<ClaveColumna, string[]>>
  condiciones: Partial<Record<ClaveColumna, Condicion>>
}

export const SIN_FILTROS: Consulta = { vista: 'todos', buscar: '', orden: null, ocultos: {}, condiciones: {} }

const esImporte = (c: ClaveColumna) => COLUMNAS.some((x) => x.clave === c && x.importe)

/** Lo escrito, listo para comparar con `valor`. Null si esta vacio o no se entiende. */
export function limiteDe(c: ClaveColumna, escrito: string): string | number | null {
  const t = escrito.trim()
  if (!t) return null
  // "1500.50", con punto decimal, tambien vale; "1.500" son mil quinientos.
  if (esImporte(c)) return aCentavos(/^-?\d+\.\d{1,2}$/.test(t) ? t.replace('.', ',') : t)
  return c === 'fecha' ? t : normalizar(t)
}

/** Null si la condicion esta sin completar: no filtra. */
function prueba(c: ClaveColumna, { op, a, b }: Condicion): ((r: Renglon) => boolean) | null {
  const x = limiteDe(c, a)
  const y = op === 'entre' ? limiteDe(c, b) : null
  if (x === null && y === null) return null
  const cumple = (v: string | number): boolean => {
    switch (op) {
      case 'contiene':
        return String(v).includes(String(x))
      case 'igual':
        return v === x
      case 'distinto':
        return v !== x
      case 'mayor':
        return v > x!
      case 'mayorIgual':
        return v >= x!
      case 'menor':
        return v < x!
      case 'menorIgual':
        return v <= x!
      case 'entre': {
        // Con un solo limite queda abierto del otro lado; al reves, se dan vuelta.
        const [desde, hasta] = x !== null && y !== null && x > y ? [y, x] : [x, y]
        return (desde === null || v >= desde) && (hasta === null || v <= hasta)
      }
    }
  }
  const comoTexto = !esImporte(c) && c !== 'fecha'
  return (r) => {
    const v = valor(r, c)
    // Una celda vacia no es mayor ni menor que nada, pero si distinta.
    if (v === null) return op === 'distinto'
    return cumple(comoTexto ? normalizar(v) : v)
  }
}

export function consultar(rs: Renglon[], c: Consulta): Renglon[] {
  const ocultos = (Object.entries(c.ocultos) as [ClaveColumna, string[]][]).map(([k, vs]) => [k, new Set(vs)] as const)
  const pruebas = (Object.entries(c.condiciones) as [ClaveColumna, Condicion][]).flatMap(([k, x]) => prueba(k, x) ?? [])
  const q = normalizar(c.buscar)
  const r = rs.filter(
    (x) =>
      enVista[c.vista](x.fila) &&
      pruebas.every((cumple) => cumple(x)) &&
      ocultos.every(([k, vs]) => !vs.has(String(valor(x, k) ?? ''))) &&
      (!q ||
        normalizar(
          `${texto(x, 'concepto')} ${x.fila.categoria ?? ''} ${x.fila.cpbte} ${formatoARS(Math.abs(x.fila.monto))}`,
        ).includes(q)),
  )
  if (!c.orden) return r
  const { clave, sentido } = c.orden
  return r
    .map((x) => ({ x, v: valor(x, clave) }))
    .sort((a, b) => {
      // Las celdas vacias van siempre al final, como en Excel.
      if (a.v === null || b.v === null) return Number(a.v === null) - Number(b.v === null)
      if (typeof a.v === 'number' && typeof b.v === 'number') return sentido * (a.v - b.v)
      return sentido * String(a.v).localeCompare(String(b.v), 'es', { numeric: true, sensitivity: 'base' })
    })
    .map(({ x }) => x)
}

/** Valores distintos de una columna, para tildar en el filtro. Las vacias al final, como en Excel. */
export function valoresDe(rs: Renglon[], c: ClaveColumna): { valor: string; texto: string; veces: number }[] {
  const n = new Map<string, number>()
  for (const r of rs) {
    const v = String(valor(r, c) ?? '')
    n.set(v, (n.get(v) ?? 0) + 1)
  }
  const importe = esImporte(c)
  const comparar = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare
  return [...n]
    .sort(([a], [b]) =>
      a === '' || b === '' ? Number(a === '') - Number(b === '') : importe ? Number(a) - Number(b) : comparar(a, b),
    )
    .map(([v, veces]) => ({
      valor: v,
      texto: v === '' ? '(vacías)' : importe ? formatoARS(Number(v)) : c === 'fecha' ? aFechaAr(v) : v,
      veces,
    }))
}

/** `a`/`c` es donde empezo la seleccion; `b`/`d`, la celda activa. */
export type Seleccion = { a: number; c: number; b: number; d: number }
export type Caja = { r0: number; r1: number; c0: number; c1: number }

export const cajaDe = (s: Seleccion): Caja => ({
  r0: Math.min(s.a, s.b),
  r1: Math.max(s.a, s.b),
  c0: Math.min(s.c, s.d),
  c1: Math.max(s.c, s.d),
})

export type Cambio = [id: string, categoria: string]

/** Arrastrar la esquina: repite las categorias elegidas hasta el renglon `hasta`. */
export function rellenar(rs: Renglon[], g: Caja, hasta: number): Cambio[] {
  const alto = g.r1 - g.r0 + 1
  const r: Cambio[] = []
  for (let i = g.r1 + 1; i <= Math.min(hasta, rs.length - 1); i++) {
    const de = rs[g.r0 + ((i - g.r0) % alto)]
    const c = de.fila.categoria
    if (c && !de.inicial && !rs[i].inicial) r.push([rs[i].fila.id, c])
  }
  return r
}

/** Pega una columna copiada de Excel. Lo que no es una categoria conocida se rechaza. */
export function pegar(rs: Renglon[], g: Caja, copiado: string, categorias: string[]): { cambios: Cambio[]; rechazados: number } {
  const lineas = copiado
    .replace(/\r/g, '')
    .replace(/\n$/, '')
    .split('\n')
    .map((l) => l.split('\t')[0])
  const conocidas = new Map(categorias.map((c) => [normalizar(c), c]))
  // Un solo valor llena toda la seleccion; una lista se pega tal cual.
  const alto = lineas.length === 1 ? g.r1 - g.r0 + 1 : lineas.length
  const cambios: Cambio[] = []
  let rechazados = 0
  for (let i = 0; i < alto && g.r0 + i < rs.length; i++) {
    if (rs[g.r0 + i].inicial) continue
    const c = conocidas.get(normalizar(lineas[i % lineas.length]))
    if (c) cambios.push([rs[g.r0 + i].fila.id, c])
    else rechazados++
  }
  return { cambios, rechazados }
}

/** Lo seleccionado, separado por tabuladores: se pega directo en Excel. */
export const copiar = (rs: Renglon[], g: Caja): string =>
  rs
    .slice(g.r0, g.r1 + 1)
    .map((r) =>
      COLUMNAS.slice(g.c0, g.c1 + 1)
        .map((c) => texto(r, c.clave).replace(/[\t\r\n]+/g, ' '))
        .join('\t'),
    )
    .join('\r\n')

/** Lo que muestra la barra de abajo. La suma es null si no hay importes. */
export function totales(rs: Renglon[], g: Caja): { recuento: number; suma: number | null } {
  let recuento = 0
  let suma: number | null = null
  for (const r of rs.slice(g.r0, g.r1 + 1))
    for (const c of COLUMNAS.slice(g.c0, g.c1 + 1)) {
      const v = valor(r, c.clave)
      if (v === null || v === '') continue
      recuento++
      if (typeof v === 'number') suma = (suma ?? 0) + v
    }
  return { recuento, suma }
}

/**
 * Como sumar la columna Importe del Excel: si la fila del saldo inicial esta entre
 * las que se ven, entra en el balance. Debitos en negativo.
 */
export function subtotal(rs: Renglon[]) {
  let movimientos = 0
  let inicial: number | null = null
  let creditos = 0
  let debitos = 0
  for (const r of rs) {
    if (r.inicial) {
      inicial = (inicial ?? 0) + r.fila.saldo
      continue
    }
    movimientos++
    if (r.fila.monto > 0) creditos += r.fila.monto
    else debitos += r.fila.monto
  }
  return { movimientos, inicial, creditos, debitos, balance: (inicial ?? 0) + creditos + debitos }
}

export const esPase = (c: string) => normalizar(c).startsWith('pase')
export const esCobranza = (c: string) => normalizar(c) === 'cobranza'

export type RenglonInforme = { categoria: string; importe: number; movimientos: number; revisar: number }

/** La tabla por Concepto2, como la dinamica de la hoja INFORME. */
export function porCategoria(cuentas: CuentaArmada[]): RenglonInforme[] {
  const r = new Map<string, RenglonInforme>()
  for (const f of cuentas.flatMap((c) => c.filas)) {
    const categoria = f.categoria ?? ''
    const x = r.get(categoria) ?? { categoria, importe: 0, movimientos: 0, revisar: 0 }
    x.importe += f.monto
    x.movimientos++
    if (f.estado === 'revisar') x.revisar++
    r.set(categoria, x)
  }
  return [...r.values()].sort((a, b) => a.categoria.localeCompare(b.categoria, 'es', { sensitivity: 'base' }))
}

export const cobranzaTotal = (cuentas: CuentaArmada[]) => cuentas.reduce((a, c) => a + cobranzaDe(c), 0)
