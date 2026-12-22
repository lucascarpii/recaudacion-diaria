import type { ClipboardEvent, KeyboardEvent, MouseEvent } from 'react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { sileo } from 'sileo'

import { ANCHO_MIN, guardarAnchos, leerAnchos } from '../lib/anchos'
import type { Alto } from '../lib/alto'
import { ALTOS, guardarAlto, leerAlto } from '../lib/alto'
import type { Aviso } from '../lib/armar'
import { esPuntoDelNumerico } from '../lib/numerico'
import type { Cambio, ClaveColumna, Consulta, Renglon, Seleccion, Vista } from '../lib/planilla'
import {
  cajaDe,
  COLUMNAS,
  consultar,
  copiar,
  EDITABLE,
  enVista,
  pegar,
  rellenar,
  subtotal,
  texto,
  totales,
  ULTIMA,
} from '../lib/planilla'
import { formatoARS } from '../lib/texto'
import { Avisos } from './Avisos'
import { Categoria } from './Categoria'
import { EditarSaldo } from './EditarSaldo'
import { ElegirCategoria } from './ElegirCategoria'
import { FiltroColumna } from './FiltroColumna'
import { Flotante } from './Flotante'

type Props = {
  titulo: string
  renglones: Renglon[]
  /** Cambia cuando se suben archivos o se elige otro mes: hay que volver a filtrar. */
  fuente: unknown
  inicial: Consulta
  avisos: Aviso[]
  /** El ultimo que informa el banco, para comparar con el balance; null si la hoja no es de una cuenta. */
  saldoBanco: number | null
  categorias: { nombre: string; veces: number }[]
  puedeDeshacer: boolean
  onCambiar: (cambios: Cambio[]) => void
  /** Un saldo inicial puesto a mano; null vuelve al calculado. */
  onInicial: (hoja: string, centavos: number | null) => void
  onDeshacer: () => void
}

/** Alto del encabezado: el mismo que .grilla th en index.css. */
const cabecera = () => (document.documentElement.dataset.compacto === undefined ? 34 : 26)
/** Renglones de mas que se dibujan arriba y abajo de lo visible. */
const MARGEN = 12

const VISTAS: [Vista, string][] = [
  ['todos', 'Todos'],
  ['revisar', 'Para revisar'],
  ['signo', 'Signo al revés'],
  ['nuevos', 'Nuevos'],
  ['corregidos', 'Corregidos'],
]

/** Cuantas lineas dibuja el icono de cada alto: cuanto mas chicas las filas, mas lineas. */
const LINEAS: Record<Alto, number> = { amplias: 3, medianas: 4, chicas: 5, minimas: 6 }

const IconoFilas = ({ lineas }: { lineas: number }) => (
  <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
    {Array.from({ length: lineas }, (_, i) => {
      const y = 2.5 + (i * 11) / (lineas - 1)
      return <path key={i} d={`M2.5 ${y}h11`} />
    })}
  </svg>
)

type Ancla = { x: number; y: number; alto: number }
type Abierto =
  | { tipo: 'editar'; ancla: Ancla; inicial: string }
  | { tipo: 'saldo'; ancla: Ancla; inicial: string; hoja: string }
  | { tipo: 'menu'; ancla: Ancla }
  | { tipo: 'filtro'; ancla: Ancla; columna: number }

const entero = (n: number) => n.toLocaleString('es-AR')
const cuantos = (n: number, verbo: string) =>
  n === 1 ? `1 movimiento ${verbo}.` : `${entero(n)} movimientos ${verbo}s.`
const idsDe = (rs: Renglon[], c: Consulta) => consultar(rs, c).map((r) => r.fila.id)
/** Se arranca parado en el primer movimiento, no en el saldo inicial. */
const inicio = (rs: Renglon[], c: Consulta): Seleccion => {
  const r = Math.max(0, consultar(rs, c).findIndex((x) => !x.inicial))
  return { a: r, b: r, c: EDITABLE, d: EDITABLE }
}
const enCelda = (e: MouseEvent) => (e.target as Element).closest('[data-celda]') !== null

const Accion = ({ nombre, atajo, onHacer }: { nombre: string; atajo?: string; onHacer: () => void }) => (
  <button type="button" className="pop-item" onClick={onHacer}>
    {nombre}
    <span className="ml-auto shrink-0 text-[11px] text-muted">{atajo}</span>
  </button>
)

