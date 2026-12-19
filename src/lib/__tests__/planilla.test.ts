import { describe, expect, it } from 'vitest'

import type { CuentaArmada, Fila } from '../armar'
import { CUENTAS, cuentaVacia } from '../bancos'
import type { ClaveColumna, Operador } from '../planilla'
import { cajaDe, consultar, copiar, pegar, rellenar, renglonesDe, SIN_FILTROS, subtotal, totales, valoresDe } from '../planilla'

// Datos inventados.
const fila = (n: number, monto: number, categoria: string | null, extra: Partial<Fila> = {}): Fila => ({
  id: `f${n}`,
  hoja: 'Cre 184-1',
  dia: `2030-05-${String(n).padStart(2, '0')}`,
  momento: `2030-05-${String(n).padStart(2, '0')}`,
  concepto: `Movimiento ${n}`,
  referencia: '',
  cpbte: String(1000 + n),
  codigo: '',
  monto,
  saldo: 0,
  celdas: [],
  categoria,
  estado: 'auto',
  motivo: '',
  anterior: null,
  nuevo: false,
  ...extra,
})
const cuenta = (hoja: string, filas: Fila[], saldoInicial: number | null = 0): CuentaArmada => ({
  cuenta: cuentaVacia(CUENTAS.find((c) => c.hoja === hoja)!),
  archivos: [],
  filas,
  saldoInicial,
  sinInicial: false,
  saldoFinal: null,
  avisos: [],
})
const caja = (r0: number, r1: number, c0 = 6, c1 = 6) => ({ r0, r1, c0, c1 })

const filas = [
  fila(1, 10000, 'Cobranza'),
  fila(2, -2500, 'Pagos'),
  fila(3, 40000, null, { estado: 'revisar' }),
  fila(4, -300, 'Iva'),
]
const rs = renglonesDe([cuenta('Cre 184-1', filas, null)], '2030-05')
const ids = (x: { fila: Fila }[]) => x.map((r) => r.fila.id)

