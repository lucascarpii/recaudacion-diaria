import { useRef } from 'react'

import type { CuentaArmada } from '../lib/armar'
import { CUENTAS } from '../lib/bancos'
import { aFechaAr, etiquetaMes } from '../lib/texto'
import type { Extracto, Libro } from '../lib/tipos'
import { NOMBRE_FORMATO } from '../lib/tipos'

export type Cargado = { id: string; nombre: string } & (
  | { tipo: 'libro'; libro: Libro }
  | { tipo: 'extracto'; extracto: Extracto; descargado: string }
  | { tipo: 'error'; mensaje: string }
)

export type PropsArchivos = {
  cargados: Cargado[]
  hojaDe: Map<string, string | null>
  cuentas: CuentaArmada[]
  memoria: { libro: Libro; guardado: string }[]
  base: Libro | null
  mes: string | null
  leyendo: boolean
  onArchivos: (fs: File[]) => void
  onQuitar: (id: string) => void
  onAsignar: (id: string, hoja: string) => void
  onOlvidar: (mes: string) => void
}

const movimientos = (n: number) => (n === 1 ? '1 movimiento' : `${n.toLocaleString('es-AR')} movimientos`)

/** Cuantos movimientos se usan, y cuantos quedan afuera por ser de otro mes. */
function usados(e: Extracto, mes: string): string {
  const n = e.movimientos.filter((m) => m.dia.startsWith(mes)).length
  const otros = e.movimientos.length - n
  if (!otros) return movimientos(n)
  return `${n ? `${n.toLocaleString('es-AR')} de ${etiquetaMes(mes)}` : `Sin movimientos en ${etiquetaMes(mes)}`}; ${otros.toLocaleString('es-AR')} de otros meses sin usar`
}

export function Soltar({ leyendo, grande, onArchivos }: Pick<PropsArchivos, 'leyendo' | 'onArchivos'> & { grande?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className={`w-full border-dashed bg-surface text-center hover:bg-hover ${grande ? 'min-h-52 flex-1 rounded-[14px] border-[1.5px] border-muted/60 p-6 text-sm' : 'h-11 rounded-lg border border-muted/60'}`}
      >
        <span className={grande ? 'block text-base font-semibold' : ''}>
          {leyendo ? 'Leyendo…' : grande ? 'Arrastrá los extractos' : 'Agregar o reemplazar archivos'}
        </span>
        {grande && <span className="mt-1.5 block font-normal text-muted">Todos juntos, como salen del banco</span>}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept=".xls,.xlsx,.csv"
        className="hidden"
        aria-label="Elegir archivos"
        onChange={(e) => {
          if (e.target.files?.length) onArchivos([...e.target.files])
          e.target.value = ''
        }}
      />
    </>
  )
}

const Quitar = ({ nombre, onQuitar }: { nombre: string; onQuitar: () => void }) => (
  <button
    type="button"
    aria-label={`Quitar ${nombre}`}
    title={`Quitar ${nombre}`}
    className="-my-1 ml-auto size-7 shrink-0 rounded-md text-muted hover:bg-hover hover:text-ink"
    onClick={onQuitar}
  >
    ✕
  </button>
)

/** Archivos que necesitan algo del usuario: no se pudieron leer o no se sabe de que cuenta son. */
export function Pendientes({ cargados, hojaDe, onQuitar, onAsignar }: PropsArchivos) {
  const ps = cargados.filter((c) => c.tipo === 'error' || (c.tipo === 'extracto' && !hojaDe.get(c.id)))
  if (!ps.length) return null
  return (
    <ul className="flex flex-col gap-2">
      {ps.map((c) => (
        <li key={c.id} className="card flex items-start gap-2 px-3.5 py-3 text-xs">
          <div className="min-w-0 flex-1">
            <p className="font-medium break-words">{c.nombre}</p>
            {c.tipo === 'error' && <p className="mt-1 text-error">{c.mensaje}</p>}
            {c.tipo === 'extracto' && (
              <select
                className="field mt-2 w-full"
                value=""
                onChange={(e) => onAsignar(c.id, e.target.value)}
                aria-label={`Cuenta de ${c.nombre}`}
              >
                <option value="">{NOMBRE_FORMATO[c.extracto.formato]}: ¿de qué cuenta es?</option>
                {CUENTAS.filter((x) => x.formato === c.extracto.formato).map(({ hoja }) => (
                  <option key={hoja} value={hoja}>
                    {hoja.trim()}
                  </option>
                ))}
              </select>
            )}
          </div>
          <Quitar nombre={c.nombre} onQuitar={() => onQuitar(c.id)} />
        </li>
      ))}
    </ul>
  )
}

