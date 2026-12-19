/** Centavos a partir de un numero de Excel o de un texto en formato argentino. */
export function aCentavos(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : null
  if (typeof v !== 'string') return null
  const s = v.replace(/[$\s\u00a0]/g, '')
  if (!s) return null
  if (!/^-?[\d.]*(,\d+)?$/.test(s) || !/\d/.test(s)) return null
  const n = Number(s.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n * 100) : null
}

/** Minusculas, sin acentos ni espacios de mas: para comparar, nunca para mostrar. */
export function normalizar(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

const p2 = (n: number) => String(n).padStart(2, '0')

/** Serial de Excel -> "aaaa-mm-dd hh:mm:ss". */
export function serialAMomento(serial: number): string {
  const d = new Date(Math.round((serial - 25569) * 86400) * 1000)
  return (
    `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ` +
    `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`
  )
}

/** "aaaa-mm-dd[ hh:mm:ss]" -> serial de Excel. */
export function momentoASerial(momento: string): number {
  const [f, h = '00:00:00'] = momento.split(' ')
  return Date.parse(`${f}T${h}Z`) / 86400000 + 25569
}

/** Acepta 05/11/2026, 2026-11-05 12:15:18 o un serial de Excel. */
export function aMomento(v: unknown): string | null {
  if (typeof v === 'number' && v > 20000 && v < 80000) return serialAMomento(v)
  const s = String(v ?? '').trim()
  const ar = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{2}:\d{2}:\d{2}))?/.exec(s)
  if (ar) return `${ar[3]}-${ar[2].padStart(2, '0')}-${ar[1].padStart(2, '0')} ${ar[4] ?? '00:00:00'}`
  const iso = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}:\d{2}))?/.exec(s)
  if (iso) return `${iso[1]} ${iso[2] ?? '00:00:00'}`
  return null
}

/** "2026-12-05" -> "05/12/2026" */
export const aFechaAr = (dia: string) => dia.slice(0, 10).split('-').reverse().join('/')

export function diaAnterior(dia: string): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) - 86400000).toISOString().slice(0, 10)
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** "2026-12" -> "dic-26" */
export const etiquetaMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}-${mes.slice(2, 4)}`

const ars = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const formatoARS = (centavos: number) => ars.format(centavos / 100)
