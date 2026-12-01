import React, { useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline } from 'react-leaflet';

/**
 * Outdoor Campus Map (React Leaflet + OpenStreetMap + Satellite Imagery)
 * Supports Satellite + Labels (Hybrid), Pure Satellite (Esri World Imagery), and OpenStreetMap Street layers.
 * Displays the verified SRIT Madhotal Campus center (23.20126, 79.91249).
 */
export default function OutdoorMap({ campusMeta, buildings, showDemoPins, onSelectBuilding }) {
  const [mapStyle, setMapStyle] = useState('hybrid');

  const center = [
    (campusMeta.verifiedMainEntrance?.latitude ?? campusMeta.verifiedCampusCenter.latitude),
    (campusMeta.verifiedMainEntrance?.longitude ?? campusMeta.verifiedCampusCenter.longitude),
  ];

  const visibleBuildings = buildings.filter(b =>
    (b.verified && b.latitude != null && b.longitude != null) ||
    (showDemoPins && b.demoLatitude != null && b.demoLongitude != null)
  );

  return (
    <div className="relative h-full w-full min-h-[480px] rounded-xl overflow-hidden border border-slate-200">
      {/* Satellite / Hybrid / OpenStreetMap Layer Switcher */}
      <div className="absolute top-3 right-3 z-[1000] flex gap-1 bg-white/95 p-1 rounded-lg shadow border border-slate-200">
        <button
          type="button"
          onClick={() => setMapStyle('hybrid')}
          className={`px-2.5 py-1 rounded text-xs font-semibold ${mapStyle === 'hybrid' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          Satellite + Labels
        </button>
        <button
          type="button"
          onClick={() => setMapStyle('satellite')}
          className={`px-2.5 py-1 rounded text-xs font-semibold ${mapStyle === 'satellite' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          Satellite
        </button>
        <button
          type="button"
          onClick={() => setMapStyle('osm')}
          className={`px-2.5 py-1 rounded text-xs font-semibold ${mapStyle === 'osm' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          OpenStreetMap
        </button>
      </div>

      <MapContainer center={center} zoom={18} maxZoom={19} className="h-full w-full">
        {mapStyle === 'osm' ? (
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
          />
        ) : (
          <>
            <TileLayer
              attribution="Imagery &copy; Esri World Imagery"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
            />
            {mapStyle === 'hybrid' && (
              <TileLayer
                attribution="Labels &copy; Esri"
                url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
                maxZoom={19}
              />
            )}
          </>
        )}

        {(campusMeta.verifiedSurveyPoints || []).map(pt => (
          <Marker key={pt.id} position={[pt.latitude, pt.longitude]}>
            <Popup>
              <div className="text-xs">
                <p className="font-bold text-slate-900">{pt.name}</p>
                <p className="text-slate-600">{pt.dms} ({pt.latitude}, {pt.longitude})</p>
                <p className="text-slate-600">Elevation: {pt.elevationMeters} m • Heading: {pt.headingDegrees}°</p>
                <p className="mt-1 text-emerald-700 font-semibold">Verified On-Site GPS Survey</p>
              </div>
            </Popup>
          </Marker>
        ))}

        {visibleBuildings.map(b => {
          const lat = b.verified ? b.latitude : b.demoLatitude;
          const lng = b.verified ? b.longitude : b.demoLongitude;
          return (
            <Marker key={b.buildingId} position={[lat, lng]}>
              <Popup>
                <div className="text-xs space-y-1">
                  <p className="font-bold text-slate-900">{b.buildingId} — {b.name}</p>
                  <p className={b.verified ? 'text-emerald-700' : 'text-amber-700 font-medium'}>
                    {b.verified ? 'Verified GPS Footprint' : 'SAMPLE DEMO PIN (Awaiting GPS Survey)'}
                  </p>
                  <button
                    type="button"
                    onClick={() => onSelectBuilding(b.buildingId)}
                    className="mt-1 px-2.5 py-1 bg-sky-600 text-white rounded text-xs font-medium"
                  >
                    Open Indoor Floor Plan
                  </button>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {showDemoPins && visibleBuildings.length >= 2 && (
          <Polyline
            positions={visibleBuildings.slice(0, 2).map(b => [b.demoLatitude, b.demoLongitude])}
            pathOptions={{ color: '#38bdf8', weight: 4, dashArray: '8 8' }}
          />
        )}
      </MapContainer>
    </div>
  );
}
