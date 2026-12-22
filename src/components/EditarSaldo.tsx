import { useState } from 'react'

import { comaDelNumerico } from '../lib/numerico'
import { aCentavos } from '../lib/texto'

type Props = {
  etiqueta: string
  /** Lo que se ve al abrir: el valor actual o la primera tecla que se apreto. */
  inicial: string
  /** Null: vacio, que vuelve al valor calculado. */
  onGuardar: (centavos: number | null) => void
}

/** Un importe escrito a mano: Enter lo guarda y vacio vuelve al calculado. */
export function EditarSaldo({ etiqueta, inicial, onGuardar }: Props) {
  const [q, setQ] = useState(inicial)
  const [error, setError] = useState(false)
  const guardar = () => {
    if (!q.trim()) return onGuardar(null)
    const c = aCentavos(q)
    if (c === null) return setError(true)
    onGuardar(c)
  }
  return (
    <>
      <input
        autoFocus
        inputMode="decimal"
        aria-label={etiqueta}
        aria-invalid={error}
        className="field amount w-full text-right"
        placeholder="Vacío: vuelve al calculado"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setError(false)
        }}
        onKeyDown={(e) => {
          if (
            comaDelNumerico(e, (v) => {
              setQ(v)
              setError(false)
            })
          )
            return
          if (e.key !== 'Enter') return
          e.preventDefault()
          guardar()
        }}
      />
      {error && (
        <p role="alert" className="mt-1 text-xs text-error">
          No es un importe.
        </p>
      )}
    </>
  )
}
