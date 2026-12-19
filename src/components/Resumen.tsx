import type { CuentaArmada } from '../lib/armar'
import { cobranzaDe } from '../lib/escribir'
import { cobranzaTotal, porCategoria } from '../lib/planilla'
import { formatoARS } from '../lib/texto'
import { Avisos } from './Avisos'
import { Categoria } from './Categoria'

const entero = (n: number) => (n ? n.toLocaleString('es-AR') : '')
const enlace = 'text-left underline decoration-line underline-offset-4 hover:decoration-ink'

/** La hoja Resumen: cobranza por banco. Cada cuenta lleva a su hoja. */
export function Resumen({ cuentas, onCuenta }: { cuentas: CuentaArmada[]; onCuenta: (hoja: string) => void }) {
  const revisar = (c: CuentaArmada) => c.filas.filter((f) => f.estado === 'revisar').length
  return (
    <div className="card overflow-x-auto">
      <table className="tabla">
        <thead>
          <tr>
            <th scope="col">Banco</th>
            <th scope="col" className="num">Importe</th>
            <th scope="col" className="num">Saldo final</th>
            <th scope="col" className="num">Movimientos</th>
            <th scope="col" className="num">Para revisar</th>
          </tr>
        </thead>
        <tbody>
          {cuentas.map((c) => (
            <tr key={c.cuenta.hoja}>
              <th scope="row">
                <button type="button" className={enlace} onClick={() => onCuenta(c.cuenta.hoja)}>
                  {c.cuenta.hoja.trim()}
                </button>
                {c.avisos.length > 0 && (
                  <div className="mt-1">
                    <Avisos avisos={c.avisos} />
                  </div>
                )}
              </th>
              <td className="num">{formatoARS(cobranzaDe(c))}</td>
              <td className="num text-muted">{c.saldoFinal === null ? '' : formatoARS(c.saldoFinal)}</td>
              <td className="num text-muted">{entero(c.filas.length)}</td>
              <td className="num text-revisar">{entero(revisar(c))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="font-semibold">
          <tr>
            <th scope="row">Total cobranza</th>
            <td className="num">{formatoARS(cobranzaTotal(cuentas))}</td>
            <td />
            <td className="num">{entero(cuentas.reduce((a, c) => a + c.filas.length, 0))}</td>
            <td className="num">{entero(cuentas.reduce((a, c) => a + revisar(c), 0))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/** La hoja INFORME: suma por Concepto2. Cada renglon abre sus movimientos. */
export function InformeCategorias({ cuentas, onCategoria }: { cuentas: CuentaArmada[]; onCategoria: (c: string) => void }) {
  return (
    <div className="card max-w-3xl overflow-x-auto">
      <table className="tabla">
        <thead>
          <tr>
            <th scope="col">Concepto2</th>
            <th scope="col" className="num">Suma de Importe</th>
            <th scope="col" className="num">Movimientos</th>
            <th scope="col" className="num">Para revisar</th>
          </tr>
        </thead>
        <tbody>
          {porCategoria(cuentas).map((r) => (
            <tr key={r.categoria}>
              <th scope="row">
                <button type="button" className={enlace} onClick={() => onCategoria(r.categoria)}>
                  {r.categoria ? <Categoria valor={r.categoria} /> : 'Sin categoría'}
                </button>
              </th>
              <td className="num">{formatoARS(r.importe)}</td>
              <td className="num text-muted">{entero(r.movimientos)}</td>
              <td className="num text-revisar">{entero(r.revisar)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
