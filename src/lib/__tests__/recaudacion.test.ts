import { describe, expect, it } from 'vitest'
import { utils, write } from 'xlsx'

import { armarInforme, cadena, pasesSinPar, reconocerCuenta } from '../armar'
import { CUENTAS } from '../bancos'
import { cobranzaDe, escribirLibro } from '../escribir'
import { esLibro, leerExtracto, leerLibro } from '../leer'
import { descargadoEl, mesDeTrabajo } from '../mes'
import { plantilla } from '../plantilla'
import { aCentavos } from '../texto'

// Todo inventado: ningun CUIT, CBU, nombre ni importe es real.
const PROPIO = '30111111118'
const CBU_A = '0000000000000000000001'
const CBU_B = '0000000000000000000002'

type Mov = { dia: string; concepto: string; cpbte: number; monto: number; cod: number; cat: string }
const cobro = (dia: string, cpbte: number, monto: number): Mov =>
  ({ dia, concepto: 'Cobro con QR', cpbte, monto, cod: 1, cat: 'Cobranza' })
const pase = (dia: string, cpbte: number, monto: number, cbu: string, cat: string): Mov =>
  ({ dia, concepto: `Transf. ${PROPIO}-VAR-EMPRESA CBU Destino: ${cbu}`, cpbte, monto, cod: 2, cat })

const xlsx = (hojas: Record<string, unknown[][]>): Uint8Array => {
  const wb = utils.book_new()
  for (const [n, f] of Object.entries(hojas)) utils.book_append_sheet(wb, utils.aoa_to_sheet(f), n)
  return new Uint8Array(write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer)
}

const COLS = ['Fecha', 'Concepto', 'Nro.Cpbte.', 'Débito', 'Crédito', 'Saldo', 'Cód.']
const conSaldo = (ms: Mov[], inicial = 1000) => {
  let saldo = inicial
  return ms.map((m) => {
    saldo += m.monto
    const fecha = m.dia.split('-').reverse().join('/')
    return [fecha, m.concepto, m.cpbte, Math.max(-m.monto, 0), Math.max(m.monto, 0), saldo, m.cod]
  })
}
const hoja = (ms: Mov[]) => [
  [...COLS, 'Concepto2', 'Aux', 'Importe', 'Aux2', 'Banco', 'Saldo2'],
  [null, null, null, null, null, null, null, 'Saldo inicial', '0-', 1000, null, 'Banco Uno', 1000],
  ...conSaldo(ms).map((f, i) => [...f, ms[i].cat, '1-', ms[i].monto, null, 'Banco Uno', null]),
]
const libro = (nombre: string, hojas: Record<string, Mov[]>) =>
  leerLibro(
    nombre,
    xlsx({ ...Object.fromEntries(Object.entries(hojas).map(([n, m]) => [n, hoja(m)])), Consolidado: [['x']] }),
  )
// El banco entrega lo mas nuevo arriba.
const extracto = (nombre: string, ms: Mov[]) => leerExtracto(nombre, xlsx({ h: [COLS, ...conSaldo(ms).reverse()] }))

const DIAS = ['2030-05-02', '2030-05-03', '2030-05-06', '2030-05-07']
const previos = DIAS.map((d, i) => cobro(d, i + 1, 100 + i))

describe('lectura', () => {
  it('entiende importes con formato argentino', () => {
    expect(aCentavos('1.234.567,89')).toBe(123456789)
    expect(aCentavos('-$ 10,50')).toBe(-1050)
    expect(aCentavos(0.1 + 0.2)).toBe(30)
  })

  it('distingue un Recaudación de un extracto', () => {
    expect(esLibro('a.xlsx', xlsx({ Consolidado: [['x']] }))).toBe(true)
    expect(esLibro('a.xlsx', xlsx({ h: [COLS] }))).toBe(false)
  })

  it('lee el CSV de Calfpay', () => {
    const csv =
      'Fecha;Monto;Concepto;Balance Anterior;Balance Resultante\n"02/05/2030 10:00";"1.500,25";"Cobro; con punto y coma";"0,00";"1.500,25"\n'
    const e = leerExtracto('b.csv', new TextEncoder().encode(csv))
    expect(e.formato).toBe('calfpay')
    expect(e.movimientos).toHaveLength(1)
    expect(e.movimientos[0]).toMatchObject({ dia: '2030-05-02', monto: 150025, concepto: 'Cobro; con punto y coma' })
  })

  it('rechaza un archivo desconocido', () => {
    expect(() => leerExtracto('x.csv', new TextEncoder().encode('a;b\n1;2'))).toThrow(/No reconozco/)
  })
})

