import { useMemo, useRef, useState } from 'react'

import type { CuentaArmada } from '../lib/armar'
import type { Cambios, Concepto, Signo } from '../lib/conceptos'
import { buscador, cambiosDe, claveDe, listaCon, SIN_CAMBIOS } from '../lib/conceptos'
import { formatoARS, normalizar } from '../lib/texto'
import type { Formato } from '../lib/tipos'
import { NOMBRE_FORMATO } from '../lib/tipos'
import { Categoria } from './Categoria'
import { EditarConcepto } from './EditarConcepto'

type Props = {
  cambios: Cambios
  cuentas: CuentaArmada[]
  /** "dic-26" */
  mes: string
  categorias: string[]
  puedeDeshacer: boolean
  onCambiar: (c: Cambios) => void
  onDeshacer: () => void
  onDescargar: () => void
  onArchivos: (fs: File[]) => void
}

const BANCOS = Object.keys(NOMBRE_FORMATO) as Formato[]
const orden = (a: Concepto, b: Concepto) =>
  BANCOS.indexOf(a.formato) - BANCOS.indexOf(b.formato) ||
  b.signo.localeCompare(a.signo) ||
  a.categoria.localeCompare(b.categoria, 'es') ||
  a.texto.localeCompare(b.texto, 'es')

const pregunta = (p: Concepto['preguntar']) =>
  typeof p === 'number' ? `Si supera $ ${formatoARS(p * 100)}` : p ? 'Siempre' : ''

