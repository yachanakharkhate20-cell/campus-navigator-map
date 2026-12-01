/**
 * SRIT Campus Indoor & Outdoor Navigation Engine
 * Shared Graph Routing Engine (Dijkstra + A*)
 * Supports same-floor, multi-floor, building-to-building, outdoor-to-indoor,
 * wheelchair accessibility, blocked corridor rerouting, and geometry-based turn instructions.
 */

export const DEFAULT_WALKING_SPEED_MPS = 1.2; // Clearly marked as an estimate
export const DEFAULT_FLOOR_TRANSITION_SECONDS = 25;

/**
 * Min-Heap Priority Queue for O((V + E) log V) Dijkstra & A*
 */
class MinHeap {
  constructor() {
    this.heap = [];
  }
  get size() {
    return this.heap.length;
  }
  push(item) {
    this.heap.push(item);
    this._bubbleUp(this.heap.length - 1);
  }
  pop() {
    if (this.heap.length === 0) return null;
    const min = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this._sinkDown(0);
    }
    return min;
  }
  _bubbleUp(i) {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heap[i].priority >= this.heap[parent].priority) break;
      [this.heap[i], this.heap[parent]] = [this.heap[parent], this.heap[i]];
      i = parent;
    }
  }
  _sinkDown(i) {
    const n = this.heap.length;
    while (true) {
      let smallest = i;
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      if (left < n && this.heap[left].priority < this.heap[smallest].priority) smallest = left;
      if (right < n && this.heap[right].priority < this.heap[smallest].priority) smallest = right;
      if (smallest === i) break;
      [this.heap[i], this.heap[smallest]] = [this.heap[smallest], this.heap[i]];
      i = smallest;
    }
  }
}

/**
 * Compute Euclidean distance in meters between two nodes on the same floor
 * using the floor's calibration record (fallback: 0 if uncalibrated or different floors).
 */
export function heuristicMeters(nodeA, nodeB, calibrations = {}) {
  if (!nodeA || !nodeB) return 0;
  if (nodeA.floorId && nodeA.floorId === nodeB.floorId && nodeA.x != null && nodeB.x != null) {
    const cal = calibrations[nodeA.floorId];
    const scale = cal && cal.scaleMetersPerSvgUnit ? cal.scaleMetersPerSvgUnit : 0.05;
    const dx = nodeB.x - nodeA.x;
    const dy = nodeB.y - nodeA.y;
    return Math.hypot(dx, dy) * scale;
  }
  return 0; // Admissible lower bound across floors/buildings
}

/**
 * Resolve an edge's effective distance in meters.
 * Uses verified/measured distanceMeters when available; falls back to calibrated SVG geometry
 * only when explicitly marked unverified.
 */
export function resolveEdgeDistance(edge, nodeMap, calibrations = {}) {
  if (typeof edge.distanceMeters === 'number' && edge.distanceMeters > 0) {
    return { meters: edge.distanceMeters, verified: Boolean(edge.verified) };
  }
  const fromNode = nodeMap.get(edge.from);
  const toNode = nodeMap.get(edge.to);
  if (fromNode && toNode && fromNode.floorId === toNode.floorId && fromNode.x != null && toNode.x != null) {
    const cal = calibrations[fromNode.floorId];
    const scale = cal && cal.scaleMetersPerSvgUnit ? cal.scaleMetersPerSvgUnit : 0.05;
    const meters = Number((Math.hypot(toNode.x - fromNode.x, toNode.y - fromNode.y) * scale).toFixed(2));
    return { meters: Math.max(0.5, meters), verified: false };
  }
  // Vertical transition default estimate when unmeasured
  if (edge.type === 'stairs' || edge.type === 'lift' || edge.type === 'ramp') {
    return { meters: 6.0, verified: false };
  }
  return { meters: 10.0, verified: false };
}

/**
 * Build adjacency list from nodes, edges, and vertical connections.
 */
