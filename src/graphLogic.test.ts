import { describe, expect, it } from 'vitest'
import { buildGraph } from './graphLogic'
import type { Card, Link } from './storage'

const card = (id: string, name: string, kind: 'person' | 'place' = 'person'): Card => ({
  id,
  kind,
  name,
  aliases: [],
  description: '',
  birthday: null,
  facts: [],
  address: '',
  mergedInto: null,
  createdAt: 1,
  updatedAt: 1,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
})

const link = (noteId: string, cardId: string): Link => ({
  id: `${noteId}:${cardId}`,
  ownerType: 'note',
  ownerId: noteId,
  cardId,
  role: null,
  createdAt: 1,
  updatedAt: 1,
  rev: 1,
  deviceId: 'd',
  deletedAt: null,
})

describe('buildGraph', () => {
  const cards = [
    card('p1', 'Анна', 'person'),
    card('p2', 'Борис', 'person'),
    card('pl1', 'Кафе', 'place'),
  ]
  const links = [
    link('n1', 'p1'),
    link('n1', 'p2'),
    link('n1', 'pl1'),
    link('n2', 'p1'),
    link('n2', 'p2'),
  ]

  it('строит рёбра по совместным записям и считает их вес', () => {
    const graph = buildGraph(cards, links)
    expect(graph.nodes).toHaveLength(3)
    const ab = graph.edges.find(
      (e) => (e.source === 'p1' && e.target === 'p2') || (e.source === 'p2' && e.target === 'p1'),
    )
    expect(ab?.weight).toBe(2)
    expect(graph.edges).toHaveLength(3)
  })

  it('фильтрует вершины по типу и рёбра по минимальному весу', () => {
    const peopleOnly = buildGraph(cards, links, { kind: 'person', minWeight: 2 })
    expect(peopleOnly.nodes.map((n) => n.id)).toEqual(['p1', 'p2'])
    expect(peopleOnly.edges).toHaveLength(1)
    expect(peopleOnly.edges[0].weight).toBe(2)
  })

  it('располагает узлы детерминированно и внутри границ холста', () => {
    const graph = buildGraph(cards, links, { width: 640, height: 460 })
    for (const node of graph.nodes) {
      expect(Number.isFinite(node.x)).toBe(true)
      expect(Number.isFinite(node.y)).toBe(true)
      expect(node.x).toBeGreaterThanOrEqual(48)
      expect(node.x).toBeLessThanOrEqual(592)
      expect(node.y).toBeGreaterThanOrEqual(48)
      expect(node.y).toBeLessThanOrEqual(412)
    }
  })
})
