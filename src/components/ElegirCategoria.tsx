import { useState } from 'react'

import { normalizar } from '../lib/texto'
import { Categoria } from './Categoria'

type Props = {
  categorias: { nombre: string; veces: number }[]
  actual: string | null
  inicial: string
  onElegir: (c: string) => void
}

/** Lista con buscador: se escribe, Enter elige. Arriba van la actual y las mas usadas. */
export function ElegirCategoria({ categorias, actual, inicial, onElegir }: Props) {
  const [q, setQ] = useState(inicial)
  const [i, setI] = useState(0)
  const b = normalizar(q)
  const empieza = (c: string) => Number(normalizar(c).startsWith(b))
  const opciones = categorias
    .filter((c) => normalizar(c.nombre).includes(b))
    .sort(
      (x, y) =>
        Number(y.nombre === actual) - Number(x.nombre === actual) ||
        empieza(y.nombre) - empieza(x.nombre) ||
        y.veces - x.veces,
    )
  const nueva = b && !categorias.some((c) => normalizar(c.nombre) === b) ? q.trim() : null
  const total = opciones.length + (nueva ? 1 : 0)
  const elegir = (n: number) => {
    const c = opciones[n]?.nombre ?? nueva
    if (c) onElegir(c)
  }

  return (
    <>
      <input
        autoFocus
        role="combobox"
        aria-label="Elegir Concepto2"
        aria-expanded
        aria-controls="categorias"
        aria-activedescendant={total ? `cat-${i}` : undefined}
        className="field mb-1 w-full"
        placeholder="Escribí para buscar"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setI(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            const n = Math.max(0, Math.min(total - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))
            setI(n)
            document.getElementById(`cat-${n}`)?.scrollIntoView({ block: 'nearest' })
          } else if (e.key === 'Enter' || e.key === 'Tab') elegir(i)
          else return
          e.preventDefault()
        }}
      />
      <div id="categorias" role="listbox" aria-label="Categorías" className="max-h-60 overflow-auto">
        {opciones.map((c, n) => (
          <button
            key={c.nombre}
            id={`cat-${n}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={n === i}
            className="pop-item"
            onClick={() => elegir(n)}
          >
            <Categoria valor={c.nombre} />
            <span className="amount ml-auto text-[11px] text-muted">{c.veces || ''}</span>
          </button>
        ))}
        {nueva && (
          <button
            id={`cat-${opciones.length}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={i === opciones.length}
            className="pop-item"
            onClick={() => elegir(opciones.length)}
          >
            Crear «{nueva}»
          </button>
        )}
      </div>
    </>
  )
}
