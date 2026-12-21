import { BarChart, ScatterChart } from 'echarts/charts'
import { AxisPointerComponent, DataZoomSliderComponent, GridComponent, TooltipComponent } from 'echarts/components'
import { init, use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Period } from '../model/investigation'
import type { TimelineBucket } from '../model/log'
import { aggregateZone, formatTime, numbers } from './report-format'

use([BarChart, ScatterChart, AxisPointerComponent, DataZoomSliderComponent, GridComponent, TooltipComponent, CanvasRenderer])

const labelColor = '#aebed4'
const gridLeft = 58
const gridRight = 22

function bucketContains(bucket: TimelineBucket, widthMs: number, period: Period) {
  const bucketEnd = bucket.start + widthMs
  return bucket.start < period[1] && bucketEnd > period[0]
}

function niceLogTicks(maxReal: number) {
  if (maxReal <= 1) return [0, Math.log10(2)]
  const ticks = [0]
  for (const value of [1, 3, 10, 30, 100, 300, 1000, 3000, 10_000, 30_000, 100_000, 300_000, 1_000_000]) {
    if (value <= maxReal) ticks.push(Math.log10(value + 1))
  }
  const top = Math.log10(maxReal + 1)
  if (ticks[ticks.length - 1] < top - 0.12) ticks.push(top)
  return ticks
}