export function buildAdjacency(graph, options = {}) {
  const {
    accessibleOnly = false,
    blockedEdgeIds = new Set(),
    includeDemo = true,
  } = options;

  const nodeMap = new Map();
  for (const node of graph.nodes || []) {
    if (!includeDemo && node.isDemo) continue;
    nodeMap.set(node.nodeId, node);
  }

  const adj = new Map();
  for (const id of nodeMap.keys()) {
    adj.set(id, []);
  }

  const calibrations = graph.calibrations || {};

  const addDirected = (from, to, meta) => {
    if (!nodeMap.has(from) || !nodeMap.has(to)) return;
    adj.get(from).push({ to, ...meta });
  };

  for (const edge of graph.edges || []) {
    if (!includeDemo && edge.isDemo) continue;
    if (edge.blocked || blockedEdgeIds.has(edge.edgeId)) continue;
    if (edge.restricted) continue;
    if (accessibleOnly && edge.accessible === false) continue;

    const { meters, verified } = resolveEdgeDistance(edge, nodeMap, calibrations);
    const meta = {
      edgeId: edge.edgeId,
      distanceMeters: meters,
      verified,
      type: edge.type || 'corridor',
      accessible: edge.accessible !== false,
      isDemo: Boolean(edge.isDemo),
    };

    addDirected(edge.from, edge.to, meta);
    if (!edge.oneWay) {
      addDirected(edge.to, edge.from, meta);
    }
  }

  for (const vc of graph.verticalConnections || []) {
    if (!includeDemo && vc.isDemo) continue;
    if (vc.blocked || blockedEdgeIds.has(vc.connectionId)) continue;
    const isAccessible = vc.accessible !== undefined ? vc.accessible : vc.type !== 'stairs';
    if (accessibleOnly && !isAccessible) continue;

    const { meters, verified } = resolveEdgeDistance(
      { from: vc.fromNode, to: vc.toNode, distanceMeters: vc.distanceMeters, verified: vc.verified, type: vc.type },
      nodeMap,
      calibrations
    );
    const meta = {
      edgeId: vc.connectionId,
      distanceMeters: meters,
      verified,
      type: vc.type || 'stairs',
      accessible: isAccessible,
      isVertical: true,
      isDemo: Boolean(vc.isDemo),
    };

    addDirected(vc.fromNode, vc.toNode, meta);
    if (!vc.oneWay) {
      addDirected(vc.toNode, vc.fromNode, meta);
    }
  }

  return { nodeMap, adj };
}

/**
 * Determine turn direction from 3 consecutive SVG coordinates (y-down coordinate system).
 * Returns 'straight' | 'left' | 'right' | 'uturn' | null
 */
export function computeTurnDirection(p1, p2, p3) {
  if (!p1 || !p2 || !p3) return null;
  const v1x = p2.x - p1.x;
  const v1y = p2.y - p1.y;
  const v2x = p3.x - p2.x;
  const v2y = p3.y - p2.y;
  const len1 = Math.hypot(v1x, v1y);
  const len2 = Math.hypot(v2x, v2y);
  if (len1 < 1e-3 || len2 < 1e-3) return null;

  const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
  const cross = (v1x * v2y - v1y * v2x) / (len1 * len2);
  // In SVG (y-down): positive cross => clockwise => RIGHT turn; negative cross => counter-clockwise => LEFT turn.
  const angleDeg = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
  if (angleDeg < 28) return 'straight';
  if (angleDeg > 152) return 'uturn';
  return cross > 0 ? 'right' : 'left';
}

/**
 * Generate human-readable turn-by-turn instructions grounded in route geometry.
 */
