const KEY = 'recaudacion.cuentas-propias'

/**
 * Lo unico que se guarda, y solo en este navegador: que pase corresponde a cada
 * cuenta propia. Los extractos y el informe nunca se guardan.
 */
export function leerFijas(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function guardarFijas(f: Record<string, string>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(f))
  } catch {
    // Navegacion privada: se vuelve a confirmar la proxima vez.
  }
}
