import { inventoryKinds, type InventoryEntry } from '../model/case-evidence'
import { exportLevels, type ExportRequest } from '../model/export'
import { categories, laneOrder } from '../model/investigation'
import { isTimeZone } from '../model/temporal'
import { collectExport, entityKinds, entityLabels, gradeLabels, grades, type Scope } from './collect'
import { clipped, encoder, md, snippet, utc, type Cell, type Identity, type Output } from './output'

export type Summary = Awaited<ReturnType<typeof collectExport>>
export interface NoteContext {
  request: ExportRequest
  summary: Summary
  scope: Scope
  inventory: InventoryEntry[]
  output: Output
  files: string[]
  fingerprint: string | null
  uninterpreted: number
  generatedAt: string
}

export const limits = {
  executive: { target: 100_000, cap: 100_000, findings: 10, entities: 5, peaks: 5, inventory: 10 },
  standard: { target: 500_000, cap: 2_000_000, findings: Infinity, entities: 20, peaks: 20, inventory: 50 },
  complete: { target: 500_000, cap: 2_000_000, findings: Infinity, entities: 50, peaks: 50, inventory: 100 },
}
const count = new Intl.NumberFormat('pt-BR')
export const stateLabels = {
  ok: 'Presente', partial: 'Parcial', empty: 'Vazia', denied: 'Acesso negado', absent: 'Ausente', error: 'Erro',
} as const
export const entityIdentity: Record<typeof entityKinds[number], Identity> = { user: 'usuario', ip: 'ip', host: 'host', process: 'processo' }
export const appendixFiles = [
  ['eventos.csv', 'Eventos do escopo. Pode ser dividido em arquivos numerados.'],
  ['achados.csv', 'Indícios, severidade, regra e período.'],
  ['evidencias.jsonl', 'Vínculo entre o índice do achado e o ID do registro.'],
  ['entidades.csv', 'Identidades com contagem e limites observados.'],
  ['inventario.csv', 'Snapshots e indicadores dentro do escopo de inventário.'],
  ['cobertura.csv', 'Estados e intervalos das fontes.'],
] as const

class Section {
  readonly parts: string[] = []
  readonly children: { id: string; title: string }[] = []
  private bytes = 0

  constructor(readonly id: string, readonly title: string, private limit: number) {}

  add(text: string, reserve = 0) {
    const bytes = encoder.encode(text).length
    if (this.bytes + bytes + reserve > this.limit) return false
    this.parts.push(text)
    this.bytes += bytes
    return true
  }
}

export function tableRow(cells: readonly Cell[]) {
  return '| ' + cells.map(md).join(' | ') + ' |\n'
}

function tableHead(cells: readonly string[]) {
  return '\n' + tableRow(cells) + '| ' + cells.map(() => '---').join(' | ') + ' |\n'
}

