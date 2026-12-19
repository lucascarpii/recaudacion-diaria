import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'

import { aprender } from '../clasificar'
import type { Concepto } from '../conceptos'
import { buscador, cambiosDe, claveDe, DE_FABRICA, listaCon, SIN_CAMBIOS } from '../conceptos'
import { escribirLista, esLista, leerLista } from '../listaExcel'
import type { Libro, Movimiento } from '../tipos'

// Todo inventado.
const mov = (concepto: string, monto: number): Movimiento => ({
  dia: '2026-12-01', momento: '2026-12-01', concepto, referencia: '', cpbte: '', codigo: concepto, monto, saldo: 0, celdas: [],
})
const tuyo: Concepto = {
  formato: 'bpn', signo: '-', modo: 'empieza', texto: 'Pagos Varios', categoria: 'Debitos vs', preguntar: false,
}
const libroCon = (concepto: string, categoria: string, n: number): Libro => ({
  archivo: 'x', bytes: new Uint8Array(), mes: '2026-11',
  cuentas: [{
    hoja: 'Uno', formato: 'bpn', banco: 'Uno', saldoInicial: null,
    movimientos: Array.from({ length: n }, () => ({ ...mov(concepto, -100), categoria })),
  }],
})

describe('lista de conceptos', () => {
  it('no repite claves', () => expect(new Set(DE_FABRICA.map(claveDe)).size).toBe(DE_FABRICA.length))

  it('elige primero el que contiene y despues el mas largo', () => {
    const b = buscador(DE_FABRICA)
    expect(b('credicoop', mov('COMISIÓN  depósito ATM sucursal', -1))?.categoria).toBe('Comision Deposito ATM/TAS')
    expect(b('credicoop', mov('Transferencia por pago de haberes', -1))?.categoria).toBe('Sueldos')
    expect(b('credicoop', mov('Transferencia por pago de haberes', 1))?.categoria).toBe('Cobranza')
    expect(b('bpn', mov('Algo nuevo', -1))).toBeNull()
  })

  it('guarda solo los cambios y los puede rehacer', () => {
    expect(cambiosDe(listaCon(SIN_CAMBIOS))).toEqual(SIN_CAMBIOS)
    const sinUno = DE_FABRICA.slice(1)
    const c = cambiosDe([...sinUno, tuyo])
    expect(c).toEqual({ tuyos: [tuyo], quitados: [claveDe(DE_FABRICA[0])] })
    expect(cambiosDe(listaCon(c))).toEqual(c)
  })

  it('lo propio vale mas que el historial; lo de fabrica no', () => {
    const libros = [libroCon('Pagos Varios 1', 'Tarjeta', 30)]
    const m = mov('Pagos Varios 1', -100)
    expect(aprender(libros).predecir('bpn', 'Uno', m)).toMatchObject({ categoria: 'Tarjeta', segura: true })
    const lista = listaCon({ tuyos: [tuyo], quitados: [] })
    const ap = aprender(libros, [], {}, lista)
    expect(ap.predecir('bpn', 'Uno', m)).toMatchObject({ categoria: 'Debitos vs', segura: true })
    expect(ap.habitual('bpn', m)).toBeNull()
    const duda = listaCon({ tuyos: [{ ...tuyo, preguntar: true }], quitados: [] })
    expect(aprender(libros, [], {}, duda).predecir('bpn', 'Uno', m)).toMatchObject({ categoria: 'Debitos vs', segura: false })
  })

  it('un concepto propio no convierte un pase en pago', () => {
    const propio = '30111111118'
    const pases = libroCon(`Transferencia ${propio} CBU Destino: 4130000000000000000001`, 'Pase montemar', 5)
    const lista = listaCon({ tuyos: [{ ...tuyo, texto: 'Transferencia' }], quitados: [] })
    const m = pases.cuentas[0].movimientos[0]
    expect(aprender([pases], [], {}, lista).predecir('bpn', 'Uno', m).categoria).toBe('Pase montemar')
  })
})

describe('lista en Excel', () => {
  const hoja = (filas: unknown[][]) => {
    const wb = utils.book_new()
    utils.book_append_sheet(wb, utils.aoa_to_sheet([['Banco', 'Movimiento', 'El concepto', 'Texto', 'Concepto2', 'Preguntar'], ...filas]), 'Conceptos')
    return new Uint8Array(write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
  }

  it('va y vuelve igual', () => {
    const c = { tuyos: [{ ...tuyo, preguntar: 1500.5 }], quitados: [claveDe(DE_FABRICA[3])] }
    const bytes = escribirLista(listaCon(c))
    expect(esLista('x.xlsx', bytes)).toBe(true)
    expect(cambiosDe(leerLista('x.xlsx', bytes))).toEqual(c)
  })

  it('avisa la fila que no entiende', () => {
    const ok = ['BPN', 'Débito', 'empieza con', 'Pagos', 'Pagos', 'No']
    expect(() => leerLista('x', hoja([ok, [], ['Otro', ...ok.slice(1)]]))).toThrow('fila 4')
    expect(() => leerLista('x', hoja([ok, ['bpn', 'debito', 'contiene', 'PAGOS', 'Tarjeta', 'No']]))).toThrow('fila 2')
    expect(() => leerLista('x', hoja([[...ok.slice(0, 5), 'a veces']]))).toThrow('Preguntar')
    expect(leerLista('x', hoja([[...ok.slice(0, 5), '1.500,50']]))[0].preguntar).toBe(1500.5)
  })
})
