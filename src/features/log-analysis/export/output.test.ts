import { describe, expect, it } from 'vitest'
import { csvRow, createOutput, md, snippet } from './output'
import { exportGranularity } from './granularity'

describe('serialização da nota', () => {
  it('protege tabelas, texto Markdown, trechos de código e fórmulas CSV', () => {
    const input = '| ` <img src=x> [x](javascript:alert(1)) =cmd|ola\u202e\n# cabeçalho'
    const escaped = md(input)
    expect(escaped).toContain('\\|')
    expect(escaped).toContain('&lt;img')
    expect(escaped).not.toMatch(/\u202e|\n|\(javascript:/)
    expect(md('https://example.test')).not.toContain('https://')
    expect(snippet('```\n<img>')).toMatch(/^````\n[\s\S]*````\n$/)
    expect(snippet('x'.repeat(510))).toContain('[truncado]')
    expect(csvRow(['=cmd|hello', '+1', '-2', '@t', '\tfoo', '\rfoo', ' =x'])).toBe(
      "\"'=cmd|hello\",\"'+1\",\"'-2\",\"'@t\",\"' foo\",\"' foo\",\"' =x\"\r\n")
  })

  it('mantém os pseudônimos por identidade e omite texto não estruturado', () => {
    const output = createOutput(true)
    expect(output.value('LAB\\demo', 'usuario')).toBe('usuario-01')
    expect(output.value('lab\\Demo', 'usuario')).toBe('usuario-01')
    expect(output.value('S-1-5-21-123', 'usuario')).toBe('sid-01')
    expect(output.value('192.0.2.25', 'ip')).toBe('ip-01')
    expect(output.value('host real', 'host')).toBe('host-01')
    expect(output.value('LAB\\demo utiliza 192.0.2.25')).not.toContain('demo')
  })

  it.each([[6, '5 minutos', '30 minutos'], [48, '30 minutos', '1 hora'], [14 * 24, '1 hora', '1 dia'], [90 * 24, '1 dia', '1 semana']])(
    'troca a granularidade após %i horas', (hours, before, after) => {
      expect(exportGranularity(hours * 3_600_000).label).toBe(before)
      expect(exportGranularity(hours * 3_600_000 + 1).label).toBe(after)
    })
})
