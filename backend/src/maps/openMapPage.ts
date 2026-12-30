// Static map page shared by the browser iframe and Expo Go WebView.
// Venue data arrives from the parent app; this page never receives auth/contact data.
export function openMapPage() {
  const tileUrl =
    process.env.OSM_TILE_URL ||
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  if (!tileUrl.startsWith("https://"))
    throw new Error("OSM_TILE_URL must use HTTPS.");
  const tile = JSON.stringify(tileUrl).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="anonymous">
<style>.theme-light body,.theme-light #map{background:#f7f8f5}.theme-light #status{background:#fff;color:#17251d}.theme-light .leaflet-tile-pane{filter:none}.theme-light .leaflet-control-attribution{background:#fff!important;color:#526057}.theme-light .leaflet-control-attribution a{color:#a83c12}.theme-light .leaflet-bar a{background:#fff;color:#17251d}.theme-light .leaflet-bar a:hover{background:#ecefe8}</style>
<style>html,body,#map{height:100%;width:100%;margin:0;background:#141518;font:13px system-ui}#status{position:absolute;z-index:1000;top:8px;left:45px;right:8px;background:#141518;color:#fff;padding:8px;border-radius:8px}.leaflet-tile-pane{filter:invert(100%) hue-rotate(180deg) brightness(.85) contrast(.9)}.leaflet-control-attribution{font-size:10px;background:#202126!important;color:#ddd}.leaflet-control-attribution a{color:#ffac83}.leaflet-bar a{background:#202126;color:#fff}.leaflet-bar a:hover{background:#35363b}.pin{box-sizing:border-box;width:100%;height:100%;border-radius:50%;background:#E85D26;border:2px solid #fff;color:#0C0D0E;font-weight:800;display:flex;align-items:center;justify-content:center}.card{display:flex;flex-direction:column;gap:4px;font:13px system-ui;color:#17251d}.card strong{font-size:14px}.card button{margin-top:4px;min-height:40px;border:0;border-radius:20px;background:#E85D26;color:#0C0D0E;font-weight:800;font-size:13px}</style></head><body><div id="map" aria-label="OpenStreetMap venues"></div><div id="status">Loading OpenStreetMap…</div>
<script>
function send(data){data.source='maidaan-open-map';if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify(data));else if(window.parent!==window)window.parent.postMessage(data,'*');}
function fail(message){document.getElementById('status').textContent=message;send({kind:'error',message:message});}
</script>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin="anonymous" onerror="fail('Unable to load the map library. Check your connection or choose Google Maps.')"></script>
<script>
if(window.L){
  var map=L.map('map',{fadeAnimation:false}).setView([31.5204,74.3587],12),layers=L.layerGroup().addTo(map),canPick=false;
  var tiles=L.tileLayer(${tile},{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'}).addTo(map);
  var loadedTiles=0,failedTiles=0;
  var tileTimeout=setTimeout(function(){if(!loadedTiles)fail('OpenStreetMap tiles did not load.');},20000);
  tiles.on('loading',function(){loadedTiles=0;failedTiles=0;});
  tiles.on('tileload',function(){loadedTiles++;clearTimeout(tileTimeout);});
  tiles.on('tileerror',function(){failedTiles++;});
  tiles.on('load',function(){if(!loadedTiles&&failedTiles){fail('OpenStreetMap is unavailable.');return;}document.getElementById('status').style.display='none';});
  tiles.on('tileerror',function(){document.getElementById('status').textContent='Some map tiles could not load. Check your connection.';document.getElementById('status').style.display='block';});
  var points=[],shown='';
  function text(tag,value){var el=document.createElement(tag);el.textContent=String(value);return el;}
  function pin(count){return L.divIcon({className:'',html:'<div class="pin'+(count>1?' group':'')+'">'+(count>1?count:'')+'</div>',iconSize:count>1?[34,34]:[24,24]});}
  function card(point){
    var box=document.createElement('div');box.className='card';box.appendChild(text('strong',point.title||'Venue'));
    if(point.area)box.appendChild(text('span',point.area));
    if(point.sports)box.appendChild(text('span',point.sports));
    var open=text('button','View venue');open.onclick=function(){send({kind:'select',id:point.id});};box.appendChild(open);
    return box;
  }
  // Pins closer than 40 pixels are shown as one numbered pin. Tapping it zooms in on them.
  function draw(){
    layers.clearLayers();
    var groups=[],zoom=map.getZoom();
    points.forEach(function(point){
      var at=map.project([point.latitude,point.longitude],zoom);
      var near=zoom<17&&!canPick&&groups.find(function(group){return group.at.distanceTo(at)<40;});
      if(near)near.points.push(point);else groups.push({at:at,points:[point]});
    });
    groups.forEach(function(group){
      var many=group.points.length>1,first=group.points[0];
      var spots=group.points.map(function(p){return [p.latitude,p.longitude];});
      var name=many?group.points.length+' venues here':String(first.title||'Venue');
      var marker=L.marker(many?L.latLngBounds(spots).getCenter():spots[0],{icon:pin(spots.length),title:name,alt:name}).addTo(layers);
      if(many)marker.on('click',function(){map.fitBounds(spots,{padding:[50,50],maxZoom:17,animate:false});});
      else if(!canPick)marker.bindPopup(card(first));
    });
  }
  map.on('zoomend',draw);
  window.maidaanMapUpdate=function(data){
    if(!data||!Array.isArray(data.points))return;
    document.documentElement.classList.toggle('theme-light',data.theme==='light');
    canPick=!!data.canPick;
    points=data.points.filter(function(p){return Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;});
    var spots=points.map(function(p){return [p.latitude,p.longitude];});
    var box=Array.isArray(data.box)&&data.box.length===4&&data.box.every(Number.isFinite)?[[data.box[0],data.box[1]],[data.box[2],data.box[3]]]:null;
    var view=JSON.stringify([spots,box,data.center]);
    // A pin placed by hand must not move the map while it is in view.
    var stays=view===shown||(canPick&&spots.length&&shown&&map.getBounds().contains(spots[0]));
    shown=view;
    if(!stays){
      if(canPick&&spots.length)map.setView(spots[0],15,{animate:false});
      else if(box)map.fitBounds(box,{padding:[20,20],maxZoom:16,animate:false});
      else if(spots.length>1)map.fitBounds(spots,{padding:[35,35],maxZoom:15,animate:false});
      else if(spots.length)map.setView(spots[0],14,{animate:false});
      else if(data.center)map.setView([data.center.latitude,data.center.longitude],12,{animate:false});
    }
    draw();
  };
  map.on('click',function(event){if(canPick)send({kind:'pick',latitude:event.latlng.lat,longitude:event.latlng.lng});});
  window.addEventListener('message',function(event){if(event.source===window.parent&&event.data&&event.data.kind==='maidaan-map-update')window.maidaanMapUpdate(event.data);});
  send({kind:'ready'});
}
</script></body></html>`;
}
