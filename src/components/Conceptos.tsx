import { useMemo, useRef, useState } from 'react'

import type { CuentaArmada } from '../lib/armar'
import type { Cambios, Concepto } from '../lib/conceptos'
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
  const [q, setQ] = useState('')
  const [soloTuyos, setSoloTuyos] = useState(false)
  const [editando, setEditando] = useState<{ original: Concepto | null } | null>(null)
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
      (!soloTuyos || c.tuyo) &&
      (normalizar(c.texto).includes(b) || normalizar(c.categoria).includes(b)),
  )

  const sin = (original: Concepto | null) => (original ? lista.filter((c) => claveDe(c) !== claveDe(original)) : lista)
  const probar = (c: Concepto, original: Concepto | null) => {
    const buscar = buscador([...sin(original), c])
    return movimientos.filter(({ formato, m }) => buscar(formato, m) === c).map(({ m }) => m.concepto)
  }
  const aplicar = (nueva: Concepto[]) => {
    p.onCambiar(cambiosDe(nueva))
    setEditando(null)
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3.5 py-2">
        <h2 className="mr-1 text-[15px] font-semibold">Conceptos</h2>
        {(
          [
            [false, 'Todos', lista.length],
            [true, 'Tuyos', tuyos],
          ] as const
        ).map(([v, nombre, n]) => (
          <button
            key={nombre}
            type="button"
            aria-pressed={soloTuyos === v}
            className={soloTuyos === v ? 'btn-dark' : 'btn'}
            onClick={() => setSoloTuyos(v)}
          >
            {nombre} <span className="amount opacity-70">{n}</span>
          </button>
        ))}
        <select aria-label="Banco" className="field" value={banco} onChange={(e) => setBanco(e.target.value as Formato | '')}>
          <option value="">Todos los bancos</option>
          {BANCOS.map((f) => (
            <option key={f} value={f}>
              {NOMBRE_FORMATO[f]}
            </option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Buscar concepto"
          placeholder="Buscar concepto"
          className="field w-44"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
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
          <button type="button" className="btn-dark" onClick={() => setEditando({ original: null })}>
            Agregar concepto
          </button>
        </div>
      </div>
      <p className="border-b border-line px-3.5 py-2 text-xs font-normal text-muted">
        Se usa para los movimientos nuevos: los que ya tenían Concepto2 en la Recaudación no cambian. Lo que cambies acá vale
        más que lo aprendido de meses anteriores, salvo en los pases entre cuentas propias.
      </p>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="tabla conceptos">
          <thead>
            <tr>
              <th scope="col">Banco</th>
              <th scope="col">Movimiento</th>
              <th scope="col">Si el concepto…</th>
              <th scope="col">Concepto2</th>
              <th scope="col">Pedir revisión</th>
              <th scope="col" className="num" title="A cuántos movimientos del mes les toca">
                En {p.mes}
              </th>
              <th scope="col">
                <span className="sr-only">Cambiar</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((c) => (
              <tr key={claveDe(c)}>
                <td>{NOMBRE_FORMATO[c.formato]}</td>
                <td>{c.signo === '+' ? 'Crédito' : 'Débito'}</td>
                <th scope="row">
                  <span className="font-normal text-muted">{c.modo === 'contiene' ? 'contiene' : 'empieza con'}</span>{' '}
                  {c.texto}
                  {c.tuyo && <span className="tag ml-2">Tuyo</span>}
                </th>
                <td>
                  <Categoria valor={c.categoria} />
                </td>
                <td className="text-muted">{pregunta(c.preguntar)}</td>
                <td className="num text-muted">{veces.get(claveDe(c))?.toLocaleString('es-AR') ?? ''}</td>
                <td className="num">
                  <button
                    type="button"
                    className="underline decoration-line underline-offset-4 hover:decoration-ink"
                    aria-label={`Cambiar ${c.texto}`}
                    onClick={() => setEditando({ original: c })}
                  >
                    Cambiar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visibles.length === 0 && (
          <p className="px-3.5 py-6 text-muted">
            {soloTuyos && !tuyos ? 'Todavía no cambiaste ningún concepto.' : 'No hay conceptos con ese filtro.'}
          </p>
        )}
      </div>

      <div className="order-last flex flex-wrap items-center gap-x-4 border-t border-line px-3.5 py-[7px] text-xs font-normal text-muted">
        <span>Si a un movimiento le sirven varios, valen primero los «contiene» y después el de texto más largo.</span>
        {(tuyos > 0 || quitados > 0) && (
          <button
            type="button"
            className="ml-auto underline underline-offset-4 hover:text-ink"
            onClick={() => p.onCambiar(SIN_CAMBIOS)}
          >
            Volver a la lista original{quitados > 0 && ` (${quitados === 1 ? '1 quitado' : `${quitados} quitados`})`}
          </button>
        )}
      </div>

      {editando && (
        <EditarConcepto
          original={editando.original}
          formato={banco || 'credicoop'}
          lista={lista}
          categorias={p.categorias}
          probar={probar}
          onGuardar={(c) => aplicar([...sin(editando.original), c])}
          onQuitar={() => aplicar(sin(editando.original))}
          onCerrar={() => setEditando(null)}
        />
      )}
    </>
  )
}