function buildInstructions(pathNodes, pathEdges, floorNames = {}) {
  const instructions = [];
  const floorTransitions = [];
  let turnCount = 0;

  if (pathNodes.length === 0) return { instructions, floorTransitions, turnCount };

  const start = pathNodes[0];
  instructions.push({
    step: 1,
    action: 'start',
    text: `Start at ${start.label || start.nodeId}${start.floorId ? ` (${floorNames[start.floorId] || start.floorId})` : ''}.`,
    nodeId: start.nodeId,
    floorId: start.floorId,
    buildingId: start.buildingId,
    distanceMeters: 0,
  });

  for (let i = 0; i < pathEdges.length; i++) {
    const prevNode = i > 0 ? pathNodes[i - 1] : null;
    const currNode = pathNodes[i];
    const nextNode = pathNodes[i + 1];
    const edge = pathEdges[i];

    // Floor transition (stairs / lift / ramp)
    if (edge.isVertical || (currNode.floorId && nextNode.floorId && currNode.floorId !== nextNode.floorId && currNode.buildingId === nextNode.buildingId)) {
      const targetFloorName = floorNames[nextNode.floorId] || nextNode.floorId;
      const modeLabel = edge.type === 'lift' ? 'lift' : edge.type === 'ramp' ? 'accessible ramp' : 'staircase';
      floorTransitions.push({
        fromFloorId: currNode.floorId,
        toFloorId: nextNode.floorId,
        fromNodeId: currNode.nodeId,
        toNodeId: nextNode.nodeId,
        type: edge.type,
      });
      instructions.push({
        step: instructions.length + 1,
        action: 'floor_change',
        text: `Take the ${modeLabel} to ${targetFloorName}.`,
        nodeId: nextNode.nodeId,
        floorId: nextNode.floorId,
        buildingId: nextNode.buildingId,
        distanceMeters: Number(edge.distanceMeters.toFixed(1)),
      });
      continue;
    }

    // Outdoor / Building transition
    if (currNode.buildingId !== nextNode.buildingId) {
      const isEnteringIndoor = nextNode.buildingId && nextNode.buildingId !== 'OUTDOOR';
      const text = isEnteringIndoor
        ? `Enter ${nextNode.label || nextNode.buildingId} (${Number(edge.distanceMeters.toFixed(1))} m).`
        : `Exit to campus walkway toward ${nextNode.label || 'outdoor path'} (${Number(edge.distanceMeters.toFixed(1))} m).`;
      instructions.push({
        step: instructions.length + 1,
        action: isEnteringIndoor ? 'enter_building' : 'exit_building',
        text,
        nodeId: nextNode.nodeId,
        floorId: nextNode.floorId,
        buildingId: nextNode.buildingId,
        distanceMeters: Number(edge.distanceMeters.toFixed(1)),
      });
      continue;
    }

    // Same-floor movement: check geometry turn
    let turn = null;
    if (
      prevNode &&
      prevNode.floorId === currNode.floorId &&
      currNode.floorId === nextNode.floorId &&
      prevNode.x != null &&
      currNode.x != null &&
      nextNode.x != null
    ) {
      turn = computeTurnDirection(prevNode, currNode, nextNode);
    }

    const dist = Number(edge.distanceMeters.toFixed(1));
    const isLast = i === pathEdges.length - 1;

    if (turn === 'left' || turn === 'right') {
      turnCount++;
      const targetText = isLast
        ? `Turn ${turn} to reach ${nextNode.label || nextNode.nodeId} (${dist} m).`
        : `Turn ${turn} at ${currNode.label || 'junction'} and continue ${dist} m toward ${nextNode.label || 'next junction'}.`;
      instructions.push({
        step: instructions.length + 1,
        action: `turn_${turn}`,
        text: targetText,
        nodeId: nextNode.nodeId,
        floorId: nextNode.floorId,
        buildingId: nextNode.buildingId,
        distanceMeters: dist,
      });
    } else {
      // Merge consecutive straight corridor steps to avoid noisy micro-instructions
      const lastInstr = instructions[instructions.length - 1];
      if (!isLast && lastInstr && lastInstr.action === 'straight' && lastInstr.floorId === nextNode.floorId) {
        lastInstr.distanceMeters = Number((lastInstr.distanceMeters + dist).toFixed(1));
        lastInstr.nodeId = nextNode.nodeId;
        lastInstr.text = `Walk straight along the corridor for ${lastInstr.distanceMeters} m toward ${nextNode.label || 'next junction'}.`;
      } else {
        instructions.push({
          step: instructions.length + 1,
          action: isLast ? 'arrive' : 'straight',
          text: isLast
            ? `Continue ${dist} m and arrive at ${nextNode.label || nextNode.nodeId}.`
            : `Walk straight for ${dist} m toward ${nextNode.label || 'corridor junction'}.`,
          nodeId: nextNode.nodeId,
          floorId: nextNode.floorId,
          buildingId: nextNode.buildingId,
          distanceMeters: dist,
        });
      }
    }
  }

  return { instructions, floorTransitions, turnCount };
}

/**
 * Primary Routing Entry Point: findRoute(graph, startNodeId, destinationNodeId, options)
 * Supports Dijkstra (default baseline) and A* (admissible Euclidean heuristic).
 */
