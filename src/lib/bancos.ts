import { normalizar } from './texto'
import type { Cuenta, Formato } from './tipos'

/** Las cuentas del informe. Son siempre estas, haya o no un Recaudación anterior. */
export const CUENTAS: { hoja: string; formato: Formato; banco: string }[] = [
  { hoja: 'Cre 184-1', formato: 'credicoop', banco: 'Credi-184/1' },
  { hoja: 'Cre 597-2', formato: 'credicoop', banco: 'Credi-597/2' },
  { hoja: 'Cre 56831 - fibra ', formato: 'credicoop', banco: 'Credi-56831' },
  { hoja: 'Cre 432-6', formato: 'credicoop', banco: 'Credi-432/6' },
  { hoja: 'Bpn 186-1', formato: 'bpn', banco: 'BPN -186/1' },
  { hoja: 'Patagonia', formato: 'patagonia', banco: 'Patagonia' },
  { hoja: 'Nación', formato: 'nacion', banco: 'Nación' },
  { hoja: 'calfpay', formato: 'calfpay', banco: 'Calfpay' },
  { hoja: 'calfpay 2', formato: 'calfpay', banco: 'Calfpay' },
  { hoja: 'calfpay 3', formato: 'calfpay', banco: 'Calfpay' },
]

export const mismaHoja = (a: string, b: string) => normalizar(a) === normalizar(b)

export const cuentaVacia = (c: (typeof CUENTAS)[number]): Cuenta => ({ ...c, saldoInicial: null, movimientos: [] })
