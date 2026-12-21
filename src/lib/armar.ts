import { CUENTAS, cuentaVacia, mismaHoja } from './bancos'
import type { CuentaPropia } from './clasificar'
import type { Concepto } from './conceptos'
import { aprender } from './clasificar'
import { aFechaAr, diaAnterior, formatoARS, normalizar } from './texto'
import type { Cuenta, Extracto, Libro, Movimiento } from './tipos'

export type Estado =
  /** Ya estaba en el Recaudación anterior con esa categoria. */
  | 'previa'
  /** La app la completo con seguridad. */
  | 'auto'
  /** Hay que mirarla antes de descargar. */
  | 'revisar'

export type Fila = Movimiento & {
  id: string
  hoja: string
  categoria: string | null
  estado: Estado
  motivo: string
  /** Como figuraba en el libro anterior, si la app propone otra cosa. */
  anterior: string | null
  /** No estaba en el libro anterior. */
  nuevo: boolean
}

export type Aviso = { tono: 'error' | 'warning' | 'neutral'; texto: string }

export type CambioDia = {
  dia: string
  hoja: string
  agregados: number
  quitados: number
  /** Centavos de cobranza que suma o resta respecto del informe anterior. */
  cobranza: number
}

export type CuentaArmada = {
  cuenta: Cuenta
  archivos: string[]
  filas: Fila[]
  saldoInicial: number | null
  /** El saldo inicial no vino de ningun lado: se calculo con el primer movimiento. */
  sinInicial: boolean
  saldoFinal: number | null
  avisos: Aviso[]
}

export type Informe = {
  mes: string
  cuentas: CuentaArmada[]
  categorias: string[]
  canonica: (c: string) => string
  cambios: CambioDia[]
  cuentasPropias: CuentaPropia[]
}

/**
 * Identidad de un movimiento entre un extracto y otro. Con comprobante alcanza
 * con fecha, numero e importe: el banco suele completar el texto al dia siguiente.
 * El saldo no sirve, porque cambia si entra una acreditacion con fecha anterior.
 */
function clave(m: Movimiento): string {
  const b = `${m.momento}|${m.monto}|`
  if (m.cpbte) return `${b}${m.cpbte}`
  return `${b}${normalizar(m.concepto)}|${normalizar(m.referencia).replace(/[\s|]+$/, '')}`
}

function agrupar<T extends Movimiento>(ms: T[]): Map<string, T[]> {
  const r = new Map<string, T[]>()
  for (const m of ms) {
    const k = clave(m)
    const g = r.get(k)
    if (g) g.push(m)
    else r.set(k, [m])
  }
  return r
}

/** Decide a que hoja pertenece un extracto. Null si no hay forma de saberlo. */
export function reconocerCuenta(e: Extracto, libros: Libro[]): string | null {
  const hojas = CUENTAS.filter((c) => c.formato === e.formato)
  // Primero por contenido: si comparte movimientos con una hoja, es esa.
  const claves = new Set(e.movimientos.map(clave))
  let mejor: string | null = null
  let max = 0
  for (const { hoja } of hojas) {
    let n = 0
    for (const l of libros)
      for (const c of l.cuentas)
        if (mismaHoja(c.hoja, hoja)) for (const m of c.movimientos) if (claves.has(clave(m))) n++
    if (n > max) [mejor, max] = [hoja, n]
  }
  if (mejor) return mejor
  // Si no, por el numero de cuenta que llevan el archivo y la hoja.
  const pista = e.pista.replace(/[^\d]+/g, ' ')
  const porNumero = hojas.filter((c) => {
    const n = /\d{3,}/.exec(c.hoja)?.[0]
    return n && pista.split(' ').some((p) => p.replace(/^0+/, '').startsWith(n))
  })
  if (porNumero.length === 1) return porNumero[0].hoja
  if (e.formato === 'calfpay') return billetera(e)
  return hojas.length === 1 ? hojas[0].hoja : null
}

/**
 * Los CSV de Calfpay no dicen de que billetera son. La primera cobra con el
 * codigo 500; las otras dos comparten codigo, pero la tercera se abrio el
 * 6/5/2026 y el CSV trae todo el historial.
 */
function billetera(e: Extracto): string | null {
  if (e.movimientos.some((m) => /^[A-Z]500 PAGO LIQCOM/.test(m.concepto))) return 'calfpay'
  if (!e.movimientos.some((m) => /^D421 PAGO LIQCOM/.test(m.concepto))) return null
  const primero = e.movimientos.reduce((a, m) => (m.dia < a ? m.dia : a), '9999')
  if (primero < '2026-05-06') return 'calfpay 2'
  return primero === '2026-05-06' ? 'calfpay 3' : null
}

