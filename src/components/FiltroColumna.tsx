import { useState } from 'react'

import { comaDelNumerico } from '../lib/numerico'
import type { Condicion, Consulta, Operador, Renglon } from '../lib/planilla'
import { COLUMNAS, consultar, limiteDe, valoresDe } from '../lib/planilla'
import { Selector } from './Selector'

type Props = {
  columna: (typeof COLUMNAS)[number]
  renglones: Renglon[]
  consulta: Consulta
  onConsulta: (c: Consulta) => void
  onCerrar: () => void
}

/** Solo los importes eligen como comparar: los textos se buscan por lo que contienen y la fecha va de un dia a otro. */
const OPERADORES: [Operador, string][] = [
  ['igual', 'Igual a'],
  ['distinto', 'Distinto de'],
  ['mayor', 'Mayor que'],
  ['mayorIgual', 'Mayor o igual a'],
  ['menor', 'Menor que'],
  ['menorIgual', 'Menor o igual a'],
  ['entre', 'Entre'],
]

/** Alto de cada valor y de la lista: se dibujan solo los que se ven, porque pueden ser miles. */
const ALTO = 30
const ALTO_LISTA = 240

const sin = <T,>(x: Partial<Record<string, T>>, clave: string) =>
  Object.fromEntries(Object.entries(x).filter(([k]) => k !== clave))

