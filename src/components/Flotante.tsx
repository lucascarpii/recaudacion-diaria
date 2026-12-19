import type { ReactNode } from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

type Props = {
  /** Esquina de la que cuelga, en pantalla. `alto` es lo que ocupa la celda o el boton. */
  ancla: { x: number; y: number; alto: number }
  ancho: number
  etiqueta: string
  onCerrar: () => void
  children: ReactNode
}

/** Menu o lista que cuelga de una celda. Si no entra abajo, se abre para arriba. */
export function Flotante({ ancla, ancho, etiqueta, onCerrar, children }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [arriba, setArriba] = useState(ancla.y + ancla.alto)
  const cerrar = useRef(onCerrar)
  useEffect(() => {
    cerrar.current = onCerrar
  })

  useLayoutEffect(() => {
    const alto = ref.current!.offsetHeight
    const abajo = ancla.y + ancla.alto
    setArriba(abajo + alto <= window.innerHeight - 8 ? abajo : Math.max(8, ancla.y - alto))
  }, [ancla])

  useEffect(() => {
    const afuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) cerrar.current()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar.current()
    }
    window.addEventListener('mousedown', afuera, true)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('mousedown', afuera, true)
      window.removeEventListener('keydown', escape)
    }
  }, [])

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={etiqueta}
      className="pop"
      style={{ left: Math.max(8, Math.min(ancla.x, window.innerWidth - ancho - 8)), top: arriba, width: ancho }}
    >
      {children}
    </div>
  )
}
