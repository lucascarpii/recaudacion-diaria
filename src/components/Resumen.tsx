import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'

import type { CuentaArmada, PaseSinPar } from '../lib/armar'
import type { CuentaPropia } from '../lib/clasificar'
import type { BancoResumen, DatosResumen, DiaResumen } from '../lib/resumen'
import { escala, resumir, variacion } from '../lib/resumen'
import { diaAnterior, formatoARS } from '../lib/texto'
import type { ControlSaldo } from '../lib/saldos'
import { CuentasPropias, PasesSinPar } from './Controles'
import { SaldosBanco } from './SaldosBanco'

type Props = {
  cuentas: CuentaArmada[]
  mes: string
  pendientes: number
  sinPar: PaseSinPar[]
  dudosas: CuentaPropia[]
  categorias: string[]
  onPendientes: () => void
  onCuenta: (hoja: string) => void
  onConcepto: (categoria: string) => void
  onDia: (dia: string) => void
  onFijar: (cbu: string, categoria: string) => void
  onCategoria: (id: string, categoria: string) => void
  controles: ControlSaldo[]
  sinInicial: Set<string>
  deBanco: Set<string>
  onSaldo: (hoja: string, centavos: number | null) => void
  onUsarInicial: (hoja: string, centavos: number | null) => void
}

const fecha = (dia: string) => new Date(`${dia}T00:00:00Z`)
const nombreMes = (mes: string) => fecha(`${mes}-01`).toLocaleDateString('es-AR', { month: 'long', timeZone: 'UTC' })
const numero = (dia: string) => Number(dia.slice(8, 10))
/** "viernes 18" */
const nombreDia = (dia: string) =>
  `${fecha(dia).toLocaleDateString('es-AR', { weekday: 'long', timeZone: 'UTC' })} ${numero(dia)}`
const mayuscula = (s: string) => s[0].toUpperCase() + s.slice(1)

