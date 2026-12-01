import test from 'node:test';
import assert from 'node:assert/strict';
import { findRoute, validateGraph, segmentIntersectsRect } from '../shared/routingEngine.mjs';
import { getCampusGraph, QR_CHECKPOINTS, OBSTACLES_BY_FLOOR } from '../shared/campusData.mjs';

const graph = getCampusGraph();
const floorNames = Object.fromEntries(graph.floors.map(f => [f.floorId, f.name]));

test('0. Graph referential integrity & zero wall/garden obstacle intersections', () => {
  const report = validateGraph(graph, OBSTACLES_BY_FLOOR);
  assert.equal(report.valid, true, `Graph validation failed: ${report.errors.join('; ')}`);
  // Double-check synthetic illegal edge across Inner Garden (West) IS caught
  const illegalHit = segmentIntersectsRect(322, 420, 800, 420, OBSTACLES_BY_FLOOR['B01-G'][0]);
  assert.equal(illegalHit, true, 'Obstacle validator must detect lines crossing Inner Garden (West)');
});

test('1. Room-to-room navigation (Administration Office -> Account Office)', () => {
  const res = findRoute(graph, 'B01-G-ADMIN', 'B01-G-ACCT', { algorithm: 'dijkstra', floorNames });
  assert.equal(res.success, true);
  assert.ok(res.totalDistanceMeters > 0);
  assert.ok(res.instructions.length >= 3);
  assert.equal(res.path[0].nodeId, 'B01-G-ADMIN');
  assert.equal(res.path[res.path.length - 1].nodeId, 'B01-G-ACCT');
});

test('2. Entrance-to-classroom navigation (Main Entrance -> Room 2 North-West)', () => {
  const res = findRoute(graph, 'B01-G-ENT-MAIN', 'B01-G-TW-R2', { algorithm: 'astar', floorNames });
  assert.equal(res.success, true);
  assert.ok(res.totalDistanceMeters > 0);
  assert.ok(res.estimatedWalkingSeconds > 0);
});

test('3. Classroom-to-laboratory navigation (Room 1 North-West -> Chemistry Lab)', () => {
  const res = findRoute(graph, 'B01-G-TW-R1', 'B01-G-CHEM', { algorithm: 'dijkstra', floorNames });
  assert.equal(res.success, true);
  assert.equal(res.path[res.path.length - 1].nodeId, 'B01-G-CHEM');
});

test('4. Ground-to-First Floor navigation (Main Entrance -> Sample First Floor Lab)', () => {
  const res = findRoute(graph, 'B01-G-ENT-MAIN', 'B01-F-HOD', { includeDemo: true, floorNames });
  assert.equal(res.success, true);
  assert.equal(res.floorTransitions.length, 1);
  assert.equal(res.floorTransitions[0].fromFloorId, 'B01-G');
  assert.equal(res.floorTransitions[0].toFloorId, 'B01-F');
});

test('5. First-to-Second Floor navigation (Sample First Floor Lab -> Sample Second Floor Hall)', () => {
  const res = findRoute(graph, 'B01-F-HOD', 'B01-S-N5', { includeDemo: true, floorNames });
  assert.equal(res.success, true);
  assert.equal(res.floorTransitions.length, 1);
  assert.equal(res.floorTransitions[0].fromFloorId, 'B01-F');
  assert.equal(res.floorTransitions[0].toFloorId, 'B01-S');
});

test('6. Building-to-building navigation (B01 Principal Office -> B02 Lobby Demo)', () => {
  const res = findRoute(graph, 'B01-G-PRIN', 'B02-G-LOBBY', { includeDemo: true, floorNames });
  assert.equal(res.success, true);
  assert.ok(res.path.some(n => n.buildingId === 'OUTDOOR'), 'Must traverse outdoor campus walkway');
  assert.equal(res.path[res.path.length - 1].buildingId, 'B02');
});

test('7. Outdoor-to-indoor navigation (Campus Main Gate -> Seminar Hall)', () => {
  const res = findRoute(graph, 'OUT-GATE-01', 'B01-G-SEMINAR', { includeDemo: true, floorNames });
  assert.equal(res.success, true);
  assert.equal(res.path[0].buildingId, 'OUTDOOR');
  assert.equal(res.path[res.path.length - 1].nodeId, 'B01-G-SEMINAR');
});

