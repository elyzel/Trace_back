// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ExportCommand, ExportUpdate } from '../model/export'
import { emptyFilters } from '../model/investigation'
import { ExportNoteDialog } from './ExportNoteDialog'

class WorkerStub extends EventTarget {
  postMessage = vi.fn<(command: ExportCommand) => void>()
  reply(data: ExportUpdate) { this.dispatchEvent(new MessageEvent('message', { data })) }
}
afterEach(cleanup)

it('trata foco, estimativa, falha, cancelamento e descarte de respostas antigas', async () => {
  const worker = new WorkerStub()
  const button = document.createElement('button')
  document.body.append(button)
  button.focus()
  try {
    const onClose = vi.fn()
    const view = render(<ExportNoteDialog worker={worker as unknown as Worker} filters={emptyFilters} zone="UTC"
      hosts={['posto', 'servidor']} pins={[]} onClose={onClose} />)
    const dialog = screen.getByRole('dialog')
    const title = within(dialog).getByRole('heading')
    expect(document.activeElement).toBe(title)
    const first = worker.postMessage.mock.lastCall![0]
    expect(first).toMatchObject({ export: 'estimate', options: { level: 'standard', scope: 'current', mask: false } })
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Mascarar identidades' }))
    expect(worker.postMessage).toHaveBeenCalledWith({ export: 'cancel', token: first.token })
    expect(within(dialog).getByText(/mapa de pseudônimos/)).toBeTruthy()
    const second = worker.postMessage.mock.lastCall![0]
    worker.reply({ export: 'error', token: second.token, message: 'Reduza o escopo.' })
    expect((await within(dialog).findByRole('alert')).textContent).toBe('Reduza o escopo.')
    fireEvent.click(within(dialog).getByRole('radio', { name: /Executivo/ }))
    const third = worker.postMessage.mock.lastCall![0]
    worker.reply({ export: 'estimate', token: third.token, stats: { events: 20, findings: 2, bytes: 8000 } })
    expect(await within(dialog).findByText(/20 eventos · 2 achados/)).toBeTruthy()
    const exportButton = within(dialog).getByRole('button', { name: 'Exportar' })
    exportButton.focus()
    fireEvent.keyDown(exportButton, { key: 'Tab' })
    expect(document.activeElement).toBe(within(dialog).getByRole('radio', { name: /Executivo/ }))
    fireEvent.click(exportButton)
    const generation = worker.postMessage.mock.lastCall![0]
    expect(generation.export).toBe('generate')
    worker.reply({ export: 'progress', token: generation.token, stage: 'Montando achados', percent: 36 })
    expect(await within(dialog).findByText('Montando achados')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(worker.postMessage).toHaveBeenCalledWith({ export: 'cancel', token: generation.token })
    worker.reply({ export: 'error', token: generation.token, message: 'Resposta obsoleta' })
    expect(within(dialog).queryByText('Resposta obsoleta')).toBeNull()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
    view.unmount()
    expect(document.activeElement).toBe(button)
  } finally {
    button.remove()
  }
})
