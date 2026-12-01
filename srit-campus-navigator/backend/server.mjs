/**
 * SRIT Campus Indoor & Outdoor Navigation Engine — Express + MongoDB REST API Server
 * Supports MongoDB (via Mongoose) for persistent Admin Room CRUD (Add / Edit / Remove Room No. & Data)
 * with graceful in-memory fallback when MongoDB is not running locally.
 */
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findRoute, validateGraph } from '../shared/routingEngine.mjs';
import {
  CAMPUS_META,
  BUILDINGS,
  FLOORS,
  CALIBRATIONS,
  LOCATIONS,
  NODES,
  EDGES,
  VERTICAL_CONNECTIONS,
  QR_CHECKPOINTS,
  BLE_BEACONS,
  OBSTACLES_BY_FLOOR,
} from '../shared/campusData.mjs';
import { validateEntity } from './models/schemas.mjs';
import { requireAdmin, authenticateAdminCredentials } from './middleware/auth.mjs';
import { connectMongoDB, isMongoConnected } from './config/db.mjs';
import { RoomModel, NodeModel, EdgeModel } from './models/RoomModel.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

// In-memory fallback store seeded with grounded SRIT data
const state = {
  buildings: structuredClone(BUILDINGS),
  floors: structuredClone(FLOORS),
  calibrations: structuredClone(CALIBRATIONS),
  locations: structuredClone(LOCATIONS),
  nodes: structuredClone(NODES),
  edges: structuredClone(EDGES),
  verticalConnections: structuredClone(VERTICAL_CONNECTIONS),
  checkpoints: structuredClone(QR_CHECKPOINTS),
  beacons: structuredClone(BLE_BEACONS),
  media: [],
  routes: new Map(),
  mapVersions: [
    {
      versionId: 'v1.1.0-mongodb',
      status: 'published',
      notes: 'MongoDB-backed Admin Room CRUD + Ground, First, and Second Floor plans.',
      createdAt: new Date().toISOString(),
    },
  ],
};

// --- PUBLIC ENDPOINTS ---

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    campus: CAMPUS_META.institution,
    database: isMongoConnected() ? 'mongodb_connected' : 'in_memory_fallback',
  });
});

app.get('/api/buildings', (_req, res) => {
  res.json({ success: true, campus: CAMPUS_META, data: state.buildings });
});

app.get('/api/buildings/:id/floors', (req, res) => {
  const building = state.buildings.find(b => b.buildingId === req.params.id);
  if (!building) return res.status(404).json({ success: false, error: 'Building not found.' });
  const floors = state.floors.filter(f => f.buildingId === req.params.id);
  res.json({ success: true, building, data: floors });
});

app.get('/api/floors/:id/map', async (req, res) => {
  const floor = state.floors.find(f => f.floorId === req.params.id);
  if (!floor) return res.status(404).json({ success: false, error: 'Floor not found.' });
  const nodes = isMongoConnected()
    ? await NodeModel.find({ floorId: floor.floorId }).lean()
    : state.nodes.filter(n => n.floorId === floor.floorId);
  const nodeIds = new Set(nodes.map(n => n.nodeId));
  const allEdges = isMongoConnected() ? await EdgeModel.find({}).lean() : state.edges;
  const edges = allEdges.filter(e => nodeIds.has(e.from) && nodeIds.has(e.to));
  const locations = isMongoConnected()
    ? await RoomModel.find({ floorId: floor.floorId }).lean()
    : state.locations.filter(l => l.floorId === floor.floorId);
  const calibration = state.calibrations[floor.floorId] || null;
  res.json({ success: true, floor, calibration, nodes, edges, locations });
});


app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body || {};
  const session = authenticateAdminCredentials(username, password);
  if (!session) {
    return res.status(401).json({ success: false, error: 'Invalid admin username or password.' });
  }
  res.json({ success: true, ...session });
});

// --- MONGODB ROOMS CRUD ENDPOINTS ---

app.get('/api/rooms', async (req, res) => {
  const { floorId, category, q } = req.query;
  if (isMongoConnected()) {
    const filter = {};
    if (floorId) filter.floorId = floorId;
    if (category) filter.category = category;
    if (q) {
      filter.$or = [
        { name: { $regex: String(q), $options: 'i' } },
        { roomNumber: { $regex: String(q), $options: 'i' } },
        { roomId: { $regex: String(q), $options: 'i' } },
      ];
    }
    const rooms = await RoomModel.find(filter).sort({ floorId: 1, name: 1 }).lean();
    return res.json({ success: true, source: 'mongodb', count: rooms.length, data: rooms });
  }

  let rooms = state.locations;
  if (floorId) rooms = rooms.filter(r => r.floorId === floorId);
  if (category) rooms = rooms.filter(r => r.category.toLowerCase() === String(category).toLowerCase());
  if (q) {
    const term = String(q).toLowerCase();
    rooms = rooms.filter(r => r.name.toLowerCase().includes(term) || r.id.toLowerCase().includes(term));
  }
  res.json({ success: true, source: 'memory', count: rooms.length, data: rooms });
});