test('8. QR checkpoint location update and automatic route recalculation', () => {
  const cp = QR_CHECKPOINTS.find(q => q.checkpointId === 'QR-B01-G-002');
  assert.ok(cp);
  const res = findRoute(graph, cp.nodeId, 'B01-G-BME', { floorNames });
  assert.equal(res.success, true);
  assert.equal(res.path[0].nodeId, 'B01-G-PAV');
});

test('9. Disconnected graph detection returns failure with meaningful error', () => {
  const customGraph = {
    ...graph,
    nodes: [...graph.nodes, { nodeId: 'B01-G-ISOLATED', buildingId: 'B01', floorId: 'B01-G', type: 'room', x: 50, y: 50, label: 'Isolated Utility Room' }],
  };
  const res = findRoute(customGraph, 'B01-G-ENT-MAIN', 'B01-G-ISOLATED', { floorNames });
  assert.equal(res.success, false);
  assert.equal(res.errorCode, 'NODES_DISCONNECTED');
});

test('10. Blocked corridor rerouting finds alternate valid path (East Corridor fallback)', () => {
  // Block West Corridor between NW Staircase and West Room 1; route from Admin Office to Seminar Hall must reroute via East Corridor
  const blocked = new Set(['E-EC-02']);
  const res = findRoute(graph, 'B01-G-ADMIN', 'B01-G-SEMINAR', { blockedEdgeIds: blocked, accessibleOnly: true, floorNames });
  assert.equal(res.success, true);
  assert.ok(res.path.some(n => n.nodeId === 'B01-G-GARDEN-C' || n.nodeId === 'B01-G-STAIR-NW'), 'Must reroute via Central Garden Walkway or West Wing Corridor');
});

test('11. Accessible route calculation excludes staircase vertical connections', () => {
  // Ground-to-ground remains accessible
  const groundRes = findRoute(graph, 'B01-G-ENT-MAIN', 'B01-G-PRIN', { accessibleOnly: true, floorNames });
  assert.equal(groundRes.success, true);

  // Ground-to-First via stairs only must fail cleanly under wheelchair-accessible mode
  const multiFloorRes = findRoute(graph, 'B01-G-ENT-MAIN', 'B01-F-HOD', { accessibleOnly: true, includeDemo: true, floorNames });
  assert.equal(multiFloorRes.success, false);
  assert.equal(multiFloorRes.errorCode, 'NO_ACCESSIBLE_ROUTE');
});

test('12. Incorrect destination handling returns clean error', () => {
  const res = findRoute(graph, 'B01-G-ENT-MAIN', 'NON-EXISTENT-ROOM-999', { floorNames });
  assert.equal(res.success, false);
  assert.equal(res.errorCode, 'DESTINATION_NOT_FOUND');
  assert.match(res.error, /does not exist/i);
});

test('13. Direct Ground-to-Second Floor navigation without Demo mode (SRIST Route -> 2F North Room 5)', () => {
  const res = findRoute(graph, 'B01-G-ENT-MAIN', 'B01-S-N5', { includeDemo: false, floorNames });
  assert.equal(res.success, true);
  assert.equal(res.floorTransitions.length, 2);
  assert.equal(res.floorTransitions[0].fromFloorId, 'B01-G');
  assert.equal(res.floorTransitions[1].toFloorId, 'B01-S');
});

test('14. Second Floor internal room-to-room navigation (2F North Room 5 -> Library 2F)', () => {
  const res = findRoute(graph, 'B01-S-N5', 'B01-S-SW1', { includeDemo: false, floorNames });
  assert.equal(res.success, true);
  assert.equal(res.floorTransitions.length, 0);
  assert.ok(res.totalDistanceMeters > 0);
  assert.equal(res.path[res.path.length - 1].nodeId, 'B01-S-SW1');
});

test('15. First Floor internal room-to-room navigation (HOD Office CSE & AIML -> MCA Library 1F)', () => {
  const res = findRoute(graph, 'B01-F-HOD', 'B01-F-MCALIB', { includeDemo: false, floorNames });
  assert.equal(res.success, true);
  assert.equal(res.floorTransitions.length, 0);
  assert.ok(res.totalDistanceMeters > 0);
  assert.equal(res.path[res.path.length - 1].nodeId, 'B01-F-MCALIB');
});

test('16. First Floor Lab-to-Lab navigation (1F North Lab -> Lab 8 1F)', () => {
  const res = findRoute(graph, 'B01-F-N9-LAB', 'B01-F-LAB8', { includeDemo: false, floorNames });
  assert.equal(res.success, true);
  assert.equal(res.path[res.path.length - 1].nodeId, 'B01-F-LAB8');
});
