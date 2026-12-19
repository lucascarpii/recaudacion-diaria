import { read, utils } from 'xlsx'

import { aCentavos, aFechaAr, aMomento, momentoASerial, normalizar } from './texto'
import type {
  Cuenta,
  Extracto,
  Formato,
  Libro,
  Movimiento,
  MovimientoPrevio,
  Valor,
} from './tipos'
import { ArchivoInvalido } from './tipos'

type Fila = unknown[]

/**
 * Cada banco se reconoce por los titulos de sus columnas y no por el nombre del
 * archivo, que cambia con cada descarga. `columnas` son los titulos del extracto;
 * la posicion se busca, porque algunos bancos dejan columnas vacias adelante.
 */
const FORMATOS: { formato: Formato; columnas: string[] }[] = [
  { formato: 'credicoop', columnas: ['fecha', 'concepto', 'nro.cpbte.', 'debito', 'credito', 'saldo', 'cod.'] },
  { formato: 'bpn', columnas: ['cuenta', 'fecha valor', 'descripcion', 'detalle', 'importe', 'saldo'] },
  { formato: 'patagonia', columnas: ['fecha', 'descripcion', 'referencia', 'debito', 'credito', 'saldo'] },
  { formato: 'nacion', columnas: ['fecha', 'comprobante', 'concepto', 'monto', 'saldo'] },
  { formato: 'calfpay', columnas: ['fecha', 'monto', 'concepto', 'balance anterior', 'balance resultante'] },
]

const texto = (v: unknown) => String(v ?? '')
const num = (c: number | null): Valor => (c === null ? null : c / 100)
const entero = (v: unknown): Valor => {
  const s = texto(v).trim()
  return /^\d{1,15}$/.test(s) ? Number(s) : s || null
}

function movimiento(formato: Formato, c: unknown[]): Movimiento | null {
  const base = (
    fecha: unknown,
    m: { concepto: unknown; ref?: unknown; cpbte?: unknown; codigo?: unknown; monto: number | null; saldo: number | null },
    celdas: (momento: string) => Valor[],
  ): Movimiento | null => {
    const momento = aMomento(fecha)
    if (!momento || m.monto === null || m.saldo === null) return null
    const cpbte = texto(m.cpbte).trim()
    return {
      dia: momento.slice(0, 10),
      momento: formato === 'calfpay' ? momento : momento.slice(0, 10),
      concepto: texto(m.concepto).trim(),
      referencia: texto(m.ref).trim(),
      cpbte: cpbte === '0' ? '' : cpbte,
      codigo: texto(m.codigo).trim(),
      monto: m.monto,
      saldo: m.saldo,
      celdas: celdas(momento),
    }
  }

  switch (formato) {
    case 'credicoop': {
      const [fecha, concepto, cpbte, deb, cre, sal, codigo] = c
      const d = aCentavos(deb) ?? 0
      const h = aCentavos(cre) ?? 0
      const saldo = aCentavos(sal)
      return base(fecha, { concepto, cpbte, codigo, monto: h - d, saldo }, (m) => [
        aFechaAr(m), texto(concepto), entero(cpbte), d / 100, h / 100, num(saldo), entero(codigo),
      ])
    }
    case 'bpn': {
      const [, fecha, concepto, ref, imp, sal] = c
      const monto = aCentavos(imp)
      const saldo = aCentavos(sal)
      return base(fecha, { concepto, ref, codigo: concepto, monto, saldo }, (m) => [
        momentoASerial(m.slice(0, 10)), num(monto), null, texto(concepto), texto(ref), num(saldo), null,
      ])
    }
    case 'patagonia': {
      const [fecha, concepto, ref, deb, cre, sal] = c
      const d = aCentavos(deb)
      const h = aCentavos(cre)
      const saldo = aCentavos(sal)
      const monto = d === null && h === null ? null : (h ?? 0) - (d ?? 0)
      return base(fecha, { concepto, ref, codigo: concepto, monto, saldo }, (m) => [
        aFechaAr(m), texto(concepto), texto(ref), num(d), num(h), num(saldo), null,
      ])
    }
    case 'nacion': {
      const [fecha, cpbte, concepto, imp, sal] = c
      const monto = aCentavos(imp)
      const saldo = aCentavos(sal)
      return base(fecha, { concepto, cpbte, codigo: concepto, monto, saldo }, (m) => [
        aFechaAr(m), entero(cpbte), texto(concepto), num(monto), num(saldo), null, null,
      ])
    }
    case 'calfpay': {
      const [fecha, imp, concepto, ant, res] = c
      const monto = aCentavos(imp)
      const saldo = aCentavos(res)
      return base(fecha, { concepto, codigo: concepto, monto, saldo }, (m) => [
        momentoASerial(m), num(monto), texto(concepto), num(aCentavos(ant)), num(saldo), null, null,
      ])
    }
  }
}

/** Parte un CSV con `;` y comillas. El de Calfpay no trae saltos dentro de un campo. */
function filasCsv(s: string): Fila[] {
  return s.split(/\r?\n/).map((l) =>
    [...l.matchAll(/(?:^|;)(?:"((?:[^"]|"")*)"|([^;]*))/g)].map((m) => (m[1] ?? m[2] ?? '').replace(/""/g, '"')),
  )
}

const esCsv = (nombre: string) => /\.(csv|txt)$/i.test(nombre)

