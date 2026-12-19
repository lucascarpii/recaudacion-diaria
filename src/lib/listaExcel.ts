import { read, utils, write } from 'xlsx'

import type { Concepto } from './conceptos'
import { claveDe } from './conceptos'
import { aCentavos, normalizar } from './texto'
import type { Formato } from './tipos'
import { ArchivoInvalido, NOMBRE_FORMATO } from './tipos'

/** La lista de conceptos como Excel: para verla entera, editarla o pasarla a otra computadora. */

const HOJA = 'Conceptos'
const COLUMNAS = ['Banco', 'Movimiento', 'El concepto', 'Texto', 'Concepto2', 'Preguntar']
const AYUDA = [
  ['Cómo se usa esta lista'],
  ['Cada fila dice qué Concepto2 lleva un movimiento según lo que escribe el banco. Da igual mayúsculas o acentos.'],
  [`Banco: ${Object.values(NOMBRE_FORMATO).join(', ')}.`],
  ['Movimiento: Débito o Crédito.'],
  ['El concepto: "empieza con" o "contiene" el Texto.'],
  ['Preguntar: No, Siempre, o un importe en pesos. Con un importe, pregunta solo si el movimiento lo supera.'],
  ['Si a un movimiento le sirven varias filas, valen primero las de "contiene" y después la del texto más largo.'],
  ['Para usarla, arrastrá este archivo a la app. Reemplaza toda la lista: lo que borres acá se quita.'],
]

export function escribirLista(lista: Concepto[]): Uint8Array {
  const hoja = utils.aoa_to_sheet([
    COLUMNAS,
    ...lista.map((c) => [
      NOMBRE_FORMATO[c.formato],
      c.signo === '+' ? 'Crédito' : 'Débito',
      c.modo === 'contiene' ? 'contiene' : 'empieza con',
      c.texto,
      c.categoria,
      typeof c.preguntar === 'number' ? c.preguntar : c.preguntar ? 'Siempre' : 'No',
    ]),
  ])
  hoja['!cols'] = [12, 12, 14, 44, 36, 14].map((wch) => ({ wch }))
  hoja['!autofilter'] = { ref: `A1:F${lista.length + 1}` }
  const ayuda = utils.aoa_to_sheet(AYUDA)
  ayuda['!cols'] = [{ wch: 110 }]
  const wb = utils.book_new()
  utils.book_append_sheet(wb, hoja, HOJA)
  utils.book_append_sheet(wb, ayuda, 'Ayuda')
  return new Uint8Array(write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
}

export function esLista(nombre: string, bytes: Uint8Array): boolean {
  if (/\.(csv|txt)$/i.test(nombre)) return false
  const hojas = read(bytes, { bookSheets: true }).SheetNames
  return hojas.includes(HOJA) && !hojas.includes('Consolidado')
}

const FORMATO = new Map(Object.entries(NOMBRE_FORMATO).map(([f, n]) => [normalizar(n), f as Formato]))

/** Ante una fila que no se entiende no se carga nada: una lista a medias clasificaria mal. */
export function leerLista(nombre: string, bytes: Uint8Array): Concepto[] {
  const filas = utils.sheet_to_json<unknown[]>(read(bytes).Sheets[HOJA], {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  })
  const titulos = (filas[0] ?? []).map(normalizar)
  const pos = COLUMNAS.map((c) => titulos.indexOf(normalizar(c)))
  const falta = COLUMNAS.filter((_, i) => pos[i] < 0)
  if (falta.length) throw new ArchivoInvalido(`A ${nombre} le falta la columna ${falta.join(', ')}.`)

  const vistas = new Map<string, number>()
  const lista: Concepto[] = []
  filas.slice(1).forEach((f, i) => {
    const [banco, mov, modo, texto, categoria, preg] = pos.map((p) => String(f?.[p] ?? '').trim())
    if (!banco && !mov && !texto && !categoria) return
    const fila = i + 2
    const mal = (que: string) => new ArchivoInvalido(`${nombre}, fila ${fila}: ${que} No se cargó la lista.`)
    const formato = FORMATO.get(normalizar(banco))
    if (!formato) throw mal(`no conozco el banco «${banco}».`)
    const m = normalizar(mov)
    if (m !== 'debito' && m !== 'credito') throw mal('en Movimiento tiene que decir Débito o Crédito.')
    const cual = normalizar(modo)
    if (!cual.startsWith('empieza') && !cual.startsWith('contiene'))
      throw mal('en El concepto tiene que decir "empieza con" o "contiene".')
    if (!normalizar(texto)) throw mal('falta el Texto.')
    if (!categoria) throw mal('falta el Concepto2.')
    const p = normalizar(preg)
    const pesos = aCentavos(f[pos[5]])
    if (!['', 'no', 'siempre', 'si'].includes(p) && !(pesos && pesos > 0))
      throw mal('en Preguntar tiene que decir No, Siempre o un importe.')
    const c: Concepto = {
      formato,
      signo: m === 'credito' ? '+' : '-',
      modo: cual.startsWith('contiene') ? 'contiene' : 'empieza',
      texto,
      categoria,
      preguntar: p === 'siempre' || p === 'si' ? true : pesos ? pesos / 100 : false,
    }
    const antes = vistas.get(claveDe(c))
    if (antes) throw mal(`repite el banco, el movimiento y el texto de la fila ${antes}.`)
    vistas.set(claveDe(c), fila)
    lista.push(c)
  })
  if (!lista.length) throw new ArchivoInvalido(`${nombre} no tiene conceptos.`)
  return lista
}
