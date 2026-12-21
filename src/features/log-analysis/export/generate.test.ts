import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { analyzeText, collectEvents, textReader } from '../analysis/analyze'
import { createInvestigation } from '../analysis/investigate'
import type { ExportRequest } from '../model/export'
import { emptyFilters } from '../model/investigation'
import type { LogEvent } from '../model/log'
import { readZipDirectory, readZipEntry } from '../parsers/case-zip'
import { readCase } from '../workers/read-case'
import { estimateNote, generateNote } from './generate'

const fixture = (name: string) => new URL('../../../../fixtures/analysis/' + name, import.meta.url)
const options = (level: ExportRequest['options']['level'], mask = false): ExportRequest => ({
  export: 'generate', token: 1, options: { level, mask, filters: emptyFilters, scope: 'all', hosts: [] }, displayZone: 'UTC', pins: [],
})
const metadata = { files: ['arquivo.csv'], fingerprint: 'a'.repeat(64), uninterpreted: 0, generatedAt: '2026-12-01T00:00:00.000Z' }
const signal = () => new AbortController().signal

function checkIndex(text: string) {
  const anchors = [...text.matchAll(/<a id="([\w-]+)"><\/a>/g)].map((match) => match[1])
  const links = [...text.matchAll(/^\s*- \[[^\]]+\]\(#([\w-]+)\)/gm)].map((match) => match[1])
  expect(anchors).toEqual(links)
  expect(new Set(anchors).size).toBe(anchors.length)
  expect(anchors).toContain('pontos-em-aberto')
}

function csvSession() {
  const text = readFileSync(fixture('windows-suspeito.csv'), 'utf8')
  const report = analyzeText(text, 'csv', null, () => {})
  const reader = textReader(text, 'csv')
  const { events } = collectEvents(reader.read, null, {})
  return { report, events, session: createInvestigation(events, report) }
}

describe('exportação da nota', () => {
  it.each(['executive', 'standard'] as const)('exporta o CSV de exemplo em %s com bytes estáveis e índice navegável', async (level) => {
    const { report, session } = csvSession()
    const request = options(level)
    const scope = session.exportScope(request.options)
    const estimate = await estimateNote(scope, request, signal())
    expect(estimate).toMatchObject({ events: report.eventCount, findings: report.findings.length })
    const original = await generateNote(scope, request, metadata, signal(), () => {})
    const repeat = await generateNote(scope, request, metadata, signal(), () => {})
    expect(await repeat.blob.text()).toBe(await original.blob.text())
    expect(original.blob.size).toBeLessThanOrEqual(level === 'executive' ? 100_000 : 2_000_000)
    expect(original.name).toMatch(/^traceback-nota-estacao-teste-\d{8}-\d{4}_\d{8}-\d{4}-\w+\.md$/)
    checkIndex(await original.blob.text())
  })

  it('recorta por filtros, respeita os limites e mantém uma nota mínima coerente', async () => {
    const { report, events } = csvSession()
    const sample = events[0]
    const findings = Array.from({ length: 14 }, (_, i) => ({ ...report.findings[0], title: 'Indício de teste ' + i, eventIds: [sample.id] }))
    const session = createInvestigation([sample], { ...report, findings })
    const request = options('executive')
    request.options = { ...request.options, scope: 'current', filters: { ...emptyFilters, hosts: [sample.host!] } }
    const first = await generateNote(session.exportScope(request.options), request, metadata, signal(), () => {})
    expect(await first.blob.text()).toContain('Exibindo 10 de 14 indícios.')
    request.options.hosts = ['outro-host']
    const empty = await generateNote(session.exportScope(request.options), request, metadata, signal(), () => {})
    expect(empty.stats).toMatchObject({ events: 0, findings: 0 })
    expect(await empty.blob.text()).toContain('Sem dados disponíveis.')
    checkIndex(await empty.blob.text())
  })

  it('exporta o ZIP de treino nos três níveis e valida todos os apêndices e CRCs do Completo', async () => {
    const input = new File([new Uint8Array(readFileSync(fixture('fase5-caso-inventario.zip')))], 'treino.zip')
    let events: LogEvent[] = []
    const report = await readCase(input, null, () => {}, (items) => { events = items })
    const session = createInvestigation(events, report)
    for (const level of ['executive', 'standard', 'complete'] as const) {
      const request = options(level, true)
      request.pins = [{ id: events[0].id, note: 'posto-nogueira · secreto para mascarar' }]
      const result = await generateNote(session.exportScope(request.options), request, { ...metadata, files: [input.name] }, signal(), () => {})
      expect(result.stats.events).toBe(report.eventCount)
      if (level !== 'complete') { checkIndex(await result.blob.text()); continue }
      const directory = await readZipDirectory(result.blob)
      expect(directory.entries).toHaveLength(8)
      const decoded = new Map<string, string>()
      for (const entry of directory.entries) {
        const bytes = await readZipEntry(result.blob, entry, directory.directoryOffset)
        if (entry.path.endsWith('.csv')) expect([...bytes.slice(0, 3)]).toEqual([239, 187, 191])
        decoded.set(entry.path.split('/').slice(1).join('/'), new TextDecoder().decode(bytes))
      }
      const note = decoded.get('nota.md')!
      checkIndex(note)
      expect(note).toContain('apendices/eventos.csv')
      expect(note).toContain('O mapa de pseudônimos não é incluído.')
      for (const value of [result.name, ...decoded.values()]) {
        expect(value.toLowerCase()).not.toMatch(/posto-nogueira|192\.0\.2\.55|secreto para mascarar|treino\.zip/)
      }
      expect(decoded.get('apendices/eventos.csv')).toContain('host-')
      expect(decoded.get('apendices/inventario.csv')).toContain('Processos')
      expect(decoded.get('apendices/evidencias.jsonl')?.trim().split('\n').every((line) => 'registro' in JSON.parse(line))).toBe(true)
    }
  })

  it('agrega um milhão de registros ao longo de seis meses e interrompe entre lotes', async () => {
    const { report, events } = csvSession()
    const session = createInvestigation(events, { ...report, findings: [] })
    const request = options('standard')
    request.options.scope = 'current'
    request.options.filters = { ...emptyFilters, period: [Date.UTC(2026, 0, 1), Date.UTC(2026, 6, 1)] }
    const scope = session.exportScope(request.options)
    const series = scope.records.map((row, index) => {
      const time = Date.UTC(2026, 0, 1 + 10 * index)
      return { ...row, row: { ...row.row, time }, event: { ...row.event, timestamp: new Date(time).toISOString() } }
    })
    const records = Array.from({ length: 1_000_000 }, (_, index) => series[Math.floor(index / 1_000_000 * series.length)])
    const large = { ...scope, records }
    const progress = vi.fn()
    const result = await generateNote(large, request, metadata, signal(), progress)
    expect(result.stats.events).toBe(1_000_000)
    expect(result.blob.size).toBeLessThanOrEqual(2_000_000)
    expect(await result.blob.text()).toContain('1 semana')
    expect(progress.mock.calls.length).toBeGreaterThan(20)
    const controller = new AbortController()
    await expect(generateNote(large, request, metadata, controller.signal, (_, percent) => {
      if (percent >= 2) controller.abort()
    })).rejects.toMatchObject({ name: 'AbortError' })
  }, 30_000)
})
