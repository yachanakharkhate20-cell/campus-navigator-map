import React, { useState } from 'react';

/**
 * Reusable Interactive SVG Floor-Plan Viewer
 * Loads exact floor plan SVGs from /maps/<building>/<floor>.svg and overlays
 * clickable room regions, navigation graph, QR checkpoints, and animated Dijkstra/A* routes.
 */
export default function IndoorSvgViewer({
  floor,
  locations,
  nodes,
  edges,
  route,
  activeStartId,
  activeDestId,
  showGraph,
  onSelectLocation,
}) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  const floorRouteNodes = (route?.path || []).filter(n => n.floorId === floor.floorId);
  const polylinePoints = floorRouteNodes.map(n => `${n.x},${n.y}`).join(' ');
  const nodeMap = new Map(nodes.map(n => [n.nodeId, n]));

  return (
    <div className="relative h-full w-full bg-slate-100 rounded-xl overflow-hidden border border-slate-200 select-none">
      <div className="absolute top-3 right-3 z-10 flex gap-1.5 bg-white/95 p-1.5 rounded-lg shadow border border-slate-200">
        <button onClick={() => setScale(s => Math.min(2.8, +(s + 0.25).toFixed(2)))} className="px-2.5 py-1 text-sm font-bold bg-slate-100 hover:bg-slate-200 rounded">+</button>
        <button onClick={() => setScale(s => Math.max(0.6, +(s - 0.25).toFixed(2)))} className="px-2.5 py-1 text-sm font-bold bg-slate-100 hover:bg-slate-200 rounded">-</button>
        <button onClick={() => { setScale(1); setOffset({ x: 0, y: 0 }); }} className="px-2.5 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 rounded">Reset</button>
      </div>

      <div
        className="w-full h-full cursor-grab active:cursor-grabbing flex items-center justify-center"
        onPointerDown={e => { setDragging(true); setDragStart({ x: e.clientX - offset.x, y: e.clientY - offset.y }); }}
        onPointerMove={e => { if (dragging) setOffset({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y }); }}
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => setDragging(false)}
      >
        <svg
          viewBox="0 0 1600 1080"
          className="w-full h-full max-h-[680px]"
          style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, transition: dragging ? 'none' : 'transform 0.15s ease-out' }}
        >
          <image href={floor.svgPath} x="0" y="0" width="1600" height="1080" />

          {/* Clickable room hitboxes */}
          {locations.filter(l => l.floorId === floor.floorId && l.rect).map(loc => {
            const isStart = loc.nodeId === activeStartId;
            const isDest = loc.nodeId === activeDestId;
            return (
              <rect
                key={loc.id}
                x={loc.rect.x}
                y={loc.rect.y}
                width={loc.rect.width}
                height={loc.rect.height}
                fill={isDest ? 'rgba(2,132,199,0.28)' : isStart ? 'rgba(16,185,129,0.28)' : 'transparent'}
                stroke={isDest ? '#0284c7' : isStart ? '#10b981' : 'transparent'}
                strokeWidth="4"
                className="cursor-pointer hover:fill-sky-500/20 transition-colors"
                onClick={() => onSelectLocation(loc)}
              >
                <title>{loc.name} ({loc.category})</title>
              </rect>
            );
          })}

          {/* Optional Graph Overlay */}
          {showGraph && edges.map(e => {
            const a = nodeMap.get(e.from);
            const b = nodeMap.get(e.to);
            if (!a || !b || a.floorId !== floor.floorId || b.floorId !== floor.floorId) return null;
            return (
              <line
                key={e.edgeId}
                x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                stroke={e.blocked ? '#ef4444' : '#94a3b8'}
                strokeWidth={e.blocked ? 5 : 2.5}
                strokeDasharray={e.blocked ? '6 4' : undefined}
              />
            );
          })}

          {/* Animated Route Line */}
          {floorRouteNodes.length >= 2 && (
            <>
              <polyline points={polylinePoints} fill="none" stroke="#0284c7" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" opacity="0.25" />
              <polyline points={polylinePoints} fill="none" stroke="#0284c7" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" className="route-animated" />
            </>
          )}

          {/* Start & Destination Markers */}
          {floorRouteNodes.length > 0 && (
            <>
              <circle cx={floorRouteNodes[0].x} cy={floorRouteNodes[0].y} r="14" fill="#10b981" stroke="#fff" strokeWidth="4" />
              <circle cx={floorRouteNodes[floorRouteNodes.length - 1].x} cy={floorRouteNodes[floorRouteNodes.length - 1].y} r="14" fill="#0284c7" stroke="#fff" strokeWidth="4" />
            </>
          )}
        </svg>
      </div>
    </div>
  );
}
