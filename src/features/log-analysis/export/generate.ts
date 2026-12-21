import { inventoryKinds } from '../model/case-evidence'
import { categories } from '../model/investigation'
import type { ExportRequest } from '../model/export'
import { checkpoint, collectExport, entityKinds, entityLabels, gradeLabels, type Progress, type Scope } from './collect'
import { appendixFiles, createNote, entityIdentity, evidenceCells, limits, recordId, stateLabels, type NoteContext } from './note'
import { clipped, createOutput, csvRow, encoder, utc } from './output'
import { StoredZip, zipLimit } from './zip'

const eventPartBytes = 100_000_000
const eventPartRows = 500_000
const evidenceHeaders = ['registro', 'utc', 'host', 'fonte', 'id_evento', 'arquivo', 'posicao']

export interface ExportMetadata { files: string[]; fingerprint: string | null; uninterpreted: number; generatedAt: string }

export async function estimateNote(scope: Scope, request: ExportRequest, signal: AbortSignal) {
  const result = await collectExport(scope, signal, () => {}, true)
  const level = limits[request.options.level]
  const markdown = Math.min(level.cap, Math.max(8000,
    8000 + Math.min(result.findings.length, level.findings * 4) * 1500 + request.pins.length * 400))
  return {
    events: result.events, findings: result.findings.length,
    bytes: request.options.level === 'complete' ? markdown + result.approximateEventBytes + result.findings.length * 1200 : markdown,
  }
}

export async function generateNote(scope: Scope, request: ExportRequest, metadata: ExportMetadata, signal: AbortSignal, progress: Progress) {
  const summary = await collectExport(scope, signal, progress)
  progress('Montando achados', 44)
  await checkpoint(signal)
  const context: NoteContext = { ...metadata, scope, request, summary, inventory: scope.inventory(), output: createOutput(request.options.mask) }
  await checkpoint(signal)
  const host = scope.filters.hosts.length === 1 ? scope.filters.hosts[0]
    : summary.hosts.size === 1 ? summary.hosts.values().next().value : undefined
  const start = scope.filters.period?.[0] ?? summary.first
  const end = scope.filters.period?.[1] ?? summary.last
  const maskedName = context.output.value(host, 'host')
  const safeName = maskedName.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'caso'
  const levelName = { executive: 'executivo', standard: 'padrao', complete: 'completo' }[request.options.level]
  const prefix = 'traceback-nota-' + safeName + '-' + dateLabel(start) + '_' + dateLabel(end) + '-' + levelName
  let blob: Blob
  let name: string
  if (request.options.level === 'complete') {
    assertEstimatedSize(summary.approximateEventBytes + summary.findings.length * 1200)
    progress('Gerando apêndices', 50)
    const zip = new StoredZip()
    const app = await appendEvents(context, prefix, zip, signal, progress)
    let progressMark = 83
    for (const [path, lines] of appendices(context)) {
      progress('Gerando apêndices', progressMark++)
      await zip.add(prefix + '/apendices/' + path, buffered(lines, signal), signal)
    }
    progress('Compactando', 94)
    await checkpoint(signal)
    await zip.add(prefix + '/nota.md', [createNote(context, app)], signal)
    await zip.add(prefix + '/LEIAME.md', [readme(app)], signal)
    blob = zip.finish()
    name = prefix + '.zip'
  } else {
    blob = createNote(context)
    name = prefix + '.md'
  }
  signal.throwIfAborted()
  return { blob, name, stats: { events: summary.events, findings: summary.findings.length, bytes: blob.size } }
}

function dateLabel(value: string | number | null) {
  const date = utc(value)
  return date && date.length > 16 ? date.slice(0, 10).replaceAll('-', '') + '-' + date.slice(11, 16).replace(':', '') : 'sem-data'
}

async function appendEvents(context: NoteContext, prefix: string, zip: StoredZip, signal: AbortSignal, progress: Progress) {
  const { scope, summary, output } = context
  const header = '\ufeff' + csvRow([...evidenceHeaders, 'categoria', 'resultado', 'usuario', 'ip', 'sid_ator', 'sid_alvo', 'mensagem'])
  const files: string[] = []
  let index = 0
  let emitted = 0
  let pending = ''
  let numbered = summary.events > eventPartRows

  function* part() {
    yield header
    let bytes = encoder.encode(header).length
    let rows = 0
    while (index < scope.records.length || pending) {
      if (!pending) {
        const item = scope.records[index++]
        if (index % 4096 === 0) progress('Gerando apêndices', 50 + Math.floor(32 * index / Math.max(1, scope.records.length)))
        if (!scope.visible(item)) { yield ''; continue }
        const { event } = item
        pending = csvRow([...evidenceCells(event, output), categories[item.row.lane], outcome(event.outcome),
          clipped(output.value(event.user || event.recordedUserId, 'usuario'), 240),
          clipped(output.value(event.ip || event.srcIp || event.dstIp, 'ip'), 120),
          clipped(output.value(event.actor?.sid, 'sid'), 240), clipped(output.value(event.target?.sid, 'sid'), 240),
          clipped(output.value(event.message), 500)])
      }
      const size = encoder.encode(pending).length
      if (bytes + size > eventPartBytes || rows >= eventPartRows) { numbered = true; return }
      bytes += size
      rows++
      emitted++
      yield pending
      pending = ''
    }
  }

  // Use a temporary ZIP entry only after the name of the first part is known.
  do {
    const chunks: BlobPart[] = []
    for await (const chunk of buffered(part(), signal)) chunks.push(chunk)
    const file = numbered ? 'eventos-' + String(files.length + 1).padStart(3, '0') + '.csv' : 'eventos.csv'
    const path = 'apendices/' + file
    files.push(path)
    await zip.add(prefix + '/' + path, chunks, signal)
  } while (emitted < summary.events)
  return files
}

