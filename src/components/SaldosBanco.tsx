import { useState } from 'react'

import type { ControlSaldo, SaldosBanco as Saldos } from '../lib/saldos'
import { aCentavos, formatoARS } from '../lib/texto'

type Props = {
  controles: ControlSaldo[]
  /** Hojas cuyo saldo inicial falta: ahi se ofrece el sugerido. */
  sinInicial: Set<string>
  /** Hojas cuyo saldo inicial ya se tomo del banco. */
  deBanco: Set<string>
  onSaldo: (hoja: string, centavos: number | null) => void
  onUsarInicial: (hoja: string, centavos: number | null) => void
}

const plata = (n: number | null) => (n === null ? '' : formatoARS(n))

function Campo({ hoja, valor, onSaldo }: { hoja: string; valor: number | null; onSaldo: Props['onSaldo'] }) {
  const [texto, setTexto] = useState<string | null>(null)
  const confirmar = () => {
    if (texto === null) return
    const t = texto.trim()
    if (!t) onSaldo(hoja, null)
    else {
      const c = aCentavos(t)
      if (c !== null) onSaldo(hoja, c)
    }
    setTexto(null)
  }
  return (
    <input
      aria-label={`Saldo del banco de ${hoja.trim()}`}
      inputMode="decimal"
      placeholder="Saldo del home banking"
      className="amount h-8 w-full rounded-md border border-line bg-surface px-2 text-right"
      value={texto ?? plata(valor)}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={confirmar}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

/** Compara cada cuenta con el saldo del home banking (o la imagen del contador). */
export function SaldosBanco({ controles, sinInicial, deBanco, onSaldo, onUsarInicial }: Props) {
  const cargados = controles.filter((c) => c.banco !== null)
  const malos = cargados.filter((c) => c.diferencia !== 0)
  return (
    <section className="min-w-0 flex-[1_1_640px]">
      <h3 className="text-[15px] font-semibold">Saldos contra el banco</h3>
      <p className="mt-1 mb-3 font-normal text-muted">
        {!cargados.length
          ? 'Cargá el saldo que ves en cada home banking (o el de la imagen del contador) y se compara con la planilla.'
          : malos.length
            ? `${malos.length === 1 ? '1 cuenta no da' : `${malos.length} cuentas no dan`} con el banco.`
            : 'Todas las cuentas cargadas dan con el banco.'}
      </p>
      <table className="w-full text-xs">
        <thead className="text-muted">
          <tr>
            <th className="h-6 text-left font-normal">Cuenta</th>
            <th className="w-48 text-right font-normal">Saldo del banco</th>
            <th className="text-right font-normal">Saldo de la planilla</th>
            <th className="text-right font-normal">Diferencia</th>
            <th className="text-right font-normal">Inicial sugerido</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {controles.map((c) => (
            <tr key={c.hoja}>
              <td className="py-1.5 pr-3">{c.hoja.trim()}</td>
              <td className="py-1.5 pl-2">
                <Campo hoja={c.hoja} valor={c.banco} onSaldo={onSaldo} />
              </td>
              <td className="amount py-1.5 pl-3 text-right text-muted">{plata(c.planilla)}</td>
              <td
                className={`amount py-1.5 pl-3 text-right ${c.diferencia === null ? '' : c.diferencia === 0 ? 'text-cobranza' : 'text-error'}`}
              >
                {c.diferencia === null ? '' : c.diferencia === 0 ? 'Da' : formatoARS(c.diferencia)}
              </td>
              <td className="py-1.5 pl-3 text-right">
                {c.inicialSugerido !== null && (
                  <span className="inline-flex items-center justify-end gap-2">
                    <span className="amount text-muted">{formatoARS(c.inicialSugerido)}</span>
                    {deBanco.has(c.hoja) ? (
                      <button type="button" className="btn" onClick={() => onUsarInicial(c.hoja, null)}>
                        Quitar
                      </button>
                    ) : (
                      (sinInicial.has(c.hoja) || c.diferencia !== 0) && (
                        <button type="button" className="btn" onClick={() => onUsarInicial(c.hoja, c.inicialSugerido)}>
                          Usar
                        </button>
                      )
                    )}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 font-normal text-muted">
        El saldo inicial sugerido es el del banco menos los movimientos del mes. Los saldos se guardan solo en este
        navegador.
      </p>
    </section>
  )
}