describe('informe del mes', () => {
  const base = libro('base', { 'Cre 184-1': previos })
  const correr = (ms: Mov[], libros = [base], fijas = {}) =>
    armarInforme(libros, [{ extracto: extracto('e.xls', ms), hoja: 'Cre 184-1' }], '2030-05', fijas)

  it('una acreditacion tardia entra en su dia y queda avisada', () => {
    const tarde = cobro('2030-05-03', 99, 5000)
    const nuevo = cobro('2030-05-08', 100, 70)
    const r = correr([previos[0], previos[1], tarde, previos[2], previos[3], nuevo])
    expect(r.cuentas[0].filas).toHaveLength(6)
    expect(r.cuentas[0].filas.filter((f) => f.nuevo)).toHaveLength(2)
    expect(cobranzaDe(r.cuentas[0])).toBe((406 + 5000 + 70) * 100)
    expect(r.cambios).toEqual([{ dia: '2030-05-03', hoja: 'Cre 184-1', agregados: 1, quitados: 0, cobranza: 500000 }])
    expect(r.cuentas[0].avisos).toEqual([])
  })

  it('conserva la categoria corregida a mano', () => {
    const corregido = { ...previos[2], cat: 'Pagos' }
    const l = libro('l', { 'Cre 184-1': [previos[0], previos[1], corregido, previos[3]] })
    expect(correr(previos, [l]).cuentas[0].filas[2]).toMatchObject({ categoria: 'Pagos', estado: 'previa' })
  })

  it('avisa si falta un movimiento en el medio', () => {
    const e = extracto('e.xls', previos)
    expect(cadena(e.movimientos)?.cortes).toBe(0)
    expect(cadena(e.movimientos.filter((m) => m.cpbte !== '2'))?.cortes).toBe(1)
  })

  it('si el extracto no arranca el dia 1, completa con lo ya informado', () => {
    const e = extracto('e.xls', previos)
    const corto = { ...e, movimientos: e.movimientos.filter((m) => m.cpbte !== '1') }
    const r = armarInforme([base], [{ extracto: corto, hoja: 'Cre 184-1' }], '2030-05').cuentas[0]
    expect(r.filas).toHaveLength(4)
    expect(r.avisos).toEqual([])
  })

  it('si falta un extracto quedan los movimientos que ya estaban', () => {
    const dos = libro('dos', { 'Cre 184-1': previos, 'Cre 597-2': [cobro('2030-05-02', 50, 9)] })
    const r = armarInforme([dos], [{ extracto: extracto('e.xls', previos), hoja: 'Cre 184-1' }], '2030-05')
    expect(r.cuentas[1].filas).toHaveLength(1)
    expect(r.cuentas[1].avisos).toEqual([])
    expect(r.cambios).toEqual([])
  })

  it('en un mes nuevo, sin extracto no arrastra movimientos del mes anterior', () => {
    const r = armarInforme([base], [], '2030-06')
    expect(r.cuentas.every((c) => c.filas.length === 0)).toBe(true)
  })

  it('reconoce la cuenta por contenido aunque el archivo se llame distinto', () => {
    const dos = libro('dos', { 'Cre 184-1': previos, 'Cre 597-2': [cobro('2030-05-02', 50, 9)] })
    expect(reconocerCuenta(extracto('descarga (7).xls', previos), [dos])).toBe('Cre 184-1')
    expect(reconocerCuenta(extracto('descarga.xls', [cobro('2030-05-04', 77, 1)]), [dos])).toBeNull()
    expect(reconocerCuenta(extracto('SaldMovs_CC$-093-000184-1_x.xls', previos), [])).toBe('Cre 184-1')
  })
})

