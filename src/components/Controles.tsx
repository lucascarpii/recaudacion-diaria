import type { PaseSinPar } from '../lib/armar'
import type { CuentaPropia } from '../lib/clasificar'
import { aFechaAr, formatoARS } from '../lib/texto'
import { SelectorCategoria } from './SelectorCategoria'

type PropsPropias = {
  cuentas: CuentaPropia[]
  categorias: string[]
  onFijar: (cbu: string, categoria: string) => void
}

/** Que pase lleva cada cuenta propia. Las dudosas piden confirmar. */
export function CuentasPropias({ cuentas, categorias, onFijar }: PropsPropias) {
  const pases = categorias.filter((c) => /^pase/i.test(c))
  return (
    <ul className="divide-y divide-line">
      {cuentas.map((c) => (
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
              onElegir={(cat) => onFijar(c.cbu, cat)}
            />
          </div>
          {!c.segura && (
            <button type="button" className="btn" onClick={() => onFijar(c.cbu, c.categoria)}>
              Confirmar
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

type PropsPases = {
  pases: PaseSinPar[]
  categorias: string[]
  onCategoria: (id: string, categoria: string) => void
}

/** Pases que salieron de una cuenta y no entraron en otra. */
export function PasesSinPar({ pases, categorias, onCategoria }: PropsPases) {
  return (
    <ul className="divide-y divide-line text-xs">
      {pases.map(({ pase, candidato }) => (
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
                categorias={categorias}
                etiqueta={`Categoría del movimiento en ${candidato.hoja}`}
                onElegir={(c) => onCategoria(candidato.id, c)}
              />
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