export default function TimelineChart({
  buckets, widthMs, zone = 'UTC', global = false, logScale = false, selectedPeriod = null, onSelectPeriod,
}: {
  buckets: TimelineBucket[]
  widthMs?: number
  zone?: string
  global?: boolean
  logScale?: boolean
  selectedPeriod?: Period | null
  onSelectPeriod?: (period: Period | null) => void
}) {
  const wrapper = useRef<HTMLDivElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const chartRef = useRef<ReturnType<typeof init> | null>(null)
  const drag = useRef<{ startIdx: number; currentIdx: number } | null>(null)
  const [dragBox, setDragBox] = useState<{ left: number; width: number } | null>(null)
  const stepMs = widthMs ?? (buckets.length > 1 ? Math.max(1, buckets[1].start - buckets[0].start) : 60_000)

  const indexFromClientX = (clientX: number) => {
    const el = wrapper.current
    if (!el || !buckets.length) return null
    const rect = el.getBoundingClientRect()
    const plotWidth = Math.max(1, rect.width - gridLeft - gridRight)
    const x = clientX - rect.left - gridLeft
    if (x < -8 || x > plotWidth + 8) return null
    const fraction = Math.max(0, Math.min(0.999999, x / plotWidth))
    return Math.floor(fraction * buckets.length)
  }

  const boxForIndices = (a: number, b: number) => {
    const el = wrapper.current
    if (!el || !buckets.length) return null
    const rect = el.getBoundingClientRect()
    const plotWidth = Math.max(1, rect.width - gridLeft - gridRight)
    const first = Math.min(a, b)
    const last = Math.max(a, b)
    const left = gridLeft + (first / buckets.length) * plotWidth
    const right = gridLeft + ((last + 1) / buckets.length) * plotWidth
    return { left, width: Math.max(2, right - left) }
  }

  useEffect(() => {
    const el = container.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let chart: ReturnType<typeof init> | null = null
    const times = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: aggregateZone(zone),
    })
    const zoom = !global && !onSelectPeriod && buckets.length > 24
    const maxEvents = Math.max(1, ...buckets.map(({ events }) => events))
    const logMax = Math.log10(maxEvents + 1)
    const eventData = buckets.map((bucket) => {
      const value = logScale ? (bucket.events > 0 ? Math.log10(bucket.events + 1) : 0) : bucket.events
      const active = !selectedPeriod || bucketContains(bucket, stepMs, selectedPeriod)
      return {
        value,
        realEvents: bucket.events,
        realFindings: bucket.findings,
        itemStyle: {
          color: '#8cebdc',
          opacity: active ? 0.95 : 0.24,
          borderRadius: [3, 3, 0, 0],
        },
      }
    })
    const findingData = buckets.map((bucket, index) => {
      if (bucket.findings <= 0) return null
      const active = !selectedPeriod || bucketContains(bucket, stepMs, selectedPeriod)
      return {
        value: [index, 0],
        realEvents: bucket.events,
        realFindings: bucket.findings,
        symbolSize: Math.min(28, 17 + Math.sqrt(bucket.findings) * 3),
        itemStyle: {
          color: '#f5b95f',
          opacity: active ? 1 : 0.35,
          borderColor: '#0b111c',
          borderWidth: 1,
        },
      }
    }).filter((item): item is NonNullable<typeof item> => item !== null)

    const xLabels = buckets.map(({ start }) => times.format(start))
    const logTicks = logScale ? niceLogTicks(maxEvents) : []

    function renderChart() {
      if (!el) return
      if (el.clientWidth === 0 || el.clientHeight === 0) return
      if (!chart) {
        chart = init(el)
        chartRef.current = chart
      }
      chart.setOption({
      animation: false,
      axisPointer: { link: [{ xAxisIndex: 'all' }], lineStyle: { color: '#5eead4', opacity: 0.45, type: 'dashed' } },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        renderMode: 'richText',
        confine: true,
        backgroundColor: '#0f1726',
        borderColor: '#304054',
        textStyle: { color: '#f2f6fc', fontSize: 12 },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [params]
          const first = list[0] as { dataIndex?: number; axisValue?: string } | undefined
          const index = first?.dataIndex
          if (typeof index !== 'number' || !buckets[index]) return ''
          const bucket = buckets[index]
          const rangeLabel = `${formatTime(bucket.start, zone)} – ${formatTime(bucket.start + stepMs, zone)}`
          return [
            rangeLabel,
            `Eventos: ${numbers.format(bucket.events)}`,
            `Indícios: ${numbers.format(bucket.findings)}`,
            onSelectPeriod ? 'Clique ou arraste para filtrar' : '',
          ].filter(Boolean).join('\n')
        },
      },
      grid: [
        { top: 28, height: zoom ? '48%' : '54%', left: gridLeft, right: gridRight },
        { top: zoom ? '66%' : '72%', height: zoom ? '14%' : '14%', left: gridLeft, right: gridRight },
      ],
      xAxis: [
        {
          type: 'category',
          gridIndex: 0,
          data: xLabels,
          axisLabel: { show: false },
          axisLine: { lineStyle: { color: '#304054' } },
          axisTick: { show: false },
        },
        {
          type: 'category',
          gridIndex: 1,
          data: xLabels,
          axisLabel: {
            color: labelColor,
            fontSize: 11,
            hideOverlap: true,
            formatter: (value: string) => value.replace(', ', '\n'),
          },
          axisLine: { lineStyle: { color: '#304054' } },
          axisTick: { show: false },
        },
      ],
      yAxis: [
        {
          type: 'value',
          gridIndex: 0,
          name: logScale ? 'Eventos (log)' : 'Eventos',
          nameLocation: 'end',
          nameGap: 10,
          nameTextStyle: { color: labelColor, fontSize: 11, align: 'left', padding: [0, 0, 0, -40] },
          min: 0,
          max: logScale ? logMax : undefined,
          minInterval: logScale ? undefined : 1,
          axisLabel: logScale ? {
            color: labelColor,
            fontSize: 11,
            formatter: (value: number) => {
              const closest = logTicks.find((tick) => Math.abs(tick - value) < 0.08)
              if (closest === undefined) return ''
              return numbers.format(Math.max(0, Math.round(10 ** closest - 1)))
            },
          } : { color: labelColor, fontSize: 11, formatter: (value: number) => numbers.format(value) },
          splitLine: { lineStyle: { color: '#22304a' } },
        },
        {
          type: 'value',
          gridIndex: 1,
          name: 'Indícios',
          nameLocation: 'middle',
          nameRotate: 0,
          nameGap: 12,
          nameTextStyle: { color: '#f5b95f', fontSize: 11, align: 'right', padding: [0, 6, 0, 0] },
          min: -1,
          max: 1,
          axisLabel: { show: false },
          axisTick: { show: false },
          axisLine: { show: false },
          splitLine: { show: true, lineStyle: { color: '#22304a', type: 'dashed' } },
        },
      ],
      dataZoom: zoom ? [{
        type: 'slider',
        xAxisIndex: [0, 1],
        bottom: 6,
        height: 18,
        showDetail: false,
        showDataShadow: false,
        backgroundColor: '#101b2b',
        fillerColor: '#2b586778',
        borderColor: '#435571',
        handleStyle: { color: '#8bded3' },
      }] : [],
      series: [
        {
          name: 'Eventos',
          type: 'bar',
          xAxisIndex: 0,
          yAxisIndex: 0,
          barMaxWidth: 28,
          data: eventData,
        },
        {
          name: 'Indícios',
          type: 'scatter',
          xAxisIndex: 1,
          yAxisIndex: 1,
          data: findingData,
          label: {
            show: true,
            position: 'inside',
            color: '#0b2528',
            fontSize: 10,
            fontWeight: 700,
            formatter: (params: { data?: { realFindings?: number } }) => {
              const count = params.data?.realFindings ?? 0
              return count > 0 ? numbers.format(count) : ''
            },
          },
        },
      ],
      })
    }

    renderChart()
    const observer = new ResizeObserver(() => {
      if (!chart) renderChart()
      else chart.resize()
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      chart?.dispose()
      chartRef.current = null
    }
  }, [buckets, zone, global, logScale, selectedPeriod, stepMs, onSelectPeriod])

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!onSelectPeriod || event.button !== 0) return
    const index = indexFromClientX(event.clientX)
    if (index === null) return
    drag.current = { startIdx: index, currentIdx: index }
    setDragBox(boxForIndices(index, index))
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const index = indexFromClientX(event.clientX)
    if (index === null) return
    if (index !== drag.current.currentIdx) {
      drag.current.currentIdx = index
      setDragBox(boxForIndices(drag.current.startIdx, index))
    }
  }

  function handlePointerUp() {
    const active = drag.current
    drag.current = null
    setDragBox(null)
    if (!active || !onSelectPeriod) return
    const first = Math.min(active.startIdx, active.currentIdx)
    const last = Math.max(active.startIdx, active.currentIdx)
    const start = buckets[first].start
    const end = buckets[last].start + stepMs
    if (first === last && selectedPeriod && selectedPeriod[0] === start && selectedPeriod[1] === end) {
      onSelectPeriod(null)
    } else {
      onSelectPeriod([start, end])
    }
  }

  function handlePointerCancel() {
    drag.current = null
    setDragBox(null)
  }

  return (
    <div
      ref={wrapper}
      role="img"
      aria-label={`Gráfico de atividade com ${numbers.format(buckets.length)} intervalos em duas faixas: eventos acima e indícios abaixo${logScale ? ', em escala logarítmica' : ''}.`}
      className={`relative h-[18rem] w-full sm:h-[19.5rem] ${onSelectPeriod ? 'cursor-crosshair touch-pan-y select-none' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      <div ref={container} className="h-full w-full" aria-hidden="true" />
      {dragBox && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-7 bottom-10 rounded border border-teal-300 bg-teal-300/18"
          style={{ left: dragBox.left, width: dragBox.width }}
        />
      )}
    </div>
  )
}
