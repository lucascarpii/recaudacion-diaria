/**
 * Recuerda los ultimos Recaudación en este navegador (IndexedDB), para no tener
 * que subirlos cada dia. No salen de la computadora.
 */
export type Recordado = { mes: string; nombre: string; bytes: Uint8Array; guardado: string }

const MESES_GUARDADOS = 3

const pedir = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ok, mal) => {
    r.onsuccess = () => ok(r.result)
    r.onerror = () => mal(r.error)
  })

async function almacen(modo: IDBTransactionMode): Promise<IDBObjectStore> {
  const abrir = indexedDB.open('recaudacion', 1)
  abrir.onupgradeneeded = () => abrir.result.createObjectStore('libros', { keyPath: 'mes' })
  return (await pedir(abrir)).transaction('libros', modo).objectStore('libros')
}

/** Del mas nuevo al mas viejo. Vacio si el navegador no deja guardar. */
export async function recordados(): Promise<Recordado[]> {
  try {
    const todos = await pedir((await almacen('readonly')).getAll() as IDBRequest<Recordado[]>)
    return todos.sort((a, b) => b.mes.localeCompare(a.mes))
  } catch {
    return []
  }
}

/** Devuelve false si no se pudo guardar. */
export async function recordar(libros: Omit<Recordado, 'guardado'>[]): Promise<boolean> {
  try {
    const guardado = new Date().toISOString()
    for (const l of libros) await pedir((await almacen('readwrite')).put({ ...l, guardado }))
    for (const viejo of (await recordados()).slice(MESES_GUARDADOS)) await olvidar(viejo.mes)
    return true
  } catch {
    return false
  }
}

export async function olvidar(mes: string) {
  await pedir((await almacen('readwrite')).delete(mes))
}
