import { diaAnterior } from './texto'
import type { Extracto } from './tipos'

const valida = (a: string, m: string, d: string) =>
  Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31 ? `${a}-${m}-${d}` : null

/** Dia en que se bajo el archivo: casi todos los bancos lo ponen en el nombre. */
export function descargadoEl(nombre: string, modificado: Date): string {
  const iso = /(?<!\d)(20\d\d)-?(\d\d)-?(\d\d)(?!\d)/.exec(nombre)
  const ar = /(?<!\d)(\d\d)-(\d\d)-(20\d\d)(?!\d)/.exec(nombre)
  const p = (n: number) => String(n).padStart(2, '0')
  return (
    (iso && valida(iso[1], iso[2], iso[3])) ??
    (ar && valida(ar[3], ar[2], ar[1])) ??
    `${modificado.getFullYear()}-${p(modificado.getMonth() + 1)}-${p(modificado.getDate())}`
  )
}

export type Bajado = { extracto: Extracto; descargado: string }

/**
 * Mes que se esta trabajando. El informe llega hasta el dia anterior a la
 * descarga, asi que el 1 de diciembre todavia se trabaja noviembre. No alcanza
 * con mirar los movimientos: hay cuentas que pasan semanas sin ninguno.
 */
export function mesDeTrabajo(bajados: Bajado[]): string | null {
  if (!bajados.length) return null
  const ultimo = bajados.reduce((a, b) => (b.descargado > a ? b.descargado : a), '')
  const mes = diaAnterior(ultimo).slice(0, 7)
  const meses = mesesDe(bajados.map((b) => b.extracto))
  // Varias cuentas y ninguna con movimientos de ese mes: se esta rehaciendo uno viejo.
  return bajados.length > 1 && meses.length && !meses.includes(mes) ? meses[0] : mes
}

/** Meses con movimientos, del mas nuevo al mas viejo. */
export const mesesDe = (extractos: Extracto[]): string[] =>
  [...new Set(extractos.flatMap((e) => e.movimientos.map((m) => m.dia.slice(0, 7))))].sort().reverse()

/** Los doce meses que terminan en `mes`, del mas nuevo al mas viejo. */
export function ultimosMeses(mes: string): string[] {
  const r = [mes]
  while (r.length < 12) r.push(diaAnterior(`${r[r.length - 1]}-01`).slice(0, 7))
  return r
}

/**
 * Meses que tiene sentido ofrecer para trabajar: los que aparecen en la mayoria de los
 * extractos (hay cuentas, como las de calfpay, que traen un año entero y no marcan el mes),
 * y como mucho los 3 mas nuevos. Del mas nuevo al mas viejo.
 */
export function mesesPosibles(extractos: Extracto[], max = 3): string[] {
  const todos = mesesDe(extractos)
  if (extractos.length < 2) return todos.slice(0, max)
  const minimo = Math.floor(extractos.length / 2) + 1
  const comunes = todos.filter((m) => extractos.filter((e) => e.movimientos.some((x) => x.dia.startsWith(m))).length >= minimo)
  return (comunes.length ? comunes : todos).slice(0, max)
}
