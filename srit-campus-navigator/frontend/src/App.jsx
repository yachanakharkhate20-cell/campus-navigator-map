import React, { useMemo, useState } from 'react';
import OutdoorMap from './components/OutdoorMap.jsx';
import IndoorSvgViewer from './components/IndoorSvgViewer.jsx';
import {
  CAMPUS_META,
  BUILDINGS,
  FLOORS,
  LOCATIONS,
  NODES,
  EDGES,
  VERTICAL_CONNECTIONS,
  CALIBRATIONS,
  QR_CHECKPOINTS,
} from '../../shared/campusData.mjs';
import { findRoute } from '../../shared/routingEngine.mjs';

export default function App() {
  const [viewMode, setViewMode] = useState('indoor');
  const [floorId, setFloorId] = useState('B01-G');
  const [startNodeId, setStartNodeId] = useState('B01-G-ENT-MAIN');
  const [destNodeId, setDestNodeId] = useState('B01-G-CHEM');
  const [algorithm, setAlgorithm] = useState('dijkstra');
  const [accessibleOnly, setAccessibleOnly] = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const [showGraph, setShowGraph] = useState(false);
  const [search, setSearch] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [qrMessage, setQrMessage] = useState('');

  const graph = useMemo(
    () => ({ buildings: BUILDINGS, floors: FLOORS, calibrations: CALIBRATIONS, nodes: NODES, edges: EDGES, verticalConnections: VERTICAL_CONNECTIONS }),
    []
  );

  const floorNames = useMemo(() => Object.fromEntries(FLOORS.map(f => [f.floorId, f.name])), []);
  const currentFloor = FLOORS.find(f => f.floorId === floorId) || FLOORS[0];

  const route = useMemo(
    () => findRoute(graph, startNodeId, destNodeId, { algorithm, accessibleOnly, includeDemo: showDemo, floorNames }),
    [graph, startNodeId, destNodeId, algorithm, accessibleOnly, showDemo, floorNames]
  );

  const filteredLocations = LOCATIONS.filter(l => {
    if (!showDemo && l.isDemo) return false;
    return l.name.toLowerCase().includes(search.trim().toLowerCase());
  });

  const handleQrScan = () => {
    const cp = QR_CHECKPOINTS.find(c => c.checkpointId.toLowerCase() === qrInput.trim().toLowerCase());
    if (!cp) {
      setQrMessage('Invalid QR checkpoint ID. Try QR-B01-G-001 through QR-B01-G-008.');
      return;
    }
    setStartNodeId(cp.nodeId);
    setFloorId(cp.floorId);
    setViewMode('indoor');
    setQrMessage(`You are near ${cp.label}. Route recalculated from checkpoint.`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-slate-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-bold tracking-tight">SRIT Campus Navigator</h1>
          <p className="text-xs text-slate-300">{CAMPUS_META.institution} • Jabalpur, MP</p>
        </div>
        <div className="flex items-center gap-2">
          <a href="https://sritgroup.net/" target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600/20 text-sky-300 border border-sky-400/30 hover:bg-sky-600/30">sritgroup.net ↗</a>
          <button onClick={() => setViewMode('indoor')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${viewMode === 'indoor' ? 'bg-sky-500 text-white' : 'bg-slate-800 text-slate-200'}`}>Indoor Map</button>
          <button onClick={() => setViewMode('outdoor')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${viewMode === 'outdoor' ? 'bg-sky-500 text-white' : 'bg-slate-800 text-slate-200'}`}>Outdoor Map</button>
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        <section className="lg:col-span-3 bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search rooms, labs, offices..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />

          <div className="space-y-2 text-xs">
            <label className="block font-semibold text-slate-700">Start Location</label>
            <select value={startNodeId} onChange={e => setStartNodeId(e.target.value)} className="w-full p-2 border rounded-lg">
              {filteredLocations.map(l => <option key={l.id} value={l.nodeId}>{l.name}</option>)}
            </select>

            <label className="block font-semibold text-slate-700 mt-2">Destination</label>
            <select value={destNodeId} onChange={e => setDestNodeId(e.target.value)} className="w-full p-2 border rounded-lg">
              {filteredLocations.map(l => <option key={l.id} value={l.nodeId}>{l.name}</option>)}
            </select>

            <div className="flex items-center justify-between pt-2">
              <select value={algorithm} onChange={e => setAlgorithm(e.target.value)} className="p-1.5 border rounded">
                <option value="dijkstra">Dijkstra (Baseline)</option>
                <option value="astar">A* (Heuristic)</option>
              </select>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={accessibleOnly} onChange={e => setAccessibleOnly(e.target.checked)} />
                Accessible
              </label>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 space-y-2">
            <p className="text-xs font-semibold text-slate-700">QR Checkpoint Fallback</p>
            <div className="flex gap-1.5">
              <input value={qrInput} onChange={e => setQrInput(e.target.value)} placeholder="QR-B01-G-002" className="flex-1 px-2.5 py-1.5 text-xs border rounded-lg" />
              <button onClick={handleQrScan} className="px-3 py-1.5 bg-sky-600 text-white text-xs font-semibold rounded-lg">Scan</button>
            </div>
            {qrMessage && <p className="text-xs text-emerald-700">{qrMessage}</p>}
          </div>
        </section>

        <section className="lg:col-span-6 flex flex-col gap-3">
          {viewMode === 'indoor' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200">
                <div className="flex gap-1.5">
                  {FLOORS.filter(f => f.buildingId === 'B01').map(f => (
                    <button
                      key={f.floorId}
                      onClick={() => setFloorId(f.floorId)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${floorId === f.floorId ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
                <label className="text-xs flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={showGraph} onChange={e => setShowGraph(e.target.checked)} />
                  Graph Overlay
                </label>
              </div>
              <IndoorSvgViewer
                floor={currentFloor}
                locations={LOCATIONS}
                nodes={NODES}
                edges={EDGES}
                route={route}
                activeStartId={startNodeId}
                activeDestId={destNodeId}
                showGraph={showGraph}
                onSelectLocation={loc => setDestNodeId(loc.nodeId)}
              />
            </>
          ) : (
            <OutdoorMap
              campusMeta={CAMPUS_META}
              buildings={BUILDINGS}
              showDemoPins={showDemo}
              onSelectBuilding={() => { setFloorId('B01-G'); setViewMode('indoor'); }}
            />
          )}
        </section>

        <section className="lg:col-span-3 bg-white rounded-xl border border-slate-200 p-4 space-y-3 overflow-y-auto max-h-[740px]">
          <h2 className="text-sm font-bold text-slate-900">Route & Directions</h2>
          {route.success ? (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 bg-slate-50 rounded-lg border">
                  <p className="text-slate-500">Distance</p>
                  <p className="text-base font-bold text-slate-900">{route.totalDistanceMeters} m</p>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg border">
                  <p className="text-slate-500">Est. Time</p>
                  <p className="text-base font-bold text-slate-900">{route.estimatedWalkingMinutes} min</p>
                </div>
              </div>
              {route.hasUnverifiedDistances && (
                <p className="text-[11px] bg-amber-50 border border-amber-200 text-amber-800 p-2 rounded-lg">
                  Unverified schematic distances (placeholder calibration). Measure corridors on site before publishing.
                </p>
              )}
              <ol className="space-y-2 text-xs text-slate-700 list-decimal pl-4">
                {route.instructions.map(step => (
                  <li key={step.step} className="leading-relaxed">{step.text}</li>
                ))}
              </ol>
            </>
          ) : (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {route.error}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