export function findRoute(graph, startNodeId, destinationNodeId, options = {}) {
  const {
    algorithm = 'dijkstra',
    accessibleOnly = false,
    walkingSpeedMps = DEFAULT_WALKING_SPEED_MPS,
    floorTransitionSeconds = DEFAULT_FLOOR_TRANSITION_SECONDS,
    blockedEdgeIds = new Set(),
    includeDemo = true,
    floorNames = {},
  } = options;

  if (!startNodeId || !destinationNodeId) {
    return {
      success: false,
      errorCode: 'MISSING_ENDPOINTS',
      error: 'Both start location and destination must be specified.',
      path: [],
      totalDistanceMeters: 0,
      estimatedWalkingMinutes: 0,
      floorTransitions: [],
      instructions: [],
    };
  }

  const blockedSet = blockedEdgeIds instanceof Set ? blockedEdgeIds : new Set(blockedEdgeIds);
  const { nodeMap, adj } = buildAdjacency(graph, { accessibleOnly, blockedEdgeIds: blockedSet, includeDemo });

  if (!nodeMap.has(startNodeId)) {
    return {
      success: false,
      errorCode: 'START_UNAVAILABLE',
      error: `Start location "${startNodeId}" is unavailable or awaiting survey.`,
      path: [],
      totalDistanceMeters: 0,
      estimatedWalkingMinutes: 0,
      floorTransitions: [],
      instructions: [],
    };
  }

  if (!nodeMap.has(destinationNodeId)) {
    return {
      success: false,
      errorCode: 'DESTINATION_NOT_FOUND',
      error: `Destination "${destinationNodeId}" does not exist or is awaiting survey.`,
      path: [],
      totalDistanceMeters: 0,
      estimatedWalkingMinutes: 0,
      floorTransitions: [],
      instructions: [],
    };
  }

  if (startNodeId === destinationNodeId) {
    const node = nodeMap.get(startNodeId);
    return {
      success: true,
      algorithm,
      path: [node],
      edges: [],
      totalDistanceMeters: 0,
      hasUnverifiedDistances: false,
      estimatedWalkingSeconds: 0,
      estimatedWalkingMinutes: 0,
      walkingSpeedMps,
      floorTransitions: [],
      turnCount: 0,
      instructions: [{
        step: 1,
        action: 'arrive',
        text: `You are already at ${node.label || node.nodeId}.`,
        nodeId: node.nodeId,
        floorId: node.floorId,
        buildingId: node.buildingId,
        distanceMeters: 0,
      }],
    };
  }

  const destNode = nodeMap.get(destinationNodeId);
  const calibrations = graph.calibrations || {};

  const gScore = new Map([[startNodeId, 0]]);
  const cameFrom = new Map();
  const visited = new Set();
  const pq = new MinHeap();

  const initialH = algorithm === 'astar' ? heuristicMeters(nodeMap.get(startNodeId), destNode, calibrations) : 0;
  pq.push({ nodeId: startNodeId, priority: initialH });

  while (pq.size > 0) {
    const { nodeId: current } = pq.pop();
    if (visited.has(current)) continue;
    visited.add(current);

    if (current === destinationNodeId) break;

    const currentDist = gScore.get(current);
    const neighbors = adj.get(current) || [];

    for (const edge of neighbors) {
      if (visited.has(edge.to)) continue;
      const tentativeG = currentDist + edge.distanceMeters;
      if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
        gScore.set(edge.to, tentativeG);
        cameFrom.set(edge.to, { prev: current, edge });
        const h = algorithm === 'astar' ? heuristicMeters(nodeMap.get(edge.to), destNode, calibrations) : 0;
        pq.push({ nodeId: edge.to, priority: tentativeG + h });
      }
    }
  }

  if (!cameFrom.has(destinationNodeId)) {
    const startNode = nodeMap.get(startNodeId);
    let errorCode = 'NODES_DISCONNECTED';
    let error = 'No valid walking route exists between the selected locations.';

    if (accessibleOnly) {
      errorCode = 'NO_ACCESSIBLE_ROUTE';
      error = 'No wheelchair-accessible route exists between these locations (stairs excluded).';
    } else if (startNode.floorId !== destNode.floorId) {
      errorCode = 'FLOOR_CONNECTION_MISSING';
      error = `No active vertical connection links ${startNode.floorId} to ${destNode.floorId}.`;
    } else if (blockedSet.size > 0 || (graph.edges || []).some(e => e.blocked)) {
      errorCode = 'ROUTE_BLOCKED';
      error = 'All valid corridors connecting these locations are currently blocked.';
    }

    return {
      success: false,
      errorCode,
      error,
      path: [],
      totalDistanceMeters: 0,
      estimatedWalkingMinutes: 0,
      floorTransitions: [],
      instructions: [],
    };
  }

  // Reconstruct path
  const pathNodes = [];
  const pathEdges = [];
  let curr = destinationNodeId;
  while (curr !== startNodeId) {
    pathNodes.push(nodeMap.get(curr));
    const step = cameFrom.get(curr);
    pathEdges.push(step.edge);
    curr = step.prev;
  }
  pathNodes.push(nodeMap.get(startNodeId));
  pathNodes.reverse();
  pathEdges.reverse();

  const totalDistanceMeters = Number(
    pathEdges.reduce((sum, e) => sum + e.distanceMeters, 0).toFixed(1)
  );
  const hasUnverifiedDistances = pathEdges.some(e => !e.verified);
  const { instructions, floorTransitions, turnCount } = buildInstructions(pathNodes, pathEdges, floorNames);

  const safeSpeed = walkingSpeedMps > 0.2 ? walkingSpeedMps : DEFAULT_WALKING_SPEED_MPS;
  const walkSeconds = totalDistanceMeters / safeSpeed;
  const transitionSeconds = floorTransitions.length * floorTransitionSeconds;
  const estimatedWalkingSeconds = Math.round(walkSeconds + transitionSeconds);
  const estimatedWalkingMinutes = Number((estimatedWalkingSeconds / 60).toFixed(1));

  return {
    success: true,
    algorithm,
    path: pathNodes,
    edges: pathEdges,
    totalDistanceMeters,
    hasUnverifiedDistances,
    estimatedWalkingSeconds,
    estimatedWalkingMinutes,
    walkingSpeedMps: safeSpeed,
    floorTransitionSeconds: transitionSeconds,
    floorTransitions,
    turnCount,
    instructions,
  };
}

