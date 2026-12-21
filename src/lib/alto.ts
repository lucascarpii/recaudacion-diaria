/** Alto de las filas de la planilla, en px. La letra y los margenes los ajusta .grilla en index.css. */
export const ALTOS = { amplias: 32, medianas: 28, chicas: 24, minimas: 20 }
export type Alto = keyof typeof ALTOS

const CLAVE = 'recaudacion.filas'

export function leerAlto(): Alto {
  try {
    const a = localStorage.getItem(CLAVE)
    if (a && Object.hasOwn(ALTOS, a)) return a as Alto
  } catch {
    // Sin almacenamiento: se usa el de siempre.
  }
  return 'amplias'
}

export function guardarAlto(a: Alto) {
  try {
    localStorage.setItem(CLAVE, a)
  } catch {
    // Sin almacenamiento vale solo hasta cambiar de hoja.
  }
}
