import { avatarHue } from './cardAnalytics'
import type { Card, CardKind, Link } from './storage'

export interface GraphNode {
  id: string
  name: string
  kind: CardKind
  noteCount: number
  degree: number
  x: number
  y: number
  hue: number
}

export interface GraphEdge {
  source: string
  target: string
  weight: number
}

export interface BuildGraphOptions {
  kind?: 'all' | CardKind
  minWeight?: number
  width?: number
  height?: number
}

const byName = new Intl.Collator('ru').compare

// Строит детерминированный граф связей между карточками (людьми и местами) по совместным записям
export function buildGraph(
  cards: Card[],
  links: Link[],
  options: BuildGraphOptions = {},
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const kindFilter = options.kind ?? 'all'
  const minWeight = options.minWeight ?? 1
  const width = options.width ?? 640
  const height = options.height ?? 460
  const pad = 48

  const visibleCards = new Map<string, Card>()
  for (const card of cards) {
    if (card.deletedAt !== null) continue
    if (kindFilter !== 'all' && card.kind !== kindFilter) continue
    visibleCards.set(card.id, card)
  }

  const byNote = new Map<string, Set<string>>()
  const noteCounts = new Map<string, number>()

  for (const link of links) {
    if (link.deletedAt !== null || link.ownerType !== 'note') continue
    if (!visibleCards.has(link.cardId)) continue
    let set = byNote.get(link.ownerId)
    if (!set) {
      set = new Set()
      byNote.set(link.ownerId, set)
    }
    if (!set.has(link.cardId)) {
      set.add(link.cardId)
      noteCounts.set(link.cardId, (noteCounts.get(link.cardId) ?? 0) + 1)
    }
  }

  const edgeMap = new Map<string, GraphEdge>()
  for (const cardIds of byNote.values()) {
    if (cardIds.size < 2) continue
    const sorted = Array.from(cardIds).sort()
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const key = `${sorted[i]}|${sorted[j]}`
        const prev = edgeMap.get(key)
        if (prev) prev.weight += 1
        else edgeMap.set(key, { source: sorted[i], target: sorted[j], weight: 1 })
      }
    }
  }

  const edges = Array.from(edgeMap.values()).filter((e) => e.weight >= minWeight)
  const degreeMap = new Map<string, number>()
  for (const e of edges) {
    degreeMap.set(e.source, (degreeMap.get(e.source) ?? 0) + 1)
    degreeMap.set(e.target, (degreeMap.get(e.target) ?? 0) + 1)
  }

  const activeCards = Array.from(visibleCards.values())
    .filter((c) => (noteCounts.get(c.id) ?? 0) > 0 || (degreeMap.get(c.id) ?? 0) > 0)
    .sort(
      (a, b) =>
        (degreeMap.get(b.id) ?? 0) - (degreeMap.get(a.id) ?? 0) ||
        (noteCounts.get(b.id) ?? 0) - (noteCounts.get(a.id) ?? 0) ||
        byName(a.name, b.name),
    )

  const cx = width / 2
  const cy = height / 2
  const maxR = Math.min(width, height) / 2 - pad
  const total = Math.max(activeCards.length, 1)

  const nodes: GraphNode[] = activeCards.map((card, i) => {
    const degree = degreeMap.get(card.id) ?? 0
    const ringFraction = total === 1 ? 0 : 0.28 + 0.72 * ((i + 1) / total)
    const angle = i * 2.399963229728653 // золотой угол для равномерной раскладки
    const r = total === 1 ? 0 : Math.min(maxR, maxR * ringFraction)
    return {
      id: card.id,
      name: card.name,
      kind: card.kind,
      noteCount: noteCounts.get(card.id) ?? 0,
      degree,
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      hue: avatarHue(card.name),
    }
  })

  if (nodes.length <= 1) return { nodes, edges }

  const nodeById = new Map(nodes.map((n) => [n.id, n]))
  const repulsion = 2400
  const targetEdgeLen = 105

  for (let iter = 0; iter < 45; iter++) {
    const dispX = new Float64Array(nodes.length)
    const dispY = new Float64Array(nodes.length)

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        let dx = nodes[i].x - nodes[j].x
        let dy = nodes[i].y - nodes[j].y
        let distSq = dx * dx + dy * dy
        if (distSq < 1) {
          dx = (i % 2 === 0 ? 1 : -1) * 1.5
          dy = 1
          distSq = dx * dx + dy * dy
        }
        const dist = Math.sqrt(distSq)
        const force = repulsion / distSq
        const fx = (dx / dist) * force
        const fy = (dy / dist) * force
        dispX[i] += fx
        dispY[i] += fy
        dispX[j] -= fx
        dispY[j] -= fy
      }
    }

    const indexById = new Map(nodes.map((n, idx) => [n.id, idx]))
    for (const edge of edges) {
      const si = indexById.get(edge.source)
      const ti = indexById.get(edge.target)
      const s = nodeById.get(edge.source)
      const t = nodeById.get(edge.target)
      if (si === undefined || ti === undefined || !s || !t) continue
      const dx = t.x - s.x
      const dy = t.y - s.y
      const dist = Math.max(1, Math.hypot(dx, dy))
      const spring = ((dist - targetEdgeLen) / targetEdgeLen) * 10 * Math.min(3, edge.weight)
      const fx = (dx / dist) * spring
      const fy = (dy / dist) * spring
      dispX[si] += fx
      dispY[si] += fy
      dispX[ti] -= fx
      dispY[ti] -= fy
    }

    const stepCap = 12 * (1 - iter / 50)
    for (let i = 0; i < nodes.length; i++) {
      // Мягкое притяжение к центру, чтобы изолированные вершины не улетали к краям
      dispX[i] += (cx - nodes[i].x) * 0.04
      dispY[i] += (cy - nodes[i].y) * 0.04
      const len = Math.hypot(dispX[i], dispY[i])
      if (len > 0) {
        const move = Math.min(len, stepCap)
        nodes[i].x += (dispX[i] / len) * move
        nodes[i].y += (dispY[i] / len) * move
      }
      nodes[i].x = Math.min(width - pad, Math.max(pad, nodes[i].x))
      nodes[i].y = Math.min(height - pad, Math.max(pad, nodes[i].y))
    }
  }

  return { nodes, edges }
}
