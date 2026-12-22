import { describe, expect, it } from 'vitest'

import { esPuntoDelNumerico, ponerComa } from '../numerico'
import { aCentavos } from '../texto'

describe('esPuntoDelNumerico', () => {
  it('reconoce el punto del teclado numerico', () => {
    expect(esPuntoDelNumerico({ code: 'NumpadDecimal', key: '.' })).toBe(true)
  })

  it('no toca el punto del teclado principal', () => {
    expect(esPuntoDelNumerico({ code: 'Period', key: '.' })).toBe(false)
  })

  it('ignora la tecla con Bloq Num apagado (manda Supr) o si ya manda coma', () => {
    expect(esPuntoDelNumerico({ code: 'NumpadDecimal', key: 'Delete' })).toBe(false)
    expect(esPuntoDelNumerico({ code: 'NumpadDecimal', key: ',' })).toBe(false)
  })

  it('ignora la tecla con Ctrl, Cmd o Alt', () => {
    expect(esPuntoDelNumerico({ code: 'NumpadDecimal', key: '.', ctrlKey: true })).toBe(false)
    expect(esPuntoDelNumerico({ code: 'NumpadDecimal', key: '.', metaKey: true })).toBe(false)
    expect(esPuntoDelNumerico({ code: 'NumpadDecimal', key: '.', altKey: true })).toBe(false)
  })
})

describe('ponerComa', () => {
  it('agrega la coma al final', () => {
    expect(ponerComa('1500', 4, 4)).toEqual({ valor: '1500,', cursor: 5 })
  })

  it('la pone donde esta el cursor', () => {
    expect(ponerComa('150050', 4, 4)).toEqual({ valor: '1500,50', cursor: 5 })
  })

  it('reemplaza lo seleccionado', () => {
    expect(ponerComa('1.234,56', 0, 8)).toEqual({ valor: ',', cursor: 1 })
  })

  it('sin cursor conocido la pone al final', () => {
    expect(ponerComa('12', null, null)).toEqual({ valor: '12,', cursor: 3 })
  })

  it('el resultado se lee como importe con decimales', () => {
    const { valor } = ponerComa('1500', 4, 4)
    expect(aCentavos(`${valor}50`)).toBe(150050)
  })
})
