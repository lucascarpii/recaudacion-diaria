import type { Concepto } from './conceptos'
import { DE_FABRICA } from './conceptos'
import { normalizar } from './texto'
import type { Formato, Movimiento } from './tipos'

/** Los tres primeros numeros de un CBU son el codigo del banco. */
const PASE_POR_BANCO: Record<string, string> = {
  '011': 'Pase nación',
  '017': 'Pase BBVA',
  '034': 'Pase Pata',
  '097': 'Pase bpn',
  '413': 'Pase montemar',
}

const RE_CUIT = /(?<!\d)((?:20|23|24|27|30|33|34)\d{9})(?!\d)/
const RE_CBU = /CBU (?:Origen|Destino): ?(\d{22})/i
export const textoDe = (m: Movimiento) => `${m.concepto} ${m.referencia}`
export const cuitDe = (m: Movimiento) => RE_CUIT.exec(textoDe(m))?.[1] ?? null
export const cbuDe = (m: Movimiento) => RE_CBU.exec(textoDe(m))?.[1] ?? null

/** El banco mismo aclara que la transferencia es entre cuentas del mismo titular. */
export const diceMismoTitular = (m: Movimiento) =>
  /cuentas propias|ctas\. propias|ctas\.igual tit|transf\. prop\.|mismo tit/.test(normalizar(m.concepto))

export type Sugerencia = {
  categoria: string | null
  segura: boolean
  motivo: string
  /** Sale de un concepto que cambio quien usa la app. */
  tuya?: boolean
}

/** `propia`: del otro lado esta la misma empresa. `r`: lo que dice la lista de conceptos. */
export function segunReglas(formato: Formato, m: Movimiento, propia: boolean, r: Concepto | null): Sugerencia | null {
  const t = normalizar(m.concepto)
  if (propia) {
    const banco = cbuDe(m)?.slice(0, 3)
    const debin = t.includes('debin')
    const si = (categoria: string) => ({ categoria, segura: true, motivo: 'Transferencia con una cuenta propia' })
    // Lo que se trae de Calfpay entra por DEBIN; los demas DEBIN propios son cobranza.
    if (debin && m.monto > 0) {
      if (banco === '413') return si('Pase calfpay')
      if (banco) return { categoria: 'Cobranza', segura: true, motivo: 'DEBIN de cobranza' }
    }
    if (!debin && banco && PASE_POR_BANCO[banco]) return si(PASE_POR_BANCO[banco])
    if (/recibida mep|mep recibida/.test(t)) return si('Pase montemar')
    if (formato === 'bpn') return si('Pase bpn')
  }
  if (!r) return null
  // Un pase a un banco que no conocemos no es ni pago ni cobranza: se pregunta.
  if (propia && (r.categoria === 'Pagos' || r.categoria === 'Cobranza'))
    return { categoria: null, segura: false, motivo: 'Transferencia con una cuenta propia: elegí qué pase es' }
  const tuya = r.tuyo
  if (typeof r.preguntar === 'number' && Math.abs(m.monto) > r.preguntar * 100)
    return { categoria: r.categoria, segura: false, motivo: 'Importe mayor al que fija la lista de conceptos', tuya }
  return {
    categoria: r.categoria,
    segura: r.preguntar !== true,
    motivo: tuya ? `Según tu lista de conceptos: ${r.texto}` : 'Según el concepto del banco',
    tuya,
  }
}

/** Para poder elegir aunque todavia no haya historial. */
export const CATEGORIAS = [
  ...new Set([
    ...DE_FABRICA.map((c) => c.categoria),
    ...Object.values(PASE_POR_BANCO),
    'Pase calfpay',
    'FACE',
    'Ingresos vs',
  ]),
]
