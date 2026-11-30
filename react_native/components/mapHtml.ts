// Self-contained Leaflet + OpenStreetMap page. Used by LiveMap (WebView on phones, iframe on web),
// so no Google Maps key is needed on either platform. The ambulance moves toward the patient (simulated).

export interface LatLng {
  latitude: number
  longitude: number
}

export function buildMapHtml(patient: LatLng, ambulance: LatLng, labels: { patient: string; ambulance: string }): string {
  const data = JSON.stringify({ patient, ambulance, labels })
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>html,body,#map{height:100%;margin:0;background:#e0f2fe}
.amb{font-size:26px;line-height:26px;text-align:center;filter:drop-shadow(0 2px 2px rgba(0,0,0,.4))}
#offline{display:none;position:absolute;inset:0;align-items:center;justify-content:center;font:14px sans-serif;color:#0c4a6e;text-align:center;padding:16px}</style>
</head><body><div id="map"></div><div id="offline">Map needs an internet connection.</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
var D=${data};
if(typeof L==='undefined'){document.getElementById('offline').style.display='flex';}
else{
var p=[D.patient.latitude,D.patient.longitude], a=[D.ambulance.latitude,D.ambulance.longitude];
var map=L.map('map',{zoomControl:true,attributionControl:true});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(map);
L.circleMarker(p,{radius:10,color:'#fff',weight:3,fillColor:'#2563eb',fillOpacity:1}).addTo(map).bindTooltip(D.labels.patient,{permanent:true,direction:'top'});
var amb=L.marker(a,{icon:L.divIcon({className:'amb',html:'&#128657;',iconSize:[28,28]})}).addTo(map).bindTooltip(D.labels.ambulance,{direction:'top'});
var line=L.polyline([a,p],{color:'#14b8a6',weight:4,dashArray:'8 8'}).addTo(map);
map.fitBounds(L.latLngBounds([p,a]).pad(0.35));
setInterval(function(){
  a=[a[0]+(p[0]-a[0])*0.03,a[1]+(p[1]-a[1])*0.03];
  amb.setLatLng(a); line.setLatLngs([a,p]);
},1500);
}
</script></body></html>`
}
