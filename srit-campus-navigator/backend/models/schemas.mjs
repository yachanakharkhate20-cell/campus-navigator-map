/**
 * Database Models & Schema Definitions (14 Core Entities)
 * Compatible with MongoDB / Mongoose and JSON store validation.
 */

export const MODEL_DEFINITIONS = {
  Building: {
    fields: ['buildingId', 'name', 'shortName', 'latitude', 'longitude', 'verified', 'surveyNote', 'floorsCount'],
    required: ['buildingId', 'name'],
  },
  Floor: {
    fields: ['floorId', 'buildingId', 'level', 'name', 'svgPath', 'viewBox', 'status', 'verified'],
    required: ['floorId', 'buildingId', 'level', 'name'],
  },
  Room: {
    fields: ['roomId', 'buildingId', 'floorId', 'nodeId', 'name', 'category', 'rect', 'verified'],
    required: ['roomId', 'buildingId', 'floorId', 'name'],
  },
  Location: {
    fields: ['id', 'nodeId', 'buildingId', 'floorId', 'name', 'category', 'description', 'facilities', 'mediaIds', 'verified'],
    required: ['id', 'nodeId', 'buildingId', 'floorId', 'name'],
  },
  MapAsset: {
    fields: ['assetId', 'floorId', 'svgPath', 'viewBox', 'scaleMetersPerSvgUnit', 'calibrated', 'version'],
    required: ['assetId', 'floorId', 'svgPath'],
  },
  NavigationNode: {
    fields: ['nodeId', 'buildingId', 'floorId', 'type', 'x', 'y', 'label', 'isDemo'],
    required: ['nodeId', 'buildingId', 'floorId', 'type'],
  },
  NavigationEdge: {
    fields: ['edgeId', 'from', 'to', 'distanceMeters', 'accessible', 'type', 'oneWay', 'blocked', 'restricted', 'verified'],
    required: ['edgeId', 'from', 'to'],
  },
  VerticalConnection: {
    fields: ['connectionId', 'fromNode', 'toNode', 'type', 'distanceMeters', 'accessible', 'verified'],
    required: ['connectionId', 'fromNode', 'toNode', 'type'],
  },
  QRCheckpoint: {
    fields: ['checkpointId', 'buildingId', 'floorId', 'nodeId', 'label', 'verified'],
    required: ['checkpointId', 'buildingId', 'floorId', 'nodeId'],
  },
  BLEBeacon: {
    fields: ['beaconId', 'uuid', 'major', 'minor', 'buildingId', 'floorId', 'nodeId', 'txPower', 'verified'],
    required: ['beaconId', 'buildingId', 'floorId', 'nodeId'],
  },
  Media: {
    fields: ['mediaId', 'locationId', 'type', 'url', 'caption', 'approved', 'uploadedBy', 'createdAt'],
    required: ['mediaId', 'locationId', 'type', 'url'],
  },
  User: {
    fields: ['userId', 'name', 'email', 'role', 'passwordHash', 'createdAt'],
    required: ['userId', 'email', 'role'],
  },
  NavigationHistory: {
    fields: ['routeId', 'userId', 'startNodeId', 'destinationNodeId', 'algorithm', 'totalDistanceMeters', 'createdAt'],
    required: ['routeId', 'startNodeId', 'destinationNodeId'],
  },
  MapVersion: {
    fields: ['versionId', 'status', 'notes', 'publishedBy', 'createdAt', 'publishedAt'],
    required: ['versionId', 'status'],
  },
};

export function validateEntity(modelName, payload) {
  const def = MODEL_DEFINITIONS[modelName];
  if (!def) return { valid: false, error: `Unknown model: ${modelName}` };
  for (const field of def.required) {
    if (payload[field] === undefined || payload[field] === null || payload[field] === '') {
      return { valid: false, error: `Missing required field "${field}" for ${modelName}` };
    }
  }
  return { valid: true };
}
