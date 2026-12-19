import type { CambioDia, PaseSinPar } from '../lib/armar'
import type { CuentaPropia } from '../lib/clasificar'
import { aFechaAr, formatoARS } from '../lib/texto'
import { SelectorCategoria } from './SelectorCategoria'

type Props = {
  cambios: CambioDia[]
  sinPar: PaseSinPar[]
  propias: CuentaPropia[]
  categorias: string[]
  onFijar: (cbu: string, categoria: string) => void
  onCategoria: (id: string, categoria: string) => void
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export function Controles(p: Props) {
  const pases = p.categorias.filter((c) => /^pase/i.test(c))
  const dudosas = p.propias.filter((c) => !c.segura)
  const firmes = p.propias.filter((c) => c.segura)

  const cuenta = (c: CuentaPropia) => (
    <li key={c.cbu} className="flex flex-wrap items-center gap-3 py-2 text-xs">
      <div className="min-w-48 flex-1">
        <p className="amount font-medium">CBU {c.cbu}</p>
        <p className="text-muted">{c.opciones.map((o) => `${o.categoria} (${o.veces})`).join(' · ')}</p>
      </div>
      <div className="w-52">
        <SelectorCategoria
          valor={c.categoria}
          categorias={pases}
          etiqueta={`Pase del CBU ${c.cbu}`}
          onElegir={(cat) => p.onFijar(c.cbu, cat)}
        />
      </div>
      {!c.segura && (
        <button type="button" className="btn" onClick={() => p.onFijar(c.cbu, c.categoria)}>
          Confirmar
        </button>
      )}
    </li>
  )

  return (
    <>
      {dudosas.length > 0 && (
        <section className="card px-4 py-3.5">
          <h2 className="text-[13px] font-semibold">¿Qué pase es esta cuenta propia?</h2>
          <p className="mt-0.5 text-xs text-muted">
            Figura con distintas categorías. Lo que elijas se aplica a todos sus movimientos y queda para la próxima.
          </p>
          <ul className="mt-1 divide-y divide-line">{dudosas.map(cuenta)}</ul>
        </section>
      )}

      {p.sinPar.length > 0 && (
        <section className="card px-4 py-3.5">
          <h2 className="text-[13px] font-semibold">Pases sin contrapartida</h2>
          <ul className="mt-1 divide-y divide-line text-xs">
            {p.sinPar.map(({ pase, candidato }) => (
              <li key={pase.id} className="flex flex-wrap items-center gap-3 py-2">
                <p className="min-w-60 flex-1">
                  <span className="font-medium">
                    {aFechaAr(pase.dia)} · {pase.hoja.trim()} · {pase.categoria} ·{' '}
                    <span className="amount">{formatoARS(pase.monto)}</span>
                  </span>
                  <span className="block text-muted">
                    {candidato
                      ? `En ${candidato.hoja.trim()} hay un movimiento por el mismo importe, cargado como ${candidato.categoria ?? 'sin categoría'}.`
                      : 'No aparece en ninguna otra cuenta.'}
                  </span>
                </p>
                {candidato && (
                  <div className="w-52">
                    <SelectorCategoria
                      valor={candidato.categoria}
                      categorias={p.categorias}
                      etiqueta={`Categoría del movimiento en ${candidato.hoja}`}
                      onElegir={(c) => p.onCategoria(candidato.id, c)}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.cambios.length > 0 && (
        <section className="card px-4 py-3.5">
          <h2 className="text-[13px] font-semibold">Cambios en días ya informados</h2>
          <ul className="mt-1 divide-y divide-line text-xs">
            {p.cambios.map((c) => (
              <li key={`${c.dia}${c.hoja}`} className="flex flex-wrap items-center gap-x-3 py-2">
                <span className="min-w-60 flex-1">
                  <span className="font-medium">
                    {aFechaAr(c.dia)} · {c.hoja.trim()}
                  </span>{' '}
                  <span className="text-muted">
                    {[
                      c.agregados && plural(c.agregados, 'movimiento nuevo', 'movimientos nuevos'),
                      c.quitados && plural(c.quitados, 'ya no está', 'ya no están'),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </span>
                <span className="amount font-medium">
                  {c.cobranza > 0 ? '+' : ''}
                  {formatoARS(c.cobranza)} de cobranza
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {firmes.length > 0 && (
        <details className="card px-4 py-3.5">
          <summary className="cursor-pointer text-[13px] font-semibold">Cuentas propias ({firmes.length})</summary>
          <ul className="mt-1 divide-y divide-line">{firmes.map(cuenta)}</ul>
        </details>
      )}
    </>
  )
}