// Admin: Add new Room No. & Data (+ NavigationNode + Corridor Edge)
app.post('/api/admin/rooms', requireAdmin, async (req, res) => {
  try {
    const {
      roomNumber,
      name,
      buildingId = 'B01',
      floorId = 'B01-G',
      category = 'Classroom',
      description = '',
      connectToNodeId,
      x = 800,
      y = 500,
    } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, error: 'Room name or room number is required.' });
    }
    if (!state.floors.some(f => f.floorId === floorId)) {
      return res.status(400).json({ success: false, error: `Invalid floorId: ${floorId}` });
    }

    const slug = String(roomNumber || name).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 16) || Date.now();
    const nodeId = `${floorId}-RM-${slug}-${Date.now().toString().slice(-3)}`;
    const roomId = `LOC-${nodeId}`;

    const roomPayload = {
      roomId,
      roomNumber: String(roomNumber || '').trim(),
      name: String(name).trim(),
      buildingId,
      floorId,
      nodeId,
      category,
      description: String(description || '').trim(),
      verified: true,
    };

    const nodePayload = {
      nodeId,
      buildingId,
      floorId,
      type: 'room',
      x: Number(x),
      y: Number(y),
      label: roomPayload.name,
    };

    const edgePayload = connectToNodeId
      ? {
          edgeId: `E-ADM-${Date.now()}`,
          from: connectToNodeId,
          to: nodeId,
          distanceMeters: 4.5,
          accessible: true,
          type: 'corridor',
          verified: false,
        }
      : null;

    if (isMongoConnected()) {
      const createdRoom = await RoomModel.create(roomPayload);
      await NodeModel.create(nodePayload);
      if (edgePayload) await EdgeModel.create(edgePayload);
      return res.status(201).json({ success: true, source: 'mongodb', data: createdRoom, node: nodePayload, edge: edgePayload });
    }

    state.locations.push({ id: roomId, ...roomPayload });
    state.nodes.push(nodePayload);
    if (edgePayload) state.edges.push(edgePayload);
    res.status(201).json({ success: true, source: 'memory', data: roomPayload, node: nodePayload, edge: edgePayload });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Admin: Edit Room No. / Data