/**
 * Geometric Obstacle Validation:
 * Verifies whether a 2D line segment (x1,y1)-(x2,y2) intersects an axis-aligned rectangle (rx,ry,rw,rh).
 * Used to prove indoor navigation edges never cut through Inner Gardens or non-walkable courts.
 */
export function segmentIntersectsRect(x1, y1, x2, y2, rect) {
  const { x: rx, y: ry, width: rw, height: rh } = rect;
  const rRight = rx + rw;
  const rBottom = ry + rh;

  // Check if either endpoint is strictly inside the obstacle rect
  const inside = (px, py) => px > rx && px < rRight && py > ry && py < rBottom;
  if (inside(x1, y1) || inside(x2, y2)) return true;

  // Liang-Barsky line clipping algorithm
  const dx = x2 - x1;
  const dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rx, rRight - x1, y1 - ry, rBottom - y1];
  let u1 = 0;
  let u2 = 1;

  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] <= 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > u2) return false;
        if (t > u1) u1 = t;
      } else {
        if (t < u1) return false;
        if (t < u2) u2 = t;
      }
    }
  }
  return u1 < u2;
}

/**
 * Validate graph referential integrity and obstacle safety.
 */
export function validateGraph(graph, obstaclesByFloor = {}) {
  const errors = [];
  const floorIds = new Set((graph.floors || []).map(f => f.floorId));
  const nodeMap = new Map();

  for (const node of graph.nodes || []) {
    if (nodeMap.has(node.nodeId)) {
      errors.push(`Duplicate nodeId: ${node.nodeId}`);
    }
    nodeMap.set(node.nodeId, node);
    if (node.floorId && floorIds.size > 0 && !floorIds.has(node.floorId)) {
      errors.push(`Node ${node.nodeId} references nonexistent floorId: ${node.floorId}`);
    }
  }

  for (const edge of graph.edges || []) {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) {
      errors.push(`Edge ${edge.edgeId} references invalid node(s): ${edge.from} -> ${edge.to}`);
      continue;
    }
    if (a.floorId && a.floorId === b.floorId && obstaclesByFloor[a.floorId]) {
      for (const obs of obstaclesByFloor[a.floorId]) {
        if (segmentIntersectsRect(a.x, a.y, b.x, b.y, obs)) {
          errors.push(`Edge ${edge.edgeId} (${a.nodeId} -> ${b.nodeId}) intersects non-walkable obstacle "${obs.name}"`);
        }
      }
    }
  }

  for (const vc of graph.verticalConnections || []) {
    if (!nodeMap.has(vc.fromNode) || !nodeMap.has(vc.toNode)) {
      errors.push(`VerticalConnection ${vc.connectionId} references invalid node(s): ${vc.fromNode} -> ${vc.toNode}`);
    }
  }

  return { valid: errors.length === 0, errors };
}