describe('cuentas propias', () => {
  const historial = [
    ...previos,
    pase('2030-05-02', 10, -10, CBU_A, 'Pase a'),
    pase('2030-05-03', 11, -11, CBU_A, 'Pase a'),
    pase('2030-05-06', 12, -12, CBU_A, 'Pagos'),
    pase('2030-05-06', 13, -13, CBU_B, 'Pase b'),
    pase('2030-05-07', 14, -14, CBU_B, 'Pase c'),
  ]
  const l = libro('l', { 'Cre 184-1': historial })
  const correr = (ms: Mov[], fijas = {}) =>
    armarInforme([l], [{ extracto: extracto('e.xls', ms), hoja: 'Cre 184-1' }], '2030-05', fijas).cuentas[0].filas

  it('corrige un pase que habia quedado como pago', () => {
    expect(correr(historial).find((f) => f.cpbte === '12')).toMatchObject({ categoria: 'Pase a', anterior: 'Pagos', estado: 'auto' })
  })

  it('si figura con pases distintos pregunta, y respeta lo elegido', () => {
    const nuevo = pase('2030-05-08', 20, -20, CBU_B, '')
    expect(correr([...historial, nuevo]).at(-1)).toMatchObject({ estado: 'revisar' })
    expect(correr([...historial, nuevo], { [CBU_B]: 'Pase c' }).at(-1)).toMatchObject({
      categoria: 'Pase c',
      estado: 'auto',
    })
  })

  it('nunca sugiere cobranza para plata propia sin antecedentes', () => {
    const entra = { ...cobro('2030-05-08', 30, 999), concepto: `Cobro con QR ${PROPIO} EMPRESA` }
    expect(correr([...historial, entra]).at(-1)).toMatchObject({ categoria: null, estado: 'revisar' })
  })

  it('señala la contrapartida mal cargada', () => {
    const M = 2_000_000
    const dos = libro('dos', {
      'Cre 184-1': [...previos, pase('2030-05-02', 1, -M, CBU_A, 'Pase dos')],
      'Cre 597-2': [cobro('2030-05-02', 60, M)],
    })
    const r = pasesSinPar(armarInforme([dos], [], '2030-05').cuentas)
    expect(r).toHaveLength(1)
    expect(r[0].candidato).toMatchObject({ hoja: 'Cre 597-2', categoria: 'Cobranza' })
  })
})

