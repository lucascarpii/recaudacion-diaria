import type { CuentaArmada } from './armar'

const KEY = 'recaudacion.saldos-banco'

/** Saldo que muestra el home banking de cada cuenta (centavos), por hoja. Solo en este navegador. */
export type SaldosBanco = Record<string, number>

export function leerSaldos(): SaldosBanco {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' ? (v as SaldosBanco) : {}
  } catch {
    return {}
  }
}

export function guardarSaldos(s: SaldosBanco) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // Navegacion privada: se vuelve a cargar la proxima vez.
  }
}

export type ControlSaldo = {
  hoja: string
  /** Lo que informo el banco (home banking o imagen del contador). */
  banco: number | null
  /** Saldo inicial mas movimientos, como queda en la planilla. */
  planilla: number | null
  /** Banco menos planilla: cero si todo da. */
  diferencia: number | null
  /** Suma de los movimientos del mes. */
  movimientos: number
  /** Saldo inicial que haria cerrar la cuenta con el saldo del banco. */
  inicialSugerido: number | null
}

/** Compara cada cuenta con extracto contra el saldo que cargo quien arma el informe. */
export function controlarSaldos(cuentas: CuentaArmada[], saldos: SaldosBanco): ControlSaldo[] {
  return cuentas
    .filter((c) => c.archivos.length > 0 || c.filas.length > 0)
    .map((c) => {
      const hoja = c.cuenta.hoja
      const movimientos = c.filas.reduce((a, f) => a + f.monto, 0)
      const banco = saldos[hoja] ?? null
      const planilla = c.saldoInicial === null ? null : c.saldoInicial + movimientos
      return {
        hoja,
        banco,
        planilla,
        diferencia: banco !== null && planilla !== null ? banco - planilla : null,
        movimientos,
        inicialSugerido: banco === null ? null : banco - movimientos,
      }
    })
}
