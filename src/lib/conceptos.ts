import { normalizar } from './texto'
import type { Formato, Movimiento } from './tipos'

/**
 * La lista de conceptos: que Concepto2 corresponde a lo que escribe cada banco.
 * Viene una de fabrica y cada uno la puede cambiar; se guardan solo los cambios.
 * De fabrica hay solo vocabulario bancario; ningun CUIT, CBU ni nombre va aca.
 */

export type Signo = '+' | '-'
export type Modo = 'empieza' | 'contiene'

export type Concepto = {
  formato: Formato
  /** '+' credito, '-' debito. */
  signo: Signo
  modo: Modo
  texto: string
  categoria: string
  /** Si hay que confirmarlo a mano: nunca, siempre, o cuando el importe supera estos pesos. */
  preguntar: boolean | number
  /** Agregado o cambiado por quien usa la app: vale mas que el historial. */
  tuyo?: boolean
}

type Renglon = [textos: string | string[], categoria: string, extra?: { preguntar?: boolean | number; modo?: Modo }]
const CONTIENE = { modo: 'contiene' } as const
const DUDA = { preguntar: true } as const

const LISTA: Record<`${Formato}${Signo}`, Renglon[]> = {
  'credicoop+': [
    ['Cr Gestion Doc Dif', 'Cheque rechazados'],
    ['Descarga de Tarjeta Precargada', 'Tarjeta'],
    ['Devolucion Transferencia a otro Banco', 'Sueldos', DUDA],
    ['Transf. Interbanking e/ Cuentas Propias', 'Pase Pata'],
    ['Transferencia entre Cuentas Propias', 'Pase 597'],
    ['Acreditacion Valores', 'Cobranza', { preguntar: 30_000_000 }],
    [
      [
        'Transf',
        'Credito Inmediato',
        'Deposito',
        'Dep.',
        'Creditos/Depos',
        'Liquidacion por Recaudacion',
        'Recaudaciones',
        'Rendicion Recaudaciones',
        'Gestion de Documentos',
        'Pago a Proveedores',
      ],
      'Cobranza',
    ],
  ],
  'credicoop-': [
    ['Db Gestion Doc Dif', 'Cheque rechazados'],
    ['Cheque Rechazado', 'Cheque rechazado'],
    ['Haberes', 'Sueldos', CONTIENE],
    ['Transferencia entre Cuentas Propias', 'Pase 184'],
    ['Pago de Obligaciones a ARCA', 'AFIP'],
    ['Impuesto Ley', 'Ley 25413'],
    ['IVA', 'Iva'],
    ['Comision Deposito ATM', 'Comision Deposito ATM/TAS'],
    ['Comision E-Cheq', 'Comision E-CHEQ pagado por Clearing'],
    [['Comision', 'Com.'], 'Comisión'],
    ['Echeq - Pago Cheque de Camara', 'ECHEQ - Pago cheque de camara'],
    ['Echeq - Pago Cheque Canje', 'ECHEQ - Pago cheque canje interno'],
    [['RCT-', 'Coop. Turismo'], 'RCT', CONTIENE],
    [['Tarjeta Precargada', 'Tarjeta Visa', 'Tarjeta Cabal'], 'Tarjeta', CONTIENE],
    ['Deb Aut - Debito Directo', 'Debitos vs', DUDA],
    [
      [
        'Servicios Payway',
        'Debito Gestion de Documentos',
        'Recaudaciones por Debito',
        'Debito Automatico',
        'Servicio Acreditaciones',
        'Debito/Credito Aut',
        'Mantenimiento Tj',
      ],
      'Debitos vs',
    ],
    [['Transf', 'Debito Inmediato', 'Pago de Servicios'], 'Pagos'],
  ],
  'bpn+': [[['Acreditacion', 'Credito', 'Datanet', 'Transferencia'], 'Cobranza']],
  'bpn-': [
    ['Comision', 'Comisión'],
    ['Debito IVA', 'Iva'],
    ['Impuesto', 'Ley 25413'],
    ['Debito Documentos', 'Préstamo'],
    ['Debito por Acred', 'Debitos vs', DUDA],
    ['Pagos', 'Pagos'],
    ['Transferencia', 'Pagos', DUDA],
  ],
  'patagonia+': [
    ['Comision', 'Comisión', CONTIENE],
    ['Imp', 'Ley 25413'],
    ['IVA', 'Iva'],
    [['Compensacion', 'Transf'], 'Cobranza'],
  ],
  'patagonia-': [
    ['Comision', 'Comisión'],
    ['Imp', 'Ley 25413'],
    ['IVA', 'Iva'],
    ['Tarjeta', 'Tarjeta'],
    ['Todocard', 'Debitos vs', DUDA],
    ['Transf. Prop', 'Pase Pata'],
    ['Transf', 'Pagos', DUDA],
  ],
  'nacion+': [[['Transf', 'Cr Transf'], 'Cobranza']],
  'nacion-': [
    ['Com', 'Comisión'],
    ['Gravamen', 'Ley 25413'],
    [['IVA', 'I.V.A'], 'Iva'],
    ['Mismo Tit', 'Pase nación', CONTIENE],
    [['Deb.Tran', 'Debtran', 'Transf'], 'Pagos', DUDA],
  ],
  'calfpay+': [
    ['Pago Liqcom', 'Cobranza', CONTIENE],
    ['Rendimientos', 'Rendimiento'],
    ['Transferencia', 'Cobranza', DUDA],
  ],
  'calfpay-': [
    ['Imp.', 'Ley 25413'],
    ['TR-CBU', 'Pagos', CONTIENE],
    ['Factura', 'Pagos'],
    ['Transferencia otros', 'Pase 184', DUDA],
  ],
}