/** La hoja Conceptos: que Concepto2 le toca a lo que escribe cada banco. */
export function Conceptos(p: Props) {
  const [banco, setBanco] = useState<Formato | ''>('')
  const [signo, setSigno] = useState<Signo | ''>('+')
  const [q, setQ] = useState('')
  const [soloTuyos, setSoloTuyos] = useState(false)
  /** Null: cerrado; 'nuevo': agregar; un concepto: cambiarlo. */
  const [editando, setEditando] = useState<Concepto | 'nuevo' | null>(null)
  const archivo = useRef<HTMLInputElement>(null)

  const lista = useMemo(() => listaCon(p.cambios).sort(orden), [p.cambios])
  const movimientos = useMemo(
    () => p.cuentas.flatMap((c) => c.filas.map((m) => ({ formato: c.cuenta.formato, m }))),
    [p.cuentas],
  )
  const veces = useMemo(() => {
    const buscar = buscador(lista)
    const n = new Map<string, number>()
    for (const { formato, m } of movimientos) {
      const c = buscar(formato, m)
      if (c) n.set(claveDe(c), (n.get(claveDe(c)) ?? 0) + 1)
    }
    return n
  }, [lista, movimientos])

  const tuyos = lista.filter((c) => c.tuyo).length
  const quitados = p.cambios.quitados.length
  const b = normalizar(q)
  const visibles = lista.filter(
    (c) =>
      (!banco || c.formato === banco) &&
      (!signo || c.signo === signo) &&
      (!soloTuyos || c.tuyo) &&
      (normalizar(c.texto).includes(b) || normalizar(c.categoria).includes(b)),
  )

  const sin = (original: Concepto | null) => (original ? lista.filter((c) => claveDe(c) !== claveDe(original)) : lista)
  const aplicar = (nueva: Concepto[]) => {
    p.onCambiar(cambiosDe(nueva))
    setEditando(null)
  }

  const pastilla = (activo: boolean) => `h-8 px-3 ${activo ? 'bg-invert text-on-invert' : 'bg-surface hover:bg-hover'}`

  return (
    <>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2 border-b border-line px-3.5 pt-2">
        <h2 className="mr-2 pb-2 text-[15px] font-semibold">Conceptos</h2>
        <div role="group" aria-label="Banco" className="flex flex-wrap gap-1">
          {[['', 'Todos'] as const, ...BANCOS.map((f) => [f, NOMBRE_FORMATO[f]] as const)].map(([f, nombre]) => (
            <button
              key={f}
              type="button"
              aria-pressed={banco === f}
              className={`-mb-px h-9 border-b-2 px-3 ${banco === f ? 'border-ink font-semibold' : 'border-transparent text-muted hover:text-ink'}`}
              onClick={() => setBanco(f)}
            >
              {nombre}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 pb-2">
          <button type="button" className="btn" disabled={!p.puedeDeshacer} onClick={p.onDeshacer}>
            Deshacer
          </button>
          <button type="button" className="btn" onClick={() => archivo.current?.click()}>
            Cargar lista
          </button>
          <input
            ref={archivo}
            type="file"
            accept=".xlsx,.xls"
            aria-label="Cargar lista de conceptos"
            className="hidden"
            onChange={(e) => {
              const fs = [...(e.target.files ?? [])]
              e.target.value = ''
              if (fs.length) p.onArchivos(fs)
            }}
          />
          <button type="button" className="btn" onClick={p.onDescargar}>
            Descargar lista
          </button>
          <button type="button" className="btn-dark" onClick={() => setEditando('nuevo')}>
            Agregar concepto
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3.5 py-2">
        <div
          role="group"
          aria-label="Tipo de movimiento"
          className="flex overflow-hidden rounded-lg border border-line"
        >
          {(
            [
              ['', 'Todos'],
              ['+', 'Crédito'],
              ['-', 'Débito'],
            ] as const
          ).map(([v, nombre]) => (
            <button
              key={nombre}
              type="button"
              aria-pressed={signo === v}
              className={pastilla(signo === v)}
              onClick={() => setSigno(v)}
            >
              {nombre}
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Buscar concepto"
          placeholder="Buscar"
          className="field w-52"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button
          type="button"
          aria-pressed={soloTuyos}
          className={soloTuyos ? 'btn-dark' : 'btn'}
          onClick={() => setSoloTuyos(!soloTuyos)}
        >
          Solo tuyos <span className="amount opacity-70">{tuyos}</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <ul>
          {visibles.map((c) => {
            const n = veces.get(claveDe(c))
            return (
              <li
                key={claveDe(c)}
                className="flex min-h-11 items-center gap-3 border-b border-line px-3.5 hover:bg-hover"
              >
                {!banco && <span className="w-20 shrink-0 text-muted">{NOMBRE_FORMATO[c.formato]}</span>}
                <span className="w-24 shrink-0 text-muted">{c.modo === 'contiene' ? 'contiene' : 'empieza con'}</span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {c.texto}
                  {c.tuyo && <span className="tag ml-2">Tuyo</span>}
                </span>
                <span aria-hidden className="text-muted">
                  →
                </span>
                <span className="w-48 shrink-0">
                  <Categoria valor={c.categoria} />
                </span>
                <span className="w-44 shrink-0 whitespace-nowrap text-right text-xs text-revisar">
                  {pregunta(c.preguntar)}
                </span>
                <span className="amount w-10 shrink-0 text-right text-muted" title={`Movimientos de ${p.mes}`}>
                  {n?.toLocaleString('es-AR') ?? ''}
                </span>
                <button type="button" className="btn" aria-label={`Editar ${c.texto}`} onClick={() => setEditando(c)}>
                  <svg
                    aria-hidden
                    viewBox="0 0 16 16"
                    className="size-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  >
                    <path d="m11 2.5 2.5 2.5L5.5 13H3v-2.5L11 2.5Z" strokeLinejoin="round" />
                  </svg>
                  Editar
                </button>
              </li>
            )
          })}
        </ul>
        {visibles.length === 0 && (
          <p className="px-3.5 py-6 text-muted">
            {soloTuyos && !tuyos ? 'Todavía no cambiaste ningún concepto.' : 'No hay conceptos con ese filtro.'}
          </p>
        )}
      </div>

      <div className="order-last flex flex-wrap items-center gap-x-4 border-t border-line px-3.5 py-[7px] text-xs font-normal text-muted">
        <span>
          Valen primero los «contiene» y después el texto más largo. Los movimientos que ya tienen Concepto2 no cambian.
        </span>
        {(tuyos > 0 || quitados > 0) && (
          <button
            type="button"
            className="ml-auto underline underline-offset-4 hover:text-ink"
            onClick={() => p.onCambiar(SIN_CAMBIOS)}
          >
            Volver a la lista original
            {quitados > 0 && ` (${quitados === 1 ? '1 quitado' : `${quitados} quitados`})`}
          </button>
        )}
      </div>

      {editando && (
        <EditarConcepto
          original={editando === 'nuevo' ? null : editando}
          formato={banco || 'credicoop'}
          lista={lista}
          categorias={p.categorias}
          onGuardar={(c) => aplicar([...sin(editando === 'nuevo' ? null : editando), c])}
          onQuitar={() => aplicar(sin(editando === 'nuevo' ? null : editando))}
          onCerrar={() => setEditando(null)}
        />
      )}
    </>
  )
}
