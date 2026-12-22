// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { CollectionStatus } from '../model/collection'
import { RulesOverview } from './AnalysisResults'
import { CollectionOverview } from './CollectionOverview'

vi.mock('./DashboardOverview', () => ({ DashboardOverview: () => null }))

afterEach(cleanup)

it('resume os estados, prioriza problemas e mantém a contagem ligada à fonte', () => {
  const firstEvent = '2026-11-26T12:00:00Z'
  const lastEvent = '2026-11-26T12:10:00Z'
  const source = (name: string, status: CollectionStatus['status'], hasInterval = false): CollectionStatus => ({
    source: name, status, recordCount: hasInterval ? 10 : 0, firstEvent: hasInterval ? firstEvent : null, lastEvent: hasInterval ? lastEvent : null,
  })
  render(<CollectionOverview collection={{ sources: [
    { ...source('Completa', 'ok', true), lastEvent: '2026-11-26T12:20:00Z' },
    source('Janela curta', 'ok', true), source('Canal negado', 'denied'),
    source('Canal vazio', 'empty'), source('Canal parcial', 'partial', true),
  ], snapshots: [], collectedAt: null }} counts={[7, 5, 0, 0, 2]}
  period={[Date.parse(firstEvent), Date.parse('2026-11-26T12:20:00Z')]}/>)

  const summary = within(screen.getByRole('region', { name: 'Cobertura do caso' }))
  expect(summary.getByText('Coletada').nextElementSibling?.textContent).toBe('2')
  expect(summary.getByText('Acesso negado').nextElementSibling?.textContent).toBe('1')
  expect(summary.getByText('Sem coleta').nextElementSibling?.textContent).toBe('0')

  const table = within(screen.getByRole('table'))
  expect(table.getAllByRole('rowheader').map((header) => header.textContent))
    .toEqual(['Canal negado', 'Canal parcial', 'Janela curta', 'Completa', 'Canal vazio'])
  const partial = within(table.getByRole('rowheader', { name: 'Canal parcial' }).closest('tr')!)
  expect(partial.getByText('2 eventos no recorte')).toBeTruthy()
  expect(partial.getByText('Janela parcialmente fora do intervalo observado')).toBeTruthy()
  const full = within(table.getByRole('rowheader', { name: 'Completa' }).closest('tr')!)
  const cells = full.getAllByRole('cell')
  expect(cells[2].textContent).toMatch(/12:00/)
  expect(cells[3].textContent).toBe('20 min')
})

it('mantém as regras não avaliadas e os motivos visíveis antes das avaliadas', () => {
  render(<RulesOverview coverage={[
    { ruleId: 'avaliada', title: 'Autenticação', limitation: null },
    { ruleId: 'sem-dados', title: 'Auditoria', limitation: 'A fonte de auditoria está ausente.', inputs: ['Security'] },
  ]} />)
  const limitations = screen.getByRole('region', { name: '1 regra não avaliada' })
  const evaluated = screen.getByText('1 regra avaliada').closest('details')!
  expect(within(limitations).getByText('A fonte de auditoria está ausente.')).toBeTruthy()
  expect(within(limitations).getByText('Insumos e contexto')).toBeTruthy()
  expect(limitations.compareDocumentPosition(evaluated) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(evaluated.open).toBe(false)
  expect(within(evaluated).getByText('Autenticação')).toBeTruthy()
})
