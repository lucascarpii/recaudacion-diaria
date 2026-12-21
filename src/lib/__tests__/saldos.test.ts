import { describe, expect, it } from 'vitest'

import type { CuentaArmada } from '../armar'
import { CUENTAS, cuentaVacia } from '../bancos'
import { controlarSaldos } from '../saldos'

// Datos inventados.
const cuenta = (montos: number[], saldoInicial: number | null): CuentaArmada => ({
  cuenta: cuentaVacia(CUENTAS[5]),
  archivos: ['x'],
  filas: montos.map((monto, i) => ({ id: `f${i}`, monto }) as CuentaArmada['filas'][number]),
  saldoInicial,
  sinInicial: saldoInicial === null,
  saldoFinal: null,
  avisos: [],
})

describe('controlarSaldos', () => {
  it('da cero de diferencia si el saldo del banco coincide', () => {
    const [c] = controlarSaldos([cuenta([500, -200], 1000)], { Patagonia: 1300 })
    expect(c).toMatchObject({ planilla: 1300, diferencia: 0, inicialSugerido: 1000 })
  })

  it('sugiere el inicial que hace cerrar la cuenta', () => {
    const [c] = controlarSaldos([cuenta([500, -200], null)], { Patagonia: 5300 })
    expect(c).toMatchObject({ planilla: null, diferencia: null, inicialSugerido: 5000 })
  })

  it('informa la diferencia cuando no coincide', () => {
    const [c] = controlarSaldos([cuenta([500], 1000)], { Patagonia: 1400 })
    expect(c.diferencia).toBe(-100)
  })

  it('sin saldo cargado no compara', () => {
    const [c] = controlarSaldos([cuenta([500], 1000)], {})
    expect(c).toMatchObject({ banco: null, diferencia: null, inicialSugerido: null })
  })
})