describe('planilla', () => {
  it('numera los renglones como el Excel', () => {
    expect(renglonesDe([cuenta('Cre 184-1', filas)], '2030-05').map((r) => r.n)).toEqual([2, 3, 4, 5, 6])
    const varias = renglonesDe([cuenta('Cre 184-1', filas.slice(0, 1)), cuenta('calfpay', filas.slice(1, 2)), cuenta('Nación', filas.slice(2))], '2030-05')
    expect(varias.map((r) => r.n)).toEqual([2, 3, null, 4, 5, 6, 7])
    expect(renglonesDe([cuenta('Nación', filas)], '2030-05').map((r) => r.n)).toEqual([null, 2, 3, 4, 5])
  })

  it('filtra por vista, texto, importe y valores destildados', () => {
    expect(ids(consultar(rs, { ...SIN_FILTROS, vista: 'revisar' }))).toEqual(['f3'])
    expect(ids(consultar(rs, { ...SIN_FILTROS, buscar: 'MOVIMIENTO 2' }))).toEqual(['f2'])
    expect(ids(consultar(rs, { ...SIN_FILTROS, buscar: '400,00' }))).toEqual(['f3'])
    expect(ids(consultar(rs, { ...SIN_FILTROS, ocultos: { categoria: ['Cobranza', ''] } }))).toEqual(['f2', 'f4'])
  })

  it('ordena importes y deja las celdas vacias al final en los dos sentidos', () => {
    const por = (sentido: 1 | -1) => ids(consultar(rs, { ...SIN_FILTROS, orden: { clave: 'debito', sentido } }))
    expect(por(1)).toEqual(['f4', 'f2', 'f1', 'f3'])
    expect(por(-1)).toEqual(['f2', 'f4', 'f1', 'f3'])
  })

  it('filtra cualquier columna por condicion', () => {
    const con = (clave: ClaveColumna, op: Operador, a: string, b = '') =>
      ids(consultar(rs, { ...SIN_FILTROS, condiciones: { [clave]: { op, a, b } } }))
    expect(con('debito', 'igual', '25')).toEqual(['f2'])
    expect(con('debito', 'igual', '25.00')).toEqual(['f2'])
    expect(con('debito', 'menor', '25,00')).toEqual(['f4'])
    expect(con('debito', 'menorIgual', '25,00')).toEqual(['f2', 'f4'])
    expect(con('debito', 'distinto', '25,00')).toEqual(['f1', 'f3', 'f4'])
    expect(con('credito', 'mayor', '100')).toEqual(['f3'])
    expect(con('credito', 'mayorIgual', '100')).toEqual(['f1', 'f3'])
    expect(con('credito', 'entre', '1.000', '50')).toEqual(['f1', 'f3'])
    expect(con('credito', 'entre', '', '100')).toEqual(['f1'])
    expect(con('fecha', 'entre', '2030-05-02', '2030-05-03')).toEqual(['f2', 'f3'])
    expect(con('concepto', 'contiene', 'MOVIMIÉNTO 4')).toEqual(['f4'])
    expect(con('fecha', 'entre', '2030-05-03')).toEqual(['f3', 'f4'])
    expect(con('cpbte', 'contiene', '03')).toEqual(['f3'])
    // Sin completar, o con algo que no es un importe, no filtra.
    expect(con('debito', 'mayor', ' ')).toHaveLength(4)
    expect(con('debito', 'mayor', 'abc')).toHaveLength(4)
  })

  it('ofrece los importes de menor a mayor, con las vacias al final', () => {
    expect(valoresDe(rs, 'debito')).toEqual([
      { valor: '300', texto: '3,00', veces: 1 },
      { valor: '2500', texto: '25,00', veces: 1 },
      { valor: '', texto: '(vacías)', veces: 2 },
    ])
    expect(ids(consultar(rs, { ...SIN_FILTROS, ocultos: { debito: ['300', ''] } }))).toEqual(['f2'])
  })

  it('rellena repitiendo lo elegido y no copia celdas sin categoria', () => {
    expect(rellenar(rs, caja(0, 1), 3)).toEqual([
      ['f3', 'Cobranza'],
      ['f4', 'Pagos'],
    ])
    expect(rellenar(rs, caja(2, 2), 3)).toEqual([])
    expect(rellenar(rs, caja(0, 0), 99)).toHaveLength(3)
  })

  it('pega desde Excel solo categorias conocidas', () => {
    const cats = ['Cobranza', 'Pagos', 'Comisión']
    expect(pegar(rs, caja(0, 0), 'pagos\tx\r\ncomision\r\ncualquiera\r\n', cats)).toEqual({
      cambios: [
        ['f1', 'Pagos'],
        ['f2', 'Comisión'],
      ],
      rechazados: 1,
    })
    // Un solo valor llena todo lo seleccionado.
    expect(pegar(rs, caja(1, 3), 'Pagos', cats).cambios).toHaveLength(3)
  })

  it('el saldo inicial va primero, entra en el balance si se ve y no se puede pisar', () => {
    const con = renglonesDe([cuenta('Cre 184-1', filas, 900)], '2030-05')
    expect(con[0]).toMatchObject({ inicial: 'guardado', fila: { dia: '2030-04-30', saldo: 900 } })
    expect(subtotal(con)).toEqual({ ...subtotal(rs), inicial: 900, balance: 48100 })
    expect(subtotal(consultar(con, { ...SIN_FILTROS, ocultos: { categoria: ['Saldo inicial'] } })).balance).toBe(47200)
    expect(rellenar(con, caja(0, 0), 4)).toEqual([])
    expect(pegar(con, caja(0, 1), 'Pagos', ['Pagos']).cambios).toEqual([['f1', 'Pagos']])
    expect(ids(consultar(con, { ...SIN_FILTROS, ocultos: { categoria: ['Saldo inicial'] } }))[0]).toBe('f1')
  })

  it('detecta conceptos con el signo al reves', () => {
    const mal = [fila(1, -100, 'Cobranza'), fila(2, 100, 'Pagos'), fila(3, 100, 'Pase 597'), fila(4, 100, 'Iva'), fila(5, 100, 'Cobranza')]
    const v = renglonesDe([cuenta('Cre 184-1', mal)], '2030-05')
    expect(ids(consultar(v, { ...SIN_FILTROS, vista: 'signo' }))).toEqual(['f1', 'f2'])
  })

  it('el subtotal sigue al filtro', () => {
    expect(subtotal(rs)).toEqual({ movimientos: 4, inicial: null, creditos: 50000, debitos: -2800, balance: 47200 })
    const c = { ...SIN_FILTROS, ocultos: { categoria: ['Cobranza', '', 'Iva'] } }
    expect(subtotal(consultar(rs, c)).balance).toBe(-2500)
  })

  it('copia con tabuladores y suma lo seleccionado', () => {
    const g = cajaDe({ a: 1, b: 0, c: 4, d: 3 })
    expect(copiar(rs, g)).toBe('\t100,00\r\n25,00\t')
    expect(totales(rs, g)).toEqual({ recuento: 2, suma: 12500 })
    expect(totales(rs, caja(0, 3))).toEqual({ recuento: 3, suma: null })
  })
})