export function Planilla(p: Props) {
  const { renglones } = p
  const [consulta, setConsulta] = useState(p.inicial)
  // Lo que se ve se decide al filtrar, no al editar: un renglon no se va de abajo del cursor.
  const [ids, setIds] = useState(() => idsDe(renglones, p.inicial))
  const [fuente, setFuente] = useState(p.fuente)
  const [marca, setMarca] = useState<Seleccion>(() => inicio(renglones, p.inicial))
  const [relleno, setRelleno] = useState<number | null>(null)
  const [abierto, setAbierto] = useState<Abierto | null>(null)
  const [vista, setVista] = useState({ arriba: 0, alto: 800 })
  const [filas, setFilas] = useState(leerAlto)
  const [anchos, setAnchos] = useState(leerAnchos)
  const ALTO = ALTOS[filas]
  const caja = useRef<HTMLDivElement>(null)
  const buscador = useRef<HTMLInputElement>(null)

  if (fuente !== p.fuente) {
    setFuente(p.fuente)
    setIds(idsDe(renglones, consulta))
  }

  const visibles = useMemo(() => {
    const porId = new Map(renglones.map((r) => [r.fila.id, r]))
    return ids.flatMap((id) => porId.get(id) ?? [])
  }, [renglones, ids])
  const conteo = useMemo(() => {
    const n = { todos: 0, revisar: 0, signo: 0, nuevos: 0, corregidos: 0 }
    for (const r of renglones) if (!r.inicial) for (const [v] of VISTAS) if (enVista[v](r.fila)) n[v]++
    return n
  }, [renglones])

  const tope = Math.max(0, visibles.length - 1)
  const sel: Seleccion = { ...marca, a: Math.min(marca.a, tope), b: Math.min(marca.b, tope) }
  const g = cajaDe(sel)
  const elegidos = visibles.slice(g.r0, g.r1 + 1)
  const activo: Renglon | undefined = visibles[sel.b]
  const soloCategoria = g.c0 === EDITABLE && g.c1 === EDITABLE
  const resumen = totales(visibles, g)
  // Sale del filtro y no de lo dibujado: si un movimiento deja de ser Cobranza, se resta enseguida.
  const { sub, completa } = useMemo(() => {
    const rs = consultar(renglones, consulta)
    return { sub: subtotal(rs), completa: rs.length === renglones.length }
  }, [renglones, consulta])

  const confirmables = (rs: Renglon[]): Cambio[] =>
    rs.flatMap(({ fila: f }): Cambio[] => (f.estado === 'revisar' && f.categoria ? [[f.id, f.categoria]] : []))
  // Con un rango elegido se confirma el rango; mirando lo que falta revisar, todo lo que se ve.
  const aConfirmar = confirmables(g.r1 === g.r0 && consulta.vista === 'revisar' ? visibles : elegidos)

  useLayoutEffect(() => {
    const el = caja.current!
    const o = new ResizeObserver(() => setVista((v) => ({ ...v, alto: el.clientHeight })))
    o.observe(el)
    // Al abrir una hoja ya se puede usar el teclado.
    el.focus({ preventScroll: true })
    return () => o.disconnect()
  }, [])

  // Al cambiar el alto se sigue viendo la misma fila arriba.
  const primera = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (primera.current !== null) caja.current!.scrollTop = primera.current * ALTO
    primera.current = null
  }, [ALTO])
  /** Arrastrar el borde derecho del encabezado cambia el ancho de esa columna; doble clic lo devuelve al de siempre. */
  const estirar = (clave: string, e: MouseEvent<HTMLElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const x0 = e.clientX
    const w0 = e.currentTarget.parentElement!.getBoundingClientRect().width
    let ultimo = anchos
    const mover = (m: globalThis.MouseEvent) => {
      ultimo = { ...ultimo, [clave]: Math.max(ANCHO_MIN, Math.round(w0 + m.clientX - x0)) }
      setAnchos(ultimo)
    }
    const soltar = () => {
      window.removeEventListener('mousemove', mover)
      window.removeEventListener('mouseup', soltar)
      document.body.style.cursor = ''
      guardarAnchos(ultimo)
    }
    document.body.style.cursor = 'col-resize'
    window.addEventListener('mousemove', mover)
    window.addEventListener('mouseup', soltar)
  }
  const restablecer = (clave: string) => {
    const { [clave]: _, ...resto } = anchos
    setAnchos(resto)
    guardarAnchos(resto)
  }
  const cambiarAlto = (a: Alto) => {
    primera.current = vista.arriba / ALTO
    setFilas(a)
    guardarAlto(a)
    foco()
  }

  const foco = () => caja.current?.focus({ preventScroll: true })
  const cerrar = () => {
    setAbierto(null)
    foco()
  }

  const consultarCon = (c: Consulta) => {
    setConsulta(c)
    setIds(idsDe(renglones, c))
    setMarca(inicio(renglones, c))
    caja.current?.scrollTo({ top: 0 })
  }

  const avisar = (title: string, tipo: 'success' | 'warning' | 'error' = 'success') => sileo[tipo]({ title })

  const cambiar = (cambios: Cambio[], verbo: string) => {
    if (!cambios.length) return
    p.onCambiar(cambios)
    avisar(cuantos(cambios.length, verbo))
  }
  const deshacer = () => {
    if (!p.puedeDeshacer) return
    p.onDeshacer()
    avisar('Se deshizo el último cambio.')
  }

  /* Geometria: los renglones miden todos lo mismo, asi que alcanza con contar. */

  const titulos = () => [...caja.current!.querySelectorAll('thead th')].map((t) => t.getBoundingClientRect())

  const celdaEn = (x: number, y: number) => {
    const el = caja.current!
    const r = Math.floor((y - el.getBoundingClientRect().top - cabecera() + el.scrollTop) / ALTO)
    const i = titulos().findIndex((t) => x < t.right)
    return { r, c: (i < 0 ? COLUMNAS.length : i) - 1 }
  }

  const mostrar = (r: number, c: number) => {
    const el = caja.current!
    const y = r * ALTO
    const alto = el.clientHeight - cabecera()
    if (y < el.scrollTop) el.scrollTop = y
    else if (y + ALTO > el.scrollTop + alto) el.scrollTop = y + ALTO - alto
    const t = titulos()[c + 1]
    const m = el.getBoundingClientRect()
    if (t.left < m.left) el.scrollLeft -= m.left - t.left
    else if (t.right > m.left + el.clientWidth) el.scrollLeft += t.right - m.left - el.clientWidth
  }

  const mover = (dr: number, dc: number, extender: boolean) => {
    const b = Math.max(0, Math.min(tope, sel.b + dr))
    const d = Math.max(0, Math.min(ULTIMA, sel.d + dc))
    setMarca(extender ? { ...sel, b, d } : { a: b, b, c: d, d })
    mostrar(b, d)
  }

  const SALDO = COLUMNAS.findIndex((c) => c.clave === 'saldo')

  /** El saldo inicial no viene del banco: se puede poner a mano. */
  const editarInicial = (tecla: string) => {
    if (!activo?.inicial) return
    mostrar(sel.b, SALDO)
    setMarca({ a: sel.b, b: sel.b, c: SALDO, d: SALDO })
    const el = caja.current!
    const ancla = {
      x: titulos()[SALDO + 1].left,
      y: el.getBoundingClientRect().top + cabecera() + sel.b * ALTO - el.scrollTop,
      alto: ALTO,
    }
    setAbierto({ tipo: 'saldo', ancla, hoja: activo.fila.hoja, inicial: tecla || formatoARS(activo.fila.saldo) })
  }

  const ponerInicial = (hoja: string, centavos: number | null) => {
    cerrar()
    p.onInicial(hoja, centavos)
    avisar(centavos === null ? 'El saldo inicial vuelve al calculado.' : 'Saldo inicial cambiado.')
  }

  const editar = (inicial: string) => {
    if (!activo) return
    if (elegidos.length === 1 && activo.inicial) return editarInicial(inicial)
    if (elegidos.every((r) => r.inicial)) return avisar('El saldo inicial se cambia de a uno.', 'warning')
    mostrar(sel.b, EDITABLE)
    setMarca({ a: sel.a, b: sel.b, c: EDITABLE, d: EDITABLE })
    const el = caja.current!
    const ancla = {
      x: titulos()[EDITABLE + 1].left,
      y: el.getBoundingClientRect().top + cabecera() + sel.b * ALTO - el.scrollTop,
      alto: ALTO,
    }
    setAbierto({ tipo: 'editar', inicial, ancla })
  }

  const poner = (c: string) => {
    cerrar()
    if (elegidos.length === 1) mover(1, 0, false)
    cambiar(
      elegidos.flatMap((r): Cambio[] => (r.inicial ? [] : [[r.fila.id, c]])),
      'cambiado',
    )
  }

  const confirmarElegidos = () => cambiar(confirmables(elegidos), 'confirmado')
  const puedeRellenar = elegidos.length > 1 && g.c0 <= EDITABLE && g.c1 >= EDITABLE
  const haciaAbajo = () => {
    if (puedeRellenar) cambiar(rellenar(visibles, { ...g, r1: g.r0 }, g.r1), 'rellenado')
    else avisar('Para rellenar, seleccioná varias celdas de Concepto2.', 'warning')
  }
  const todo = () => setMarca({ a: 0, b: tope, c: 0, d: ULTIMA })

  /* Arrastre: seleccionar celdas, renglones enteros o rellenar desde la esquina. */

  const bajar = (e: MouseEvent) => {
    if (e.button !== 0 || !enCelda(e)) return
    e.preventDefault()
    cerrar()
    const desde = celdaEn(e.clientX, e.clientY)
    const esRelleno = (e.target as Element).closest('[data-relleno]') !== null
    const completo = desde.c < 0
    const a = e.shiftKey ? sel.a : desde.r
    const c = completo ? 0 : e.shiftKey ? sel.c : desde.c
    const punto = { x: e.clientX, y: e.clientY }
    let hasta = g.r1

    const seguir = () => {
      const q = celdaEn(punto.x, punto.y)
      const r = Math.max(0, Math.min(tope, q.r))
      if (esRelleno) {
        hasta = Math.max(g.r1, r)
        setRelleno(hasta)
      } else setMarca({ a, b: r, c, d: completo ? ULTIMA : Math.max(0, Math.min(ULTIMA, q.c)) })
    }
    seguir()

    // Si se arrastra fuera del borde, la planilla acompaña.
    const reloj = window.setInterval(() => {
      const el = caja.current
      if (!el) return
      const m = el.getBoundingClientRect()
      const paso = punto.y > m.bottom ? 1 : punto.y < m.top + cabecera() ? -1 : 0
      if (!paso) return
      el.scrollTop += paso * ALTO
      seguir()
    }, 40)
    const arrastrar = (ev: globalThis.MouseEvent) => {
      punto.x = ev.clientX
      punto.y = ev.clientY
      seguir()
    }
    const soltar = () => {
      window.clearInterval(reloj)
      window.removeEventListener('mousemove', arrastrar)
      window.removeEventListener('mouseup', soltar)
      if (!esRelleno) return
      setRelleno(null)
      cambiar(rellenar(visibles, g, hasta), 'rellenado')
      setMarca({ a: g.r0, b: hasta, c: EDITABLE, d: EDITABLE })
    }
    window.addEventListener('mousemove', arrastrar)
    window.addEventListener('mouseup', soltar)
  }

  const contextual = (e: MouseEvent) => {
    if (!enCelda(e)) return
    e.preventDefault()
    foco()
    const { r, c } = celdaEn(e.clientX, e.clientY)
    const d = Math.max(0, c)
    if (r < g.r0 || r > g.r1) setMarca({ a: r, b: r, c: d, d })
    setAbierto({ tipo: 'menu', ancla: { x: e.clientX, y: e.clientY, alto: 0 } })
  }

  const tecla = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || !visibles.length) return
    const ctrl = e.ctrlKey || e.metaKey
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    const pagina = Math.max(1, Math.floor((vista.alto - cabecera()) / ALTO) - 1)
    const n = visibles.length
    const pasos: Record<string, [number, number]> = {
      ArrowDown: [ctrl ? n : 1, 0],
      ArrowUp: [ctrl ? -n : -1, 0],
      ArrowLeft: [0, ctrl ? -ULTIMA : -1],
      ArrowRight: [0, ctrl ? ULTIMA : 1],
      PageDown: [pagina, 0],
      PageUp: [-pagina, 0],
      Home: [ctrl ? -n : 0, -ULTIMA],
      End: [ctrl ? n : 0, ULTIMA],
    }
    const buscar = () => buscador.current?.select()
    // Valen los atajos del Excel en castellano (Ctrl+E, Ctrl+J, Ctrl+B) y los de siempre.
    const atajos: Record<string, () => void> = {
      z: deshacer,
      a: todo,
      e: todo,
      d: haciaAbajo,
      j: haciaAbajo,
      b: buscar,
      f: buscar,
      Enter: confirmarElegidos,
    }
    const escribe = e.key.length === 1 && !ctrl && !e.altKey

    if (pasos[k]) mover(...pasos[k], e.shiftKey)
    else if (ctrl && atajos[k]) atajos[k]()
    else if (k === 'Enter' || k === 'F2') editar('')
    else if (escribe && (soloCategoria || (elegidos.length === 1 && activo?.inicial && /[\d$,.-]/.test(e.key))))
      // Si se empieza a escribir el saldo con el punto del numerico, arranca con la coma.
      editar(!soloCategoria && esPuntoDelNumerico(e) ? ',' : e.key.trim())
    else if (escribe) avisar('Esa columna viene del banco. Lo que se edita es Concepto2.', 'warning')
    else return
    e.preventDefault()
  }

  const alCopiar = (e: ClipboardEvent) => {
    e.preventDefault()
    e.clipboardData.setData('text/plain', copiar(visibles, g))
    avisar('Copiado. Se puede pegar en Excel.')
  }

  const alPegar = (e: ClipboardEvent) => {
    e.preventDefault()
    if (!soloCategoria) return avisar('Para pegar categorías, parate en Concepto2.', 'warning')
    const conocidas = p.categorias.map((c) => c.nombre)
    const { cambios, rechazados } = pegar(visibles, g, e.clipboardData.getData('text/plain'), conocidas)
    cambiar(cambios, 'cambiado')
    if (rechazados)
      avisar(
        rechazados === 1
          ? '1 valor no es una categoría y no se pegó.'
          : `${entero(rechazados)} valores no son categorías y no se pegaron.`,
        'warning',
      )
  }

  const unica = elegidos.length === 1 ? activo?.fila.categoria : null
  const verSolo = () => {
    const otras = new Set(renglones.map((x) => x.fila.categoria ?? ''))
    otras.delete(unica ?? '')
    consultarCon({ ...consulta, ocultos: { ...consulta.ocultos, categoria: [...otras] } })
  }
  const alPortapapeles = () =>
    void navigator.clipboard.writeText(copiar(visibles, g)).then(
      () => avisar('Copiado. Se puede pegar en Excel.'),
      () => avisar('El navegador no dejó copiar. Probá con Ctrl + C.', 'error'),
    )

  const conFiltro = (c: ClaveColumna) => {
    const x = consulta.condiciones[c]
    return consulta.ocultos[c] !== undefined || (x !== undefined && (x.a !== '' || x.b !== ''))
  }
  const filtrada = consulta.orden !== null || COLUMNAS.some((c) => conFiltro(c.clave))
  const desde = Math.max(0, Math.floor(vista.arriba / ALTO) - MARGEN)
  const hasta = Math.min(visibles.length, Math.ceil((vista.arriba + vista.alto) / ALTO) + MARGEN)
  const fin = relleno ?? g.r1

  const celdas = (r: Renglon, i: number) => {
    const enFila = i >= g.r0 && i <= fin
    return COLUMNAS.map((c, j) => {
      const dentro = enFila && j >= g.c0 && j <= g.c1
      const pendiente = c.clave === 'categoria' && r.fila.estado === 'revisar'
      const borde = [
        i === g.r0 && 'inset 0 1.5px 0 var(--color-ink)',
        i === fin && 'inset 0 -1.5px 0 var(--color-ink)',
        j === g.c0 && 'inset 1.5px 0 0 var(--color-ink)',
        j === g.c1 && 'inset -1.5px 0 0 var(--color-ink)',
      ].filter(Boolean)
      const t = texto(r, c.clave)
      const clases = [
        c.importe && 'amount text-right',
        c.clave === 'cpbte' && 'font-mono text-[11.5px] font-normal',
        c.tenue && !(r.inicial && c.clave === 'saldo') && 'text-muted',
        pendiente || (r.inicial === 'calculado' && c.clave === 'saldo') ? 'pend text-revisar' : dentro && !(i === sel.a && j === sel.c) && 'sel',
      ]
      return (
        <td
          key={c.clave}
          data-celda
          title={c.clave === 'concepto' ? t : undefined}
          style={dentro && borde.length ? { boxShadow: borde.join(', ') } : undefined}
          className={clases.filter(Boolean).join(' ')}
        >
          {c.clave !== 'categoria' ? t : !pendiente ? <Categoria valor={t} /> : t ? `¿${t}?` : 'Elegir categoría'}
          {soloCategoria && i === fin && j === EDITABLE && (
            <i
              data-relleno
              className="absolute -right-px -bottom-px size-[9px] cursor-crosshair border border-surface bg-ink before:absolute before:-inset-1.5"
            />
          )}
        </td>
      )
    })
  }

  return (
    <>
      <div className="toolbar flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
        <h2 className="mr-2 ml-0.5 text-[15px] font-semibold">{p.titulo}</h2>
        {VISTAS.filter(
          // Sin Recaudación anterior son todos nuevos, y "Corregidos" solo importa si hay.
          ([v]) =>
            v === 'todos' ||
            v === 'revisar' ||
            consulta.vista === v ||
            (conteo[v] > 0 && (v === 'signo' || conteo[v] < conteo.todos)),
        ).map(([v, t]) => (
          <button
            key={v}
            type="button"
            aria-pressed={consulta.vista === v}
            className={consulta.vista === v ? 'btn-dark' : v === 'signo' ? 'btn text-error' : 'btn'}
            onClick={() => consultarCon({ ...consulta, vista: v })}
          >
            {t} <span className="amount opacity-75">{entero(conteo[v])}</span>
          </button>
        ))}
        {filtrada && (
          <button
            type="button"
            className="btn border-dashed"
            onClick={() => consultarCon({ ...consulta, orden: null, ocultos: {}, condiciones: {} })}
          >
            Quitar filtros
          </button>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {aConfirmar.length > 0 && (
            <button
              type="button"
              className="btn-dark"
              onClick={() => {
                cambiar(aConfirmar, 'confirmado')
                foco()
              }}
            >
              {aConfirmar.length === 1 ? 'Confirmar sugerencia' : `Confirmar ${entero(aConfirmar.length)} sugerencias`}
            </button>
          )}
          <div role="group" aria-label="Alto de las filas" className="inline-flex h-8 overflow-hidden rounded-lg border border-line">
            {(Object.keys(ALTOS) as Alto[]).map((a) => (
              <button
                key={a}
                type="button"
                title={`Filas ${a}`}
                aria-label={`Filas ${a}`}
                aria-pressed={filas === a}
                className="grid w-8 place-items-center text-muted hover:bg-hover aria-pressed:bg-hover aria-pressed:text-ink"
                onClick={() => cambiarAlto(a)}
              >
                <IconoFilas lineas={LINEAS[a]} />
              </button>
            ))}
          </div>
          <button type="button" className="btn" disabled={!p.puedeDeshacer} title="Ctrl + Z" onClick={deshacer}>
            Deshacer
          </button>
          <input
            ref={buscador}
            type="search"
            className="field w-64"
            aria-label="Buscar movimientos"
            placeholder="Buscar nombre, CUIT o importe"
            value={consulta.buscar}
            onChange={(e) => consultarCon({ ...consulta, buscar: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== 'ArrowDown') return
              e.preventDefault()
              foco()
            }}
          />
        </div>
      </div>

      {p.avisos.length > 0 && (
        <div className="border-b border-line px-3.5 py-2">
          <Avisos avisos={p.avisos} />
        </div>
      )}

      <div className="detalle flex min-h-8 shrink-0 items-center border-b border-line">
        <span className="amount flex w-[52px] shrink-0 items-center justify-center self-stretch border-r border-line text-[11px] text-muted">
          {activo?.n}
        </span>
        <span className="min-w-0 px-2.5 py-1.5 break-words">
          {activo && ((sel.d !== EDITABLE && texto(activo, COLUMNAS[sel.d].clave)) || texto(activo, 'concepto'))}
        </span>
        {activo && (activo.fila.estado !== 'previa' || activo.inicial) && (
          <span
            className={`ml-auto max-w-[45%] shrink-0 pr-3 pl-4 text-right text-xs ${activo.fila.estado === 'revisar' || activo.inicial === 'calculado' ? 'text-revisar' : 'font-normal text-muted'}`}
          >
            {activo.fila.motivo}
          </span>
        )}
      </div>

      <div
        ref={caja}
        tabIndex={0}
        role="region"
        aria-label={`Movimientos de ${p.titulo}`}
        className="min-h-0 flex-1 overflow-auto focus-visible:outline-none"
        onMouseDown={bajar}
        onDoubleClick={(e) => enCelda(e) && editar('')}
        onContextMenu={contextual}
        onKeyDown={tecla}
        onCopy={alCopiar}
        onPaste={alPegar}
        onWheel={() => abierto && setAbierto(null)}
        onScroll={(e) => setVista({ arriba: e.currentTarget.scrollTop, alto: e.currentTarget.clientHeight })}
      >
        <table
          className="grilla"
          data-filas={filas}
          aria-rowcount={visibles.length + 1}
          style={{ minWidth: 52 + COLUMNAS.reduce((t, c) => t + (anchos[c.clave] ?? c.ancho ?? 196), 0) }}
        >
          <thead>
            <tr>
              <th scope="col" style={{ width: 52 }}>
                <button
                  type="button"
                  aria-label="Seleccionar todo"
                  className="block h-full w-full hover:bg-hover"
                  onClick={() => {
                    todo()
                    foco()
                  }}
                />
              </th>
              {COLUMNAS.map((c, i) => {
                const orden = consulta.orden?.clave === c.clave ? consulta.orden.sentido : 0
                const marca = conFiltro(c.clave) ? '●' : orden > 0 ? '↑' : orden < 0 ? '↓' : null
                return (
                  <th
                    key={c.clave}
                    scope="col"
                    style={{ width: anchos[c.clave] ?? c.ancho }}
                    aria-sort={orden > 0 ? 'ascending' : orden < 0 ? 'descending' : undefined}
                  >
                    <button
                      type="button"
                      className={`flex h-full w-full items-center gap-1.5 px-2 text-muted hover:bg-hover hover:text-ink ${c.importe ? 'justify-end' : 'justify-between'}`}
                      title={`Ordenar o filtrar ${c.titulo}`}
                      onClick={(e) => {
                        const b = e.currentTarget.getBoundingClientRect()
                        setAbierto({ tipo: 'filtro', columna: i, ancla: { x: b.left, y: b.top, alto: b.height } })
                      }}
                    >
                      {c.titulo}
                      {marca ? (
                        <span aria-hidden className="text-ink">
                          {marca}
                        </span>
                      ) : (
                        <svg
                          aria-hidden
                          width="10"
                          height="10"
                          viewBox="0 0 10 10"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.4"
                        >
                          <path d="M2 3.5 5 6.5 8 3.5" />
                        </svg>
                      )}
                    </button>
                    <span
                      aria-hidden
                      title="Arrastrar para cambiar el ancho (doble clic: el de siempre)"
                      className="absolute top-0 -right-1 z-20 h-full w-2 cursor-col-resize hover:bg-line"
                      onMouseDown={(e) => estirar(c.clave, e)}
                      onDoubleClick={(e) => (e.stopPropagation(), restablecer(c.clave))}
                    />
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {desde > 0 && <tr aria-hidden style={{ height: desde * ALTO }} />}
            {visibles.slice(desde, hasta).map((r, k) => (
              <tr key={r.fila.id} aria-rowindex={desde + k + 2}>
                <td
                  data-celda
                  className={`amount cursor-default! text-center text-[11px] font-normal text-muted ${desde + k >= g.r0 && desde + k <= fin ? 'sel' : ''}`}
                >
                  {r.n}
                </td>
                {celdas(r, desde + k)}
              </tr>
            ))}
            {hasta < visibles.length && <tr aria-hidden style={{ height: (visibles.length - hasta) * ALTO }} />}
          </tbody>
        </table>
        {(!visibles.length || !conteo.todos) && (
          <p className="px-4 py-16 text-center text-muted">
            {!conteo.todos
              ? 'Esta cuenta no tuvo movimientos en el mes.'
              : consulta.vista === 'revisar' && !conteo.revisar
                ? 'No queda nada para revisar.'
                : 'Ningún movimiento coincide.'}
          </p>
        )}
      </div>

      <section
        aria-label="Subtotal"
        className="amount flex shrink-0 flex-wrap items-baseline gap-x-6 gap-y-1 border-t border-line px-3.5 py-2 text-muted"
      >
        <span>
          {completa ? 'Total de la hoja' : `Subtotal de ${entero(sub.movimientos)} de ${entero(conteo.todos)}`}
        </span>
        {sub.inicial !== null && (
          <span>
            Saldo inicial <span className="ml-1 text-ink">{formatoARS(sub.inicial)}</span>
          </span>
        )}
        <span>
          Créditos <span className="ml-1 text-ink">{formatoARS(sub.creditos)}</span>
        </span>
        <span>
          Débitos <span className="ml-1 text-ink">{formatoARS(sub.debitos)}</span>
        </span>
        <span>
          Balance <strong className="ml-1 text-[15px] font-semibold text-ink">{formatoARS(sub.balance)}</strong>
        </span>
        {completa && p.saldoBanco !== null && (
          <span className={`ml-auto ${sub.balance === p.saldoBanco ? 'text-cobranza' : 'text-error'}`}>
            {sub.balance === p.saldoBanco
              ? 'Coincide con el saldo del banco'
              : `El saldo del banco es ${formatoARS(p.saldoBanco)}: diferencia de ${formatoARS(p.saldoBanco - sub.balance)}`}
          </span>
        )}
      </section>

      <div className="order-last flex flex-wrap gap-x-5 gap-y-1 border-t border-line px-3.5 py-[7px] text-xs font-normal text-muted">
        <span className="amount ml-auto">
          Recuento: <b className="font-semibold text-ink">{entero(resumen.recuento)}</b>
        </span>
        <span className="amount">
          Suma: <b className="font-semibold text-ink">{resumen.suma === null ? '—' : formatoARS(resumen.suma)}</b>
        </span>
        {elegidos.length > 1 && (
          <span className="amount">
            Balance: <b className="font-semibold text-ink">{formatoARS(subtotal(elegidos).balance)}</b>
          </span>
        )}
      </div>

      {abierto?.tipo === 'editar' && (
        <Flotante ancla={abierto.ancla} ancho={264} etiqueta="Cambiar Concepto2" onCerrar={cerrar}>
          <ElegirCategoria
            categorias={p.categorias}
            actual={activo?.fila.categoria ?? null}
            inicial={abierto.inicial}
            onElegir={poner}
          />
        </Flotante>
      )}
      {abierto?.tipo === 'saldo' && (
        <Flotante ancla={abierto.ancla} ancho={264} etiqueta="Cambiar saldo inicial" onCerrar={cerrar}>
          <EditarSaldo
            etiqueta="Saldo inicial"
            inicial={abierto.inicial}
            onGuardar={(c) => ponerInicial(abierto.hoja, c)}
          />
        </Flotante>
      )}
      {abierto?.tipo === 'menu' && (
        <Flotante ancla={abierto.ancla} ancho={250} etiqueta="Acciones" onCerrar={cerrar}>
          <Accion
            nombre={elegidos.length === 1 && activo?.inicial ? 'Cambiar saldo inicial' : 'Cambiar Concepto2'}
            atajo="Enter"
            onHacer={() => editar('')}
          />
          {confirmables(elegidos).length > 0 && (
            <Accion nombre="Confirmar sugerencia" atajo="Ctrl + Enter" onHacer={() => (cerrar(), confirmarElegidos())} />
          )}
          {puedeRellenar && (
            <Accion nombre="Rellenar hacia abajo" atajo="Ctrl + D" onHacer={() => (cerrar(), haciaAbajo())} />
          )}
          {unica && <Accion nombre={`Ver solo ${unica}`} onHacer={() => (cerrar(), verSolo())} />}
          <Accion nombre="Copiar" atajo="Ctrl + C" onHacer={() => (cerrar(), alPortapapeles())} />
        </Flotante>
      )}
      {abierto?.tipo === 'filtro' && (
        <Flotante
          key={abierto.columna}
          ancla={abierto.ancla}
          ancho={COLUMNAS[abierto.columna].clave === 'concepto' ? 420 : 270}
          etiqueta={`Ordenar o filtrar ${COLUMNAS[abierto.columna].titulo}`}
          onCerrar={cerrar}
        >
          <FiltroColumna
            columna={COLUMNAS[abierto.columna]}
            renglones={renglones}
            consulta={consulta}
            onConsulta={consultarCon}
            onCerrar={cerrar}
          />
        </Flotante>
      )}
    </>
  )
}