app.put('/api/admin/rooms/:id', requireAdmin, async (req, res) => {
  try {
    const id = req.params.id;
    const updates = {};
    for (const k of ['roomNumber', 'name', 'category', 'description', 'floorId', 'verified']) {
      if (req.body && req.body[k] !== undefined) updates[k] = req.body[k];
    }

    if (isMongoConnected()) {
      const updated = await RoomModel.findOneAndUpdate(
        { $or: [{ roomId: id }, { nodeId: id }] },
        { $set: updates },
        { new: true }
      ).lean();
      if (!updated) return res.status(404).json({ success: false, error: 'Room not found in MongoDB.' });
      if (updates.name) {
        await NodeModel.updateOne({ nodeId: updated.nodeId }, { $set: { label: updates.name } });
      }
      return res.json({ success: true, source: 'mongodb', data: updated });
    }

    const loc = state.locations.find(l => l.id === id || l.nodeId === id);
    if (!loc) return res.status(404).json({ success: false, error: 'Room not found.' });
    Object.assign(loc, updates);
    const node = state.nodes.find(n => n.nodeId === loc.nodeId);
    if (node && updates.name) node.label = updates.name;
    res.json({ success: true, source: 'memory', data: loc });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Admin: Remove Room (+ its NavigationNode & connected Edges)
app.delete('/api/admin/rooms/:id', requireAdmin, async (req, res) => {
  try {
    const id = req.params.id;
    if (isMongoConnected()) {
      const removed = await RoomModel.findOneAndDelete({ $or: [{ roomId: id }, { nodeId: id }] }).lean();
      if (!removed) return res.status(404).json({ success: false, error: 'Room not found in MongoDB.' });
      await NodeModel.deleteOne({ nodeId: removed.nodeId });
      await EdgeModel.deleteMany({ $or: [{ from: removed.nodeId }, { to: removed.nodeId }] });
      return res.json({ success: true, source: 'mongodb', deletedRoomId: removed.roomId, deletedNodeId: removed.nodeId });
    }

    const idx = state.locations.findIndex(l => l.id === id || l.nodeId === id);
    if (idx === -1) return res.status(404).json({ success: false, error: 'Room not found.' });
    const [removed] = state.locations.splice(idx, 1);
    state.nodes = state.nodes.filter(n => n.nodeId !== removed.nodeId);
    state.edges = state.edges.filter(e => e.from !== removed.nodeId && e.to !== removed.nodeId);
    res.json({ success: true, source: 'memory', deletedRoomId: removed.id, deletedNodeId: removed.nodeId });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// --- EXISTING LOCATION, ROUTING, QR, BLE & ADMIN ENDPOINTS ---

app.get('/api/locations/search', async (req, res) => {
  const { q = '', category = '', buildingId = '', floorId = '' } = req.query;
  const term = String(q).trim().toLowerCase();
  const list = isMongoConnected() ? await RoomModel.find({}).lean() : state.locations;
  const matches = list.filter(loc => {
    if (category && loc.category.toLowerCase() !== String(category).toLowerCase()) return false;
    if (buildingId && loc.buildingId !== buildingId) return false;
    if (floorId && loc.floorId !== floorId) return false;
    if (!term) return true;
    return (
      loc.name.toLowerCase().includes(term) ||
      (loc.roomNumber || '').toLowerCase().includes(term) ||
      (loc.category || '').toLowerCase().includes(term) ||
      (loc.description || '').toLowerCase().includes(term)
    );
  });
  res.json({ success: true, count: matches.length, data: matches });
});

app.get('/api/locations', async (_req, res) => {
  const data = isMongoConnected() ? await RoomModel.find({}).lean() : state.locations;
  res.json({ success: true, count: data.length, data });
});

app.get('/api/locations/:id', async (req, res) => {
  const loc = isMongoConnected()
    ? await RoomModel.findOne({ $or: [{ roomId: req.params.id }, { nodeId: req.params.id }] }).lean()
    : state.locations.find(l => l.id === req.params.id || l.nodeId === req.params.id);
  if (!loc) return res.status(404).json({ success: false, error: 'Location not found.' });
  const media = state.media.filter(m => m.locationId === (loc.roomId || loc.id) && m.approved);
  res.json({ success: true, data: { ...loc, media } });
});

app.post('/api/routes/find', async (req, res) => {
  const { startNodeId, destinationNodeId, options = {} } = req.body || {};
  const floorNames = Object.fromEntries(state.floors.map(f => [f.floorId, f.name]));
  const graphInput = isMongoConnected()
    ? {
        ...state,
        nodes: await NodeModel.find({}).lean(),
        edges: await EdgeModel.find({}).lean(),
      }
    : state;
  const result = findRoute(graphInput, startNodeId, destinationNodeId, { ...options, floorNames });
  if (!result.success) return res.status(400).json(result);
  const routeId = `RT-${Date.now()}`;
  const record = { routeId, createdAt: new Date().toISOString(), ...result };
  state.routes.set(routeId, record);
  res.json(record);
});

app.get('/api/routes/:id', (req, res) => {
  const route = state.routes.get(req.params.id);
  if (!route) return res.status(404).json({ success: false, error: 'Route record not found.' });
  res.json({ success: true, data: route });
});

app.post('/api/checkpoints/scan', (req, res) => {
  const { checkpointId } = req.body || {};
  const cp = state.checkpoints.find(c => c.checkpointId.toLowerCase() === String(checkpointId || '').trim().toLowerCase());
  if (!cp) return res.status(404).json({ success: false, error: `Invalid QR checkpoint "${checkpointId}".` });
  res.json({ success: true, message: `You are near ${cp.label}.`, data: cp });
});

app.get('/api/checkpoints/:id', (req, res) => {
  const cp = state.checkpoints.find(c => c.checkpointId === req.params.id);
  if (!cp) return res.status(404).json({ success: false, error: 'Checkpoint not found.' });
  res.json({ success: true, data: cp });
});

app.get('/api/beacons', (_req, res) => res.json({ success: true, count: state.beacons.length, data: state.beacons }));

app.post('/api/beacons/register', requireAdmin, (req, res) => {
  const check = validateEntity('BLEBeacon', req.body || {});
  if (!check.valid) return res.status(400).json({ success: false, error: check.error });
  state.beacons.push(req.body);
  res.status(201).json({ success: true, data: req.body });
});

app.post('/api/admin/verify-map', requireAdmin, (_req, res) => {
  const report = validateGraph(state, OBSTACLES_BY_FLOOR);
  res.json({ success: report.valid, ...report });
});

const mapsDir = path.resolve(__dirname, '../frontend/public/maps');
if (fs.existsSync(mapsDir)) app.use('/maps', express.static(mapsDir));

const PORT = process.env.PORT || 5000;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  connectMongoDB().finally(() => {
    app.listen(PORT, () => {
      console.log(`SRIT Campus Navigator API listening on http://localhost:${PORT}`);
    });
  });
}

export default app;
