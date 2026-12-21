import { useEffect, useEffectEvent, useMemo, useState } from 'react'

import { sileo } from 'sileo'

import type { Cargado, PropsArchivos } from './components/Archivos'
import { Anteriores, Pendientes, Soltar, TablaCuentas } from './components/Archivos'
import { Conceptos } from './components/Conceptos'
import { CuentasPropias } from './components/Controles'
import { Planilla } from './components/Planilla'
import { Selector } from './components/Selector'
import { Toasts } from './components/Toasts'
import { Resumen } from './components/Resumen'
import type { Aviso, CuentaArmada } from './lib/armar'
import { armarInforme, pasesSinPar, reconocerCuenta } from './lib/armar'
import { CUENTAS } from './lib/bancos'
import type { Cambios, Concepto } from './lib/conceptos'
import { cambiosDe, guardarCambios, leerCambios, listaCon } from './lib/conceptos'
import { escribirLibro } from './lib/escribir'
import { guardarFijas, leerFijas } from './lib/fijas'
import { esLibro, leerExtracto, leerLibro } from './lib/leer'
import { escribirLista, esLista, leerLista } from './lib/listaExcel'
import type { Recordado } from './lib/memoria'
import { olvidar, recordados, recordar } from './lib/memoria'
import { descargadoEl, mesDeTrabajo, mesesPosibles } from './lib/mes'
import type { Cambio, Consulta } from './lib/planilla'
import { cobranzaTotal, esCobranza, renglonesDe, SALDO_INICIAL, SIN_FILTROS } from './lib/planilla'
import { plantilla } from './lib/plantilla'
import type { SaldosBanco } from './lib/saldos'
import { controlarSaldos, guardarSaldos, leerSaldos } from './lib/saldos'
import { aplicarCompacto, guardarCompacto, leerCompacto } from './lib/compacto'
import { aplicarTema, guardarTema, leerTema } from './lib/tema'
import { etiquetaMes, formatoARS } from './lib/texto'
import type { Libro } from './lib/tipos'
import { ArchivoInvalido } from './lib/tipos'

let proximoId = 0

async function abrir(file: File): Promise<Cargado | { tipo: 'lista'; nombre: string; lista: Concepto[] }> {
  const id = String(proximoId++)
  const nombre = file.name
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (esLista(nombre, bytes)) return { tipo: 'lista', nombre, lista: leerLista(nombre, bytes) }
    return esLibro(nombre, bytes)
      ? { id, nombre, tipo: 'libro', libro: leerLibro(nombre, bytes) }
      : {
          id,
          nombre,
          tipo: 'extracto',
          extracto: leerExtracto(nombre, bytes),
          descargado: descargadoEl(nombre, new Date(file.lastModified)),
        }
  } catch (e) {
    const mensaje = e instanceof ArchivoInvalido ? e.message : 'No pude abrir este archivo. ¿Está completo?'
    return { id, nombre, tipo: 'error', mensaje }
  }
}

const cantidad = (l: Libro) => l.cuentas.reduce((a, c) => a + c.movimientos.length, 0)

type Memoria = { libro: Libro; guardado: string }

const abrirMemoria = (rs: Recordado[]): Memoria[] =>
  rs.flatMap((r) => {
    try {
      return [{ libro: leerLibro(r.nombre, r.bytes), guardado: r.guardado }]
    } catch {
      return []
    }
  })

type Hoja = { nombre: string; consulta: Consulta; visita: number }
const RESUMEN = 'Resumen'
const CONSOLIDADO = 'Consolidado'
const CONCEPTOS = 'Conceptos'

