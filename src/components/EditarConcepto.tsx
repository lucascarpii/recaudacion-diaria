import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'

import type { Concepto, Modo, Signo } from '../lib/conceptos'
import { claveDe } from '../lib/conceptos'
import { aCentavos, normalizar } from '../lib/texto'
import type { Formato } from '../lib/tipos'
import { NOMBRE_FORMATO } from '../lib/tipos'
import { SelectorCategoria } from './SelectorCategoria'

type Props = {
  /** Null: uno nuevo. */
  original: Concepto | null
  formato: Formato
  lista: Concepto[]
  categorias: string[]
  /** Los textos del mes que le tocarian a este concepto, con la lista ya cambiada. */
  probar: (c: Concepto, original: Concepto | null) => string[]
  onGuardar: (c: Concepto) => void
  onQuitar: () => void
  onCerrar: () => void
}

export function EditarConcepto({ original, lista, categorias, probar, onGuardar, onQuitar, onCerrar, ...p }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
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
    ref.current?.showModal()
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
  const alcanza = hayTexto && !repetido ? probar(borrador, original) : []

  const guardar = (e: FormEvent) => {
    e.preventDefault()
    if (completo) onGuardar(borrador)
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="titulo-concepto"
      className="m-auto w-[560px] max-w-[calc(100vw-32px)] rounded-[14px] border border-line bg-surface p-5 text-ink shadow-pop backdrop:bg-black/40"
      onClose={onCerrar}
    >
      <form className="flex flex-col gap-4" onSubmit={guardar}>
        <h2 id="titulo-concepto" className="text-[15px] font-semibold">
          {original ? 'Cambiar concepto' : 'Agregar concepto'}
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-muted">
            Banco
            <select className="field text-ink" value={formato} onChange={(e) => setFormato(e.target.value as Formato)}>
              {Object.entries(NOMBRE_FORMATO).map(([f, n]) => (
                <option key={f} value={f}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-muted">
            Movimiento
            <select className="field text-ink" value={signo} onChange={(e) => setSigno(e.target.value as Signo)}>
              <option value="-">Débito</option>
              <option value="+">Crédito</option>
            </select>
          </label>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="texto-concepto" className="text-muted">
            Si el concepto del banco
          </label>
          <div className="flex gap-2">
            <select aria-label="Cómo se compara" className="field" value={modo} onChange={(e) => setModo(e.target.value as Modo)}>
              <option value="empieza">Empieza con</option>
              <option value="contiene">Contiene</option>
            </select>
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
          <label htmlFor="preguntar-concepto" className="text-muted">
            ¿Pedir que lo revises?
          </label>
          <div className="flex items-center gap-2">
            <select
              id="preguntar-concepto"
              className="field"
              value={preguntar}
              onChange={(e) => setPreguntar(e.target.value)}
            >
              <option value="no">No, ponerlo solo</option>
              <option value="siempre">Siempre</option>
              <option value="importe">Si supera un importe</option>
            </select>
            {preguntar === 'importe' && (
              <input
                aria-label="Importe en pesos"
                inputMode="decimal"
                placeholder="Importe en pesos"
                className="field amount w-44 text-right"
                value={importe}
                onChange={(e) => setImporte(e.target.value)}
              />
            )}
          </div>
        </div>
        <div aria-live="polite" className="min-h-[88px] rounded-lg bg-hover px-3 py-2.5 text-xs">
          {!hayTexto ? (
            <p className="text-muted">Escribí el texto para ver a qué movimientos del mes se aplica.</p>
          ) : (
            <>
              <p>
                {alcanza.length === 0
                  ? 'Ningún movimiento de este mes.'
                  : `${alcanza.length === 1 ? '1 movimiento' : `${alcanza.length.toLocaleString('es-AR')} movimientos`} de este mes. Por ejemplo:`}
              </p>
              <ul className="mt-1 text-muted">
                {[...new Set(alcanza)].slice(0, 3).map((t) => (
                  <li key={t} className="truncate">
                    {t}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          {original && (
            <button type="button" className="btn text-error" onClick={onQuitar}>
              Quitar de la lista
            </button>
          )}
          <button type="button" className="btn ml-auto" onClick={() => ref.current?.close()}>
            Cancelar
          </button>
          <button type="submit" className="btn-dark" disabled={!completo}>
            Guardar
          </button>
        </div>
      </form>
    </dialog>
  )
}
