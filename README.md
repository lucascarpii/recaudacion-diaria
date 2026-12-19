# Recaudación diaria

Página estática que arma el Recaudación del mes a partir de los extractos de los bancos y las billeteras.
Todo se procesa en el navegador: no hay servidor ni base de datos, y la versión publicada tiene bloqueada
cualquier conexión saliente (`connect-src 'none'`).

## Uso

1. Arrastrar los extractos bajados desde el día 1 del mes.
2. Abrir la planilla, revisar lo marcado y elegir las categorías que falten.
3. Descargar el Excel. Se habilita cuando no queda nada por revisar.

La planilla tiene las mismas hojas que el Excel y se usa igual: flechas, selección con el mouse, escribir para cambiar,
arrastrar la esquina para rellenar, copiar, pegar, deshacer y filtrar desde el encabezado. Solo se edita Concepto2.
El alto de las filas se elige arriba y queda guardado en ese navegador.

Todas las columnas se filtran desde su título: escribiendo parte del texto, con una condición en los
importes (mayor que, entre…), con desde y hasta en la fecha, y tildando valores de la lista.
Los filtros de varias columnas se combinan.

Abajo de cada hoja, el subtotal sigue los filtros. El balance incluye el saldo inicial cuando esa fila está a la
vista, como al sumar la columna Importe. En cada cuenta se compara con el saldo del banco: eso controla que no falte ni sobre ningún movimiento, no que Concepto2 esté bien.

El saldo inicial es la primera fila. Sale de la Recaudación del mes, del cierre del mes pasado o de un extracto que venga de
antes. Si no está en ninguno, se calcula con el primer movimiento y se avisa. "Signo al revés" aparece si hay conceptos que
no pueden ir para ese lado, como una Cobranza en débito.

El Recaudación anterior es **opcional**. Al descargar, la app lo recuerda en ese navegador (últimos 3 meses) y al día
siguiente lo usa sola. Si se sube uno, vale el subido: puede traer correcciones hechas en Excel.

El mes de trabajo se deduce de la fecha de descarga (hasta el día anterior) y se puede cambiar arriba. Los movimientos de
otros meses que traiga un extracto no se usan: no hace falta editarlo.

El mes se arma de nuevo cada día desde los extractos. Las acreditaciones que aparecen con fecha pasada entran en su día
y quedan avisadas. Si falta el extracto de una cuenta es que no tuvo movimientos: quedan los que ya estaban.

## Reglas

- Las cuentas son siempre las de `src/lib/bancos.ts`.
- La categoría sale primero de lo que ya se cargó antes, si fue siempre igual, y si no de la lista de conceptos.
- La hoja **Conceptos** muestra esa lista y deja cambiarla. Los cambios valen más que el historial, salvo en los pases entre
  cuentas propias, y se aplican a los movimientos nuevos. Quedan en ese navegador; para pasarlos a otra computadora se
  descarga la lista en Excel y se arrastra allá. Cargar una lista reemplaza la anterior.
- En los pases, los tres primeros números del CBU dicen qué banco es. Montemar es siempre "Pase montemar".
- Plata propia que entra nunca se toma como cobranza, salvo los DEBIN o que desde ese CBU siempre lo haya sido.
- **En el código no va ningún CUIT, CBU, nombre ni importe real.** Las pruebas usan datos inventados y `.gitignore` bloquea
  los Excel, CSV y TXT. `src/lib/plantilla.ts` es la planilla vacía.

## Código

| Archivo | Qué hace |
| --- | --- |
| `src/lib/leer.ts` | Lee extractos (Credicoop, BPN, Patagonia, Nación, Calfpay) y libros |
| `src/lib/conceptos.ts` | La lista de conceptos: la de fábrica y lo que cambió cada uno |
| `src/lib/listaExcel.ts` | Descarga y carga la lista de conceptos en Excel |
| `src/lib/reglas.ts` | Pases entre cuentas propias según el CBU |
| `src/lib/clasificar.ts` | Suma lo aprendido de los libros anteriores |
| `src/lib/memoria.ts` | Recuerda los últimos Recaudación en el navegador |
| `src/lib/mes.ts` | Deduce qué mes se está trabajando |
| `src/lib/armar.ts` | Arma el mes, controla saldos, cambios y pases sin contrapartida |
| `src/lib/planilla.ts` | Lógica de la planilla: columnas, filtros, orden, relleno, copiar y pegar |
| `src/components/Planilla.tsx` | La planilla en pantalla; dibuja solo los renglones visibles |
| `src/lib/escribir.ts` | Escribe el Excel sobre el libro original, con su tabla dinámica y segmentadores |

`npm run dev`, `npm test`, `npm run lint`, `npm run build`.