export const DE_FABRICA: Concepto[] = Object.entries(LISTA).flatMap(([k, rs]) =>
  rs.flatMap(([textos, categoria, extra]) =>
    [textos].flat().map((texto) => ({
      formato: k.slice(0, -1) as Formato,
      signo: k.slice(-1) as Signo,
      modo: extra?.modo ?? 'empieza',
      texto,
      categoria,
      preguntar: extra?.preguntar ?? false,
    })),
  ),
)

/** En una lista no puede haber dos con la misma clave. */
export const claveDe = (c: Pick<Concepto, 'formato' | 'signo' | 'texto'>) =>
  `${c.formato}${c.signo}${normalizar(c.texto)}`

/** Si coinciden varios valen primero los "contiene" y despues el de texto mas largo: son los mas precisos. */
export function buscador(lista: Concepto[]) {
  const grupos = new Map<string, { t: string; c: Concepto }[]>()
  for (const c of lista) {
    const t = normalizar(c.texto)
    if (!t) continue
    const k = c.formato + c.signo
    grupos.set(k, [...(grupos.get(k) ?? []), { t, c }])
  }
  const orden = (x: { t: string; c: Concepto }) => (x.c.modo === 'contiene' ? 1000 : 0) + x.t.length
  for (const g of grupos.values()) g.sort((a, b) => orden(b) - orden(a))
  return (formato: Formato, m: Pick<Movimiento, 'concepto' | 'monto'>): Concepto | null => {
    const s = normalizar(m.concepto)
    const g = grupos.get(formato + (m.monto > 0 ? '+' : '-'))
    return g?.find(({ t, c }) => (c.modo === 'contiene' ? s.includes(t) : s.startsWith(t)))?.c ?? null
  }
}

/** Lo que cambio quien usa la app sobre la lista de fabrica. */
export type Cambios = { tuyos: Concepto[]; quitados: string[] }
export const SIN_CAMBIOS: Cambios = { tuyos: [], quitados: [] }

export function listaCon(cambios: Cambios): Concepto[] {
  const fuera = new Set([...cambios.quitados, ...cambios.tuyos.map(claveDe)])
  return [...DE_FABRICA.filter((c) => !fuera.has(claveDe(c))), ...cambios.tuyos.map((c) => ({ ...c, tuyo: true }))]
}

const igual = (a: Concepto, b: Concepto) =>
  claveDe(a) === claveDe(b) &&
  a.modo === b.modo &&
  normalizar(a.categoria) === normalizar(b.categoria) &&
  a.preguntar === b.preguntar

/** El camino inverso: que cambios llevan de la lista de fabrica a esta. */
export function cambiosDe(lista: Concepto[]): Cambios {
  const fabrica = new Map(DE_FABRICA.map((c) => [claveDe(c), c]))
  const claves = new Set(lista.map(claveDe))
  return {
    tuyos: lista
      .filter((c) => {
        const f = fabrica.get(claveDe(c))
        return !f || !igual(f, c)
      })
      .map(({ formato, signo, modo, texto, categoria, preguntar }) => ({
        formato,
        signo,
        modo,
        texto: texto.trim(),
        categoria,
        preguntar,
      })),
    quitados: [...fabrica.keys()].filter((k) => !claves.has(k)),
  }
}

const CLAVE = 'recaudacion.conceptos'

/** Quedan en este navegador. Para pasarlos a otra computadora esta la lista en Excel. */
export function leerCambios(): Cambios {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Cambios | null
    if (v && Array.isArray(v.tuyos) && Array.isArray(v.quitados)) return v
  } catch {
    // Sin almacenamiento o dañado: vale la lista de fabrica.
  }
  return SIN_CAMBIOS
}

/** Devuelve false si no se pudo guardar. */
export function guardarCambios(c: Cambios): boolean {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(c))
    return true
  } catch {
    return false
  }
}
