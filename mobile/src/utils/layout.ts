import { MindMap, MindMapEdge, MindMapNode } from '../types';

export interface PositionedNode extends MindMapNode {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PositionedEdge extends MindMapEdge {
  path: string;
  midX: number;
  midY: number;
  sourceNode: PositionedNode;
  targetNode: PositionedNode;
}

export interface MindMapLayout {
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  canvasWidth: number;
  canvasHeight: number;
}

const NODE_WIDTH_BY_LEVEL: Record<number, number> = {
  0: 220,
  1: 230,
  2: 225,
};

const NODE_HEIGHT_BY_LEVEL: Record<number, number> = {
  0: 104,
  1: 118,
  2: 112,
};

const H_GAP = 135;
const V_GAP = 32;
const PADDING_X = 64;
const PADDING_Y = 56;

/**
 * Deterministic hierarchical tree layout so Mind Map nodes never overlap on mobile or web.
 */
export function computeMindMapLayout(mindMap: MindMap): MindMapLayout {
  if (!mindMap.nodes.length) {
    return { nodes: [], edges: [], canvasWidth: 800, canvasHeight: 500 };
  }

  const childrenMap = new Map<string, MindMapNode[]>();
  const nodeById = new Map<string, MindMapNode>();
  let root = mindMap.nodes.find((n) => !n.parent || n.level === 0) ?? mindMap.nodes[0];

  for (const node of mindMap.nodes) {
    nodeById.set(node.id, node);
    if (node.parent && node.id !== root.id) {
      const list = childrenMap.get(node.parent) ?? [];
      list.push(node);
      childrenMap.set(node.parent, list);
    }
  }

  // Attach any orphan nodes to root so nothing vanishes
  for (const node of mindMap.nodes) {
    if (node.id !== root.id && (!node.parent || !nodeById.has(node.parent))) {
      const list = childrenMap.get(root.id) ?? [];
      if (!list.some((item) => item.id === node.id)) {
        list.push(node);
        childrenMap.set(root.id, list);
      }
    }
  }

  const subtreeHeight = new Map<string, number>();

  function measure(node: MindMapNode, depth: number): number {
    const ownHeight = NODE_HEIGHT_BY_LEVEL[Math.min(depth, 2)] ?? 112;
    const kids = childrenMap.get(node.id) ?? [];
    if (!kids.length) {
      subtreeHeight.set(node.id, ownHeight);
      return ownHeight;
    }
    const childrenSpan =
      kids.reduce((acc, child) => acc + measure(child, depth + 1), 0) +
      V_GAP * (kids.length - 1);
    const span = Math.max(ownHeight, childrenSpan);
    subtreeHeight.set(node.id, span);
    return span;
  }

  const totalTreeHeight = measure(root, 0);
  const positioned = new Map<string, PositionedNode>();
  let maxRight = 0;

  function place(node: MindMapNode, depth: number, topY: number) {
    const width = NODE_WIDTH_BY_LEVEL[Math.min(depth, 2)] ?? 225;
    const height = NODE_HEIGHT_BY_LEVEL[Math.min(depth, 2)] ?? 112;
    const span = subtreeHeight.get(node.id) ?? height;

    let x = PADDING_X;
    for (let d = 0; d < depth; d++) {
      x += (NODE_WIDTH_BY_LEVEL[Math.min(d, 2)] ?? 225) + H_GAP;
    }
    const y = topY + (span - height) / 2;
    maxRight = Math.max(maxRight, x + width);

    positioned.set(node.id, {
      ...node,
      level: depth,
      x,
      y,
      width,
      height,
    });

    const kids = childrenMap.get(node.id) ?? [];
    let cursorY = topY;
    const kidsTotal =
      kids.reduce((acc, k) => acc + (subtreeHeight.get(k.id) ?? height), 0) +
      Math.max(0, kids.length - 1) * V_GAP;
    if (kidsTotal < span) {
      cursorY += (span - kidsTotal) / 2;
    }
    for (const child of kids) {
      const childSpan = subtreeHeight.get(child.id) ?? height;
      place(child, depth + 1, cursorY);
      cursorY += childSpan + V_GAP;
    }
  }

  place(root, 0, PADDING_Y);

  const edges: PositionedEdge[] = [];
  for (const edge of mindMap.edges) {
    const s = positioned.get(edge.source);
    const t = positioned.get(edge.target);
    if (!s || !t) continue;
    const x1 = s.x + s.width;
    const y1 = s.y + s.height / 2;
    const x2 = t.x;
    const y2 = t.y + t.height / 2;
    const dx = Math.max(48, (x2 - x1) * 0.5);
    const path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    edges.push({
      ...edge,
      path,
      midX,
      midY,
      sourceNode: s,
      targetNode: t,
    });
  }

  return {
    nodes: Array.from(positioned.values()),
    edges,
    canvasWidth: Math.max(820, maxRight + PADDING_X),
    canvasHeight: Math.max(520, totalTreeHeight + PADDING_Y * 2),
  };
}
