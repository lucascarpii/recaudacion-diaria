import type { Concepto } from './conceptos'
import { buscador, DE_FABRICA } from './conceptos'
import { CATEGORIAS, cbuDe, cuitDe, diceMismoTitular, segunReglas, textoDe } from './reglas'
import { normalizar } from './texto'
import type { Formato, Libro, Movimiento } from './tipos'

/**
 * Combina la lista de conceptos (conceptos.ts) y los pases (reglas.ts) con lo que se aprende de los
 * Recaudación anteriores, si los hay: ahi estan las correcciones hechas a mano.
 */

type Conteo = Map<string, number>

export type Prediccion = {
  categoria: string | null
  segura: boolean
  /** Por que se sugiere esto, para mostrarlo al revisar. */
  motivo: string
}

/** Una cuenta de la propia empresa en otro banco, reconocida por su CBU. */
export type CuentaPropia = {
  cbu: string
  /** Pase que le corresponde. */
  categoria: string
  /** Se puede aplicar sola: el historial es parejo o lo confirmo el usuario. */
  segura: boolean
  /** Categorias con las que figura en los libros, de mas a menos usada. */
  opciones: { categoria: string; veces: number }[]
}

export type Aprendido = {
  /** Categorias existentes, ya con una sola forma de escribirlas. */
  categorias: string[]
  canonica: (categoria: string) => string
  /** Categoria fija si el otro lado es una cuenta propia conocida. */
  cuentaPropia: (m: Movimiento) => CuentaPropia | null
  cuentasPropias: CuentaPropia[]
  predecir: (formato: Formato, hoja: string, m: Movimiento) => Prediccion
  /** Categoria abrumadoramente usada para este mismo texto, o null. */
  habitual: (formato: Formato, m: Movimiento) => string | null
  /**
   * Lo que dice el concepto del banco segun la lista de conceptos, solo si no deja dudas:
   * sin pedir revision y sin ser plata propia, que se resuelve por la cuenta de enfrente.
   */
  segunConcepto: (formato: Formato, m: Movimiento) => { categoria: string; tuya: boolean } | null
}

const sinNumeros = (s: string) => normalizar(s).replace(/\d+/g, '#')
const codigoDe = (formato: Formato, m: Movimiento) =>
  formato === 'credicoop' ? normalizar(m.codigo) : sinNumeros(m.codigo)
const esPase = (cat: string) => normalizar(cat).startsWith('pase')

const sumar = (mapa: Map<string, Conteo>, clave: string, cat: string) => {
  let c = mapa.get(clave)
  if (!c) mapa.set(clave, (c = new Map()))
  c.set(cat, (c.get(cat) ?? 0) + 1)
}

function ganador(c: Conteo | undefined): { cat: string; n: number; total: number } | null {
  if (!c) return null
  let cat = ''
  let n = 0
  let total = 0
  for (const [k, v] of c) {
    total += v
    if (v > n) [cat, n] = [k, v]
  }
  return { cat, n, total }
}

/**
 * `nuevos` son los movimientos de los extractos: sirven para saber el CUIT propio
 * cuando no hay libros. `fijas` son los pases confirmados a mano: CBU -> categoria.
 */