function bajar(nombre: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export default function App() {
  const [cargados, setCargados] = useState<Cargado[]>([])
  const [memoria, setMemoria] = useState<Memoria[]>([])
  const [manual, setManual] = useState<Record<string, string>>({})
  /** Lo decidido a mano en esta sesion: id de movimiento -> categoria. */
  const [elegidas, setElegidas] = useState<Record<string, string>>({})
  /** Los `elegidas` anteriores, para deshacer. */
  const [historia, setHistoria] = useState<Record<string, string>[]>([])
  const [fijas, setFijas] = useState(leerFijas)
  /** Lo cambiado en la lista de conceptos, y sus versiones anteriores para deshacer. */
  const [conceptos, setConceptos] = useState(leerCambios)
  const [conceptosAntes, setConceptosAntes] = useState<Cambios[]>([])
  /** Null: el que se deduce de los archivos. */
  const [mesElegido, setMesElegido] = useState<string | null>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [abierta, setAbierta] = useState(false)
  const [hoja, setHoja] = useState<Hoja>({ nombre: CONSOLIDADO, consulta: SIN_FILTROS, visita: 0 })
  const [panel, setPanel] = useState(false)
  const [encima, setEncima] = useState(false)
  const [tema, setTema] = useState(leerTema)
  const [compacto, setCompacto] = useState(leerCompacto)
  /** Saldo del home banking de cada cuenta, y los saldos iniciales que se tomaron de ahi. */
  const [saldos, setSaldos] = useState<SaldosBanco>(leerSaldos)
  const [inicialesBanco, setInicialesBanco] = useState<Record<string, number>>({})

  useEffect(() => aplicarTema(tema), [tema])
  useEffect(() => aplicarCompacto(compacto), [compacto])
  useEffect(() => guardarFijas(fijas), [fijas])
  useEffect(() => guardarSaldos(saldos), [saldos])
  useEffect(() => {
    void recordados().then((rs) => setMemoria(abrirMemoria(rs)))
  }, [])

  const hayTrabajo = Object.keys(elegidas).length > 0
  useEffect(() => {
    if (!hayTrabajo) return
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [hayTrabajo])

  // Lo que se sube vale mas que lo recordado del mismo mes: puede traer correcciones.
  const libros = useMemo(() => {
    const subidos = cargados
      .flatMap((c) => (c.tipo === 'libro' ? [c.libro] : []))
      .sort((a, b) => b.mes.localeCompare(a.mes) || cantidad(b) - cantidad(a))
    const deMemoria = memoria.map((m) => m.libro).filter((l) => !subidos.some((s) => s.mes === l.mes))
    return [...subidos, ...deMemoria].sort((a, b) => b.mes.localeCompare(a.mes))
  }, [cargados, memoria])
  const extractos = useMemo(
    () => cargados.flatMap((c) => (c.tipo === 'extracto' ? [{ id: c.id, extracto: c.extracto, descargado: c.descargado }] : [])),
    [cargados],
  )
  const hojaDe = useMemo(
    () => new Map(extractos.map((e) => [e.id, manual[e.id] ?? reconocerCuenta(e.extracto, libros)])),
    [libros, extractos, manual],
  )
  const mesDetectado = useMemo(() => mesDeTrabajo(extractos) ?? libros[0]?.mes ?? null, [extractos, libros])
  /** Solo los meses que traen los extractos: de ahi se elige, y no antes de subirlos. */
  const meses = useMemo(() => mesesPosibles(extractos.map((e) => e.extracto)), [extractos])
  const decidido = mesElegido !== null && meses.includes(mesElegido)
  const mes = decidido
    ? mesElegido
    : meses.length && mesDetectado && !meses.includes(mesDetectado)
      ? meses[0]
      : mesDetectado

  const informe = useMemo(() => {
    if (!mes) return null
    const asignados = extractos.flatMap((e) => {
      const hoja = hojaDe.get(e.id)
      return hoja ? [{ extracto: e.extracto, hoja }] : []
    })
    return armarInforme(libros, asignados, mes, fijas, listaCon(conceptos))
  }, [libros, extractos, hojaDe, mes, fijas, conceptos])

  const cuentas = useMemo(
    (): CuentaArmada[] =>
      informe?.cuentas.map((c) => {
        const inicial = inicialesBanco[c.cuenta.hoja]
        return {
        ...c,
        ...(inicial === undefined
          ? {}
          : {
              saldoInicial: inicial,
              sinInicial: false,
              avisos: c.avisos.filter((a) => !a.texto.startsWith('Falta el saldo inicial')),
            }),
        filas: c.filas.map((f) =>
          elegidas[f.id] ? { ...f, categoria: elegidas[f.id], estado: 'previa', motivo: 'Elegido por vos' } : f,
        ),
        }
      }) ?? [],
    [informe, elegidas, inicialesBanco],
  )
  const controles = useMemo(() => controlarSaldos(cuentas, saldos), [cuentas, saldos])
  const hojasSinInicial = useMemo(
    () => new Set(informe?.cuentas.filter((c) => c.sinInicial).map((c) => c.cuenta.hoja)),
    [informe],
  )
  const hojasDeBanco = useMemo(() => new Set(Object.keys(inicialesBanco)), [inicialesBanco])
  const cargarSaldo = (hoja: string, centavos: number | null) =>
    setSaldos((prev) => {
      const { [hoja]: _, ...resto } = prev
      return centavos === null ? resto : { ...resto, [hoja]: centavos }
    })
  const usarInicial = (hoja: string, centavos: number | null) =>
    setInicialesBanco((prev) => {
      const { [hoja]: _, ...resto } = prev
      return centavos === null ? resto : { ...resto, [hoja]: centavos }
    })
  const filas = useMemo(() => cuentas.flatMap((c) => c.filas), [cuentas])
  const sinPar = useMemo(() => pasesSinPar(cuentas), [cuentas])
  const categorias = useMemo(
    () =>
      [...new Set([...(informe?.categorias ?? []), ...Object.values(elegidas)])].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [informe, elegidas],
  )

  const veces = useMemo(() => {
    const n = new Map<string, number>()
    for (const f of filas) if (f.categoria) n.set(f.categoria, (n.get(f.categoria) ?? 0) + 1)
    return categorias.map((nombre) => ({ nombre, veces: n.get(nombre) ?? 0 }))
  }, [filas, categorias])

  const cuentaActiva = cuentas.find((c) => c.cuenta.hoja === hoja.nombre)
  const renglones = useMemo(
    () =>
      renglonesDe(hoja.nombre === CONSOLIDADO ? cuentas : cuentas.filter((c) => c.cuenta.hoja === hoja.nombre), mes ?? ''),
    [cuentas, hoja.nombre, mes],
  )

  const sinInicial = cuentas.filter((c) => c.sinInicial).map((c) => c.cuenta.hoja.trim())
  const avisosGenerales: Aviso[] = sinInicial.length
    ? [
        {
          tono: 'warning',
          texto: `Falta el saldo inicial de ${new Intl.ListFormat('es').format(sinInicial)}. Se muestra el calculado con el primer movimiento: comparalo con el del banco o sumá la Recaudación.`,
        },
      ]
    : []
  const total = cobranzaTotal(cuentas)
  const pendientes = filas.filter((f) => f.estado === 'revisar').length
  const conProblema = cargados.filter((c) => c.tipo === 'error' || (c.tipo === 'extracto' && !hojaDe.get(c.id))).length

  const ir = (nombre: string, consulta: Consulta = SIN_FILTROS) => {
    setHoja((h) => ({ nombre, consulta, visita: h.visita + 1 }))
    setPanel(false)
  }

  const verPendientes = () => ir(CONSOLIDADO, { ...SIN_FILTROS, vista: 'revisar' })

  /** El Consolidado con un solo Concepto2 a la vista y, si se pide, un solo dia. */
  const verMovimientos = (esEse: (categoria: string) => boolean, dia?: string) => {
    const otros = [...new Set([SALDO_INICIAL, ...filas.map((f) => f.categoria ?? '')])].filter((c) => !esEse(c))
    ir(CONSOLIDADO, {
      ...SIN_FILTROS,
      ocultos: { categoria: otros },
      condiciones: dia ? { fecha: { op: 'entre', a: dia, b: dia } } : {},
    })
  }

  const guardarConceptos = (c: Cambios) => {
    setConceptos(c)
    if (!guardarCambios(c))
      sileo.warning({
        title: 'No se guardaron los conceptos',
        description: 'Este navegador no deja guardarlos: descargá la lista para no perderlos.',
      })
  }
  const cambiarConceptos = (c: Cambios) => {
    setConceptosAntes((h) => [...h, conceptos])
    guardarConceptos(c)
  }
  const deshacerConceptos = () => {
    const anterior = conceptosAntes.at(-1)
    if (!anterior) return
    setConceptosAntes(conceptosAntes.slice(0, -1))
    guardarConceptos(anterior)
  }

  const agregar = async (fs: File[]) => {
    setLeyendo(true)
    // Deja pintar "Leyendo…" antes de ocupar el hilo.
    await new Promise((r) => setTimeout(r, 30))
    const nuevos: Cargado[] = []
    let lista: { nombre: string; lista: Concepto[] } | null = null
    for (const f of fs) {
      const x = await abrir(f)
      if (x.tipo === 'lista') lista = x
      else nuevos.push(x)
    }
    setCargados((prev) => [...prev, ...nuevos])
    setLeyendo(false)
    if (lista) {
      const n = lista.lista.length
      cambiarConceptos(cambiosDe(lista.lista))
      sileo.success({ title: `Se cargó ${lista.nombre}`, description: n === 1 ? '1 concepto.' : `${n} conceptos.` })
      if (!nuevos.length) return ir(CONCEPTOS)
    }
    // Con la planilla abierta, el panel muestra que se cargo y que no.
    setPanel(true)
  }

  const alSoltar = useEffectEvent((fs: File[]) => void agregar(fs))
  // Los archivos se pueden soltar en cualquier parte de la ventana.
  useEffect(() => {
    const conArchivos = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false
    const arriba = (e: DragEvent) => {
      if (!conArchivos(e)) return
      e.preventDefault()
      setEncima(true)
    }
    const afuera = (e: DragEvent) => {
      if (!e.relatedTarget) setEncima(false)
    }
    const soltar = (e: DragEvent) => {
      if (!conArchivos(e)) return
      e.preventDefault()
      setEncima(false)
      const fs = [...(e.dataTransfer?.files ?? [])]
      if (fs.length) alSoltar(fs)
    }
    window.addEventListener('dragover', arriba)
    window.addEventListener('dragleave', afuera)
    window.addEventListener('drop', soltar)
    return () => {
      window.removeEventListener('dragover', arriba)
      window.removeEventListener('dragleave', afuera)
      window.removeEventListener('drop', soltar)
    }
  }, [])

  const cambiar = (cambios: Cambio[]) => {
    if (!cambios.length) return
    setHistoria((h) => [...h, elegidas])
    setElegidas({
      ...elegidas,
      ...Object.fromEntries(cambios.map(([id, c]) => [id, informe?.canonica(c) ?? c])),
    })
  }
  const deshacer = () => {
    const anterior = historia.at(-1)
    if (!anterior) return
    setElegidas(anterior)
    setHistoria(historia.slice(0, -1))
  }

  const alternarTema = () => {
    const t = tema === 'claro' ? 'oscuro' : 'claro'
    setTema(t)
    guardarTema(t)
  }

  const alternarCompacto = () => {
    setCompacto(!compacto)
    guardarCompacto(!compacto)
  }

  const descargar = () => {
    if (!informe) return
    try {
      // Se escribe sobre el ultimo libro para respetar su formato, si tiene todas las hojas.
      const molde = libros.find((l) => CUENTAS.every((c) => l.cuentas.some((x) => x.hoja === c.hoja)))
      const bytes = escribirLibro(molde?.bytes ?? plantilla(), { ...informe, cuentas })
      const nombre = `Recaudación - ${etiquetaMes(informe.mes)}.xlsx`
      const historial = cargados.flatMap((c) =>
        c.tipo === 'libro' && c.libro === libros.find((l) => l.mes === c.libro.mes) ? [c.libro] : [],
      )
      void recordar([...historial.map(({ mes, archivo, bytes }) => ({ mes, nombre: archivo, bytes })), { mes: informe.mes, nombre, bytes }])
      bajar(nombre, bytes)
    } catch (e) {
      sileo.error({
        title: 'No se pudo generar el Excel',
        description: e instanceof ArchivoInvalido ? e.message : 'Revisá que el libro anterior sea el de siempre.',
      })
    }
  }

  const olvidarMes = (mesViejo: string) => {
    if (!window.confirm(`¿Olvidar el Recaudación ${etiquetaMes(mesViejo)} en este navegador? Tu archivo de Excel no se toca.`))
      return
    void olvidar(mesViejo)
    setMemoria((prev) => prev.filter((m) => m.libro.mes !== mesViejo))
  }

  const fijar = (cbu: string, categoria: string) => setFijas((prev) => ({ ...prev, [cbu]: categoria }))
  const propias = informe?.cuentasPropias.filter((c) => c.segura) ?? []

  const archivos: PropsArchivos = {
    cargados,
    hojaDe,
    cuentas,
    memoria: memoria.filter((m) => libros.includes(m.libro)),
    mes,
    leyendo,
    onArchivos: (fs) => void agregar(fs),
    onQuitar: (id) => setCargados((prev) => prev.filter((c) => c.id !== id)),
    onAsignar: (id, h) => h && setManual((prev) => ({ ...prev, [id]: h })),
    onOlvidar: olvidarMes,
  }

  const selectorMes = mes && meses.length > 0 && (
    <label className="flex items-center gap-2 text-muted">
      {abierta ? 'Mes' : 'Mes de trabajo'}
      {meses.length === 1 ? (
        <span className="font-medium text-ink">{etiquetaMes(mes)}</span>
      ) : (
        <Selector
          className="min-w-36 font-medium text-ink"
          valor={mes}
          opciones={meses.map((m) => ({ valor: m, texto: etiquetaMes(m) }))}
          onElegir={setMesElegido}
        />
      )}
    </label>
  )

  const soltando = encima && (
    <div className="pointer-events-none fixed inset-3 z-50 flex items-center justify-center rounded-[14px] border-2 border-dashed border-ink bg-surface/90 text-lg font-semibold">
      Soltá los archivos
    </div>
  )

  if (!abierta || !informe)
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-[1080px] flex-col justify-center gap-6 px-6 py-10 text-sm">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-[22px] font-semibold tracking-tight">
            {mes ? `Recaudación de ${etiquetaMes(mes)}` : 'Recaudación diaria'}
          </h1>
          {selectorMes}
        </header>
        {mes && meses.length > 1 && !decidido && (
          <section aria-label="Elegir el mes" className="card flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">¿Qué mes querés trabajar?</h2>
              <p className="font-normal text-muted">Los extractos traen movimientos de {meses.length} meses.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {meses.map((m) => (
                <button key={m} type="button" className={m === mes ? 'btn-dark' : 'btn'} onClick={() => setMesElegido(m)}>
                  {etiquetaMes(m)}
                  {m === mes && <span className="font-normal opacity-75">sugerido</span>}
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="grid items-stretch gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <Soltar grande leyendo={leyendo} onArchivos={archivos.onArchivos} />
            <Pendientes {...archivos} />
            <Anteriores {...archivos} />
          </div>
          <div className="card min-w-0 overflow-x-auto">
            <TablaCuentas {...archivos} />
          </div>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-4">
          <p role="status" className="font-normal text-muted">
            Los archivos se procesan en este navegador y no se suben a ningún lado.
          </p>
          <button
            type="button"
            className="btn-dark h-11 px-5"
            disabled={!filas.length || leyendo}
            onClick={() => {
              setAbierta(true)
              ir(CONSOLIDADO)
            }}
          >
            Abrir la planilla
          </button>
        </footer>
        {soltando}
        <Toasts />
      </main>
    )

  const revisarEn = (c: CuentaArmada) => c.filas.filter((f) => f.estado === 'revisar').length
  const conError = cuentas.some((c) => c.avisos.some((a) => a.tono === 'error'))
  const hojas: { nombre: string; revisar: number; error: boolean }[] = [
    { nombre: RESUMEN, revisar: 0, error: conError },
    { nombre: CONSOLIDADO, revisar: pendientes, error: false },
    ...cuentas.map((c) => ({
      nombre: c.cuenta.hoja,
      revisar: revisarEn(c),
      error: c.avisos.some((a) => a.tono === 'error'),
    })),
    { nombre: CONCEPTOS, revisar: 0, error: false },
  ]
  const conExtracto = cuentas.filter((c) => c.archivos.length).length

  return (
    <div className="app flex h-screen min-h-[560px] flex-col gap-3 p-3">
      <header className="relative flex flex-wrap items-center gap-x-5 gap-y-2.5 px-1">
        <h1 className="text-[15px] font-semibold tracking-tight">Recaudación</h1>
        {selectorMes}
        {/* El Resumen ya dice el total y lo que falta revisar. */}
        {hoja.nombre !== RESUMEN && (
          <p className="text-muted">
            Cobranza del mes
            <strong className="amount ml-2 text-[17px] font-semibold text-ink">$ {formatoARS(total)}</strong>
          </p>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {conProblema > 0 && (
            <button type="button" className="px-2 text-error underline underline-offset-4" onClick={() => setPanel(true)}>
              {conProblema === 1 ? '1 archivo con problemas' : `${conProblema} archivos con problemas`}
            </button>
          )}
          {pendientes > 0 && hoja.nombre !== RESUMEN && (
            <button
              type="button"
              className="px-2 text-revisar underline underline-offset-4"
              onClick={verPendientes}
            >
              {pendientes === 1 ? 'Falta 1 por revisar' : `Faltan ${pendientes} por revisar`}
            </button>
          )}
          <button type="button" className="btn" aria-pressed={compacto} onClick={alternarCompacto}>
            {compacto ? 'Vista normal' : 'Vista compacta'}
          </button>
          <button type="button" className="btn" onClick={alternarTema}>
            {tema === 'claro' ? 'Tema oscuro' : 'Tema claro'}
          </button>
          <button type="button" className="btn" aria-expanded={panel} onClick={() => setPanel(!panel)}>
            Extractos {conExtracto} de {CUENTAS.length}
          </button>
          <button type="button" className="btn-dark" disabled={pendientes > 0 || !filas.length} onClick={descargar}>
            Descargar Excel
          </button>
        </div>
        {panel && (
          <section
            aria-label="Extractos"
            className="absolute top-full right-0 z-30 mt-2 flex max-h-[calc(100vh-90px)] w-[480px] max-w-full flex-col gap-3 overflow-auto rounded-[14px] border border-line bg-surface p-3.5 shadow-pop"
            onKeyDown={(e) => e.key === 'Escape' && setPanel(false)}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Extractos de {etiquetaMes(informe.mes)}</h2>
              <button type="button" className="btn" onClick={() => setPanel(false)}>
                Cerrar
              </button>
            </div>
            <Soltar leyendo={leyendo} onArchivos={archivos.onArchivos} />
            <Pendientes {...archivos} />
            <div className="card shrink-0">
              <TablaCuentas {...archivos} />
            </div>
            <Anteriores {...archivos} />
            {propias.length > 0 && (
              <details>
                <summary className="text-muted">Cuentas propias ({propias.length})</summary>
                <CuentasPropias cuentas={propias} categorias={categorias} onFijar={fijar} />
              </details>
            )}
          </section>
        )}
      </header>

      <main className="card flex min-h-0 flex-1 flex-col overflow-hidden">
        {hoja.nombre === CONCEPTOS ? (
          <>
            <Conceptos
              cambios={conceptos}
              cuentas={cuentas}
              mes={etiquetaMes(informe.mes)}
              categorias={categorias}
              puedeDeshacer={conceptosAntes.length > 0}
              onCambiar={cambiarConceptos}
              onDeshacer={deshacerConceptos}
              onDescargar={() => bajar('Conceptos de Recaudación.xlsx', escribirLista(listaCon(conceptos)))}
              onArchivos={archivos.onArchivos}
            />
          </>
        ) : hoja.nombre === RESUMEN ? (
          <Resumen
            cuentas={cuentas}
            mes={informe.mes}
            pendientes={pendientes}
            sinPar={sinPar}
            dudosas={informe.cuentasPropias.filter((c) => !c.segura)}
            categorias={categorias}
            onPendientes={verPendientes}
            onCuenta={ir}
            onConcepto={(c) => verMovimientos((x) => x === c)}
            onDia={(dia) => verMovimientos(esCobranza, dia)}
            onFijar={fijar}
            onCategoria={(id, c) => cambiar([[id, c]])}
            controles={controles}
            sinInicial={hojasSinInicial}
            deBanco={hojasDeBanco}
            onSaldo={cargarSaldo}
            onUsarInicial={usarInicial}
          />
        ) : (
          <Planilla
            key={`${informe.mes}-${hoja.visita}`}
            titulo={hoja.nombre.trim()}
            renglones={renglones}
            fuente={informe}
            inicial={hoja.consulta}
            avisos={cuentaActiva?.avisos ?? avisosGenerales}
            saldoBanco={cuentaActiva?.saldoFinal ?? null}
            categorias={veces}
            puedeDeshacer={historia.length > 0}
            onCambiar={cambiar}
            onInicial={usarInicial}
            onDeshacer={deshacer}
          />
        )}
        <nav aria-label="Hojas" className="flex shrink-0 overflow-x-auto border-t border-line bg-canvas [scrollbar-width:thin]">
          {hojas.map((h) => (
            <button
              key={h.nombre}
              type="button"
              aria-current={h.nombre === hoja.nombre ? 'page' : undefined}
              className={`inline-flex h-[34px] flex-none items-center gap-1.5 border-r border-line px-3 whitespace-nowrap ${h.nombre === hoja.nombre ? 'bg-surface font-semibold shadow-[inset_0_2px_0_var(--color-ink)]' : 'text-muted hover:bg-hover'}`}
              onClick={() => ir(h.nombre)}
            >
              {h.nombre.trim()}
              {h.error && (
                <span className="font-semibold text-error" title="Hay un aviso para mirar" aria-label="Hay un aviso para mirar">
                  !
                </span>
              )}
              {h.revisar > 0 && (
                <span className="amount rounded-[5px] bg-revisar-bg px-1 text-[11px] leading-4 text-revisar" title="Para revisar">
                  {h.revisar}
                </span>
              )}
            </button>
          ))}
        </nav>
      </main>
      {soltando}
      <Toasts />
    </div>
  )
}
