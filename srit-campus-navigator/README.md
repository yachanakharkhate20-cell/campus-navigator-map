# SRIT Campus Indoor & Outdoor Navigation Engine

Full-stack indoor + outdoor + multi-floor campus navigation platform for **Shri Ram Institute of Technology (SRIT), Madhotal, Jabalpur, Madhya Pradesh, India**.

## Architecture & Directory Structure

```
srit-campus-navigator/
├── shared/
│   ├── routingEngine.mjs     # Dijkstra & A* routing, turn-by-turn generator, obstacle collision validator
│   └── campusData.mjs        # Grounded SRIT B01 Ground Floor graph aligned to uploaded SVG + demo fixtures
├── backend/
│   ├── server.mjs            # Express REST API implementing all 17 endpoints
│   ├── middleware/auth.mjs   # Admin Bearer-token RBAC middleware
│   ├── models/schemas.mjs    # 14 core data model schemas & referential validators
│   └── package.json
├── frontend/
│   ├── public/maps/
│   │   ├── B01/ground.svg    # Exact imported SRIT Phase 1 Ground Floor schematic SVG
│   │   ├── B01/first.svg     # Awaiting-survey template
│   │   ├── B01/second.svg    # Awaiting-survey template
│   │   └── B02/ground.svg    # Awaiting-survey template
│   ├── src/
│   │   ├── App.jsx
│   │   ├── components/IndoorSvgViewer.jsx
│   │   └── components/OutdoorMap.jsx
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
└── tests/
    └── routing.test.mjs      # 13 automated Node.js tests covering all 12 routing scenarios + obstacle checks
```

## Quick Start (Local Development)

### 1. Run Automated Routing & Obstacle Tests (Zero Dependencies)
```bash
node --test tests/routing.test.mjs
```

### 2. Start the Backend REST API
```bash
cd backend
npm install
npm run dev
# Runs on http://localhost:5000 (default admin token: srit-admin-dev-token)
```

### 3. Start the React + Vite Frontend
```bash
cd frontend
npm install
npm run dev
# Runs on http://localhost:5173 (proxies /api -> http://localhost:5000)
```

## Data Verification & Survey Policy
- **Campus Center**: Verified at `23.20126°N, 79.91249°E` (SRIT, Near ITI, Madhotal, Jabalpur, MP 482002).
- **Building GPS Coordinates**: Default to `null` (`verified: false`) until surveyed on site.
- **Ground Floor Geometry (`B01-G`)**: Imported directly from `srit_ground_floor_schematic.svg` (`viewBox="0 0 1600 1080"`), preserving every room, corridor, staircase, and non-walkable inner garden.
- **Calibration & Distances**: Marked `verified: false` until corridor lengths are physically measured on campus and calibrated in the Admin Map Editor.
- **Upper Floors & Block 2**: Marked `awaiting_survey` by default; clearly labeled demo fixtures are available strictly for testing multi-floor and building-to-building routing.

## MongoDB Database Setup (Admin Add / Edit / Remove Rooms)
1. Start local MongoDB (`mongod`) or configure Atlas in `backend/.env` (see `backend/.env.example`):
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Seed all SRIT Ground, First, and Second Floor rooms, nodes, and edges into MongoDB:
   ```bash
   cd backend
   npm install
   npm run seed
   npm run dev
   ```
3. Admin Room CRUD Endpoints (Header `Authorization: Bearer srit-admin-dev-token`):
   - `GET /api/rooms` — List/filter rooms from MongoDB
   - `POST /api/admin/rooms` — Add a new room number, name, floor, node, and corridor edge
   - `PUT /api/admin/rooms/:id` — Update room number or details
   - `DELETE /api/admin/rooms/:id` — Remove room and clean up its navigation node/edges