/** El menu del encabezado, como el de Excel: ordenar, poner una condicion y tildar que valores se ven. */
export function FiltroColumna({ columna, renglones, consulta, onConsulta, onCerrar }: Props) {
  const { clave } = columna
  const esFecha = clave === 'fecha'
  const [arriba, setArriba] = useState(0)
  // Elegir "mayor que" antes de escribir el importe todavia no filtra nada.
  const condicion: Condicion = consulta.condiciones[clave] ?? {
    op: columna.importe ? 'igual' : esFecha ? 'entre' : 'contiene',
    a: '',
    b: '',
  }
  const [asc, desc] = columna.importe
    ? ['Menor a mayor', 'Mayor a menor']
    : esFecha
      ? ['Más viejo primero', 'Más nuevo primero']
      : ['Ordenar A a Z', 'Ordenar Z a A']
  const ordenar = (sentido: 1 | -1) => {
    onConsulta({ ...consulta, orden: { clave, sentido } })
    onCerrar()
  }

  // La lista ofrece lo que dejan pasar los otros filtros y la condicion de esta columna.
  const valores = valoresDe(consultar(renglones, { ...consulta, ocultos: sin(consulta.ocultos, clave) }), clave)
  const ocultos = new Set(consulta.ocultos[clave])
  const ocultar = (vs: Iterable<string>) => {
    const lista = [...vs]
    const resto = sin(consulta.ocultos, clave)
    onConsulta({ ...consulta, ocultos: lista.length ? { ...resto, [clave]: lista } : resto })
  }
  const condicionar = (cambio: Partial<Condicion>) => {
    setArriba(0)
    onConsulta({ ...consulta, condiciones: { ...consulta.condiciones, [clave]: { ...condicion, ...cambio } } })
  }
  const visibles = valores.filter((v) => !ocultos.has(v.valor)).length
  const todos = visibles === valores.length
  const alternarTodos = () => {
    const nuevos = new Set(ocultos)
    for (const { valor } of valores) if (todos) nuevos.add(valor)
    else nuevos.delete(valor)
    ocultar(nuevos)
  }
  const alternar = (v: string) => {
    const nuevos = new Set(ocultos)
    if (!nuevos.delete(v)) nuevos.add(v)
    ocultar(nuevos)
  }

  const desde = Math.max(0, Math.floor(arriba / ALTO) - 4)
  const hasta = Math.min(valores.length, Math.ceil((arriba + ALTO_LISTA) / ALTO) + 4)
  const hayFiltro = ocultos.size > 0 || condicion.a !== '' || condicion.b !== ''
  const noEsImporte =
    columna.importe && [condicion.a, condicion.b].some((t) => t.trim() !== '' && limiteDe(clave, t) === null)

  const campo = (cual: 'a' | 'b', etiqueta: string) => (
    <input
      type={esFecha ? 'date' : 'text'}
      inputMode={columna.importe ? 'decimal' : undefined}
      aria-label={etiqueta}
      placeholder={columna.importe ? 'Importe' : 'Escribí para filtrar'}
      className={`field w-full min-w-0 ${columna.importe ? 'amount text-right' : ''}`}
      value={condicion[cual]}
      onChange={(e) => condicionar({ [cual]: e.target.value })}
      onKeyDown={(e) => {
        if (columna.importe && comaDelNumerico(e, (v) => condicionar({ [cual]: v }))) return
        if (e.key === 'Enter') onCerrar()
      }}
    />
  )

  return (
    <>
      <button type="button" className="pop-item" onClick={() => ordenar(1)}>
        {asc}
      </button>
      <button type="button" className="pop-item" onClick={() => ordenar(-1)}>
        {desc}
      </button>

      <div className="mt-[5px] flex flex-col gap-1.5 border-t border-line px-1 pt-2 pb-1.5">
        {columna.importe && (
          <Selector
            etiqueta="Condición"
            className="w-full"
            valor={condicion.op}
            opciones={OPERADORES.map(([op, texto]) => ({ valor: op, texto }))}
            onElegir={(op) => condicionar({ op, b: '' })}
          />
        )}
        {esFecha ? (
          (['a', 'b'] as const).map((cual) => {
            const nombre = cual === 'a' ? 'Desde' : 'Hasta'
            return (
              <div key={cual} className="flex items-center gap-2">
                <span aria-hidden className="w-11 shrink-0 text-muted">
                  {nombre}
                </span>
                {campo(cual, nombre)}
              </div>
            )
          })
        ) : condicion.op === 'entre' ? (
          <div className="flex items-center gap-1.5">
            {campo('a', 'Desde')}
            <span className="text-muted">y</span>
            {campo('b', 'Hasta')}
          </div>
        ) : (
          campo('a', columna.importe ? 'Importe' : 'Texto')
        )}
        {noEsImporte && (
          <p role="alert" className="text-xs text-error">
            Escribí un importe, por ejemplo 1.500,50.
          </p>
        )}
      </div>

      <div className="border-t border-line pt-[5px]">
        <label className={`pop-item ${valores.length ? 'cursor-pointer' : 'text-muted'}`}>
          <input
            type="checkbox"
            disabled={!valores.length}
            checked={todos && valores.length > 0}
            ref={(el) => {
              if (el) el.indeterminate = visibles > 0 && !todos
            }}
            onChange={alternarTodos}
          />
          {valores.length ? 'Seleccionar todo' : 'Ningún valor coincide'}
          {valores.length > 0 && (
            <span className="amount ml-auto text-[11px] text-muted">{valores.length.toLocaleString('es-AR')}</span>
          )}
        </label>
        <div
          className="overflow-auto"
          style={{ maxHeight: ALTO_LISTA }}
          onScroll={(e) => setArriba(e.currentTarget.scrollTop)}
        >
          <div style={{ paddingTop: desde * ALTO, paddingBottom: (valores.length - hasta) * ALTO }}>
            {valores.slice(desde, hasta).map((v) => (
              <label key={v.valor} title={v.texto} className="pop-item cursor-pointer py-0!" style={{ height: ALTO }}>
                <input type="checkbox" checked={!ocultos.has(v.valor)} onChange={() => alternar(v.valor)} />
                <span className={`min-w-0 truncate ${columna.importe ? 'amount' : ''}`}>{v.texto}</span>
                <span className="amount ml-auto text-[11px] text-muted">{v.veces.toLocaleString('es-AR')}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-[5px] flex gap-1.5">
        <button
          type="button"
          className="btn flex-1 justify-center"
          disabled={!hayFiltro}
          onClick={() =>
            onConsulta({
              ...consulta,
              ocultos: sin(consulta.ocultos, clave),
              condiciones: sin(consulta.condiciones, clave),
            })
          }
        >
          Quitar filtro
        </button>
        <button type="button" className="btn-dark flex-1 justify-center" onClick={onCerrar}>
          Listo
        </button>
      </div>
    </>
  )
}