async function* buffered(lines: Iterable<string>, signal: AbortSignal) {
  let chunk = ''
  let count = 0
  for (const line of lines) {
    if (count++ % 4096 === 0) await checkpoint(signal)
    chunk += line
    if (chunk.length >= 64 * 1024) {
      yield encoder.encode(chunk)
      chunk = ''
    }
  }
  if (chunk) yield encoder.encode(chunk)
}

function* appendices(context: NoteContext): Generator<[string, Iterable<string>]> {
  const { scope, summary, inventory, output } = context
  const safe = (value: string | null | undefined) => clipped(output.value(value), 1000)
  function* findings() {
    yield '\ufeff' + csvRow(['achado', 'regra', 'severidade', 'titulo', 'justificativa', 'inicio_utc', 'fim_utc', 'mitre'])
    for (const [index, f] of summary.findings.entries()) {
      yield csvRow([index + 1, safe(f.ruleId), gradeLabels[f.severity], safe(f.title), safe(f.explanation), utc(f.start), utc(f.end),
        f.mitre?.map(({ technique }) => /^T\d{4}(?:\.\d{3})?$/.test(technique) ? technique : '').filter(Boolean).join(' ')])
    }
  }
  function* evidence() {
    for (const [index, f] of summary.findings.entries()) {
      for (const id of f.eventIds) {
        const item = scope.event(id)
        if (!item) { yield ''; continue }
        const cells = evidenceCells(item.event, output)
        yield JSON.stringify({ achado: index + 1, ...Object.fromEntries(evidenceHeaders.map((key, i) => [key, cells[i]])),
          resumo: safe(item.event.message) }) + '\n'
      }
    }
  }
  function* entities() {
    yield '\ufeff' + csvRow(['tipo', 'identidade', 'primeiro_utc', 'ultimo_utc', 'eventos'])
    for (const kind of entityKinds) {
      for (const item of summary.entities[kind]) {
        yield csvRow([entityLabels[kind], clipped(output.value(item.label, entityIdentity[kind]), 500), utc(item.first), utc(item.last), item.count])
      }
    }
  }
  function* snapshots() {
    yield '\ufeff' + csvRow(['tipo', 'item', 'host', 'coleta_utc', 'indicadores', 'registros', 'arquivo', 'posicao'])
    for (const row of inventory) {
      yield csvRow([inventoryKinds[row.kind], safe(row.name), output.value(row.item.host, 'host'), utc(row.item.collectedAt),
        row.signals.map(({ title }) => safe(title)).join(' · '), row.signals.map(({ eventId }) => recordId(eventId)).filter(Boolean).join(' '),
        clipped(output.value(row.item.rawRef?.path, 'arquivo'), 420), row.item.rawRef?.row])
    }
  }
  function* sources() {
    yield '\ufeff' + csvRow(['estado', 'fonte', 'host', 'arquivo', 'primeiro_utc', 'ultimo_utc', 'registros_na_fonte', 'diagnostico'])
    for (const source of scope.sources) {
      yield csvRow([stateLabels[source.status], output.value(source.source, 'fonte'), output.value(source.host, 'host'),
        clipped(output.value(source.path, 'arquivo'), 420), utc(source.firstEvent), utc(source.lastEvent), source.recordCount, safe(source.message)])
    }
  }
  yield ['achados.csv', findings()]
  yield ['evidencias.jsonl', evidence()]
  yield ['entidades.csv', entities()]
  yield ['inventario.csv', snapshots()]
  yield ['cobertura.csv', sources()]
}

function readme(eventPaths: string[]) {
  return '# Apêndices da nota\n\nTodos os horários das tabelas são UTC. CSV em UTF-8 com BOM.\n\n'
    + eventPaths.map((path) => '- `' + path + '` · Eventos, identificadores, fonte, horário, arquivo e posição.\n').join('')
    + appendixFiles.slice(1).map(([name, description]) => '- `apendices/' + name + '` · ' + description + '\n').join('')
    + '\nCruze a coluna `registro` dos eventos com o campo `registro` em evidencias.jsonl. '
    + 'O campo `achado` em evidencias.jsonl corresponde à coluna `achado` de achados.csv. '
    + 'Posição indica a linha ou ordem lógica no arquivo de origem. Os limites de cobertura descrevem a fonte coletada.\n'
}

function outcome(value: string | undefined) {
  if (value === 'success') return 'Sucesso'
  if (value === 'failure') return 'Falha'
  return 'Sem resultado informado'
}

export function assertEstimatedSize(bytes: number) {
  if (bytes > zipLimit) throw new Error('O tamanho estimado supera 3,5 GiB. Reduza o escopo da exportação.')
}