/** Une varias descargas de la misma cuenta sin repetir movimientos. */
function unir(extractos: Extracto[]): Movimiento[] {
  if (extractos.length === 1) return extractos[0].movimientos
  const usados = new Map<string, number>()
  const r: Movimiento[] = []
  for (const e of extractos) {
    const aca = new Map<string, number>()
    for (const m of e.movimientos) {
      const k = clave(m)
      const n = (aca.get(k) ?? 0) + 1
      aca.set(k, n)
      if (n <= (usados.get(k) ?? 0)) continue
      usados.set(k, n)
      r.push(m)
    }
  }
  return r
}

/**
 * Sigue la cadena de saldos. Si el extracto esta completo, hay un solo saldo del
 * que se parte y uno solo al que se llega; cada corte de mas es un faltante.
 */
export function cadena(ms: Movimiento[]): { inicial: number; final: number; cortes: number } | null {
  if (!ms.length) return null
  const probar = (saldoEsPrevio: boolean) => {
    const pend = new Map<number, number>()
    const inc = (k: number, d: number) => pend.set(k, (pend.get(k) ?? 0) + d)
    for (const m of ms) {
      const antes = saldoEsPrevio ? m.saldo : m.saldo - m.monto
      inc(antes, 1)
      inc(antes + m.monto, -1)
    }
    const ini: number[] = []
    const fin: number[] = []
    for (const [k, v] of pend) {
      if (v > 0) ini.push(k)
      if (v < 0) fin.push(k)
    }
    return { ini, fin }
  }
  // En Nacion la columna Saldo es la de antes del movimiento; en el resto, la de despues.
  const a = probar(false)
  const b = probar(true)
  const { ini, fin } = b.ini.length < a.ini.length ? b : a
  if (!ini.length) {
    const u = ms[ms.length - 1]
    return { inicial: u.saldo - u.monto, final: u.saldo - u.monto, cortes: 0 }
  }
  // Con un corte hay dos tramos: se parte del primero y se llega al final del ultimo.
  return { inicial: ini[0], final: fin[fin.length - 1], cortes: ini.length - 1 }
}

const diasEntre = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000

export type Asignacion = { extracto: Extracto; hoja: string }

/**
 * `libros[0]`, si hay, es el que se actualiza; el resto solo aporta historial.
 * Sin libros el mes se arma solo con los extractos y las reglas generales.
 */
