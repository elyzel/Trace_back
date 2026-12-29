import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import { bytesPerMiB, importLimits } from '../rules/config'

interface LogHarvestImportDialogProps {
  onClose: () => void
  onConfirm: () => void
}

export function LogHarvestImportDialog({ onClose, onConfirm }: LogHarvestImportDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const element = dialog.current!
    if (element.showModal) element.showModal()
    else element.setAttribute('open', '')
    heading.current?.focus()
    return () => {
      if (element.open) element.close?.()
    }
  }, [])

  function close() {
    const element = dialog.current!
    if (element.close) element.close()
    else element.removeAttribute('open')
    onClose()
  }

  function trap(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    if (event.key !== 'Tab') return
    const controls = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button')
    const first = controls[0]
    const last = controls[controls.length - 1]
    const focus = document.activeElement
    if (event.shiftKey && (focus === first || focus === heading.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && focus === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <dialog ref={dialog} className="temporal-dialog logharvest-dialog import-card rounded-2xl p-4 text-slate-200 sm:p-6"
      aria-labelledby={titleId} aria-describedby={descriptionId} aria-modal="true" onKeyDown={trap}
      onCancel={(event) => { event.preventDefault(); close() }}>
      <h2 id={titleId} ref={heading} tabIndex={-1} className="text-xl font-semibold text-white">Importar do LogHarvest</h2>
      <p id={descriptionId} className="mt-2 text-sm text-slate-300">
        O LogHarvest exporta eventos locais do Windows e reúne evidências forenses no Windows e no Ubuntu.
      </p>
      <dl className="mt-4 space-y-3 text-sm">
        <div>
          <dt className="font-semibold text-white">Como obter</dt>
          <dd><a className="import-link" href="https://github.com/elyzel/LogHarvest" target="_blank" rel="noopener noreferrer">Repositório no GitHub</a></dd>
        </div>
        <div>
          <dt className="font-semibold text-white">Windows</dt>
          <dd>Abra <code>Iniciar.bat</code> e escolha Extração Rápida, Extração Específica ou Análise Forense. A Extração Rápida exporta metadados da última hora em CSV.</dd>
        </div>
        <div>
          <dt className="font-semibold text-white">Ubuntu</dt>
          <dd>Com PowerShell 7, execute <code className="wrap-anywhere text-teal-200">pwsh -NoProfile -File ./LogHarvest.ps1</code>.</dd>
        </div>
        <div>
          <dt className="font-semibold text-white">O que importar</dt>
          <dd>
            <ul className="list-disc space-y-1 ps-5">
              <li>Exportações de eventos em TXT por blocos, CSV ou JSON, até {importLimits.fileBytes / bytesPerMiB} MiB por arquivo.</li>
              <li>Pacotes forenses ZIP, até {importLimits.archiveBytes / bytesPerMiB} MiB e {importLimits.archiveEntries} entradas por pacote. Para análise, até {importLimits.fileBytes / bytesPerMiB} MiB por entrada.</li>
            </ul>
            <p className="mt-2">Você pode combinar ZIPs e arquivos avulsos. Selecione até {importLimits.archiveEntries} arquivos, com limite total de {importLimits.expandedBytes / bytesPerMiB} MiB para a seleção e para os dados descompactados lidos na análise.</p>
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-white">Privacidade</dt>
          <dd>Os arquivos são analisados no seu navegador.</dd>
        </div>
      </dl>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className="secondary-button" onClick={close}>Cancelar</button>
        <button type="button" className="import-button" onClick={() => { close(); onConfirm() }}>Confirmar</button>
      </div>
    </dialog>
  )
}
