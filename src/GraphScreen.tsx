import { useEffect, useMemo, useRef, useState } from 'react'
import { buildGraph } from './graphLogic'
import { withUnit } from './plural'
import { watchAllNoteLinks } from './storage'
import type { CardKind, Link } from './storage'
import TopBar from './TopBar'
import { useCards } from './useCards'
import './Dossier.css'
import './GraphScreen.css'

const NOTES: [string, string, string] = ['запись', 'записи', 'записей']
const WIDTH = 640
const HEIGHT = 460

export default function GraphScreen() {
  const cards = useCards()
  const [links, setLinks] = useState<Link[] | null>(null)
  const [kind, setKind] = useState<'all' | CardKind>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const dragRef = useRef<{
    x: number
    y: number
    panX: number
    panY: number
    moved: boolean
  } | null>(null)

  useEffect(() => watchAllNoteLinks(setLinks), [])

  const graph = useMemo(
    () =>
      cards && links ? buildGraph(cards, links, { kind, width: WIDTH, height: HEIGHT }) : null,
    [cards, links, kind],
  )

  const nodeById = useMemo(() => new Map((graph?.nodes ?? []).map((n) => [n.id, n])), [graph])
  const selected = selectedId ? (nodeById.get(selectedId) ?? null) : null
  const neighbors = useMemo(() => {
    if (!selected || !graph) return []
    return graph.edges
      .filter((e) => e.source === selected.id || e.target === selected.id)
      .map((e) => {
        const otherId = e.source === selected.id ? e.target : e.source
        return { node: nodeById.get(otherId), weight: e.weight }
      })
      .filter((x): x is { node: NonNullable<typeof x.node>; weight: number } => Boolean(x.node))
      .sort((a, b) => b.weight - a.weight)
  }, [selected, graph, nodeById])

  function resetView() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const transform = `translate(${WIDTH / 2 + pan.x} ${HEIGHT / 2 + pan.y}) scale(${zoom}) translate(${-WIDTH / 2} ${-HEIGHT / 2})`

  return (
    <main className="graph-screen">
      <TopBar
        title="Граф связей"
        left={
          <a className="back" href="#/dossier">
            ‹ Досье
          </a>
        }
      />

      <div className="graph-toolbar">
        <div className="segmented graph-filter" role="group" aria-label="Фильтр вершин">
          {(
            [
              { value: 'all', label: 'Все' },
              { value: 'person', label: 'Люди' },
              { value: 'place', label: 'Места' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={kind === opt.value}
              onClick={() => {
                setKind(opt.value)
                setSelectedId(null)
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="graph-zoom" role="group" aria-label="Масштаб графа">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)))}
          >
            −
          </button>
          <button type="button" onClick={resetView}>
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))}
          >
            +
          </button>
        </div>
      </div>

      {graph && graph.nodes.length < 2 ? (
        <p className="graph-empty">
          Пока слишком мало связей для карты. Упоминайте людей и места в записях через @, и граф
          соберётся сам.
        </p>
      ) : (
        graph && (
          <>
            <div className="graph-canvas-wrap">
              <svg
                className="graph-svg"
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                role="img"
                aria-label="Интерактивный граф связей людей и мест"
                onWheel={(e) => {
                  e.preventDefault()
                  const delta = e.deltaY < 0 ? 0.12 : -0.12
                  setZoom((z) => Math.min(2.4, Math.max(0.6, +(z + delta).toFixed(2))))
                }}
                onPointerDown={(e) => {
                  dragRef.current = {
                    x: e.clientX,
                    y: e.clientY,
                    panX: pan.x,
                    panY: pan.y,
                    moved: false,
                  }
                }}
                onPointerMove={(e) => {
                  const drag = dragRef.current
                  if (!drag) return
                  const dx = e.clientX - drag.x
                  const dy = e.clientY - drag.y
                  if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true
                  if (drag.moved) setPan({ x: drag.panX + dx, y: drag.panY + dy })
                }}
                onPointerUp={() => {
                  if (dragRef.current && !dragRef.current.moved) setSelectedId(null)
                  dragRef.current = null
                }}
              >
                <g transform={transform}>
                  {graph.edges.map((edge) => {
                    const s = nodeById.get(edge.source)
                    const t = nodeById.get(edge.target)
                    if (!s || !t) return null
                    const active =
                      selected !== null &&
                      (edge.source === selected.id || edge.target === selected.id)
                    const dimmed = selected !== null && !active
                    return (
                      <line
                        key={`${edge.source}-${edge.target}`}
                        x1={s.x}
                        y1={s.y}
                        x2={t.x}
                        y2={t.y}
                        className={
                          active ? 'graph-edge active' : dimmed ? 'graph-edge dim' : 'graph-edge'
                        }
                        strokeWidth={Math.min(5, 1.2 + edge.weight * 0.7)}
                      />
                    )
                  })}

                  {graph.nodes.map((node) => {
                    const isSelected = selected?.id === node.id
                    const isNeighbor = neighbors.some((n) => n.node.id === node.id)
                    const dimmed = selected !== null && !isSelected && !isNeighbor
                    const radius = Math.min(22, 10 + Math.sqrt(node.noteCount) * 3.5)
                    return (
                      <g
                        key={node.id}
                        className={
                          isSelected
                            ? 'graph-node selected'
                            : dimmed
                              ? 'graph-node dim'
                              : 'graph-node'
                        }
                        transform={`translate(${node.x} ${node.y})`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => setSelectedId((prev) => (prev === node.id ? null : node.id))}
                      >
                        {node.kind === 'place' ? (
                          <rect
                            x={-radius}
                            y={-radius}
                            width={radius * 2}
                            height={radius * 2}
                            rx={6}
                            style={{ fill: `hsl(${node.hue} 65% 52% / 22%)` }}
                          />
                        ) : (
                          <circle r={radius} style={{ fill: `hsl(${node.hue} 68% 52% / 24%)` }} />
                        )}
                        <text className="graph-label" y={radius + 14} textAnchor="middle">
                          {node.name}
                        </text>
                      </g>
                    )
                  })}
                </g>
              </svg>
            </div>

            {selected ? (
              <section className="graph-detail" aria-label="Выбранная карточка">
                <div className="graph-detail-head">
                  <div>
                    <span className="graph-detail-kind">
                      {selected.kind === 'person' ? 'Человек' : 'Место'} ·{' '}
                      {withUnit(selected.noteCount, NOTES)}
                    </span>
                    <h2 className="graph-detail-name">{selected.name}</h2>
                  </div>
                  <a className="graph-open-card" href={`#/card/${encodeURIComponent(selected.id)}`}>
                    Открыть досье ›
                  </a>
                </div>
                {neighbors.length > 0 ? (
                  <ul className="related-list">
                    {neighbors.map(({ node, weight }) => (
                      <li key={node.id}>
                        <button
                          type="button"
                          className={`related-chip ${node.kind}`}
                          onClick={() => setSelectedId(node.id)}
                        >
                          <span>{node.name}</span>
                          <span className="related-count">{weight}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="hint">Пока нет совместных записей с другими карточками.</p>
                )}
              </section>
            ) : (
              <p className="hint">
                Нажмите на узел, чтобы увидеть общие связи и перейти в досье. Холст можно двигать и
                масштабировать.
              </p>
            )}
          </>
        )
      )}
    </main>
  )
}
