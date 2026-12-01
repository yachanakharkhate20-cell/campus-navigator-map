/**
 * Seed MongoDB with all SRIT Campus Rooms, Navigation Nodes, and Edges
 * Run: npm run seed
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectMongoDB } from '../config/db.mjs';
import { RoomModel, NodeModel, EdgeModel } from '../models/RoomModel.mjs';
import { LOCATIONS, NODES, EDGES } from '../../shared/campusData.mjs';

async function seed() {
  const connected = await connectMongoDB();
  if (!connected) {
    console.error('Cannot seed: MongoDB is not reachable. Start mongod or set MONGODB_URI in backend/.env');
    process.exit(1);
  }

  await RoomModel.deleteMany({});
  await NodeModel.deleteMany({});
  await EdgeModel.deleteMany({});

  const roomDocs = LOCATIONS.map(l => ({
    roomId: l.id,
    roomNumber: l.id.replace(/^LOC-/, ''),
    name: l.name,
    buildingId: l.buildingId,
    floorId: l.floorId,
    nodeId: l.nodeId,
    category: l.category || 'Classroom',
    description: l.description || l.desc || '',
    rect: l.rect || null,
    latitude: l.latitude ?? null,
    longitude: l.longitude ?? null,
    verified: Boolean(l.verified),
  }));

  await RoomModel.insertMany(roomDocs);
  await NodeModel.insertMany(NODES);
  await EdgeModel.insertMany(EDGES);

  console.log(`[Seed] Inserted ${roomDocs.length} rooms, ${NODES.length} nodes, and ${EDGES.length} edges into MongoDB.`);
  await mongoose.disconnect();
}

seed().catch(err => {
  console.error(err);
  process.exit(1);
});