function filasDe(nombre: string, bytes: Uint8Array): Fila[][] {
  if (esCsv(nombre)) return [filasCsv(new TextDecoder('utf-8').decode(bytes).replace(/^\ufeff/, ''))]
  const wb = read(bytes, { dense: true })
  return wb.SheetNames.map((n) => utils.sheet_to_json<Fila>(wb.Sheets[n], { header: 1, raw: true, defval: null }))
}

export function leerExtracto(nombre: string, bytes: Uint8Array): Extracto {
  for (const filas of filasDe(nombre, bytes)) {
    for (let i = 0; i < Math.min(filas.length, 40); i++) {
      const titulos = (filas[i] ?? []).map(normalizar)
      for (const { formato, columnas } of FORMATOS) {
        const pos = columnas.map((c) => titulos.indexOf(c))
        if (pos.includes(-1)) continue
        const datos = filas.slice(i + 1).map((f) => pos.map((p) => f?.[p] ?? null))
        const movimientos: Movimiento[] = []
        for (const d of datos) {
          if (d.every((v) => texto(v).trim() === '')) continue
          const m = movimiento(formato, d)
          if (m) movimientos.push(m)
          // Un renglon con fecha que no se puede leer no se saltea en silencio:
          // faltaria un movimiento en el informe.
          else if (aMomento(d[formato === 'bpn' ? 1 : 0]))
            throw new ArchivoInvalido(`No pude leer un movimiento de ${nombre}: ${d.map(texto).join(' · ')}`)
        }
        if (!movimientos.length) throw new ArchivoInvalido(`${nombre} no tiene movimientos.`)
        const cuenta = formato === 'bpn' ? texto(datos.find((d) => d[0])?.[0]) : ''
        return { archivo: nombre, formato, pista: `${nombre} ${cuenta}`, movimientos }
      }
    }
  }
  throw new ArchivoInvalido(`No reconozco el formato de ${nombre}.`)
}

/** Titulos de las hojas de cuenta dentro del libro Recaudación (columnas A..G). */
function formatoDeHoja(titulos: string[]): Formato | null {
  const t = (c: string) => titulos.includes(c)
  if (t('nro.cpbte.') && t('cod.')) return 'credicoop'
  if (t('balance anterior')) return 'calfpay'
  if (t('monto') && t('nro.comp')) return 'bpn'
  if (t('referencia') && t('debito') && t('concepto2')) return 'patagonia'
  if (t('comprobante') && t('monto') && t('saldo')) return 'nacion'
  return null
}

/** Las columnas de la hoja no estan en el mismo orden que las del extracto. */
function desdeHoja(formato: Formato, f: Fila): Movimiento | null {
  return formato === 'bpn'
    ? movimiento('bpn', [null, f[0], f[3], f[4], f[1], f[5]])
    : movimiento(formato, f.slice(0, 7))
}

const esSaldoInicial = (cat: unknown) => normalizar(cat).startsWith('saldo inicial')

export function leerLibro(nombre: string, bytes: Uint8Array): Libro {
  const wb = read(bytes, { dense: true })
  const filas = (hoja: string) =>
    utils.sheet_to_json<Fila>(wb.Sheets[hoja], { header: 1, raw: true, defval: null })
  if (!wb.SheetNames.includes('Consolidado'))
    throw new ArchivoInvalido(`${nombre} no tiene la hoja Consolidado: no parece un Recaudación.`)
  const consolidado = filas('Consolidado').slice(1)

  const cuentas: Cuenta[] = []
  for (const hoja of wb.SheetNames) {
    if (['Consolidado', 'Resumen', 'INFORME'].includes(hoja)) continue
    const todas = filas(hoja)
    // Los titulos suelen estar en el primer renglon, pero no siempre.
    const formato = todas.slice(0, 3).map((f) => formatoDeHoja((f ?? []).map(normalizar))).find(Boolean)
    if (!formato) continue
    // La hoja de Nacion no tiene categorias: estan solo en el Consolidado.
    const propias =
      formato === 'nacion'
        ? consolidado.filter((f) => normalizar(f[11]) === normalizar(hoja))
        : todas.slice(1)

    let saldoInicial: number | null = null
    let banco = formato === 'nacion' ? hoja.trim() : ''
    const movimientos: MovimientoPrevio[] = []
    for (const f of propias) {
      if (f[11] && !banco) banco = texto(f[11])
      if (esSaldoInicial(f[7])) {
        saldoInicial = aCentavos(f[12]) ?? aCentavos(f[9])
        continue
      }
      const m = desdeHoja(formato, f)
      if (m && texto(f[7]).trim()) movimientos.push({ ...m, categoria: texto(f[7]).trim() })
    }
    cuentas.push({ hoja, formato, banco: banco || hoja.trim(), saldoInicial, movimientos })
  }

  const dias = cuentas.flatMap((c) => c.movimientos.map((m) => m.dia)).sort()
  if (!dias.length) throw new ArchivoInvalido(`${nombre} no tiene movimientos categorizados.`)
  return { archivo: nombre, bytes, mes: dias[dias.length - 1].slice(0, 7), cuentas }
}

/** Un .xlsx puede ser un Recaudación o un extracto: se mira adentro. */
export function esLibro(nombre: string, bytes: Uint8Array): boolean {
  if (esCsv(nombre)) return false
  return read(bytes, { bookSheets: true }).SheetNames.includes('Consolidado')
}
