import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

import type { CuentaArmada, Fila, Informe } from './armar'
import { aFechaAr, diaAnterior, momentoASerial, normalizar, serialAMomento } from './texto'
import type { Valor } from './tipos'
import { ArchivoInvalido } from './tipos'

/**
 * Escribe el informe adentro del libro que ya se usa, tocando el XML a mano.
 *
 * No se regenera el libro con una libreria porque todas pierden algo: la tabla
 * dinamica, los segmentadores o los formatos. Aca solo se reemplazan los
 * renglones, los totales y los datos de las tablas dinamicas; el resto queda
 * byte por byte como estaba.
 */

const COBRANZA = 'Cobranza'
const INGRESO = '1- Ingreso'
const EGRESO = '2- Egreso'
const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
const desesc = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

type Estilos = { fila: string; celdas: Record<string, string> }
type Celda = { v: Valor; f?: string }

function celda(ref: string, c: Celda, estilo: string | undefined): string {
  const s = estilo ? ` s="${estilo}"` : ''
  const f = c.f ? `<f>${esc(c.f)}</f>` : ''
  if (c.v === null && !f) return s ? `<c r="${ref}"${s}/>` : ''
  if (typeof c.v === 'number' || c.v === null) return `<c r="${ref}"${s}>${f}<v>${c.v ?? 0}</v></c>`
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`
}

function fila(n: number, valores: Valor[], e: Estilos, oculta = false): string {
  const cs = valores.map((v, i) => celda(`${LETRAS[i]}${n}`, { v }, e.celdas[LETRAS[i]])).join('')
  return `<row r="${n}"${e.fila}${oculta ? ' hidden="1"' : ''}>${cs}</row>`
}

const atributo = (tag: string, nombre: string) => new RegExp(`\\s${nombre}="([^"]*)"`).exec(tag)?.[1]

type FilaXml = { n: number; xml: string; tag: string }

function filasXml(xml: string): FilaXml[] {
  const datos = /<sheetData>([\s\S]*?)<\/sheetData>/.exec(xml)?.[1] ?? ''
  return [...datos.matchAll(/(<row\b[^>]*?)(\/>|>[\s\S]*?<\/row>)/g)].map((m) => ({
    n: Number(atributo(m[1], 'r')),
    xml: m[0],
    tag: m[1],
  }))
}

/** Toma el aspecto de un renglon existente para repetirlo en los nuevos. */
function estilosDe(f: FilaXml | undefined): Estilos {
  if (!f) return { fila: '', celdas: {} }
  const celdas: Record<string, string> = {}
  for (const m of f.xml.matchAll(/<c\b[^>]*>/g)) {
    const s = atributo(m[0], 's')
    const ref = atributo(m[0], 'r')
    if (s && ref) celdas[ref.replace(/\d+/, '')] = s
  }
  let attrs = ''
  for (const a of ['s', 'customFormat', 'ht', 'customHeight']) {
    const v = atributo(f.tag, a)
    if (v) attrs += ` ${a}="${v}"`
  }
  return { fila: attrs, celdas }
}

