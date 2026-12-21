import { describe, expect, it } from 'vitest'

import { mesesPosibles } from '../mes'
import type { Extracto } from '../tipos'

const con = (...dias: string[]) => ({ movimientos: dias.map((dia) => ({ dia })) }) as unknown as Extracto
const año = Array.from({ length: 12 }, (_, i) => `2030-${String(i + 1).padStart(2, '0')}-10`)

describe('mesesPosibles', () => {
  it('ignora los meses viejos que solo trae una cuenta con un año entero', () => {
    const e = [con(...año), con('2030-11-03', '2030-12-02'), con('2030-12-01'), con('2030-11-20', '2030-12-05')]
    expect(mesesPosibles(e)).toEqual(['2030-12', '2030-11'])
  })

  it('con un solo extracto ofrece como mucho los 3 mas nuevos', () => {
    expect(mesesPosibles([con(...año)])).toEqual(['2030-12', '2030-11', '2030-10'])
  })

  it('si ningun mes es comun, cae a los mas nuevos', () => {
    expect(mesesPosibles([con('2030-01-01'), con('2030-02-01')])).toEqual(['2030-02', '2030-01'])
  })
})
