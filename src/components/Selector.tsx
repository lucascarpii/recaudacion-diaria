import { useEffect, useId, useRef, useState } from 'react'

import { Flotante } from './Flotante'

export type Opcion<T extends string> = { valor: T; texto: string }

type Props<T extends string> = {
  valor: T | ''
  opciones: Opcion<T>[]
  onElegir: (valor: T) => void
  etiqueta?: string
  /** Lo que se ve mientras no hay nada elegido. */
  vacio?: string
  className?: string
}

const Chevron = () => (
  <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const Tilde = () => (
  <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** Reemplaza al select del navegador: lista propia, con teclado y escritura para saltar a una opcion. */
export function Selector<T extends string>({ valor, opciones, onElegir, etiqueta, vacio = '', className = '' }: Props<T>) {
  const id = useId()
  const boton = useRef<HTMLButtonElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const cerroEn = useRef(0)
  const escrito = useRef({ texto: '', hasta: 0 })
  const [ancla, setAncla] = useState<{ x: number; y: number; alto: number; ancho: number } | null>(null)
  const [activa, setActiva] = useState(0)

  const elegida = opciones.find((o) => o.valor === valor)

  const abrir = () => {
    const r = boton.current!.getBoundingClientRect()
    // Se abre al menos tan ancha como el boton, y mas si hay opciones largas.
    const largo = 48 + 7 * Math.max(...opciones.map((o) => o.texto.length))
    setAncla({ x: r.left, y: r.top, alto: r.height + 4, ancho: Math.min(360, Math.max(r.width, 144, largo)) })
    setActiva(Math.max(0, opciones.findIndex((o) => o.valor === valor)))
  }
  const cerrar = (devolverFoco = false) => {
    cerroEn.current = performance.now()
    setAncla(null)
    if (devolverFoco) boton.current?.focus()
  }
  const elegir = (o: Opcion<T>) => {
    cerrar(true)
    if (o.valor !== valor) onElegir(o.valor)
  }

  const abierta = ancla !== null
  useEffect(() => {
    if (!abierta) return
    lista.current?.focus({ preventScroll: true })
    const fuera = (e: Event) => {
      if (lista.current?.contains(e.target as Node)) return
      cerroEn.current = performance.now()
      setAncla(null)
    }
    window.addEventListener('scroll', fuera, true)
    window.addEventListener('resize', fuera)
    return () => {
      window.removeEventListener('scroll', fuera, true)
      window.removeEventListener('resize', fuera)
    }
  }, [abierta])

  useEffect(() => {
    document.getElementById(`${id}-${activa}`)?.scrollIntoView({ block: 'nearest' })
  }, [id, activa, ancla])

  const teclas = (e: React.KeyboardEvent) => {
    const ultima = opciones.length - 1
    const ir = (i: number) => setActiva(Math.min(ultima, Math.max(0, i)))
    if (e.key === 'Escape') {
      // El dialogo y los menus de alrededor tambien cierran con Escape: solo se cierra la lista.
      e.preventDefault()
      e.stopPropagation()
      return cerrar(true)
    }
    if (e.key === 'Tab') return cerrar()
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      return elegir(opciones[activa])
    }
    const salto: Record<string, number> = { ArrowDown: activa + 1, ArrowUp: activa - 1, Home: 0, End: ultima }
    if (e.key in salto) {
      e.preventDefault()
      return ir(salto[e.key])
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const ahora = performance.now()
      const t = escrito.current
      t.texto = (ahora > t.hasta ? '' : t.texto) + e.key.toLowerCase()
      t.hasta = ahora + 700
      const i = opciones.findIndex((o) => o.texto.toLowerCase().startsWith(t.texto))
      if (i >= 0) ir(i)
    }
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-label={etiqueta}
        aria-haspopup="listbox"
        aria-expanded={ancla !== null}
        className={`field flex items-center justify-between gap-2 text-left ${className}`}
        onClick={() => {
          // El mousedown sobre el boton ya cerro la lista: este click no la vuelve a abrir.
          if (ancla) cerrar()
          else if (performance.now() - cerroEn.current > 200) abrir()
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
          e.preventDefault()
          if (!ancla) abrir()
        }}
      >
        <span className={`min-w-0 truncate ${elegida ? '' : 'font-normal text-muted'}`}>{elegida?.texto ?? vacio}</span>
        <Chevron />
      </button>
      {ancla && (
        <Flotante ancla={ancla} ancho={ancla.ancho} etiqueta={etiqueta ?? vacio} onCerrar={() => cerrar()}>
          <div
            ref={lista}
            role="listbox"
            tabIndex={-1}
            aria-label={etiqueta ?? vacio}
            aria-activedescendant={`${id}-${activa}`}
            className="max-h-[min(18rem,50vh)] overflow-auto outline-none [scrollbar-width:thin]"
            onKeyDown={teclas}
          >
            {opciones.map((o, i) => (
              <div
                key={o.valor}
                id={`${id}-${i}`}
                role="option"
                aria-selected={o.valor === valor}
                className={`flex min-h-[30px] cursor-pointer items-center gap-2 rounded-md px-2 py-1 ${i === activa ? 'bg-hover' : ''}`}
                onMouseMove={() => i !== activa && setActiva(i)}
                onClick={() => elegir(o)}
              >
                <span className="min-w-0 flex-1 truncate">{o.texto}</span>
                {o.valor === valor && <Tilde />}
              </div>
            ))}
          </div>
        </Flotante>
      )}
    </>
  )
}
