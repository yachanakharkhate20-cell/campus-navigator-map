import mongoose from 'mongoose';

const RectSchema = new mongoose.Schema(
  {
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  { _id: false }
);

const RoomSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, unique: true, trim: true, index: true },
    roomNumber: { type: String, trim: true, default: '' },
    name: { type: String, required: true, trim: true },
    buildingId: { type: String, required: true, default: 'B01', index: true },
    floorId: { type: String, required: true, enum: ['B01-G', 'B01-F', 'B01-S', 'B02-G', 'OUTDOOR'], index: true },
    nodeId: { type: String, required: true, unique: true, trim: true },
    category: {
      type: String,
      required: true,
      enum: ['Classroom', 'Lab', 'Office', 'Hall', 'Washroom', 'Facility', 'Entrance', 'Outdoor'],
      default: 'Classroom',
    },
    description: { type: String, default: '' },
    rect: { type: RectSchema, default: null },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    verified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const NavigationNodeSchema = new mongoose.Schema(
  {
    nodeId: { type: String, required: true, unique: true, trim: true, index: true },
    buildingId: { type: String, required: true, default: 'B01' },
    floorId: { type: String, required: true, index: true },
    type: { type: String, required: true, enum: ['room', 'junction', 'staircase', 'lift', 'entrance', 'outdoor'] },
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    label: { type: String, required: true },
  },
  { timestamps: true }
);

const NavigationEdgeSchema = new mongoose.Schema(
  {
    edgeId: { type: String, required: true, unique: true, trim: true, index: true },
    from: { type: String, required: true, index: true },
    to: { type: String, required: true, index: true },
    distanceMeters: { type: Number, default: null },
    accessible: { type: Boolean, default: true },
    type: { type: String, default: 'corridor' },
    blocked: { type: Boolean, default: false },
    verified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const RoomModel = mongoose.models.Room || mongoose.model('Room', RoomSchema);
export const NodeModel = mongoose.models.NavigationNode || mongoose.model('NavigationNode', NavigationNodeSchema);
export const EdgeModel = mongoose.models.NavigationEdge || mongoose.model('NavigationEdge', NavigationEdgeSchema);