export function armarInforme(
  libros: Libro[],
  asignados: Asignacion[],
  mes: string,
  fijas: Record<string, string> = {},
  conceptos?: Concepto[],
): Informe {
  const base = libros.find((l) => l.mes === mes)
  const ap = aprender(libros, asignados.flatMap((a) => a.extracto.movimientos), fijas, conceptos)
  const mesPrevio = libros.find((l) => l.mes < mes)
  const cambios = new Map<string, CambioDia>()
  const cobranza = normalizar('Cobranza')

  const cuentas = CUENTAS.map((fija): CuentaArmada => {
    const mia = (l: Libro | undefined) => l?.cuentas.find((c) => mismaHoja(c.hoja, fija.hoja))
    const enBase = mia(base)
    const cuenta: Cuenta = enBase ? { ...enBase, ...fija } : cuentaVacia(fija)
    const mios = asignados.filter((a) => a.hoja === fija.hoja).map((a) => a.extracto)
    const previos = cuenta.movimientos.filter((m) => m.dia.startsWith(mes))
    const avisos: Aviso[] = []

    let crudos: Movimiento[] = (mios.length ? unir(mios) : previos).filter((m) => m.dia.startsWith(mes))
    // Sin extracto no hubo movimientos nuevos: vale lo que ya estaba informado.
    if (mios.length && !mios.some((e) => e.movimientos.some((m) => m.dia < mes))) {
      // No trae nada anterior al mes, asi que puede no arrancar el dia 1 (algunos
      // bancos solo dan los ultimos movimientos). Lo que falte sale de lo ya informado.
      const desde = crudos.reduce((a, m) => (m.dia < a ? m.dia : a), '9999')
      const antes = previos.filter((m) => m.dia < desde)
      if (antes.length) {
        crudos = [...antes, ...crudos]
      } else if (crudos.length && desde > `${mes}-03`)
        avisos.push({ tono: 'neutral', texto: `El extracto trae movimientos desde el ${aFechaAr(desde)}.` })
    }

    // Orden estable: por fecha, y dentro del dia como lo entrega el banco.
    const ms = [...crudos].sort((a, b) => (a.momento < b.momento ? -1 : a.momento > b.momento ? 1 : 0))

    const disponibles = agrupar(previos)
    const vistos = new Map<string, number>()
    const filas = ms.map((m): Fila => {
      // El id sale del contenido: lo elegido a mano sobrevive si se suben mas archivos.
      const k = `${cuenta.hoja}|${clave(m)}`
      const n = vistos.get(k) ?? 0
      vistos.set(k, n + 1)
      const previo = disponibles.get(clave(m))?.shift()
      const p = ap.predecir(cuenta.formato, cuenta.hoja, m)
      const comun = { ...m, id: `${k}|${n}`, hoja: cuenta.hoja, nuevo: !previo }
      if (!previo)
        return { ...comun, categoria: p.categoria, estado: p.segura ? 'auto' : 'revisar', motivo: p.motivo, anterior: null }

      const cat = ap.canonica(previo.categoria)
      const fija = ap.cuentaPropia(m)
      if (fija && normalizar(fija.categoria) !== normalizar(cat))
        return {
          ...comun,
          categoria: fija.categoria,
          estado: fija.segura ? 'auto' : 'revisar',
          motivo: fija.segura ? 'Es una cuenta propia: corregido' : p.motivo,
          anterior: cat,
        }
      const habitual = ap.habitual(cuenta.formato, m)
      if (habitual && normalizar(habitual) !== normalizar(cat))
        return {
          ...comun,
          categoria: habitual,
          estado: 'revisar',
          motivo: `Figuraba como ${cat}, pero este texto casi siempre es ${habitual}`,
          anterior: cat,
        }
      // Lo que ya estaba cargado tambien se controla contra el concepto del banco. No se cambia
      // nada: la etiqueta queda como estaba y se pide confirmarla o corregirla.
      const segun = ap.segunConcepto(cuenta.formato, m)
      if (segun && normalizar(segun.categoria) !== normalizar(cat))
        return {
          ...comun,
          categoria: cat,
          estado: 'revisar',
          motivo: `Figura como ${cat}, pero ${segun.tuya ? 'tu lista de conceptos' : 'el concepto del banco'} indica ${segun.categoria}`,
          anterior: null,
        }
      return { ...comun, categoria: cat, estado: 'previa', motivo: 'Ya estaba categorizado', anterior: null }
    })

    const c = cadena(ms)
    const delMesPasado = mesPrevio?.mes === diaAnterior(`${mes}-01`).slice(0, 7) ? mia(mesPrevio) : undefined
    const cierre = delMesPasado && cadena(delMesPasado.movimientos)?.final
    // Vale el que guarda la Recaudación, el cierre del mes pasado o un extracto que venga
    // de antes del mes. Las hojas de Calfpay no llevan saldo inicial: alcanza con que ya estuvieran.
    const sinInicial =
      ms.length > 0 &&
      cuenta.saldoInicial === null &&
      cierre === undefined &&
      !mios.some((e) => e.movimientos.some((m) => m.dia < mes)) &&
      !(cuenta.formato === 'calfpay' && previos.length > 0)
    if (sinInicial && c)
      avisos.push({
        tono: 'warning',
        texto: `Falta el saldo inicial. Se muestra ${formatoARS(c.inicial)}, calculado con el primer movimiento: comparalo con el del banco o sumá la Recaudación.`,
      })
    if (c && mios.length) {
      if (c.cortes > 0)
        avisos.push({ tono: 'error', texto: `Los saldos no encadenan: faltan movimientos en el medio (${c.cortes} ${c.cortes === 1 ? 'corte' : 'cortes'}).` })
      if (cuenta.saldoInicial !== null && cuenta.saldoInicial !== c.inicial)
        avisos.push({ tono: 'error', texto: 'El saldo inicial no es el del libro anterior: el extracto puede no arrancar el día 1.' })
      if (cierre !== undefined && cierre !== c.inicial)
        avisos.push({ tono: 'warning', texto: 'El saldo inicial no coincide con el cierre del mes pasado: puede haber movimientos que entraron después.' })
    }

    // Que cambio en los dias que ya estaban informados.
    if (mios.length && previos.length) {
      const ultimo = previos.reduce((a, m) => (m.dia > a ? m.dia : a), '')
      const anotar = (dia: string, d: { agregados?: number; quitados?: number; cobranza: number }) => {
        const k = `${dia}|${cuenta.hoja}`
        const x = cambios.get(k) ?? { dia, hoja: cuenta.hoja, agregados: 0, quitados: 0, cobranza: 0 }
        x.agregados += d.agregados ?? 0
        x.quitados += d.quitados ?? 0
        x.cobranza += d.cobranza
        cambios.set(k, x)
      }
      const cob = (cat: string | null, monto: number) => (normalizar(cat) === cobranza ? monto : 0)
      for (const f of filas)
        if (f.nuevo && f.dia <= ultimo) anotar(f.dia, { agregados: 1, cobranza: cob(f.categoria, f.monto) })
      for (const resto of disponibles.values())
        for (const m of resto) anotar(m.dia, { quitados: 1, cobranza: -cob(m.categoria, m.monto) })
    }

    return {
      cuenta,
      archivos: mios.map((e) => e.archivo),
      filas,
      saldoInicial: c?.inicial ?? cuenta.saldoInicial,
      sinInicial,
      saldoFinal: c?.final ?? null,
      avisos,
    }
  })

  emparejarBilleteras(cuentas, ap.canonica)

  return {
    mes,
    cuentas,
    categorias: ap.categorias,
    canonica: ap.canonica,
    cuentasPropias: ap.cuentasPropias,
    cambios: [...cambios.values()].sort((a, b) => b.dia.localeCompare(a.dia) || a.hoja.localeCompare(b.hoja)),
  }
}

