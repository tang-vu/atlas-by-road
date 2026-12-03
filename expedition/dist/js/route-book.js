import {surveyTrack} from './map-drive.js';
import {drawRoute} from './maps.js';
import {drawRouteProfile} from './route-profile.js';

const xml = text => String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function surveyPosition(scene,track,fraction,samples) {
  const f=Math.max(0,Math.min(1,Number.isFinite(fraction)?fraction:0));
  const distance=track.total*f, p=track.at(distance);
  const [west,south,east,north]=scene.bounds,u=p.x/scene.size[0],v=p.y/scene.size[1];
  let height=null;
  if (samples?.length===81) {
    const i=f*80,lo=Math.floor(i),hi=Math.min(lo+1,80);
    height=Math.round(samples[lo]+(samples[hi]-samples[lo])*(i-lo));
  }
  return {u,v,heading:p.heading,bearing:(Math.round(p.heading*180/Math.PI)+360)%360,
    lat:north-v*(north-south),lon:west+u*(east-west),distance,height};
}
export function surveyParam(params) {
  if (params.getAll('at').length!==1) return null;
  const value=params.get('at');
  return /^(?:0|[1-9]\d?|100)(?:\.(?:25|5|75))?$/.test(value) && Number(value)<=100 ? Number(value) : null;
}
export function routeGpx(scene,place,point,language) {
  const en=language==='en', name=xml(place.name);
  const road=scene.sources.some(s=>s.name.includes('OpenStreetMap road geometry'));
  const desc=en?'Virtual route in Atlas by Road. The waypoint marks the selected position in the game.':
    'Tuyến mô phỏng trong Atlas by Road. Điểm đánh dấu là vị trí đã chọn trong trò chơi.';
  const credit=road?' © OpenStreetMap contributors · Open Database License 1.0.':'';
  const link=road?'<link href="https://www.openstreetmap.org/copyright"><text>OpenStreetMap · ODbL</text></link>':'';
  const track=scene.route.map(([lon,lat])=>'      <trkpt lat="'+lat+'" lon="'+lon+'"/>').join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="Atlas by Road">\n'+
    '  <metadata><name>'+name+'</name><desc>'+xml(desc+credit)+'</desc>'+link+'</metadata>\n'+
    '  <wpt lat="'+point.lat.toFixed(7)+'" lon="'+point.lon.toFixed(7)+'"><name>'+name+' · '+Math.round(point.distance)+' m</name></wpt>\n'+
    '  <trk><name>'+name+'</name><type>'+scene.vehicle+'</type><trkseg>\n'+track+'\n    </trkseg></trk>\n</gpx>\n';
}
let profileRequest;
function readProfiles() {
  profileRequest??=fetch('data/route-profiles.json').then(r=>{if(!r.ok)throw Error();return r.json()}).catch(e=>{profileRequest=null;throw e});
  return profileRequest;
}
export function attachRouteBook({map,scene,place,en,initial=null,visit}) {
  const t=(vi,english)=>en?english:vi, lang=en?'en':'vi';
  const fmt=(n,digits=0)=>n.toLocaleString(lang,{maximumFractionDigits:digits,minimumFractionDigits:digits});
  const details=document.createElement('details');details.id='route-book';
  details.innerHTML='<summary>'+t('Khảo sát tuyến và độ cao','Inspect route and elevation')+'</summary><div class="route-book-body">'+
    '<label for="survey-position">'+t('Vị trí trên tuyến','Position on route')+'</label><input id="survey-position" type="range" min="0" max="100" step="0.25" value="0">'+
    '<output id="survey-readout" for="survey-position"></output><canvas id="survey-profile" role="img"></canvas>'+
    '<p id="survey-ground"></p><div id="survey-extremes" hidden><button type="button" class="outline" data-extreme="min">'+t('Điểm thấp nhất','Lowest sample')+
    '</button><button type="button" class="outline" data-extreme="max">'+t('Điểm cao nhất','Highest sample')+'</button></div>'+
    '<div class="region-actions"><button type="button" id="survey-go" class="primary">'+t('Khám phá từ điểm này','Explore from this point')+'</button>'+
    '<a id="survey-share" class="outline" href="#">'+t('Chia sẻ vị trí này','Share this position')+'</a>'+
    '<button type="button" id="survey-gpx" class="outline">'+t('Tải tuyến GPX','Download GPX track')+'</button></div>'+
    '<p id="survey-message" role="status"></p><input id="survey-url" readonly hidden aria-label="'+t('Liên kết vị trí','Position link')+'"></div>';
  map.after(details);
  const q=s=>details.querySelector(s), slider=q('#survey-position'), canvas=q('canvas'), track=surveyTrack(scene);
  let samples=null,loading=false,point, frame=0;
  slider.value=String(initial??0);
  function render() {
    if(!details.isConnected || !details.open)return;
    const fraction=Number(slider.value)/100;
    point=surveyPosition(scene,track,fraction,samples);
    const progress=Number(slider.value).toLocaleString(lang)+'% · '+fmt(point.distance)+' / '+fmt(track.total)+' m';
    const position=progress+' · '+point.lat.toFixed(5)+'°, '+point.lon.toFixed(5)+'° · '+t('Hướng ','Bearing ')+point.bearing+'°';
    const surface=scene.vehicle==='boat'?t('mặt nước mô phỏng','modelled water surface'):t('độ cao địa hình','terrain elevation');
    slider.setAttribute('aria-valuetext',position+(point.height===null?'':' · '+surface+' '+fmt(point.height)+' m'));
    q('output').textContent=position;
    drawRoute(map,scene,point);
    const url=new URL('./',location.href);url.searchParams.set('place',place.id);url.searchParams.set('at',slider.value);url.searchParams.set('lang',lang);q('#survey-share').href=url;
    canvas.hidden=!samples;
    if (!samples) return;
    drawRouteProfile(canvas,samples,fraction,{en,water:scene.vehicle==='boat'});
    const range=fmt(Math.min(...samples))+'–'+fmt(Math.max(...samples))+' m';
    const label=(scene.vehicle==='boat'?t('Mặt nước mô phỏng của tuyến','Modelled water surface along the route'):
      t('Độ cao địa hình tại điểm chọn','Terrain elevation at this point'))+' · '+fmt(point.height)+' m';
    canvas.setAttribute('aria-label',label+' · '+range);
    q('#survey-ground').textContent=scene.vehicle==='boat'
      ? label
      : label+' · '+t('Khoảng độ cao dọc tuyến','Sampled route range')+' '+range+
        (scene.vehicle==='plane'?t('. Đồ thị mô tả mặt đất bên dưới đường bay.','. The profile follows the ground beneath the flight path.'):'');
    q('#survey-extremes').hidden=Math.min(...samples)===Math.max(...samples);
  }
  async function open() {
    render();if(samples||loading)return;
    loading=true;q('#survey-ground').textContent=t('Đang mở dữ liệu địa hình…','Loading terrain samples…');
    try {
      const data=await readProfiles(), row=data[place.id];
      if (!Array.isArray(row)||row.length!==81||!row.every(Number.isFinite))throw Error();
      samples=row;render();
    } catch {q('#survey-ground').textContent=t('Chưa tải được độ cao. Vẫn có thể khảo sát vị trí và tải tuyến.','Terrain samples are unavailable. The position readout and track download still work.');}
    finally {loading=false;}
  }
  slider.oninput=()=>{q('#survey-url').hidden=true;q('#survey-message').textContent='';render()};
  q('#survey-go').onclick=()=>visit(Number(slider.value));
  details.ontoggle=()=>{if(details.open)open();else drawRoute(map,scene)};
  details.addEventListener('click',e=>{
    const b=e.target.closest('[data-extreme]');
    if(!b||!samples)return;
    const value=(b.dataset.extreme==='min'?Math.min:Math.max)(...samples);
    slider.value=String(samples.indexOf(value)*1.25);slider.oninput();
  });
  q('#survey-share').onclick=async e=>{
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    e.preventDefault();const url=e.currentTarget.href;
    try {await navigator.clipboard.writeText(url);q('#survey-message').textContent=t('Đã chép liên kết vị trí.','Position link copied.');}
    catch {const field=q('#survey-url');field.value=url;field.hidden=false;field.focus();field.select();}
  };
  q('#survey-gpx').onclick=()=>{
    const blob=new Blob([routeGpx(scene,place,point,lang)],{type:'application/gpx+xml'});
    const a=document.createElement('a'),url=URL.createObjectURL(blob);
    a.href=url;a.download='atlas-'+place.id+'.gpx';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  // CSS resizes the panel on rotation; keep the plot crisp without resetting the range.
  const observer=new ResizeObserver(()=>{
    cancelAnimationFrame(frame);frame=requestAnimationFrame(render);
  });
  observer.observe(details);
  if(initial!==null) {
    details.open=true;
    requestAnimationFrame(()=>{
      if(!details.isConnected || !details.closest('dialog')?.open)return;
      slider.focus({preventScroll:true});
      map.scrollIntoView({block:'start',behavior:'instant'});
    });
  }
  return ()=>{observer.disconnect();cancelAnimationFrame(frame)};
}
