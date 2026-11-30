import { useEffect, useRef } from "react";
import L from "leaflet";

export interface LatLng { latitude: number; longitude: number }

/** OpenStreetMap + Leaflet (bundled, no map keys). The ambulance drives toward the patient (simulated). */
export default function LiveMap({ patient, ambulance, ambulanceLabel }: { patient: LatLng; ambulance: LatLng; ambulanceLabel: string }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current) return;
    const p: L.LatLngTuple = [patient.latitude, patient.longitude];
    let a: L.LatLngTuple = [ambulance.latitude, ambulance.longitude];
    const map = L.map(el.current, { zoomControl: true, attributionControl: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(map);
    L.circleMarker(p, { radius: 10, color: "#fff", weight: 3, fillColor: "#0284c7", fillOpacity: 1 })
      .addTo(map).bindTooltip("You", { permanent: true, direction: "top" });
    const amb = L.marker(a, { icon: L.divIcon({ className: "amb-icon", html: "🚑", iconSize: [28, 28] }) })
      .addTo(map).bindTooltip(ambulanceLabel, { direction: "top" });
    const line = L.polyline([a, p], { color: "#14b8a6", weight: 4, dashArray: "8 8" }).addTo(map);
    map.fitBounds(L.latLngBounds([p, a]).pad(0.35));
    const timer = setInterval(() => {
      a = [a[0] + (p[0] - a[0]) * 0.03, a[1] + (p[1] - a[1]) * 0.03];
      amb.setLatLng(a);
      line.setLatLngs([a, p]);
    }, 1500);
    return () => { clearInterval(timer); map.remove(); };
  }, [patient.latitude, patient.longitude, ambulance.latitude, ambulance.longitude, ambulanceLabel]);
  return <div ref={el} className="h-full min-h-[320px] w-full rounded-2xl bg-sky-100" />;
}