export function aprender(
  libros: Libro[],
  nuevos: Movimiento[] = [],
  fijas: Record<string, string> = {},
  conceptos: Concepto[] = DE_FABRICA,
): Aprendido {
  const enLista = buscador(conceptos)
  const todos = libros.flatMap((l) =>
    l.cuentas.flatMap((c) => c.movimientos.map((m) => ({ m, formato: c.formato, hoja: c.hoja }))),
  )

  // "Cobranza", "cobranza" y "COBRANZA " son la misma: gana la forma mas usada.
  const formas = new Map<string, Conteo>()
  for (const { m } of todos) sumar(formas, normalizar(m.categoria), m.categoria.trim())
  const nombre = new Map<string, string>()
  for (const [k, c] of formas) {
    const g = ganador(c)!.cat
    nombre.set(k, g[0].toUpperCase() + g.slice(1))
  }
  for (const c of [...CATEGORIAS, ...conceptos.map((x) => x.categoria)]) if (!nombre.has(normalizar(c))) nombre.set(normalizar(c), c)
  const canonica = (cat: string) => nombre.get(normalizar(cat)) ?? cat.trim()

  // El CUIT propio es el que aparece en los pases entre cuentas.
  const cuits: Map<string, Conteo> = new Map()
  for (const { m } of todos) {
    const cuit = cuitDe(m)
    if (cuit && esPase(m.categoria)) sumar(cuits, 'propio', cuit)
  }
  for (const m of nuevos) {
    const cuit = cuitDe(m)
    if (cuit && diceMismoTitular(m)) sumar(cuits, 'propio', cuit)
  }
  const propio = ganador(cuits.get('propio'))?.cat ?? null
  const esPropio = (m: Movimiento) => propio !== null && textoDe(m).includes(propio)
  // Si el texto trae un CUIT manda el CUIT; si no, lo que diga el banco.
  const regla = (formato: Formato, m: Movimiento) =>
    segunReglas(
      formato,
      m,
      esPropio(m) || (diceMismoTitular(m) && (propio === null || cuitDe(m) === null)),
      enLista(formato, m),
    )

  // Una transferencia con una cuenta propia es siempre un pase con esa cuenta.
  // Solo votan las categorias "pase": un "Pagos" suelto es un error de carga.
  const porCbu = new Map<string, Conteo>()
  for (const { m } of todos) {
    const cbu = cbuDe(m)
    if (cbu && esPropio(m) && esPase(m.categoria)) sumar(porCbu, cbu, canonica(m.categoria))
  }
  const opciones = new Map<string, Conteo>()
  // El banco al que pertenece el CBU manda sobre lo que se haya cargado antes.
  const porBanco = new Map<string, string>()
  for (const { m, formato } of todos) {
    const cbu = cbuDe(m)
    if (!cbu || !porCbu.has(cbu)) continue
    sumar(opciones, cbu, canonica(m.categoria))
    const r = regla(formato, m)
    if (r?.segura && r.categoria && esPase(r.categoria)) porBanco.set(cbu, canonica(r.categoria))
  }
  const propias = new Map<string, CuentaPropia>()
  for (const [cbu, c] of porCbu) {
    const g = ganador(c)!
    const fija = fijas[cbu] ?? porBanco.get(cbu)
    propias.set(cbu, {
      cbu,
      categoria: fija ? canonica(fija) : g.cat,
      segura: Boolean(fija) || g.n / g.total >= 0.9,
      opciones: [...opciones.get(cbu)!]
        .map(([categoria, veces]) => ({ categoria, veces }))
        .sort((x, y) => y.veces - x.veces),
    })
  }
  const cuentaPropia = (m: Movimiento) => {
    const cbu = cbuDe(m)
    return cbu && esPropio(m) ? (propias.get(cbu) ?? null) : null
  }

  const signo = (m: Movimiento) => (m.monto > 0 ? '+' : '-')
  // Las billeteras comparten lo aprendido; cada cuenta bancaria va por separado.
  const grupo = (f: Formato, hoja: string) => (f === 'calfpay' ? f : hoja)
  const claves = (f: Formato, hoja: string, m: Movimiento) => {
    const b = `${grupo(f, hoja)}|${codigoDe(f, m)}|${signo(m)}`
    const cuit = cuitDe(m)
    const cbu = cbuDe(m)
    const propia = esPropio(m)
    return {
      contraparte: propia ? (cbu ? `P|${b}|${cbu}` : null) : cuit ? `C|${b}|${cuit}` : null,
      texto: `T|${b}|${sinNumeros(textoDe(m))}`,
      codigo: `K|${b}`,
      formato: `F|${f}|${codigoDe(f, m)}|${signo(m)}`,
      comun: `H|${f}|${signo(m)}|${sinNumeros(textoDe(m))}`,
    }
  }
  const conteos = new Map<string, Conteo>()
  const maximo = new Map<string, number>()
  for (const { m, formato, hoja } of todos) {
    const cat = cuentaPropia(m)?.categoria ?? canonica(m.categoria)
    const k = claves(formato, hoja, m)
    for (const clave of Object.values(k)) if (clave) sumar(conteos, clave, cat)
    maximo.set(k.codigo, Math.max(maximo.get(k.codigo) ?? 0, Math.abs(m.monto)))
  }

  const predecir = (formato: Formato, hoja: string, m: Movimiento): Prediccion => {
    const p = segunHistorial(formato, hoja, m)
    const r = regla(formato, m)
    // Lo que cambio quien usa la app vale mas que el historial, salvo en las cuentas propias.
    const manda = r?.tuya && !cuentaPropia(m)
    if (!r || (p.segura && !manda)) return p
    const conocida = { ...r, categoria: r.categoria && canonica(r.categoria) }
    if (r.segura || manda || p.categoria === null) return conocida
    // Ninguno esta seguro: vale mas lo que se cargo antes, y se pregunta.
    return p
  }

  const segunHistorial = (formato: Formato, hoja: string, m: Movimiento): Prediccion => {
    const fija = cuentaPropia(m)
    if (fija)
      return {
        categoria: fija.categoria,
        segura: fija.segura,
        motivo: fija.segura ? 'Transferencia con una cuenta propia' : 'Cuenta propia que figura con distintas categorías',
      }

    const k = claves(formato, hoja, m)
    const niveles: [string | null, string][] = [
      [k.contraparte, 'misma persona o cuenta'],
      [k.texto, 'mismo texto'],
      [k.codigo, 'mismo tipo de movimiento'],
      [k.formato, 'mismo tipo de movimiento en otra cuenta'],
    ]
    const deCodigo = ganador(conteos.get(k.codigo))
    for (const [clave, que] of niveles) {
      const g = clave ? ganador(conteos.get(clave)) : null
      if (!g) continue
      // Plata propia que entra solo es cobranza si desde ese CBU siempre lo fue
      // (los DEBIN de cobranza). Si no, mejor preguntar que inflar el total.
      const propiaCobrada = esPropio(m) && normalizar(g.cat) === 'cobranza'
      const siempreCobrada = clave === k.contraparte && g.n === g.total && g.total >= 3
      if (propiaCobrada && !siempreCobrada)
        return { categoria: null, segura: false, motivo: 'Transferencia de una cuenta propia: elegí qué pase es' }
      const motivo =
        g.n === g.total
          ? `${g.n} ${g.n === 1 ? 'vez' : 'veces'} antes, ${que}`
          : `${g.n} de ${g.total} veces antes, ${que}`
      const unanime = clave !== k.formato && g.n === g.total && g.total >= 3
      const porCodigo =
        deCodigo !== null && deCodigo.total >= 10 && deCodigo.n / deCodigo.total >= 0.99 && deCodigo.cat === g.cat
      if (esPropio(m) && !propiaCobrada && !(clave === k.contraparte && unanime))
        return { categoria: g.cat, segura: false, motivo: `Cuenta propia: confirmá qué pase es (${motivo})` }
      const porTexto = clave === k.texto && g.total >= 20 && g.n / g.total >= 0.95
      if ((unanime || porCodigo || porTexto) && Math.abs(m.monto) > 3 * (maximo.get(k.codigo) ?? 0) && Math.abs(m.monto) > 1e9)
        return { categoria: g.cat, segura: false, motivo: 'Importe mucho mayor a lo habitual' }
      return { categoria: g.cat, segura: unanime || porCodigo || porTexto, motivo }
    }
    return { categoria: null, segura: false, motivo: 'Nunca apareció antes' }
  }

  const habitual = (formato: Formato, m: Movimiento) => {
    if (enLista(formato, m)?.tuyo) return null
    const g = ganador(conteos.get(claves(formato, '', m).comun))
    return g && g.total >= 20 && g.n / g.total >= 0.95 ? g.cat : null
  }

  const segunConcepto = (formato: Formato, m: Movimiento) => {
    if (esPropio(m)) return null
    const r = regla(formato, m)
    return r?.segura && r.categoria ? { categoria: canonica(r.categoria), tuya: Boolean(r.tuya) } : null
  }

  return {
    categorias: [...new Set([...nombre].filter(([k]) => !k.startsWith('saldo inicial')).map(([, v]) => v))].sort(
      (a, b) => a.localeCompare(b, 'es'),
    ),
    canonica,
    cuentaPropia,
    cuentasPropias: [...propias.values()],
    predecir,
    habitual,
    segunConcepto,
  }
}
