export type Formato = 'credicoop' | 'bpn' | 'patagonia' | 'nacion' | 'calfpay'

export const NOMBRE_FORMATO: Record<Formato, string> = {
  credicoop: 'Credicoop',
  bpn: 'BPN',
  patagonia: 'Patagonia',
  nacion: 'Nación',
  calfpay: 'Calfpay',
}

export type Valor = string | number | null

/** Un renglon de extracto, venga del archivo del banco o de un Recaudación previo. */
export type Movimiento = {
  /** aaaa-mm-dd */
  dia: string
  /** Calfpay trae hora; en los bancos es igual a `dia`. Sirve para ordenar. */
  momento: string
  concepto: string
  referencia: string
  cpbte: string
  codigo: string
  /** Centavos con signo: positivo entra plata, negativo sale. */
  monto: number
  /** Centavos, tal como figura en el extracto. */
  saldo: number
  /** Las columnas A..G de la hoja, listas para escribir. */
  celdas: Valor[]
}

export type Extracto = {
  archivo: string
  formato: Formato
  /** Pistas para reconocer la cuenta: nombre del archivo, numero de cuenta. */
  pista: string
  movimientos: Movimiento[]
}

/** Una hoja de cuenta dentro del libro Recaudación. */
export type Cuenta = {
  /** Nombre exacto de la hoja, incluidos los espacios que traiga. */
  hoja: string
  formato: Formato
  /** Lo que va en la columna Banco. */
  banco: string
  /** Centavos. Null si la hoja no trae saldo inicial (Calfpay). */
  saldoInicial: number | null
  movimientos: MovimientoPrevio[]
}

export type MovimientoPrevio = Movimiento & { categoria: string }

export type Libro = {
  archivo: string
  bytes: Uint8Array
  /** aaaa-mm */
  mes: string
  cuentas: Cuenta[]
}

/** Error con un mensaje pensado para mostrarle a quien usa la app. */
export class ArchivoInvalido extends Error {}