function hoyLocal(): string {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

const entero = (n: number) => n.toLocaleString('es-AR')
const cobros = (n: number) => (n === 1 ? '1 cobro' : `${entero(n)} cobros`)
const parte = (n: number, total: number) => {
  const p = total > 0 ? (n / total) * 100 : 0
  return p <= 0 ? '' : p < 1 ? '<1%' : `${Math.round(p)}%`
}
/** Lo mas chico igual se ve. */
const largo = (n: number, mayor: number) => (n > 0 ? `${Math.max((n / mayor) * 100, 0.35)}%` : '0')

const titulo = 'text-[15px] font-semibold'
const enlace = 'text-left underline decoration-current/40 underline-offset-4 hover:decoration-current'

/** Cuantos conceptos se ven sin abrir el resto. */
const A_LA_VISTA = 8

/** La hoja Resumen: cuanto entro, de donde vino y en que salio. */
export function Resumen(p: Props) {
  const datos = useMemo(() => resumir(p.cuentas, p.mes), [p.cuentas, p.mes])
  const [elegido, setElegido] = useState<string | null>(null)
  const [todas, setTodas] = useState(false)
  const banco = datos.bancos.find((b) => b.nombre === elegido && b.cobranza > 0) ?? null
  const salidas = todas ? datos.salidas : datos.salidas.slice(0, A_LA_VISTA)
  const resto = datos.salidas.length - A_LA_VISTA

  return (
    <div className="min-h-0 flex-1 overflow-auto px-[18px] py-6 md:px-10 md:py-9">
      <h2 className="sr-only">Resumen</h2>
      <div className="flex flex-wrap gap-x-16 gap-y-10">
        <Cobranza datos={datos} {...p} />
        <Dias datos={datos} banco={banco} onQuitar={() => setElegido(null)} onDia={p.onDia} />
      </div>

      <div className="mt-12 flex flex-wrap gap-x-16 gap-y-12">
        <section className="min-w-0 flex-[1_1_440px]">
          <h3 className={titulo}>De dónde vino la cobranza</h3>
          <p className="mt-1 mb-3 font-normal text-muted">Tocá un banco para ver su parte en cada día.</p>
          <div className="barras bancos h-6 text-xs text-muted" aria-hidden="true">
            <span>Banco</span>
            <span />
            <span className="text-right">Cobranza</span>
            <span />
            <span className="text-right">Saldo final</span>
          </div>
          <ul>
            {datos.bancos.map((b) => (
              <li key={b.nombre}>
                <button
                  type="button"
                  className="barras bancos"
                  disabled={b.cobranza <= 0}
                  aria-pressed={banco === b}
                  onClick={() => setElegido(banco === b ? null : b.nombre)}
                >
                  <span className="truncate text-left">{b.nombre}</span>
                  <Barra
                    ancho={largo(b.cobranza, datos.bancos[0].cobranza)}
                    color={!banco || banco === b ? 'bg-dato' : 'bg-dato-fondo'}
                  />
                  <span className="amount text-right">{b.cobranza ? formatoARS(b.cobranza) : 'Sin cobranza'}</span>
                  <span className="amount text-right text-muted">{parte(b.cobranza, datos.total)}</span>
                  <span className="amount text-right text-muted">{b.saldo === null ? '' : formatoARS(b.saldo)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="min-w-0 flex-[1_1_440px]">
          <div className="flex items-baseline justify-between gap-5">
            <h3 className={titulo}>En qué salió la plata</h3>
            <span className="amount text-[15px] font-semibold">
              {formatoARS(datos.salidas.reduce((a, s) => a + s.importe, 0))}
            </span>
          </div>
          <p className="mt-1 mb-3 font-normal text-muted">{!datos.salidas.length && 'Todavía no salió nada este mes.'}</p>
          {datos.salidas.length > 0 && (
            <div className="barras salidas h-6 text-xs text-muted" aria-hidden="true">
              <span>Concepto2</span>
              <span />
              <span className="text-right">Importe</span>
              <span className="text-right">Cantidad</span>
            </div>
          )}
          <ul>
            {salidas.map((s) => (
              <li key={s.categoria}>
                <button type="button" className="barras salidas" onClick={() => p.onConcepto(s.categoria)}>
                  <span className="truncate text-left" title={s.categoria}>
                    {s.categoria || 'Sin categoría'}
                  </span>
                  <Barra ancho={largo(s.importe, datos.salidas[0].importe)} color="bg-dato-salida" />
                  <span className="amount text-right">{formatoARS(s.importe)}</span>
                  <span className="amount text-right text-muted">{entero(s.movimientos)}</span>
                </button>
              </li>
            ))}
          </ul>
          {resto > 0 && (
            <button type="button" className="btn mt-2.5" aria-expanded={todas} onClick={() => setTodas(!todas)}>
              {todas ? 'Ver menos' : resto === 1 ? 'Ver el otro' : `Ver los otros ${resto}`}
            </button>
          )}
        </section>
      </div>

      <div className="mt-12 flex flex-wrap gap-x-16 gap-y-12">
        <SaldosBanco
          controles={p.controles}
          sinInicial={p.sinInicial}
          deBanco={p.deBanco}
          onSaldo={p.onSaldo}
          onUsarInicial={p.onUsarInicial}
        />
      </div>
    </div>
  )
}

const Barra = ({ ancho, color }: { ancho: string; color: string }) => (
  <span className="block h-3.5" aria-hidden="true">
    <span className={`block h-full rounded-r ${color}`} style={{ width: ancho }} />
  </span>
)

function Cobranza({ datos, ...p }: Props & { datos: DatosResumen }) {
  const [enteros, centavos] = formatoARS(datos.total).split(',')
  const { ultimo, previo } = datos
  return (
    <section className="flex min-w-0 flex-[1_1_400px] flex-col">
      <h3 className={titulo}>Cobranza de {nombreMes(p.mes)}</h3>
      <p className="mt-2.5 text-4xl leading-none font-semibold tracking-[-0.035em] whitespace-nowrap md:text-[50px]">
        {enteros}
        <span className="text-[.48em] tracking-tight text-muted">,{centavos}</span>
      </p>
      {!ultimo && <p className="mt-3.5 font-normal text-muted">Todavía no hay cobranza este mes.</p>}
      {ultimo && <UltimosDias ultimo={ultimo} previo={previo} />}
      <Novedades saldosOk={datos.saldosOk} {...p} />
    </section>
  )
}

function UltimosDias({ ultimo, previo }: { ultimo: DiaResumen; previo: DiaResumen | null }) {
  const hoy = hoyLocal()
  // "Hoy" y "ayer" solo si lo son: los extractos pueden ser de otro dia.
  const relativo = (dia: string) => (dia === hoy ? 'hoy' : dia === diaAnterior(hoy) ? 'ayer' : null)
  const rotulo = (dia: string) => mayuscula([relativo(dia), nombreDia(dia)].filter(Boolean).join(', '))
  const v = previo && variacion(ultimo, previo)
  const contra = previo && (relativo(previo.dia) ?? `el ${nombreDia(previo.dia)}`)
  const cifra = 'amount mt-1.5 text-xl leading-tight font-semibold tracking-tight'
  return (
    <div className="mt-7 flex flex-wrap gap-x-11 gap-y-5">
      <div>
        <p className="text-muted">{rotulo(ultimo.dia)}</p>
        <p className={cifra}>{formatoARS(ultimo.cobranza)}</p>
        {v !== null && (
          <p className="mt-1.5 flex items-center gap-1.5">
            {v !== 0 && (
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className={`size-3 fill-none stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round] ${v > 0 ? 'stroke-dato' : 'rotate-180 stroke-muted'}`}
              >
                <path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" />
              </svg>
            )}
            {v === 0 ? `Casi igual que ${contra}` : `${entero(Math.abs(v))} % ${v > 0 ? 'más' : 'menos'} que ${contra}`}
          </p>
        )}
      </div>
      {previo && (
        <div>
          <p className="text-muted">{rotulo(previo.dia)}</p>
          <p className={cifra}>{formatoARS(previo.cobranza)}</p>
        </div>
      )}
    </div>
  )
}

/** Lo que conviene saber antes de informar: saldos, lo que falta revisar y los pases por resolver. */
function Novedades({ saldosOk, ...p }: Omit<Props, 'mes'> & { saldosOk: boolean }) {
  const [abierto, setAbierto] = useState<'propias' | 'pases' | null>(null)
  const avisos = p.cuentas.flatMap((c) =>
    c.avisos.filter((a) => a.tono !== 'neutral').map((a) => ({ ...a, hoja: c.cuenta.hoja })),
  )
  const alternar = (x: 'propias' | 'pases') => setAbierto(abierto === x ? null : x)
  return (
    <ul className="mt-auto flex flex-col gap-2.5 pt-7">
      {avisos.map((a) => (
        <Novedad key={a.hoja + a.texto} tono={a.tono === 'error' ? 'text-error' : 'text-revisar'}>
          <button type="button" className={enlace} onClick={() => p.onCuenta(a.hoja)}>
            {a.hoja.trim()}
          </button>
          : {a.texto}
        </Novedad>
      ))}
      {saldosOk && avisos.length === 0 && <Novedad bien>Los saldos coinciden con los del banco.</Novedad>}
      {p.pendientes > 0 && (
        <Novedad>
          <button type="button" className={enlace} onClick={p.onPendientes}>
            {p.pendientes === 1
              ? 'Falta 1 movimiento por revisar'
              : `Faltan ${entero(p.pendientes)} movimientos por revisar`}
          </button>
        </Novedad>
      )}
      {p.dudosas.length > 0 && (
        <Novedad>
          <button
            type="button"
            className={enlace}
            aria-expanded={abierto === 'propias'}
            onClick={() => alternar('propias')}
          >
            {p.dudosas.length === 1
              ? 'Hay 1 cuenta propia con más de un pase'
              : `Hay ${p.dudosas.length} cuentas propias con más de un pase`}
          </button>
          {abierto === 'propias' && (
            <div className="mt-1 text-ink">
              <p className="text-xs font-normal text-muted">
                Lo que elijas se aplica a todos sus movimientos y queda para la próxima.
              </p>
              <CuentasPropias cuentas={p.dudosas} categorias={p.categorias} onFijar={p.onFijar} />
            </div>
          )}
        </Novedad>
      )}
      {p.sinPar.length > 0 && (
        <Novedad>
          <button type="button" className={enlace} aria-expanded={abierto === 'pases'} onClick={() => alternar('pases')}>
            {p.sinPar.length === 1 ? 'Hay 1 pase sin contrapartida' : `Hay ${p.sinPar.length} pases sin contrapartida`}
          </button>
          {abierto === 'pases' && (
            <div className="mt-1 text-ink">
              <PasesSinPar pases={p.sinPar} categorias={p.categorias} onCategoria={p.onCategoria} />
            </div>
          )}
        </Novedad>
      )}
    </ul>
  )
}

function Novedad({ bien = false, tono = 'text-revisar', children }: { bien?: boolean; tono?: string; children: ReactNode }) {
  return (
    <li className={`flex items-start gap-2.5 ${bien ? '' : tono}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className={`mt-0.5 size-4 flex-none fill-none stroke-[1.6] [stroke-linecap:round] [stroke-linejoin:round] ${bien ? 'stroke-dato' : 'stroke-current'}`}
      >
        <path d={bien ? 'M3 8.5 6.5 12 13 4.5' : 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2ZM8 5v3.5M8 11v.01'} />
      </svg>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  )
}

type PropsDias = {
  datos: DatosResumen
  banco: BancoResumen | null
  onQuitar: () => void
  onDia: (dia: string) => void
}

/** Una barra por dia. Con un banco elegido, su parte queda en color sobre el total. */
function Dias({ datos, banco, onQuitar, onDia }: PropsDias) {
  const [activo, setActivo] = useState<number | null>(null)
  const { dias } = datos
  const { tope, paso } = escala(Math.max(...dias.map((d) => d.cobranza)))
  const alto = (n: number) => `${Math.max(0, (n / tope) * 100)}%`
  // Por debajo del millon, las lineas van en pesos.
  const millones = paso >= 1e8
  const guias = datos.total > 0 ? Array.from({ length: Math.round(tope / paso) }, (_, i) => (i + 1) * paso) : []
  const muestra = 'size-2.5 rounded-[3px]'

  return (
    <section className="min-w-0 flex-[2_1_440px]">
      <div className="flex min-h-[22px] flex-wrap items-baseline justify-between gap-x-5 gap-y-2">
        <h3 className={titulo}>Día por día</h3>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-normal text-muted">
          {banco && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <i className={`${muestra} bg-dato`} />
                {banco.nombre}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className={`${muestra} bg-dato-fondo`} />
                Los demás
              </span>
              <button type="button" className={enlace} onClick={onQuitar}>
                Ver todos
              </button>
            </>
          )}
          <span>{millones ? 'Millones de pesos' : 'Pesos'}</span>
        </p>
      </div>
      <div className="relative mt-6 h-[290px] pl-11">
        {guias.map((g) => (
          <div key={g} className="absolute inset-x-0 border-t border-line" style={{ bottom: alto(g) }}>
            <span className="amount absolute bottom-[3px] left-0 text-[11px] font-normal text-muted">
              {entero(g / (millones ? 1e8 : 100))}
            </span>
          </div>
        ))}
        <div className="relative flex h-full" onMouseLeave={() => setActivo(null)}>
          {dias.map((d, i) => (
            <button
              key={d.dia}
              type="button"
              disabled={!d.cobros}
              aria-label={`${nombreDia(d.dia)}: ${d.cobros ? formatoARS(d.cobranza) : 'sin cobranza'}`}
              className="relative h-full min-w-0 flex-1 rounded-t-md enabled:hover:bg-hover"
              onMouseEnter={() => setActivo(d.cobros ? i : null)}
              onFocus={() => setActivo(i)}
              onBlur={() => setActivo(null)}
              onClick={() => onDia(d.dia)}
            >
              <Columna alto={alto(d.cobranza)} color={banco ? 'bg-dato-fondo' : 'bg-dato'} />
              {banco && <Columna alto={alto(banco.porDia[i])} color="bg-dato" />}
            </button>
          ))}
        </div>
        {activo !== null && (
          <Detalle
            dia={dias[activo]}
            x={(activo + 0.5) / dias.length}
            alto={(dias[activo].cobranza / tope) * 100}
            banco={banco && { nombre: banco.nombre, cobranza: banco.porDia[activo] }}
          />
        )}
      </div>
      <div aria-hidden="true" className="flex border-t border-muted/60 pl-11">
        {dias.map((d) => (
          <span
            key={d.dia}
            className={`amount min-w-0 flex-1 pt-[7px] text-center text-[11px] whitespace-nowrap max-md:[&:not(:first-child):not(:nth-child(5n))]:invisible ${d.cobros ? '' : 'font-normal text-muted'}`}
          >
            {numero(d.dia)}
          </span>
        ))}
      </div>
    </section>
  )
}

const Columna = ({ alto, color }: { alto: string; color: string }) => (
  <span
    className={`absolute bottom-0 left-1/2 w-[62%] max-w-[22px] -translate-x-1/2 rounded-t ${color}`}
    style={{ height: alto }}
  />
)

type PropsDetalle = {
  dia: DiaResumen
  /** Donde cae la barra, de 0 a 1. */
  x: number
  /** Porcentaje del alto del grafico. */
  alto: number
  banco: { nombre: string; cobranza: number } | null
}

function Detalle({ dia, x, alto, banco }: PropsDetalle) {
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 min-w-[190px] rounded-[10px] border border-line bg-surface px-3 py-2.5 whitespace-nowrap shadow-pop"
      style={{
        left: `calc(44px + (100% - 44px) * ${x})`,
        bottom: `calc(${Math.min(Math.max(alto, 0), 72)}% + 10px)`,
        // Cerca de los bordes se corre para no salirse.
        transform: `translateX(${x < 0.15 ? -20 : x > 0.85 ? -80 : -50}%)`,
      }}
    >
      <span className="block text-xs font-normal text-muted">{mayuscula(nombreDia(dia.dia))}</span>
      <strong className="amount mt-0.5 block text-[15px] font-semibold">
        {formatoARS(banco ? banco.cobranza : dia.cobranza)}
      </strong>
      <span className="mt-0.5 block text-xs font-normal text-muted">
        {banco ? `${banco.nombre}, de ${formatoARS(dia.cobranza)} en total` : cobros(dia.cobros)}
      </span>
    </div>
  )
}