/**
 * "Transferencia otros" en Calfpay puede ser un pase o un pago. Es un pase si la
 * misma plata entro en una cuenta propia como "Pase calfpay".
 */
function emparejarBilleteras(cuentas: CuentaArmada[], canonica: (c: string) => string) {
  const entradas = cuentas
    .flatMap((c) => c.filas)
    .filter((f) => f.monto > 0 && normalizar(f.categoria) === 'pase calfpay')
  const usadas = new Set<string>()
  // Primero se descuentan las que ya estan categorizadas como pase.
  const salidas = cuentas
    .filter((c) => c.cuenta.formato === 'calfpay')
    .flatMap((c) => c.filas.map((f, i) => ({ c, f, i })))
    .filter(({ f }) => f.monto < 0 && normalizar(f.concepto).startsWith('transferencia'))
    .sort((a, b) => Number(a.f.estado !== 'previa') - Number(b.f.estado !== 'previa'))
  for (const { c, f, i } of salidas) {
    if (f.estado === 'previa' && !normalizar(f.categoria).startsWith('pase')) continue
    const par = entradas.find((e) => !usadas.has(e.id) && e.monto === -f.monto && diasEntre(e.dia, f.dia) <= 3)
    if (par) usadas.add(par.id)
    if (f.estado === 'previa') continue
    const destino = par && /\d{3,}/.exec(par.hoja)?.[0]
    c.filas[i] = par
      ? { ...f, categoria: canonica(`Pase ${destino}`), estado: 'auto', motivo: `La misma plata entró en ${par.hoja.trim()}` }
      : { ...f, categoria: canonica('Pagos'), estado: 'revisar', motivo: 'No entró en ninguna cuenta propia: ¿es un pago?' }
  }
}

export type PaseSinPar = {
  pase: Fila
  /** El movimiento que seria la contrapartida, si esta mal categorizado. */
  candidato: Fila | null
}

/** Pases que salen de una cuenta y no entran en otra (o al reves). */
export function pasesSinPar(cuentas: CuentaArmada[]): PaseSinPar[] {
  const todas = cuentas.flatMap((c) => c.filas)
  const pases = todas.filter((f) => normalizar(f.categoria).startsWith('pase'))
  const usados = new Set<string>()
  const contra = (p: Fila, entre: Fila[]) =>
    entre.find((q) => !usados.has(q.id) && q.hoja !== p.hoja && q.monto === -p.monto && diasEntre(p.dia, q.dia) <= 3)
  for (const p of pases) {
    if (usados.has(p.id)) continue
    const par = contra(p, pases)
    if (par) {
      usados.add(p.id)
      usados.add(par.id)
    }
  }
  // Hay cuentas propias cuyo extracto no se sube: sus pases nunca tienen par.
  // Se avisa si lo normal en esa categoria es tenerlo, o si el par esta a la vista.
  const total = new Map<string, [number, number]>()
  for (const p of pases) {
    const k = normalizar(p.categoria)
    const t = total.get(k) ?? [0, 0]
    t[0]++
    if (usados.has(p.id)) t[1]++
    total.set(k, t)
  }
  const otras = todas.filter((f) => !normalizar(f.categoria).startsWith('pase') && Math.abs(f.monto) >= 1e8)
  const r: PaseSinPar[] = []
  for (const pase of pases) {
    if (usados.has(pase.id)) continue
    const candidato = contra(pase, otras) ?? null
    if (candidato) usados.add(candidato.id)
    const [n, con] = total.get(normalizar(pase.categoria))!
    if (candidato || con / n >= 0.5) r.push({ pase, candidato })
  }
  return r
}
