import { describe, expect, it } from 'vitest'

import type { CuentaArmada, Fila } from '../armar'
import { CUENTAS, cuentaVacia } from '../bancos'
import { escala, resumir, variacion } from '../resumen'

// Datos inventados.
let n = 0
const fila = (dia: number, monto: number, categoria: string | null): Fila => ({
  id: `f${n++}`,
  hoja: '',
  dia: `2030-02-${String(dia).padStart(2, '0')}`,
  momento: '',
  concepto: '',
  referencia: '',
  cpbte: '',
  codigo: '',
  monto,
  saldo: 0,
  celdas: [],
  categoria,
  estado: 'auto',
  motivo: '',
  anterior: null,
  nuevo: false,
})
const cuenta = (hoja: string, filas: Fila[], saldoInicial = 0): CuentaArmada => ({
  cuenta: cuentaVacia(CUENTAS.find((c) => c.hoja === hoja)!),
  archivos: ['x'],
  filas,
  saldoInicial,
  sinInicial: false,
  saldoFinal: filas.reduce((a, f) => a + f.monto, saldoInicial),
  avisos: [],
})

const cuentas = [
  cuenta('Patagonia', [fila(1, 5000, 'Cobranza'), fila(4, -900, 'Pagos'), fila(4, -2000, 'Pase bpn')], 100),
  cuenta('calfpay', [fila(1, 3000, 'cobranza'), fila(5, 4000, 'Cobranza')]),
  cuenta('calfpay 2', [fila(5, 8000, 'Cobranza'), fila(5, -50, null)]),
  cuenta('calfpay 3', [fila(6, 7, 'Rendimiento')], 20),
]

describe('resumen', () => {
  it('junta las cuentas de Calfpay en un solo banco, con sus saldos sumados', () => {
    const { bancos, total } = resumir(cuentas, '2030-02')
    expect(bancos.map((b) => [b.nombre, b.cobranza, b.saldo])).toEqual([
      ['Calfpay', 15000, 14977],
      ['Patagonia', 5000, 2200],
    ])
    expect(total).toBe(20000)
    expect(bancos[0].porDia[4]).toBe(12000)
  })

  it('compara el ultimo dia con cobranza contra el anterior', () => {
    const r = resumir(cuentas, '2030-02')
    expect(r.dias).toHaveLength(28)
    expect(r.ultimo).toEqual({ dia: '2030-02-05', cobranza: 12000, cobros: 2 })
    expect(r.previo).toEqual({ dia: '2030-02-01', cobranza: 8000, cobros: 2 })
    expect(variacion(r.ultimo!, r.previo!)).toBe(50)
    expect(variacion(r.ultimo!, { ...r.previo!, cobranza: 0 })).toBeNull()
  })

  it('en las salidas no entran los pases ni lo que suma', () => {
    expect(resumir(cuentas, '2030-02').salidas).toEqual([
      { categoria: 'Pagos', importe: 900, movimientos: 1 },
      { categoria: '', importe: 50, movimientos: 1 },
    ])
  })

  it('avisa que los saldos coinciden solo si todos cierran', () => {
    expect(resumir(cuentas, '2030-02').saldosOk).toBe(true)
    expect(resumir([...cuentas, { ...cuentas[0], saldoFinal: 1 }], '2030-02').saldosOk).toBe(false)
    expect(resumir([{ ...cuentas[0], sinInicial: true }], '2030-02').saldosOk).toBe(false)
    expect(resumir([], '2030-02')).toMatchObject({ saldosOk: false, ultimo: null, total: 0 })
  })

  it('arma la escala con numeros redondos', () => {
    expect(escala(261000000000)).toEqual({ tope: 300000000000, paso: 50000000000 })
    expect(escala(0).tope).toBe(1)
    for (const m of [33, 999, 12345, 8.1e11]) {
      const { tope, paso } = escala(m)
      expect(tope).toBeGreaterThanOrEqual(m)
      expect(tope / paso).toBeLessThanOrEqual(7)
    }
  })
})
