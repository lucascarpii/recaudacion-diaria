import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'

import type { Concepto, Modo, Signo } from '../lib/conceptos'
import { claveDe } from '../lib/conceptos'
import { comaDelNumerico } from '../lib/numerico'
import { aCentavos, normalizar } from '../lib/texto'
import type { Formato } from '../lib/tipos'
import { NOMBRE_FORMATO } from '../lib/tipos'
import { Selector } from './Selector'
import { SelectorCategoria } from './SelectorCategoria'

type Props = {
  /** Null: uno nuevo. */
  original: Concepto | null
  formato: Formato
  lista: Concepto[]
  categorias: string[]
  onGuardar: (c: Concepto) => void
  onQuitar: () => void
  onCerrar: () => void
}

/** El formulario de un concepto, para agregar o cambiar. */
function FormConcepto({ original, lista, categorias, onGuardar, onQuitar, onCerrar, ...p }: Props) {
  const [formato, setFormato] = useState(original?.formato ?? p.formato)
  const [signo, setSigno] = useState<Signo>(original?.signo ?? '-')
  const [modo, setModo] = useState<Modo>(original?.modo ?? 'empieza')
  const [texto, setTexto] = useState(original?.texto ?? '')
  const [categoria, setCategoria] = useState(original?.categoria ?? null)
  const [preguntar, setPreguntar] = useState(
    typeof original?.preguntar === 'number' ? 'importe' : original?.preguntar ? 'siempre' : 'no',
  )
  const [importe, setImporte] = useState(
    typeof original?.preguntar === 'number' ? original.preguntar.toLocaleString('es-AR') : '',
  )

  const entrada = useRef<HTMLInputElement>(null)
  useEffect(() => {
    entrada.current?.focus()
  }, [])

  const pesos = (aCentavos(importe) ?? 0) / 100
  const borrador: Concepto = {
    formato,
    signo,
    modo,
    texto: texto.trim(),
    categoria: categoria ?? '',
    preguntar: preguntar === 'siempre' ? true : preguntar === 'importe' ? pesos : false,
  }
  const hayTexto = normalizar(texto) !== ''
  const repetido =
    hayTexto && lista.some((c) => claveDe(c) === claveDe(borrador) && !(original && claveDe(c) === claveDe(original)))
  const completo = hayTexto && !repetido && categoria && (preguntar !== 'importe' || pesos > 0)

  const guardar = (e: FormEvent) => {
    e.preventDefault()
    if (completo) onGuardar(borrador)
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={guardar}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCerrar()
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-muted">
          Banco
          <Selector
            className="text-ink"
            valor={formato}
            opciones={Object.entries(NOMBRE_FORMATO).map(([f, n]) => ({
              valor: f as Formato,
              texto: n,
            }))}
            onElegir={setFormato}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-muted">
          Movimiento
          <Selector
            className="text-ink"
            valor={signo}
            opciones={[
              { valor: '-', texto: 'Débito' },
              { valor: '+', texto: 'Crédito' },
            ]}
            onElegir={setSigno}
          />
        </label>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="texto-concepto" className="text-muted">
          Si el concepto del banco
        </label>
        <div className="flex gap-2">
          <Selector
            etiqueta="Cómo se compara"
            className="w-36"
            valor={modo}
            opciones={[
              { valor: 'empieza', texto: 'Empieza con' },
              { valor: 'contiene', texto: 'Contiene' },
            ]}
            onElegir={setModo}
          />
          <input
            id="texto-concepto"
            ref={entrada}
            className="field min-w-0 flex-1"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </div>
        {repetido && (
          <p role="alert" className="text-xs text-error">
            Ese texto ya está en la lista para este banco y movimiento. Cambiá ese concepto o escribí más texto.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-muted">Va a Concepto2</span>
        <SelectorCategoria valor={categoria} categorias={categorias} etiqueta="Concepto2" onElegir={setCategoria} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-muted">Pedir revisión</span>
        <div className="flex items-center gap-2">
          <Selector
            etiqueta="Pedir revisión"
            className="w-52"
            valor={preguntar}
            opciones={[
              { valor: 'no', texto: 'No, ponerlo solo' },
              { valor: 'siempre', texto: 'Siempre' },
              { valor: 'importe', texto: 'Si supera un importe' },
            ]}
            onElegir={setPreguntar}
          />
          {preguntar === 'importe' && (
            <input
              aria-label="Importe en pesos"
              inputMode="decimal"
              placeholder="Importe en pesos"
              className="field amount w-44 text-right"
              value={importe}
              onChange={(e) => setImporte(e.target.value)}
              onKeyDown={(e) => comaDelNumerico(e, setImporte)}
            />
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {original && (
          <button type="button" className="btn text-error" onClick={onQuitar}>
            Quitar de la lista
          </button>
        )}
        <button type="button" className="btn ml-auto" onClick={onCerrar}>
          Cancelar
        </button>
        <button type="submit" className="btn-dark" disabled={!completo}>
          Guardar
        </button>
      </div>
    </form>
  )
}

/** Dialogo para agregar un concepto nuevo. */
export function EditarConcepto(p: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="titulo-concepto"
      className="m-auto w-[560px] max-w-[calc(100vw-32px)] rounded-[14px] border border-line bg-surface p-5 text-ink shadow-pop backdrop:bg-black/40"
      onClose={p.onCerrar}
    >
      <h2 id="titulo-concepto" className="mb-4 text-[15px] font-semibold">
        {p.original ? 'Cambiar concepto' : 'Agregar concepto'}
      </h2>
      <FormConcepto {...p} onCerrar={() => ref.current?.close()} />
    </dialog>
  )
}