export function createNote(context: NoteContext, eventParts: string[] = []) {
  const { request, summary: s, scope, output, inventory } = context
  const level = limits[request.options.level]
  const complete = request.options.level === 'complete'
  const masked = request.options.mask
  const total = Math.min(level.cap, Math.max(level.target, 70_000 + s.findings.length * 3800 + request.pins.length * 900))
  const extra = total - level.target
  const narrativeShare = Math.min(.7, Math.max(.18, request.pins.length * 900 / Math.max(1, request.pins.length * 900 + s.findings.length * 3800)))
  const sections: Section[] = []
  const reductions: string[] = []
  const make = (id: string, title: string, fraction: number) => {
    const added = id === 'narrativa-do-analista' ? extra * narrativeShare : id === 'achados' ? extra * (.97 - narrativeShare) : 0
    const section = new Section(id, title, Math.floor((level.target - 5000) * fraction * .88 + added))
    sections.push(section)
    return section
  }
  const text = (value: Cell, kind?: Identity) => clipped(output.value(value, kind), 360)
  const line = (label: string, value: Cell) => '- **' + label + '** — ' + md(value || 'Não informado') + '\n'
  const limitNotice = (n: number, totalRows: number, label: string, appendix?: string) => {
    if (n >= totalRows) return ''
    return '\nExibindo ' + count.format(n) + ' de ' + count.format(totalRows) + ' ' + label + '. '
      + (complete && appendix ? 'Lista completa em [`' + appendix + '`](' + appendix + ').' : 'Lista completa não incluída neste nível.') + '\n'
  }
  function table<T>(section: Section, head: string[], items: Iterable<T>, size: number, cell: (item: T) => Cell[],
    label: string, maximum = Infinity, appendix?: string, reserve = 460) {
    let shown = 0
    const header = tableHead(head)
    for (const item of items) {
      if (shown >= maximum || !section.add((shown ? '' : header) + tableRow(cell(item)), reserve)) break
      shown++
    }
    if (!size) section.add('\nSem dados disponíveis.\n')
    if (shown < size) {
      section.add(limitNotice(shown, size, label, appendix))
      if (shown < Math.min(size, maximum)) reductions.push(section.title + ' · ' + shown + ' de ' + size + ' ' + label)
    }
  }
  const scopeSection = make('escopo', 'Escopo', .08)
  const hosts = scope.filters.hosts.length ? scope.filters.hosts : [...s.hosts.values()]
  const first = s.period?.[0] ?? s.first
  const last = s.period?.[1] ?? s.last
  scopeSection.add(line('Nível', exportLevels[request.options.level])
    + line('Seleção', request.options.scope === 'all' ? 'Caso inteiro' : 'Recorte atual dos filtros globais')
    + line('Período UTC', utc(first) && utc(last) ? utc(first) + ' a ' + utc(last) : 'Sem intervalo UTC')
    + line('Fusos de origem', [...s.zones].filter(isTimeZone).slice(0, 40).join(', ') || 'Offset do registro ou não informado')
    + line('Fuso de exibição', request.displayZone === 'source' ? 'Fuso de origem' : isTimeZone(request.displayZone) ? request.displayZone : 'UTC')
    + line('Identificador SHA-256 do conjunto', /^[a-f0-9]{64}$/.test(context.fingerprint ?? '') ? context.fingerprint : null)
    + line('Identidades mascaradas', masked ? 'Sim. O mapa de pseudônimos não é incluído.' : 'Não')
    + line('Filtro de usuário', text(scope.filters.user, 'usuario') || 'Todos')
    + line('Filtro de IP', text(scope.filters.ip, 'ip') || 'Todos')
    + line('Filtro de tática', text(scope.filters.tactic) || 'Todas')
    + line('Filtro de entidade', text(scope.filters.entity?.label, scope.filters.entity && (scope.filters.entity.kind === 'group'
      ? 'usuario' : entityIdentity[scope.filters.entity.kind])) || 'Todos'))
  for (const [label, values, kind] of [['Arquivo', context.files, 'arquivo'], ['Host', hosts, 'host']] as const) {
    let shown = 0
    for (const value of values) {
      if (!scopeSection.add(line(label, text(value, kind)), 420)) break
      shown++
    }
    if (shown < values.length) {
      scopeSection.add(limitNotice(shown, values.length, label.toLowerCase() + 's'))
      reductions.push('Escopo · ' + shown + ' de ' + values.length + ' ' + label.toLowerCase() + 's')
    }
  }

  const summary = make('resumo', 'Resumo', .055)
  const findingCounts = grades.map((grade) => s.findings.filter((finding) => finding.severity === grade).length)
  summary.add(line('Eventos', count.format(s.events)) + line('Achados', count.format(s.findings.length))
    + grades.map((grade, i) => line(gradeLabels[grade], count.format(findingCounts[i]))).join('')
    + line('Hosts distintos nos eventos', count.format(s.entities.host.length))
    + line('Usuários e identidades distintas nos eventos', count.format(s.entities.user.length))
    + '\n### Observações prioritárias\n\n')
  if (!s.findings.length) summary.add('Nenhum indício no escopo. Consulte a cobertura das regras.\n')
  for (const [i, finding] of s.findings.slice(0, 5).entries()) {
    summary.add(line(gradeLabels[finding.severity], (masked ? 'Indício ' + (i + 1) : text(finding.title)) + ' · ' + (utc(finding.start) || 'Horário não informado')))
  }

  const coverage = make('cobertura-e-limites', 'Cobertura e limites', .13)
  coverage.add('Ausência de dados não indica ausência de atividade.\n\n'
    + line('Eventos sem UTC no escopo', count.format(s.undated))
    + line('Registros não interpretados no conjunto importado', count.format(context.uninterpreted))
    + Object.entries(stateLabels).map(([key, label]) => line(label, count.format(scope.sources.filter((source) => source.status === key).length))).join('')
    + '\n### Fontes e intervalos observados\n')
  table(coverage, ['Fonte', 'Host', 'Estado', 'Primeiro UTC', 'Último UTC'], scope.sources, scope.sources.length,
    (source) => [text(source.source, 'fonte'), text(source.host, 'host'), stateLabels[source.status], utc(source.firstEvent), utc(source.lastEvent)],
    'fontes', Infinity, 'apendices/cobertura.csv', Math.floor(total * .047))
  const unevaluated = scope.coverage.filter((rule) => rule.limitation)
  coverage.add('\n### Regras não avaliadas no caso\n')
  table(coverage, ['Regra', 'Motivo'], unevaluated, unevaluated.length, (rule) => [text(rule.title), text(rule.limitation)], 'regras')

  const timeline = make('linha-do-tempo-condensada', 'Linha do tempo condensada', .15)
  timeline.add(line('Granularidade em UTC', s.granularity.label)
    + 'Os intervalos da tabela contêm pelo menos um evento com horário UTC.\n')
  const buckets = [...s.buckets].sort(([a], [b]) => a - b)
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
  table(timeline, ['Início UTC', ...laneOrder.map((key) => categories[key])], buckets, buckets.length,
    ([stamp, values]) => [utc(stamp), ...values], 'intervalos', Infinity, undefined, Math.floor(total * .07))
  timeline.add('\n### Picos\n')
  table(timeline, ['Início UTC', 'Eventos'], [...buckets].sort((a, b) => sum(b[1]) - sum(a[1]) || a[0] - b[0]),
    buckets.length, ([stamp, values]) => [utc(stamp), sum(values)], 'picos', level.peaks, undefined, Math.floor(total * .027))
  timeline.add('\n### Marcadores\n')
  table(timeline, ['Horário UTC', 'Registro', 'Marcador'], s.markers, s.markerCount, (marker) => [
    utc(marker.time), recordId(marker.id), masked ? (marker.flag === 'clear' ? 'Limpeza de log' : 'Reinício ou erro de sistema') : text(marker.label),
  ], 'marcadores', 100, undefined, Math.floor(total * .012))
  const gaps = s.findings.filter(({ ruleId }) => ruleId === 'time-gap')
  timeline.add('\n### Lacunas observadas\n')
  table(timeline, ['Início UTC', 'Fim UTC'], gaps, gaps.length, (finding) => [utc(finding.start), utc(finding.end)], 'lacunas')

  const findings = make('achados', 'Achados', .32)
  if (!s.findings.length) findings.add('Nenhum indício no escopo.\n')
  let findingIndex = 0
  for (const [i, grade] of grades.entries()) {
    const size = findingCounts[i]
    if (!size) continue
    const id = 'achados-' + grade
    const title = gradeLabels[grade]
    findings.children.push({ id, title })
    findings.parts.push('\n<a id="' + id + '"></a>\n### ' + title + '\n\n')
    let shown = 0
    for (const finding of s.findings.slice(findingIndex, findingIndex + Math.min(size, level.findings))) {
      const detail = '\n#### ' + (masked ? 'Indício ' + (findingIndex + shown + 1) : md(text(finding.title))) + '\n\n'
        + line('Regra', text(finding.ruleId)) + line('Período UTC', [utc(finding.start), utc(finding.end)].filter(Boolean).join(' a '))
        + line('Justificativa', text(finding.explanation))
        + (finding.falsePositives ? line('Falsos positivos comuns', text(finding.falsePositives)) : '')
        + (finding.mitre?.length ? line('Técnicas MITRE', finding.mitre.map(({ technique }) => /^T\d{4}(?:\.\d{3})?$/.test(technique) ? technique : '').filter(Boolean).join(', ')) : '')
      if (!findings.add(detail, 2200)) break
      shown++
      let displayed = 0
      let excerpt = ''
      for (const id of finding.eventIds) {
        if (displayed === 10) break
        const item = scope.event(id)
        if (!item) continue
        const cells = evidenceCells(item.event, output)
        const row = (displayed ? '' : tableHead(['Registro', 'UTC', 'Host', 'Fonte', 'ID do evento', 'Arquivo', 'Posição']))
          + tableRow(cells)
        if (!findings.add(row, 1900)) break
        displayed++
        if (!masked && displayed === 1 && item.event.raw) excerpt = snippet(item.event.raw)
      }
      if (excerpt) findings.add('\n' + excerpt + '\n', 2100)
      // The ZIP links only to evidence that belongs to this scope.
      if (displayed < finding.eventIds.length) {
        findings.add('\nExibindo ' + count.format(displayed) + ' de ' + count.format(finding.eventIds.length) + ' evidências referenciadas. '
          + (complete ? 'Evidências do escopo em [`apendices/evidencias.jsonl`](apendices/evidencias.jsonl).'
            : 'Lista completa não incluída neste nível.') + '\n', 1500)
      }
    }
    findingIndex += size
    findings.add(limitNotice(shown, size, 'indícios', 'apendices/achados.csv'), 300 * (3 - i))
    if (shown < Math.min(size, level.findings)) reductions.push('Achados ' + title + ' · ' + shown + ' de ' + size)
  }

  const entities = make('entidades-principais', 'Entidades principais', .095)
  for (const [i, kind] of entityKinds.entries()) {
    entities.add('\n### ' + entityLabels[kind] + '\n')
    const items = s.entities[kind]
    table(entities, ['Identidade', 'Primeiro UTC', 'Último UTC', 'Eventos'], items, items.length,
      (item) => [text(item.label, entityIdentity[kind]), utc(item.first), utc(item.last), item.count],
      entityLabels[kind], level.entities, 'apendices/entidades.csv', 520 * (4 - i))
  }
  const indicated = inventory.filter((item) => item.signals.length)
  const snapshots = make('inventario-com-indicadores', 'Inventário com indicadores', .085)
  table(snapshots, ['Tipo', 'Item', 'Host', 'Coleta UTC', 'Indicadores'], indicated, indicated.length, (row) => [
    inventoryKinds[row.kind], text(row.name), text(row.item.host, 'host'), utc(row.item.collectedAt),
    clipped(row.signals.map(({ title }) => text(title)).join(' · '), 420),
  ], 'itens com indicadores', level.inventory, 'apendices/inventario.csv')

  const narrative = make('narrativa-do-analista', 'Narrativa do analista', .09)
  const pins = request.pins.filter(({ id }) => scope.event(id))
  table(narrative, ['Registro', 'UTC', 'Anotação'], pins, pins.length, ({ id, note }) => [
    recordId(id), utc(scope.event(id)?.event.timestamp), clipped(output.value(note), 800),
  ], 'registros fixados')
  if (pins.length !== request.pins.length) narrative.add('\nRegistros fixados fora do escopo: ' + (request.pins.length - pins.length) + '.\n')

  const open = make('pontos-em-aberto', 'Pontos em aberto', .055)
  const limitedSources = scope.sources.filter(({ status }) => status !== 'ok' && status !== 'empty')
  if (!limitedSources.length && !unevaluated.length && !s.undated) open.add('Nenhuma pendência identificada pelos diagnósticos disponíveis.\n')
  if (s.undated) open.add(line('Horários a confirmar', count.format(s.undated) + ' eventos sem horário UTC.'))
  if (unevaluated.length) open.add(line('Revisar os insumos das regras não avaliadas', count.format(unevaluated.length)))
  let pendingShown = 0
  for (const source of limitedSources) {
    if (!open.add(line('Revisar coleta', text(source.source, 'fonte') + ' · ' + text(source.host, 'host') + ' · ' + stateLabels[source.status]), 500)) break
    pendingShown++
  }
  open.add(line('Fontes com limitação', count.format(limitedSources.length)))
  if (pendingShown < limitedSources.length) {
    open.add(limitNotice(pendingShown, limitedSources.length, 'fontes com limitação', 'apendices/cobertura.csv'))
    reductions.push('Pontos em aberto · ' + pendingShown + ' de ' + limitedSources.length + ' fontes com limitação')
  }

  if (complete) {
    const appendices = make('apendices', 'Apêndices', .025)
    const links = eventParts.map((path) => '- [`' + path + '`](' + path + ')\n')
    appendices.add(links.join(''))
    for (const [file, description] of appendixFiles.slice(1)) appendices.add('- [`' + file + '`](apendices/' + file + ') · ' + description + '\n')
    appendices.add('- [LEIAME.md](LEIAME.md) · Colunas e cruzamento por ID.\n')
  }
  const budget = reductions.length ? '\n### Reduções por tamanho\n\n' + reductions.map((entry) => '- ' + md(entry) + '\n').join('')
    : '\nNenhuma redução adicional por tamanho.\n'
  coverage.parts.push(budget)
  if (masked) coverage.parts.push('\nNo modo mascarado, textos livres e trechos brutos são omitidos. Arquivos e fontes recebem pseudônimos.\n')

  const index = sections.flatMap(({ id, title, children }) => [
    '- [' + title + '](#' + id + ')\n',
    ...children.map((child) => '  - [' + child.title + '](#' + child.id + ')\n'),
    ...(id === 'apendices' ? [...eventParts, ...appendixFiles.slice(1).map(([file]) => 'apendices/' + file)]
      .map((path) => '  - [`' + path + '`](' + path + ')\n') : []),
  ])
  const parts = ['# Nota de análise · Traceback\n\nGerado em ' + context.generatedAt + ' (UTC)\n\n## Índice\n\n', ...index]
  for (const { id, title, parts: body } of sections) parts.push('\n<a id="' + id + '"></a>\n## ' + title + '\n\n', ...body)
  const blob = new Blob(parts, { type: 'text/markdown;charset=utf-8' })
  if (blob.size > level.cap) throw new Error('A nota excede o limite deste nível. Reduza o escopo da exportação.')
  return blob
}

export function recordId(value: string | null | undefined) {
  return /^\d{1,24}$/.test(value ?? '') ? value! : ''
}

export function evidenceCells(event: NonNullable<ReturnType<Scope['event']>>['event'], output: Output) {
  return [recordId(event.id), utc(event.timestamp), clipped(output.value(event.host, 'host'), 240),
    clipped(output.value(event.source, 'fonte'), 240), recordId(event.eventId) || clipped(output.value(event.eventId), 60),
    clipped(output.value(event.rawRef?.path, 'arquivo'), 420), event.rawRef?.row ?? '']
}