describe('sin ningun Recaudación anterior', () => {
  const mov = (concepto: string, cpbte: number, monto: number): Mov => ({ dia: '2030-05-02', concepto, cpbte, monto, cod: 7, cat: '' })
  const cbu = (banco: string) => `${banco}${'1'.repeat(19)}`
  const ms = [
    mov('Transf. Interbanking - Distinto Titular Ord.:30222222229-CLIENTE', 1, 500),
    mov('Impuesto Ley 25.413 Ali Gral s/Creditos', 2, -3),
    mov(`Transf.Inmediata e/Ctas.Igual Tit.O/Bco ${PROPIO}-VAR-EMPRESA CBU Destino: ${cbu('413')}`, 3, -100),
    mov(`Transferencia recibida MEP Cuit/l:${PROPIO}-EMPRESA`, 4, 900),
    mov(`Transf.Inmediata e/Ctas.Igual Tit.O/Bco ${PROPIO}-VAR-EMPRESA CBU Destino: ${cbu('999')}`, 5, -50),
    mov('Transf.Inmediata e/Ctas.Dist Tit.O/Bco 30222222229-FAC-PROVEEDOR', 6, -20),
    mov('Algo que el banco nunca escribio', 7, -1),
  ]
  const porCpbte = (a: { cpbte: string }, b: { cpbte: string }) => Number(a.cpbte) - Number(b.cpbte)
  const informe = armarInforme([], [{ extracto: extracto('e.xls', ms), hoja: 'Cre 184-1' }], '2030-05')

  it('categoriza por el concepto del banco y por el banco del CBU', () => {
    expect([...informe.cuentas[0].filas].sort(porCpbte).map((f) => [f.categoria, f.estado])).toEqual([
      ['Cobranza', 'auto'],
      ['Ley 25413', 'auto'],
      ['Pase montemar', 'auto'],
      ['Pase montemar', 'auto'],
      [null, 'revisar'],
      ['Pagos', 'auto'],
      [null, 'revisar'],
    ])
  })

  it('escribe la planilla base y se puede volver a leer', () => {
    const cuentas = informe.cuentas.map((c) => ({
      ...c,
      filas: c.filas.map((f) => ({ ...f, categoria: f.categoria ?? 'Pagos' })),
    }))
    const l = leerLibro('r.xlsx', escribirLibro(plantilla(), { ...informe, cuentas }))
    expect(l.mes).toBe('2030-05')
    expect(l.cuentas.map((c) => c.hoja)).toEqual(CUENTAS.map((c) => c.hoja))
    expect(l.cuentas.map((c) => c.movimientos.length)).toEqual([7, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect([...l.cuentas[0].movimientos].sort(porCpbte)[2]).toMatchObject({ categoria: 'Pase montemar', monto: -10000 })
  })
})

describe('mes de trabajo', () => {
  const en = (dia: string, descargado: string) => ({ extracto: extracto('e.xls', [cobro(dia, 1, 10)]), descargado })

  it('lee la fecha de descarga del nombre, y si no usa la del archivo', () => {
    const d = new Date(2030, 4, 9)
    expect(descargadoEl('SaldMovs_CC$-093-000184-1_11-06-2030.xls', d)).toBe('2030-06-11')
    expect(descargadoEl('movimientos - 2030-06-11T073423.452.xls', d)).toBe('2030-06-11')
    expect(descargadoEl('movimientos_billetera_20300619_1223.csv (1).csv', d)).toBe('2030-06-19')
    expect(descargadoEl('Ultimos movimientos (99).xls', d)).toBe('2030-05-09')
  })

  it('una cuenta que solo trae movimientos del mes anterior no cambia el mes', () => {
    expect(mesDeTrabajo([en('2030-04-27', '2030-05-16')])).toBe('2030-05')
    expect(mesDeTrabajo([en('2030-04-27', '2030-05-16'), en('2030-05-15', '2030-05-16')])).toBe('2030-05')
  })

  it('el dia 1 todavia se trabaja el mes que cerro', () => {
    expect(mesDeTrabajo([en('2030-04-30', '2030-05-01'), en('2030-05-01', '2030-05-01')])).toBe('2030-04')
  })

  it('si varias cuentas solo traen un mes viejo, es ese', () => {
    expect(mesDeTrabajo([en('2030-04-30', '2030-06-10'), en('2030-04-29', '2030-06-10')])).toBe('2030-04')
  })

  it('avisa que falta el saldo inicial solo si no lo trae nadie', () => {
    const mayo = [cobro('2030-05-02', 1, 10)]
    const falta = (libros: Parameters<typeof armarInforme>[0], ms: Mov[]) => {
      const c = armarInforme(libros, [{ extracto: extracto('e.xls', ms), hoja: 'Cre 184-1' }], '2030-05').cuentas[0]
      expect(c.avisos.some((x) => x.texto.startsWith('Falta el saldo inicial'))).toBe(c.sinInicial)
      return c.sinInicial
    }
    expect(falta([], mayo)).toBe(true)
    expect(falta([], [cobro('2030-04-30', 9, 5), ...mayo])).toBe(false)
    expect(falta([libro('may.xlsx', { 'Cre 184-1': mayo })], mayo)).toBe(false)
    expect(falta([libro('abr.xlsx', { 'Cre 184-1': [cobro('2030-04-30', 9, 5)] })], mayo)).toBe(false)
    expect(falta([libro('mar.xlsx', { 'Cre 184-1': [cobro('2030-03-30', 9, 5)] })], mayo)).toBe(true)
  })

  it('los movimientos de otros meses no entran ni generan avisos', () => {
    const ms = [cobro('2030-04-27', 1, 10), cobro('2030-05-09', 2, 20)]
    const c = armarInforme([], [{ extracto: extracto('e.xls', ms), hoja: 'Cre 184-1' }], '2030-05').cuentas[0]
    expect(c.filas).toHaveLength(1)
    expect(c.avisos).toEqual([])
  })
})

describe('control de lo que ya estaba categorizado', () => {
  const gasto = (dia: string, cpbte: number, concepto: string, cat: string): Mov =>
    ({ dia, concepto, cpbte, monto: -50, cod: 3, cat })
  const l = libro('l', {
    'Cre 184-1': [
      gasto('2030-05-02', 1, 'Impuesto Ley 25.413 s/Creditos', 'Pagos'),
      gasto('2030-05-03', 2, 'Impuesto Ley 25.413 s/Debitos', 'Ley 25413'),
      gasto('2030-05-06', 3, 'Concepto que la lista no conoce', 'Pagos'),
    ],
  })
  const filas = () => armarInforme([l], [], '2030-05').cuentas[0].filas

  it('marca la etiqueta que no coincide con el concepto del banco, sin cambiarla', () => {
    expect(filas()[0]).toMatchObject({
      categoria: 'Pagos',
      estado: 'revisar',
      motivo: 'Figura como Pagos, pero el concepto del banco indica Ley 25413',
    })
  })

  it('deja como estaban las que coinciden o que la lista no conoce', () => {
    expect(filas().slice(1).map((f) => f.estado)).toEqual(['previa', 'previa'])
  })
})
