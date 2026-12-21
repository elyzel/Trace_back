import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { exportLevels, type ExportCommand, type ExportLevel, type ExportRequest, type ExportStats, type ExportUpdate } from '../model/export'
import type { CaseFilters } from '../model/investigation'
import { numbers } from './report-format'

let nextToken = 0
const descriptions = {
  executive: 'Markdown com os principais resultados, até 100 KB',
  standard: 'Markdown detalhado, alvo de 500 KB e teto de 2 MB',
  complete: 'ZIP com a nota e os apêndices do escopo',
}
const sizeLabel = (bytes: number) => bytes >= 1_000_000
  ? numbers.format(Math.round(bytes / 100_000) / 10) + ' MB' : numbers.format(Math.ceil(bytes / 1000)) + ' KB'

export function ExportNoteDialog({ worker, filters, hosts, zone, pins, onClose }: {
  worker: Worker
  filters: CaseFilters
  hosts: string[]
  zone: string
  pins: ExportRequest['pins']
  onClose: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const progressHeading = useRef<HTMLParagraphElement>(null)
  const token = useRef<number | undefined>(undefined)
  const [level, setLevel] = useState<ExportLevel>('standard')
  const [scope, setScope] = useState<'current' | 'all'>('current')
  const [mask, setMask] = useState(false)
  const [chooseHosts, setChooseHosts] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [estimate, setEstimate] = useState<ExportStats | null>(null)
  const [progress, setProgress] = useState({ stage: 'Agregando linha do tempo', percent: 0 })
  const [state, setState] = useState<'estimate' | 'ready' | 'generating' | 'cancelled' | 'done' | 'error'>('estimate')
  const [error, setError] = useState<string | null>(null)
  const selectionsValid = !chooseHosts || selected.length > 0

  function send(command: ExportCommand) { worker.postMessage(command) }
  function stop() {
    if (token.current !== undefined) worker.postMessage({ export: 'cancel', token: token.current } satisfies ExportCommand)
    token.current = undefined
  }

  useEffect(() => {
    const element = dialog.current!
    const previous = document.activeElement
    if (element.showModal) element.showModal()
    else element.setAttribute('open', '')
    title.current?.focus()
    return () => {
      element.close?.()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])

  useEffect(() => {
    const receive = ({ data }: MessageEvent<ExportUpdate>) => {
      if (!('export' in data) || data.token !== token.current) return
      if (data.export === 'progress') {
        setProgress({ stage: data.stage, percent: data.percent })
        return
      }
      token.current = undefined
      if (data.export === 'estimate') { setEstimate(data.stats); setState('ready') }
      if (data.export === 'error') { setError(data.message); setState('error') }
      if (data.export === 'result') {
        try {
          download(data.blob, data.name)
          setState('done')
        } catch {
          setError('Não foi possível iniciar o download da nota.')
          setState('error')
        }
      }
    }
    const failed = () => {
      if (token.current === undefined) return
      token.current = undefined
      setError('O worker interrompeu a exportação.')
      setState('error')
    }
    worker.addEventListener('message', receive)
    worker.addEventListener('error', failed)
    return () => {
      worker.removeEventListener('message', receive)
      worker.removeEventListener('error', failed)
      if (token.current !== undefined) worker.postMessage({ export: 'cancel', token: token.current } satisfies ExportCommand)
      token.current = undefined
    }
  }, [worker])

  useEffect(() => {
    setEstimate(null)
    setError(null)
    setState('estimate')
    if (!selectionsValid) return
    const id = ++nextToken
    token.current = id
    worker.postMessage({ export: 'estimate', token: id, displayZone: zone, pins,
      options: { level, scope, filters, mask, hosts: chooseHosts ? selected : [] } } satisfies ExportCommand)
    return () => {
      if (token.current !== id) return
      worker.postMessage({ export: 'cancel', token: id } satisfies ExportCommand)
      token.current = undefined
    }
  }, [chooseHosts, filters, level, mask, pins, scope, selected, selectionsValid, worker, zone])

  useEffect(() => {
    if (state === 'generating') progressHeading.current?.focus()
  }, [state])

  function close() { stop(); onClose() }
  function trap(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') { event.preventDefault(); close(); return }
    if (event.key !== 'Tab') return
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button, input, select')]
      .filter((element) => !element.matches(':disabled'))
    const first = controls[0]
    const last = controls.at(-1)
    const focus = document.activeElement
    if (event.shiftKey && (focus === first || !controls.includes(focus as HTMLElement))) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && focus === last) { event.preventDefault(); first?.focus() }
  }
  const busy = state === 'generating'

  return <dialog ref={dialog} className="temporal-dialog import-card rounded-2xl p-4 text-slate-200 sm:p-6"
    aria-labelledby={titleId} aria-modal="true" onKeyDown={trap} onCancel={(event) => { event.preventDefault(); close() }}>
    <h2 id={titleId} ref={title} tabIndex={-1} className="text-lg font-semibold text-white">Exportar nota de análise</h2>
    <form className="mt-4 space-y-4" onSubmit={(event) => {
      event.preventDefault()
      if (!estimate || !selectionsValid || busy) return
      const id = ++nextToken
      token.current = id
      setError(null)
      setProgress({ stage: 'Agregando linha do tempo', percent: 0 })
      setState('generating')
      send({ export: 'generate', token: id, displayZone: zone, pins,
        options: { level, scope, filters, mask, hosts: chooseHosts ? selected : [] } })
    }}>
      <fieldset disabled={busy} className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold text-white">Nível de detalhe</legend>
          {(Object.keys(exportLevels) as ExportLevel[]).map((item) => <label key={item} className="flex gap-2 rounded-lg border border-slate-700 p-2.5 text-sm">
            <input type="radio" name={titleId + '-level'} className="accent-teal-300" checked={level === item} onChange={() => setLevel(item)} />
            <span>{exportLevels[item]} <span className="block text-xs text-slate-300">{descriptions[item]}</span></span>
          </label>)}
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-white">Escopo</legend>
          <label className="flex gap-2 text-sm"><input type="radio" name={titleId + '-scope'} className="accent-teal-300" checked={scope === 'current'}
            onChange={() => setScope('current')} />Recorte atual dos filtros globais</label>
          <label className="mt-2 flex gap-2 text-sm"><input type="radio" name={titleId + '-scope'} className="accent-teal-300" checked={scope === 'all'}
            onChange={() => setScope('all')} />Caso inteiro</label>
        </fieldset>
        {hosts.length > 1 && <fieldset>
          <legend className="mb-2 text-sm font-semibold text-white">Hosts</legend>
          <label className="flex gap-2 text-sm"><input type="checkbox" className="accent-teal-300" checked={chooseHosts}
            onChange={(event) => setChooseHosts(event.target.checked)} />Selecionar hosts específicos</label>
          {chooseHosts && <div className="mt-2 max-h-36 space-y-2 overflow-auto rounded-lg border border-slate-700 p-2">
            {hosts.map((host) => <label key={host} className="flex gap-2 text-sm wrap-anywhere">
              <input type="checkbox" className="accent-teal-300" checked={selected.includes(host)} onChange={(event) =>
                setSelected(event.target.checked ? [...selected, host] : selected.filter((item) => item !== host))} />{host}
            </label>)}
          </div>}
        </fieldset>}
        <label className="flex gap-2 text-sm">
          <input type="checkbox" role="switch" className="accent-teal-300" checked={mask} onChange={(event) => setMask(event.target.checked)} />
          Mascarar identidades
        </label>
        {mask && <p className="text-xs text-amber-100">O mapa de pseudônimos não é incluído. Textos livres e trechos brutos são omitidos para preservar as identidades.</p>}
      </fieldset>
      {!selectionsValid && <p className="text-sm text-slate-300">Selecione pelo menos um host.</p>}
      {!busy && selectionsValid && <p role="status" className="text-sm">
        {estimate ? `${numbers.format(estimate.events)} eventos · ${numbers.format(estimate.findings)} achados · cerca de ${sizeLabel(estimate.bytes)}`
          : state === 'estimate' ? 'Calculando estimativa…' : ''}
      </p>}
      {busy && <div className="space-y-2">
        <p tabIndex={-1} ref={progressHeading} role="status" className="text-sm">{progress.stage}</p>
        <progress className="import-progress block w-full" aria-label="Progresso da exportação" max={100} value={progress.percent} />
      </div>}
      {state === 'done' && <p role="status" className="text-sm text-teal-100">Download da nota iniciado.</p>}
      {state === 'cancelled' && <p role="status" className="text-sm">Exportação cancelada.</p>}
      {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {busy ? <button type="button" className="secondary-button" onClick={() => {
          stop(); setState('cancelled'); title.current?.focus()
        }}>Cancelar</button> : <>
          <button type="button" className="secondary-button" onClick={close}>Fechar</button>
          <button type="submit" className="import-button disabled:opacity-50" disabled={!estimate || !selectionsValid}>Exportar</button>
        </>}
      </div>
    </form>
  </dialog>
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  try {
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
