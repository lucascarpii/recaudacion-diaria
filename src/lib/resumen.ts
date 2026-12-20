import type { CuentaArmada } from './armar'
import { esCobranza, esPase, porCategoria } from './planilla'
import { NOMBRE_FORMATO } from './tipos'

/** Lo que cuenta la hoja Resumen. Todo en centavos. */

export type DiaResumen = {
  /** aaaa-mm-dd */
  dia: string
  cobranza: number
  cobros: number
}

export type BancoResumen = {
  nombre: string
  cobranza: number
  /** Cobranza de cada dia del mes, en el mismo orden que `dias`. */
  porDia: number[]
  saldo: number | null
}

export type Salida = { categoria: string; importe: number; movimientos: number }

export type DatosResumen = {
  total: number
  cobros: number
  dias: DiaResumen[]
  bancos: BancoResumen[]
  salidas: Salida[]
  /** El ultimo dia con cobranza y el anterior, para comparar. */
  ultimo: DiaResumen | null
  previo: DiaResumen | null
  /** Saldo inicial mas movimientos da el saldo del banco en todas las cuentas con extracto. */
  saldosOk: boolean
}

/** Calfpay son varias cuentas pero un solo banco, igual que en la columna Banco del Consolidado. */
const nombreBanco = ({ cuenta }: CuentaArmada) =>
  cuenta.formato === 'calfpay' ? NOMBRE_FORMATO.calfpay : cuenta.hoja.trim()

export function resumir(cuentas: CuentaArmada[], mes: string): DatosResumen {
  const [anio, m] = mes.split('-').map(Number)
  const largo = new Date(Date.UTC(anio, m, 0)).getUTCDate()
  const dias = Array.from(
    { length: largo },
    (_, i): DiaResumen => ({ dia: `${mes}-${String(i + 1).padStart(2, '0')}`, cobranza: 0, cobros: 0 }),
  )
  const bancos = new Map<string, BancoResumen>()
  for (const c of cuentas) {
    const nombre = nombreBanco(c)
    const b = bancos.get(nombre) ?? { nombre, cobranza: 0, porDia: dias.map(() => 0), saldo: null }
    bancos.set(nombre, b)
    if (c.saldoFinal !== null) b.saldo = (b.saldo ?? 0) + c.saldoFinal
    for (const f of c.filas) {
      if (!esCobranza(f.categoria ?? '')) continue
      const i = Number(f.dia.slice(8, 10)) - 1
      b.cobranza += f.monto
      b.porDia[i] += f.monto
      dias[i].cobranza += f.monto
      dias[i].cobros++
    }
  }
  const conCobranza = dias.filter((d) => d.cobros > 0)
  const conExtracto = cuentas.filter((c) => c.archivos.length > 0 && c.saldoFinal !== null)
  return {
    total: dias.reduce((a, d) => a + d.cobranza, 0),
    cobros: dias.reduce((a, d) => a + d.cobros, 0),
    dias,
    bancos: [...bancos.values()].sort((a, b) => b.cobranza - a.cobranza),
    // Los pases no son un gasto: es plata propia que cambia de cuenta.
    salidas: porCategoria(cuentas)
      .filter((r) => r.importe < 0 && !esCobranza(r.categoria) && !esPase(r.categoria))
      .map((r) => ({ categoria: r.categoria, importe: -r.importe, movimientos: r.movimientos }))
      .sort((a, b) => b.importe - a.importe),
    ultimo: conCobranza.at(-1) ?? null,
    previo: conCobranza.at(-2) ?? null,
    saldosOk:
      conExtracto.length > 0 &&
      conExtracto.every(
        (c) =>
          c.saldoInicial !== null &&
          !c.sinInicial &&
          c.filas.reduce((a, f) => a + f.monto, c.saldoInicial) === c.saldoFinal,
      ),
  }
}

/** Cuanto vario respecto del dia anterior, en porcentaje entero. Null si no hay con que comparar. */
export const variacion = (ultimo: DiaResumen, previo: DiaResumen): number | null =>
  previo.cobranza > 0 ? Math.round((ultimo.cobranza / previo.cobranza - 1) * 100) : null

/** Escala del grafico: pocas lineas, en numeros redondos (1, 2 o 5 seguido de ceros). */
export function escala(maximo: number): { tope: number; paso: number } {
  if (maximo <= 0) return { tope: 1, paso: 1 }
  const base = 10 ** Math.floor(Math.log10(maximo / 4))
  const paso = [1, 2, 5, 10].map((x) => x * base).find((p) => maximo / p <= 7)!
  return { tope: Math.ceil(maximo / paso) * paso, paso }
}