const reemplazarDatos = (xml: string, filas: string, rango: string) =>
  xml
    .replace(/<sheetData>[\s\S]*?<\/sheetData>|<sheetData\/>/, () => `<sheetData>${filas}</sheetData>`)
    .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="${rango}"/>`)

type Renglon = { valores: Valor[]; cobranza: boolean; inicial: boolean; banco: string }

const ORDEN_DIA = (informe: Informe) => `${informe.mes}-01`

/** Las 13 columnas de una cuenta, tal como van en su hoja y en el Consolidado. */
function renglones(c: CuentaArmada, informe: Informe): Renglon[] {
  const { formato, banco } = c.cuenta
  const r: Renglon[] = []
  let acum = 0
  if (formato !== 'calfpay' && c.saldoInicial !== null && c.filas.length) {
    acum = c.saldoInicial
    const dia = diaAnterior(ORDEN_DIA(informe))
    const fecha: Valor = formato === 'bpn' ? momentoASerial(dia) : aFechaAr(dia)
    const s = acum / 100
    const datos: Valor[] =
      formato === 'bpn'
        ? [fecha, null, null, 'Saldo inicial', null, s, null]
        : formato === 'nacion'
          ? [fecha, null, 'Saldo inicial', null, s, null, null]
          : [fecha, 'Saldo Inicial', null, null, null, s, null]
    r.push({
      valores: [...datos, 'Saldo inicial', '0- Saldo inicial', s, fecha, banco, s],
      cobranza: false,
      inicial: true,
      banco,
    })
  }
  for (const f of c.filas) {
    acum += f.monto
    r.push({
      valores: [
        ...f.celdas,
        f.categoria,
        f.monto > 0 ? INGRESO : EGRESO,
        f.monto / 100,
        f.celdas[0],
        banco,
        acum / 100,
      ],
      cobranza: normalizar(f.categoria) === normalizar(COBRANZA),
      inicial: false,
      banco,
    })
  }
  return r
}

const suma = (fs: Fila[]) => fs.reduce((a, f) => a + f.monto, 0)
export const cobranzaDe = (c: CuentaArmada) =>
  suma(c.filas.filter((f) => normalizar(f.categoria) === normalizar(COBRANZA)))

/* ------------------------------------------------------------------ */
/* Tablas dinamicas                                                    */
/* ------------------------------------------------------------------ */

/** Describe una columna de la cache, con la combinacion exacta que exige Excel. */
function descripcionCampo(vs: Valor[], fechas: boolean): string {
  const blanco = vs.some((v) => v === null)
  const nums = vs.filter((v): v is number => typeof v === 'number')
  const texto = vs.some((v) => typeof v === 'string')
  const b = blanco ? ' containsBlank="1"' : ''
  if (!nums.length) return `<sharedItems${b}/>`
  const min = nums.reduce((a, v) => Math.min(a, v), Infinity)
  const max = nums.reduce((a, v) => Math.max(a, v), -Infinity)
  if (fechas) {
    const d = (s: number) => serialAMomento(s).slice(0, 10)
    const rango = ` minDate="${d(min)}T00:00:00" maxDate="${d(max + 1)}T00:00:00"`
    return texto
      ? `<sharedItems containsDate="1"${b} containsMixedTypes="1"${rango}/>`
      : `<sharedItems containsSemiMixedTypes="0" containsNonDate="0" containsDate="1" containsString="0"${rango}/>`
  }
  const ent = nums.every(Number.isInteger) ? ' containsInteger="1"' : ''
  const rango = ` minValue="${min}" maxValue="${max}"`
  if (texto) return `<sharedItems${b} containsMixedTypes="1" containsNumber="1"${ent}${rango}/>`
  return blanco
    ? `<sharedItems containsString="0"${b} containsNumber="1"${ent}${rango}/>`
    : `<sharedItems containsSemiMixedTypes="0" containsString="0" containsNumber="1"${ent}${rango}/>`
}

function registro(v: Valor, fecha: boolean, indice?: Map<string, number>): string {
  if (indice) return `<x v="${indice.get(String(v))}"/>`
  if (v === null) return '<m/>'
  if (typeof v === 'number') return fecha ? `<d v="${serialAMomento(v).replace(' ', 'T')}"/>` : `<n v="${v}"/>`
  return `<s v="${esc(v)}"/>`
}

type Cache = { definicion: string; registros: string; indices: Map<number, string[]> }

/** Rehace la cache de una tabla dinamica. `listas` son los campos que van en ejes o filtros. */
function rehacerCache(def: string, filas: Valor[][], listas: number[], fechas: number[], rango: string, siempre = new Map<number, string[]>()): Cache {
  const indices = new Map<number, string[]>()
  const mapas = new Map<number, Map<string, number>>()
  for (const c of listas) {
    const vals = [...new Set([...filas.map((f) => String(f[c] ?? '')), ...(siempre.get(c) ?? [])])]
    indices.set(c, vals)
    mapas.set(c, new Map(vals.map((v, i) => [v, i])))
  }
  let n = -1
  const definicion = def
    .replace(/(<worksheetSource\b[^>]*\sref=")[^"]*/, `$1${rango}`)
    .replace(/recordCount="\d+"/, `recordCount="${filas.length}"`)
    .replace(/<sharedItems\b[^>]*?(?:\/>|>[\s\S]*?<\/sharedItems>)/g, () => {
      n++
      const lista = indices.get(n)
      if (lista)
        return `<sharedItems count="${lista.length}">${lista.map((v) => `<s v="${esc(v)}"/>`).join('')}</sharedItems>`
      return descripcionCampo(filas.map((f) => f[n] ?? null), fechas.includes(n))
    })
  const campos = n + 1
  const cuerpo = filas
    .map((f) => {
      let r = '<r>'
      for (let c = 0; c < campos; c++) r += registro(f[c] ?? (mapas.has(c) ? '' : null), fechas.includes(c), mapas.get(c))
      return `${r}</r>`
    })
    .join('')
  return { definicion, registros: cuerpo, indices }
}

/** Orden en que se muestran los elementos: alfabetico, como los deja Excel. */
const ordenados = (vals: string[]) =>
  vals.map((v, i) => ({ v, i })).sort((a, b) => a.v.localeCompare(b.v, 'es', { sensitivity: 'base' }))

/** Reescribe los elementos de un campo de la tabla dinamica. */
function ponerItems(xml: string, campo: number, items: string): string {
  let n = -1
  return xml.replace(/<pivotFields\b[\s\S]*?<\/pivotFields>/, (todo) =>
    todo.replace(/<pivotField\b[^>]*?(?:\/>|>[\s\S]*?<\/pivotField>)/g, (f) => {
      n++
      return n === campo ? f.replace(/<items\b[\s\S]*?<\/items>/, items) : f
    }),
  )
}

const itemsXml = (items: string[]) => `<items count="${items.length + 1}">${items.join('')}<item t="default"/></items>`

/* ------------------------------------------------------------------ */

export function escribirLibro(original: Uint8Array, informe: Informe): Uint8Array {
  const zip = unzipSync(original)
  const leer = (p: string) => {
    if (!zip[p]) throw new ArchivoInvalido(`Al libro le falta una parte interna (${p}).`)
    return strFromU8(zip[p])
  }
  const guardar = (p: string, s: string) => {
    zip[p] = strToU8(s)
  }
  const relaciones = (p: string) => {
    const r = p.replace(/([^/]+)$/, '_rels/$1.rels')
    const base = p.split('/').slice(0, -1)
    const out = new Map<string, { tipo: string; destino: string }>()
    if (!zip[r]) return out
    for (const m of leer(r).matchAll(/<Relationship\b[^>]*>/g)) {
      const t = atributo(m[0], 'Target') ?? ''
      const partes = t.startsWith('/') ? [] : [...base]
      for (const x of t.replace(/^\//, '').split('/')) {
        if (x === '..') partes.pop()
        else partes.push(x)
      }
      out.set(atributo(m[0], 'Id') ?? '', { tipo: atributo(m[0], 'Type') ?? '', destino: partes.join('/') })
    }
    return out
  }

  let libro = leer('xl/workbook.xml')
  const rels = relaciones('xl/workbook.xml')
  const hojas = [...libro.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    nombre: desesc(atributo(m[0], 'name') ?? ''),
    parte: rels.get(atributo(m[0], 'r:id') ?? '')?.destino ?? '',
  }))
  const parteDe = (nombre: string) => {
    const h = hojas.find((x) => x.nombre === nombre)
    if (!h) throw new ArchivoInvalido(`Al libro le falta la hoja ${nombre}.`)
    return h.parte
  }

  // Modelos de formato del Consolidado: uno por banco.
  const pConsolidado = parteDe('Consolidado')
  const xmlConsolidado = leer(pConsolidado)
  const filasConsolidado = filasXml(xmlConsolidado)
  const compartidas = zip['xl/sharedStrings.xml']
    ? [...leer('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) =>
        desesc([...(m[1] ?? '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')),
      )
    : []
  const textoCelda = (f: FilaXml, col: string) => {
    const c = new RegExp(`<c r="${col}${f.n}"[^>]*?(?:/>|>([\\s\\S]*?)</c>)`).exec(f.xml)
    if (!c?.[1]) return ''
    const t = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(c[1])
    if (t) return desesc(t[1])
    const v = /<v>([^<]*)<\/v>/.exec(c[1])?.[1] ?? ''
    return /\st="s"/.test(c[0].slice(0, c[0].indexOf('>'))) ? (compartidas[Number(v)] ?? '') : v
  }
  const modelos = new Map<string, Estilos>()
  for (const f of filasConsolidado.slice(1)) {
    const k = `${textoCelda(f, 'L')}|${textoCelda(f, 'I').startsWith('0-')}`
    if (!modelos.has(k)) modelos.set(k, estilosDe(f))
  }

  // Hojas de cada cuenta.
  const totalEn = new Map<string, number>()
  const ultimaFila = new Map<string, number>()
  const consolidado: Renglon[] = []
  for (const c of informe.cuentas) {
    const rs = renglones(c, informe)
    consolidado.push(...rs)
    if (c.cuenta.formato === 'nacion') continue

    const p = parteDe(c.cuenta.hoja)
    const xml = leer(p)
    const viejas = filasXml(xml)
    const comunVieja = viejas.find((f) => f.n > 1 && /^[12]-/.test(textoCelda(f, 'I')))
    const vacia = !c.filas.length && !comunVieja
    if (vacia) {
      const t = viejas.find((f) => f.xml.includes('SUBTOTAL('))
      if (t) totalEn.set(c.cuenta.hoja, t.n)
      continue
    }
    const inicialVieja = viejas.find((f) => f.n > 1 && textoCelda(f, 'I').startsWith('0-'))
    const eComun = estilosDe(comunVieja ?? inicialVieja)
    const eInicial = inicialVieja ? estilosDe(inicialVieja) : eComun
    const eTotal = estilosDe(viejas.find((f) => f.xml.includes('SUBTOTAL(')))

    let n = 1
    let cuerpo = viejas[0].xml
    for (const r of rs) cuerpo += fila(++n, r.valores, r.inicial ? eInicial : eComun, !r.cobranza)
    const ultima = n
    const total = ultima + 2
    cuerpo +=
      `<row r="${total}">` +
      celda(`J${total}`, { v: cobranzaDe(c) / 100, f: `SUBTOTAL(9,J2:J${total - 1})` }, eTotal.celdas.J ?? eComun.celdas.J) +
      '</row>'
    const ancho = atributo(/<autoFilter\b[^>]*>/.exec(xml)?.[0] ?? '', 'ref')?.split(':')[1]?.replace(/\d+/, '') ?? 'M'
    const filtro =
      `<autoFilter ref="A1:${ancho}${ultima}"><filterColumn colId="7"><filters><filter val="${COBRANZA}"/>` +
      '</filters></filterColumn></autoFilter>'
    let nuevo = reemplazarDatos(xml, cuerpo, `A1:${ancho}${total}`)
    nuevo = /<autoFilter\b/.test(nuevo)
      ? nuevo.replace(/<autoFilter\b[^>]*?(?:\/>|>[\s\S]*?<\/autoFilter>)/, filtro)
      : nuevo.replace('</sheetData>', `</sheetData>${filtro}`)
    guardar(p, nuevo)
    totalEn.set(c.cuenta.hoja, total)
    ultimaFila.set(c.cuenta.hoja, ultima)
  }

  // Consolidado.
  {
    let n = 1
    let cuerpo = filasConsolidado[0].xml
    const respaldo = estilosDe(filasConsolidado[2] ?? filasConsolidado[1])
    for (const r of consolidado)
      cuerpo += fila(++n, r.valores, modelos.get(`${r.banco}|${r.inicial}`) ?? modelos.get(`${r.banco}|false`) ?? respaldo)
    guardar(pConsolidado, reemplazarDatos(xmlConsolidado, cuerpo, `A1:N${n}`))
  }

  // Tablas dinamicas: se ubican por la hoja de la que leen.
  const tiposFecha = (filas: Valor[][], cols: number[]) => cols.filter((c) => filas.some((f) => typeof f[c] === 'number'))
  const dinamicas = hojas.flatMap((h) =>
    [...relaciones(h.parte).values()]
      .filter((r) => r.tipo.endsWith('/pivotTable'))
      .map((r) => {
        const def = [...relaciones(r.destino).values()].find((x) => x.tipo.endsWith('/pivotCacheDefinition'))!.destino
        const reg = [...relaciones(def).values()].find((x) => x.tipo.endsWith('/pivotCacheRecords'))!.destino
        return { hoja: h, tabla: r.destino, def, reg, origen: desesc(atributo(/<worksheetSource\b[^>]*>/.exec(leer(def))![0], 'sheet') ?? '') }
      }),
  )
  const guardarCache = (d: (typeof dinamicas)[number], c: Cache, cuantos: number) => {
    guardar(d.def, c.definicion)
    const cabeza = /^[\s\S]*?<pivotCacheRecords\b[^>]*?(?=\/?>)/.exec(leer(d.reg))![0].replace(/count="\d+"/, `count="${cuantos}"`)
    guardar(d.reg, `${cabeza}>${c.registros}</pivotCacheRecords>`)
  }

  const totalCobranza = informe.cuentas.reduce((a, c) => a + cobranzaDe(c), 0)

  const dInforme = dinamicas.find((d) => d.origen === 'Consolidado')
  if (dInforme) {
    const filas = consolidado.map((r) => r.valores)
    // El informe filtra por Cobranza: tiene que existir aunque todavia no haya ninguna.
    const hay = filas.some((f) => normalizar(f[7]) === normalizar(COBRANZA))
    const conCobranza = new Map(hay ? [] : [[7, [COBRANZA]]])
    const cache = rehacerCache(leer(dInforme.def), filas, [7, 11], tiposFecha(filas, [0, 10]), `A1:M${filas.length + 1}`, conCobranza)
    guardarCache(dInforme, cache, filas.length)
    const cats = ordenados(cache.indices.get(7)!)
    const bancos = ordenados(cache.indices.get(11)!)
    const esCob = (v: string) => normalizar(v) === normalizar(COBRANZA)
    const posicion = Math.max(0, cats.findIndex((c) => esCob(c.v)))
    let t = leer(dInforme.tabla)
    t = ponerItems(t, 7, itemsXml(cats.map((c) => `<item${esCob(c.v) ? '' : ' h="1"'} x="${c.i}"/>`)))
    t = ponerItems(t, 11, itemsXml(bancos.map((c) => `<item x="${c.i}"/>`)))
    t = t
      .replace(/<location ref="[^"]*"/, '<location ref="A4:B6"')
      .replace(
        /<rowItems\b[\s\S]*?<\/rowItems>/,
        `<rowItems count="2"><i><x${posicion ? ` v="${posicion}"` : ''}/></i><i t="grand"><x/></i></rowItems>`,
      )
    guardar(dInforme.tabla, t)

    // Los segmentadores apuntan a los elementos de la cache por posicion.
    for (const parte of Object.keys(zip).filter((k) => /^xl\/slicerCaches\/[^/]+\.xml$/.test(k))) {
      const x = leer(parte)
      const origen = normalizar(desesc(atributo(/<slicerCacheDefinition\b[^>]*>/.exec(x)?.[0] ?? '', 'sourceName') ?? ''))
      const items =
        origen === 'concepto2'
          ? cats.map((c) => `<i x="${c.i}"${esCob(c.v) ? ' s="1"' : ''}/>`)
          : origen === 'banco'
            ? bancos.map((c) => `<i x="${c.i}" s="1"/>`)
            : null
      if (items)
        guardar(parte, x.replace(/<items\b[\s\S]*?<\/items>/, `<items count="${items.length}">${items.join('')}</items>`))
    }

    // Lo que se ve en INFORME antes de que Excel recalcule (Vista protegida).
    const total = totalCobranza / 100
    const xml = leer(dInforme.hoja.parte)
    guardar(
      dInforme.hoja.parte,
      xml.replace(/(<c r="B[56]"[^>]*>)<v>[^<]*<\/v>/g, (_, a: string) => `${a}<v>${total}</v>`),
    )
  }

  const cNacion = informe.cuentas.find((c) => c.cuenta.formato === 'nacion')
  if (cNacion) {
    const p = parteDe(cNacion.cuenta.hoja)
    const xml = leer(p)
    const viejas = filasXml(xml)
    // Los titulos pueden estar en el renglon 1 o en el 2; los datos van debajo.
    const cab = viejas.find((f) => normalizar(textoCelda(f, 'A')) === 'fecha')?.n ?? 1
    const modelo = estilosDe(viejas.find((f) => f.n > cab && textoCelda(f, 'A')))
    const filas: Valor[][] = cNacion.filas.length
      ? cNacion.filas.map((f) => f.celdas.slice(0, 5))
      : [[null, null, 'Sin movimientos', 0, null]]
    const d = dinamicas.find((x) => x.origen === cNacion.cuenta.hoja)
    // Costado derecho: la tabla dinamica por concepto, columnas G y H.
    const lado = new Map<number, string>()
    if (d) {
      const cache = rehacerCache(leer(d.def), filas, [0, 2], [], `A${cab}:E${filas.length + cab}`)
      guardarCache(d, cache, filas.length)
      const fechas = cache.indices.get(0)!
      const conceptos = cache.indices.get(2)!
      const fin = 4 + conceptos.length
      let t = leer(d.tabla)
      t = ponerItems(t, 0, itemsXml(fechas.map((_, i) => `<item x="${i}"/>`)))
      t = ponerItems(t, 2, itemsXml(conceptos.map((_, i) => `<item x="${i}"/>`)))
      t = t
        .replace(/<location ref="[^"]*"/, `<location ref="G3:H${fin}"`)
        .replace(
          /<rowItems\b[\s\S]*?<\/rowItems>/,
          `<rowItems count="${conceptos.length + 1}">${conceptos
            .map((_, i) => `<i><x${i ? ` v="${i}"` : ''}/></i>`)
            .join('')}<i t="grand"><x/></i></rowItems>`,
        )
      guardar(d.tabla, t)
      const est = (ref: string) => {
        const f = viejas.find((x) => x.n === Number(ref.slice(1)))
        return f ? estilosDe(f).celdas[ref[0]] : undefined
      }
      const par = (n: number, a: Valor, b: Valor, fa: string, fb: string) =>
        lado.set(n, celda(`G${n}`, { v: a }, est(fa)) + celda(`H${n}`, { v: b }, est(fb)))
      par(3, 'Etiquetas de fila', 'Suma de Monto', 'G3', 'H3')
      conceptos.forEach((k, i) => {
        const s = suma(cNacion.filas.filter((f) => String(f.celdas[2] ?? '') === k))
        par(4 + i, k, s / 100, 'G4', 'H4')
      })
      par(fin, 'Total general', suma(cNacion.filas) / 100, 'G4', 'H4')
    }
    let cuerpo = viejas.filter((f) => f.n <= cab).map((f) => f.xml).join('')
    const hasta = Math.max(filas.length + cab, ...lado.keys())
    for (let n = cab + 1; n <= hasta; n++) {
      const v = filas[n - cab - 1]
      const izq = v ? v.map((x, i) => celda(`${LETRAS[i]}${n}`, { v: x }, modelo.celdas[LETRAS[i]])).join('') : ''
      cuerpo += `<row r="${n}"${modelo.fila}>${izq}${lado.get(n) ?? ''}</row>`
    }
    guardar(p, reemplazarDatos(xml, cuerpo, `A1:I${hasta}`))
  }

  // Resumen: cada formula apunta al total de su hoja, que cambio de renglon.
  {
    const p = parteDe('Resumen')
    let xml = leer(p)
    const valor = new Map<string, number>()
    xml = xml.replace(/<c r="([A-Z]+\d+)"([^>]*)><f>([^<]*)<\/f>(?:<v>[^<]*<\/v>)?<\/c>/g, (todo, ref: string, at: string, f0: string) => {
      const f = desesc(f0)
      for (const c of informe.cuentas) {
        const citada = `'${c.cuenta.hoja.replace(/'/g, "''")}'!`
        if (!f.includes(citada) && !f.includes(`${c.cuenta.hoja}!`)) continue
        const v = cobranzaDe(c) / 100
        valor.set(ref, v)
        // Nacion se sumaba concepto por concepto desde su tabla dinamica: si
        // aparecia un CUIT nuevo quedaba afuera. Ahora suma por categoria.
        const nueva =
          c.cuenta.formato === 'nacion'
            ? `SUMIFS(Consolidado!J:J,Consolidado!L:L,"${c.cuenta.banco}",Consolidado!H:H,"${COBRANZA}")`
            : `+${citada}J${totalEn.get(c.cuenta.hoja)}`
        return `<c r="${ref}"${at}><f>${esc(nueva)}</f><v>${v}</v></c>`
      }
      return /^SUM\(/.test(f) ? `<c r="${ref}"${at}><f>${f0}</f><v>${totalCobranza / 100}</v></c>` : todo
    })
    guardar(p, xml)
  }

  // Rangos con nombre de los filtros.
  libro = libro.replace(
    /(<definedName name="_xlnm\._FilterDatabase" localSheetId="(\d+)"[^>]*>)([^<]*)(<\/definedName>)/g,
    (todo, a: string, id: string, ref: string, z: string) => {
      const ultima = ultimaFila.get(hojas[Number(id)]?.nombre ?? '')
      return ultima ? `${a}${ref.replace(/\$\d+$/, `$${ultima}`)}${z}` : todo
    },
  )
  // Excel recalcula todo al abrir; los valores ya escritos son los mismos.
  libro = libro.replace(/<calcPr\b([^>]*?)\/>/, (_, a: string) => `<calcPr${a.replace(/\sfullCalcOnLoad="\d"/, '')} fullCalcOnLoad="1"/>`)
  guardar('xl/workbook.xml', libro)

  // La cadena de calculo quedo vieja. Es opcional: Excel la vuelve a crear.
  if (zip['xl/calcChain.xml']) {
    delete zip['xl/calcChain.xml']
    guardar('[Content_Types].xml', leer('[Content_Types].xml').replace(/<Override\b[^>]*calcChain[^>]*\/>/, ''))
    guardar('xl/_rels/workbook.xml.rels', leer('xl/_rels/workbook.xml.rels').replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, ''))
  }

  return zipSync(zip, { level: 6 })
}