/** Las diez cuentas de siempre y que se usa de cada una. */
export function TablaCuentas({ cargados, hojaDe, cuentas, mes, onQuitar }: PropsArchivos) {
  return (
    <table className="tabla" aria-label="Extractos por cuenta">
      <thead>
        <tr>
          <th scope="col">Cuenta</th>
          <th scope="col">Extracto</th>
          <th scope="col">Qué se usa</th>
        </tr>
      </thead>
      <tbody>
        {CUENTAS.map(({ hoja }) => {
          const mios = cargados.filter((c) => c.tipo === 'extracto' && hojaDe.get(c.id) === hoja)
          const quedan = cuentas.find((c) => c.cuenta.hoja === hoja)?.filas.length ?? 0
          return (
            <tr key={hoja}>
              <th scope="row" className="whitespace-nowrap">
                {hoja.trim()}
              </th>
              <td>
                <span className={`tag ${mios.length ? 'tag-cobranza' : 'text-muted'}`}>
                  {mios.length ? 'Cargado' : 'Sin extracto'}
                </span>
              </td>
              <td className="font-normal text-muted">
                {mios.map(
                  (c) =>
                    c.tipo === 'extracto' && (
                      <div key={c.id} className="flex items-start gap-2">
                        <span title={c.nombre}>{mes && usados(c.extracto, mes)}</span>
                        <Quitar nombre={c.nombre} onQuitar={() => onQuitar(c.id)} />
                      </div>
                    ),
                )}
                {!mios.length &&
                  (quedan === 0 ? 'Sin movimientos' : quedan === 1 ? 'Queda el que ya estaba' : `Quedan los ${quedan.toLocaleString('es-AR')} que ya estaban`)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** Los Recaudación que sirven de base o de historial: subidos ahora o recordados. */
export function Anteriores({ cargados, memoria, base, onQuitar, onOlvidar }: PropsArchivos) {
  const subidos = cargados.flatMap((c) => (c.tipo === 'libro' ? [c] : []))
  const papel = (l: Libro) => (l === base ? 'se actualiza con los extractos' : 'se usa para aprender las categorías')
  return (
    <div className="card px-4 py-3.5 leading-normal">
      <p>Recaudación anterior</p>
      {!subidos.length && !memoria.length && (
        <p className="font-normal text-muted">Opcional. Si lo sumás, se respetan tus correcciones.</p>
      )}
      <ul className="font-normal text-muted">
        {subidos.map((c) => (
          <li key={c.id} className="mt-1 flex items-start gap-2">
            <span title={c.nombre}>
              {etiquetaMes(c.libro.mes)}, subido: {papel(c.libro)}
            </span>
            <Quitar nombre={c.nombre} onQuitar={() => onQuitar(c.id)} />
          </li>
        ))}
        {memoria.map(({ libro, guardado }) => (
          <li key={libro.mes} className="mt-1 flex items-start gap-2">
            <span>
              {etiquetaMes(libro.mes)}, guardado el {aFechaAr(guardado)}: {papel(libro)}
            </span>
            <button
              type="button"
              className="ml-auto shrink-0 underline underline-offset-2 hover:text-ink"
              aria-label={`Olvidar Recaudación ${etiquetaMes(libro.mes)}`}
              onClick={() => onOlvidar(libro.mes)}
            >
              Olvidar
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
