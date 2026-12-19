export type Tema = 'claro' | 'oscuro'

const CLAVE = 'recaudacion.tema'

/** El elegido en este navegador; si no, el del sistema. */
export function leerTema(): Tema {
  try {
    const t = localStorage.getItem(CLAVE)
    if (t === 'claro' || t === 'oscuro') return t
  } catch {
    // Sin almacenamiento: se usa el del sistema.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
}

export function aplicarTema(t: Tema) {
  document.documentElement.dataset.tema = t
}

export function guardarTema(t: Tema) {
  try {
    localStorage.setItem(CLAVE, t)
  } catch {
    // Sin almacenamiento vale solo hasta cerrar.
  }
}
