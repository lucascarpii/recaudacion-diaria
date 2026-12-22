/**
 * El punto del teclado numerico manda un "." aunque el importe se escribe con
 * coma decimal (1.500,50). En los campos de importe esa tecla escribe una coma.
 * El punto del teclado principal no se toca: sigue sirviendo para los miles.
 */

type Tecla = { code: string; key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }

/** La tecla del punto del numerico con Bloq Num activo (apagado manda Supr). */
export function esPuntoDelNumerico(e: Tecla): boolean {
  return e.code === 'NumpadDecimal' && e.key === '.' && !e.ctrlKey && !e.metaKey && !e.altKey
}

/** Pone una coma donde esta el cursor, reemplazando lo que este seleccionado. */
export function ponerComa(valor: string, inicio: number | null, fin: number | null) {
  const a = Math.max(0, Math.min(inicio ?? valor.length, valor.length))
  const b = Math.max(a, Math.min(fin ?? a, valor.length))
  return { valor: `${valor.slice(0, a)},${valor.slice(b)}`, cursor: a + 1 }
}

type Evento = Tecla & { currentTarget: HTMLInputElement; preventDefault: () => void }

/**
 * Para el onKeyDown de un campo de importe: si es el punto del numerico,
 * escribe una coma con `cambiar` y devuelve true. Si no, no hace nada.
 */
export function comaDelNumerico(e: Evento, cambiar: (valor: string) => void): boolean {
  if (!esPuntoDelNumerico(e)) return false
  e.preventDefault()
  const el = e.currentTarget
  const { valor, cursor } = ponerComa(el.value, el.selectionStart, el.selectionEnd)
  cambiar(valor)
  // React vuelve a escribir el valor: el cursor se acomoda despues de eso.
  requestAnimationFrame(() => {
    if (document.activeElement === el) el.setSelectionRange(cursor, cursor)
  })
  return true
}
