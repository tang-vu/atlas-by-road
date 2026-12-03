import {routeGuide,routeCue,cueLabel,cueDistance} from './route-guide.js';
import {drawRoute,routeFrame} from './maps.js';
import {drawRouteProfile} from './route-profile.js';
import {quarterPercent,waypointPrefix} from './route-waypoints.js';
export {surveyParam} from './route-waypoints.js';
import {shareLink} from './copy-link.js';
import {passportImportKey} from './challenge-week.js';
import {landmarkTargets,nearestLandmarkPercent,sightText} from './landmarks.js';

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
// Measure in the same metre projection as the painted line. Contiguous segments
// describe one pass; a nearby hairpin on a later part of the route can be a second.
export function surveyMapPicks(scene,track,width,height,x,y,current=0,marker) {
  if(!(width>0 && height>0))return [];
  const {mx,my,dx,dy}=routeFrame(scene,width,height,marker);
  const metresPerPixel=dx*scene.size[0]/width;
  const east=(mx+(x/width-0.5)*dx)*scene.size[0],south=(my+(y/height-0.5)*dy)*scene.size[1];
  const segments=[];
  let closest=Infinity;
  for(let i=1;i<track.points.length;i++){
    const a=track.points[i-1],b=track.points[i],ex=b.x-a.x,sy=b.y-a.y,length=b.meters-a.meters;
    const along=Math.min(length,Math.max(0,((east-a.x)*ex+(south-a.y)*sy)/length));
    const t=along/length,px=Math.hypot(east-a.x-t*ex,south-a.y-t*sy)/metresPerPixel;
    if(px>18)continue;
    let distance=a.meters+along;
    if(i===1 && Math.hypot(east-a.x,south-a.y)<=5*metresPerPixel)distance=0;
    if(i===track.points.length-1 && Math.hypot(east-b.x,south-b.y)<=5*metresPerPixel)distance=track.total;
    segments.push({i,px,percent:quarterPercent(distance/track.total)});
    closest=Math.min(closest,px);
  }
  const passes=[];
  let previous=-1;
  for(const hit of segments){
    if(hit.px>closest+5)continue;
    if(hit.i!==previous+1)passes.push(hit);
    else if(hit.px<passes.at(-1).px)passes[passes.length-1]=hit;
    previous=hit.i;
  }
  // Retain the selected pass when a pointer lands between two nearly coincident lines.
  passes.sort((a,b)=>a.px-b.px);
  const near=passes.filter(hit=>hit.px<=closest+0.75);
  near.sort((a,b)=>Math.abs(a.percent-current)-Math.abs(b.percent-current) || a.px-b.px);
  return [...new Set([...near,...passes].map(hit=>hit.percent))];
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
export function attachRouteBook({map,scene,place,en,initial=null,visit,book,changed,showSavedPoints,invitationHref,previewInvitation,sightIndex=0,selectSight=()=>{}}) {
  const t=(vi,english)=>en?english:vi, lang=en?'en':'vi';
  const fmt=(n,digits=0)=>n.toLocaleString(lang,{maximumFractionDigits:digits,minimumFractionDigits:digits});
  const mapButton=document.createElement('button');
  mapButton.type='button';mapButton.className='survey-map';
  mapButton.setAttribute('aria-controls','route-book');
  mapButton.setAttribute('aria-label',t('Chọn điểm trên tuyến ','Choose a point on the route at ')+place.name);
  const hint=document.createElement('span'),mapHint=t('Chọn một điểm dọc tuyến','Select a point along the route');
  hint.textContent=mapHint;hint.setAttribute('role','status');
  map.replaceWith(mapButton);mapButton.append(map,hint);map.setAttribute('aria-hidden','true');
  const details=document.createElement('details');details.id='route-book';
  details.innerHTML='<summary>'+t('Khảo sát tuyến và độ cao','Inspect route and elevation')+'</summary><div class="route-book-body">'+
    '<div id="survey-passes" hidden><p>'+t('Các đoạn tuyến gần điểm này','Route passes near this point')+'</p><div role="group" aria-label="'+t('Chọn đoạn tuyến','Choose a route pass')+'"></div></div>'+
    '<label for="survey-position">'+t('Vị trí trên tuyến','Position on route')+'</label><input id="survey-position" type="range" min="0" max="100" step="0.25" value="0">'+
    '<output id="survey-readout" for="survey-position"></output><p id="survey-next-cue"></p>'+
    '<details id="survey-sights"><summary>'+t('Tìm địa danh trên tuyến','Locate a landmark along the route')+'</summary>'+
    '<select id="survey-sight" aria-label="'+t('Chọn địa danh','Choose a landmark')+'"></select><p id="survey-sight-line"></p>'+
    '<button id="survey-nearest" type="button" class="outline">'+t('Chọn vị trí gần địa danh nhất','Select nearest route position')+'</button></details>'+
    '<label id="survey-bends" hidden>'+t('Chọn điểm bắt đầu trước một khúc ngoặt','Start on the approach to a bend')+'<select id="survey-turn"></select></label>'+
    '<button type="button" id="survey-profile-pick" aria-describedby="survey-ground" aria-label="'+t('Chọn vị trí theo độ cao','Choose a position on the elevation profile')+'" hidden><canvas id="survey-profile" role="img"></canvas></button>'+
    '<p id="survey-ground"></p><div id="survey-extremes" hidden><button type="button" class="outline" data-extreme="min">'+t('Điểm thấp nhất','Lowest sample')+
    '</button><button type="button" class="outline" data-extreme="max">'+t('Điểm cao nhất','Highest sample')+'</button></div>'+
    '<div class="region-actions"><button type="button" id="survey-go" class="primary">'+t('Khám phá từ điểm này','Explore from this point')+'</button>'+
    '<button type="button" id="survey-save" class="outline"></button><a id="survey-share" class="outline" href="#">'+t('Chia sẻ vị trí này','Share this position')+'</a>'+
    '<button type="button" id="survey-gpx" class="outline">'+t('Tải tuyến GPX','Download GPX track')+'</button></div>'+
    '<details id="point-editor" hidden><summary></summary><form id="point-name-form"><label for="point-name">'+t('Tên riêng cho điểm này','Your name for this point')+'</label>'+
    '<input id="point-name" maxlength="64"><button class="outline">'+t('Lưu tên','Save name')+'</button></form></details>'+
    '<a id="survey-passport" href="./?lang='+lang+'#saved-points" hidden>'+t('Mở các điểm trong Hộ chiếu','Open saved points in passport')+'</a>'+
    '<a id="survey-invite" href="#">'+t('Xem lời mời và mã QR','Preview invitation and QR')+'</a>'+
    '<p id="survey-message" role="status"></p><input id="survey-url" readonly hidden aria-label="'+t('Liên kết vị trí','Position link')+'"></div>';
  mapButton.after(details);
  const q=s=>details.querySelector(s), slider=q('#survey-position'), canvas=q('canvas'), guide=routeGuide(scene), track=guide.track;
  const turnPicker=q('#survey-turn');
  const targets=landmarkTargets(scene,place,en),sightPicker=q('#survey-sight'),sights=q('#survey-sights');
  targets.forEach((target,index)=>sightPicker.add(new Option(target.name,String(index))));
  sightPicker.selectedIndex=targets[sightIndex]?sightIndex:0;
  sightPicker.hidden=targets.length===1;
  const selectedSight=()=>targets[sightPicker.selectedIndex];
  sightPicker.onchange=()=>{selectSight(sightPicker.selectedIndex);render();};
  sights.ontoggle=()=>render();
  q('#survey-nearest').onclick=()=>selectPercent(nearestLandmarkPercent(scene,selectedSight()));
  if(guide.turns.length){
    q('#survey-bends').hidden=false;
    turnPicker.add(new Option(t('Chọn khúc ngoặt','Choose a bend'),''));
    guide.turns.forEach((turn,i)=>{
      const label=(i+1)+'. '+cueLabel(turn,scene.vehicle,en)+' · '+turn.angle+'° · '+cueDistance(turn.start,en);
      turnPicker.add(new Option(label,String(i)));
    });
    turnPicker.onchange=()=>{
      if(turnPicker.value==='')return;
      selectPercent(guide.turns[Number(turnPicker.value)].approachPercent);
    };
  }
  const passes=q('#survey-passes'),profileButton=q('#survey-profile-pick');
  let samples=null,loading=false,point,plot,frame=0;
  const editor=q('#point-editor'),nameInput=q('#point-name'),savePoint=q('#survey-save');
  let savedPoints,editingPercent,editingRow=null;
  slider.value=String(initial??0);
  function paintSaved(percent) {
    const row=savedPoints.get(percent)??null;
    savePoint.textContent=row?t('Bỏ điểm khỏi Hộ chiếu','Remove point from passport'):t('Lưu điểm vào Hộ chiếu','Save point to passport');
    savePoint.dataset.action=row?'remove':'save';
    editor.hidden=q('#survey-passport').hidden=!row;
    if(editingPercent!==percent || !row)editor.open=false;
    const dirty=editor.open && editingRow && nameInput.value!==editingRow.name;
    if(!dirty){editingRow=row;nameInput.value=row?.name??'';}
    editingPercent=percent;
    editor.querySelector('summary').textContent=row?.name||t('Đặt tên cho điểm này','Name this point');
  }
  function refreshSaved() {
    savedPoints=new Map(book.list([place]).map(row=>[row.percent,row]));
    paintSaved(Number(slider.value));
  }
  refreshSaved();
  function syncSaved(e) {
    if(!e.key || e.key===passportImportKey || e.key.startsWith(waypointPrefix+place.id+'/'))refreshSaved();
  }
  window.addEventListener('storage',syncSaved);
  q('#survey-passport').onclick=e=>{
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    e.preventDefault();showSavedPoints();
  };
  savePoint.onclick=()=>{
    const percent=Number(slider.value),remove=savePoint.dataset.action==='remove';
    const durable=remove?book.remove(place.id,percent):book.keep(place.id,percent);
    refreshSaved();changed();
    q('#survey-message').textContent=durable ? (remove?t('Đã bỏ điểm khỏi Hộ chiếu.','Point removed from your passport.'):t('Đã lưu điểm vào Hộ chiếu.','Point saved to your passport.')) :
      t('Đã cập nhật cho lần mở này. Xuất Hộ chiếu để giữ thay đổi.','Updated for this visit. Export the passport to keep the change.');
  };
  q('#point-name-form').onsubmit=e=>{
    e.preventDefault();if(!editingRow)return;
    let durable;
    try{durable=book.rename(editingRow,nameInput.value);}
    catch{
      q('#survey-message').textContent=t('Hãy dùng tên một dòng, tối đa 64 ký tự, không có ký tự điều khiển.','Use a single-line name of up to 64 characters without control characters.');
      nameInput.focus();return;
    }
    if(durable===null){
      q('#survey-message').textContent=t('Điểm này đã thay đổi ở thẻ khác. Kiểm tra tên hiện tại rồi sửa lại.','This point changed in another tab. Review its current name before editing.');
    }else{
      q('#survey-message').textContent=durable?t('Đã lưu tên trong Hộ chiếu.','Name saved in your passport.'):t('Tên được giữ trong lần mở này.','Name saved for this visit.');
      changed();
    }
    editingRow=null;refreshSaved();
  };
  function paintMap(marker) {
    const ratio=Math.min(3,window.devicePixelRatio||1);
    const w=Math.round(map.clientWidth*ratio),h=Math.round(map.clientHeight*ratio);
    if(!w||!h)return;
    if(map.width!==w)map.width=w;
    if(map.height!==h)map.height=h;
    drawRoute(map,scene,marker,ratio);
  }
  function render() {
    if(!details.isConnected)return;
    mapButton.setAttribute('aria-expanded',String(details.open));
    if(!details.open){paintMap();return;}
    const fraction=Number(slider.value)/100;
    point=surveyPosition(scene,track,fraction,samples);
    if(sights.open){
      const target=selectedSight();
      point.landmark=target;
      q('#survey-sight-line').textContent=target.name+' · '+sightText(scene,point,target,en)+
        (target.inside?'':t(' · ngoài khung địa hình',' · outside the terrain scene'));
    }
    const cue=routeCue(guide,point.distance);
    q('#survey-next-cue').textContent=cueLabel(cue,scene.vehicle,en)+' · '+
      (cue.here?t('Ngay tại điểm chọn','At the selected point'):cueDistance(cue.metres,en)+t(' từ điểm chọn',' from the selected point'));
    if(turnPicker.value==='' || guide.turns[Number(turnPicker.value)]?.approachPercent!==Number(slider.value)){
      const found=guide.turns.findIndex(turn=>turn.approachPercent===Number(slider.value));
      turnPicker.value=found<0?'':String(found);
    }
    if(turnPicker.value!=='' && Number(turnPicker.value)!==cue.index){
      const target=guide.turns[Number(turnPicker.value)];
      q('#survey-next-cue').textContent+=' · '+t('Khúc đã chọn ở phía trước ','Selected bend ahead in ')+cueDistance(target.start-point.distance,en);
    }
    const progress=Number(slider.value).toLocaleString(lang)+'% · '+fmt(point.distance)+' / '+fmt(track.total)+' m';
    const position=progress+' · '+point.lat.toFixed(5)+'°, '+point.lon.toFixed(5)+'° · '+t('Hướng ','Bearing ')+point.bearing+'°';
    const surface=scene.vehicle==='boat'?t('mặt nước mô phỏng','modelled water surface'):t('độ cao địa hình','terrain elevation');
    slider.setAttribute('aria-valuetext',position+(point.height===null?'':' · '+surface+' '+fmt(point.height)+' m'));
    q('output').textContent=position;
    paintMap(point);
    updateInvitation();
    paintSaved(Number(slider.value));
    profileButton.hidden=!samples;
    if (!samples) return;
    plot=drawRouteProfile(canvas,samples,fraction,{en,water:scene.vehicle==='boat'});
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
  function selectPercent(percent,keepPasses=false) {
    slider.value=String(percent);
    hint.textContent=mapHint;
    if(!keepPasses)passes.hidden=true;
    q('#survey-url').hidden=true;q('#survey-message').textContent='';render();
  }
  slider.oninput=()=>selectPercent(Number(slider.value));
  mapButton.onclick=e=>{
    if(!e.detail || e.target!==map){
      details.open=true;render();slider.focus();return;
    }
    const box=map.getBoundingClientRect();
    const choices=surveyMapPicks(scene,track,box.width,box.height,e.clientX-box.left,e.clientY-box.top,Number(slider.value),details.open?point:undefined);
    if(!choices.length){
      hint.textContent=t('Chạm gần đường vẽ trên bản đồ hoặc chọn bằng thanh trượt.','Select near the route line or use the position slider.');
      return;
    }
    details.open=true;
    selectPercent(choices[0]);
    if(choices.length>1){
      const group=passes.querySelector('[role=group]');
      group.replaceChildren();
      for(const percent of choices.slice().sort((a,b)=>a-b)){
        const button=document.createElement('button'),mark=surveyPosition(scene,track,percent/100);
        button.type='button';button.className='outline';button.dataset.pass=String(percent);
        button.textContent=percent.toLocaleString(lang)+'% · '+fmt(mark.distance)+' m · '+mark.bearing+'°';
        button.setAttribute('aria-pressed',String(percent===choices[0]));
        group.append(button);
      }
      passes.hidden=false;
    }
  };
  passes.onclick=e=>{
    const next=e.target.closest('[data-pass]');if(!next)return;
    selectPercent(Number(next.dataset.pass),true);
    for(const b of passes.querySelectorAll('[data-pass]'))b.setAttribute('aria-pressed',String(b===next));
  };
  profileButton.onclick=e=>{
    if(!e.detail){slider.focus();return;}
    if(!plot)return;
    const box=canvas.getBoundingClientRect();
    const x=(e.clientX-box.left)*plot.width/box.width,y=(e.clientY-box.top)*plot.height/box.height;
    if(x<plot.left-5 || x>plot.right+5 || y<plot.top-5)return;
    selectPercent(quarterPercent((x-plot.left)/(plot.right-plot.left)));
  };
  q('#survey-go').onclick=()=>visit(Number(slider.value));
  function updateInvitation(){
    const url=invitationHref(Number(slider.value));
    for(const id of ['#survey-share','#survey-invite'])q(id).href=url;
  }
  const departure=details.closest('dialog').querySelector('.departure-options');
  departure.addEventListener('change',updateInvitation);
  for(const link of [q('#survey-share'),q('#survey-invite')]){
    link.onfocus=updateInvitation;
    link.oncontextmenu=updateInvitation;
  }
  q('#survey-invite').onclick=e=>{
    updateInvitation();
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    e.preventDefault();previewInvitation(Number(slider.value));
  };
  details.ontoggle=()=>{if(details.open)open();else{passes.hidden=true;render();}};
  details.addEventListener('click',e=>{
    const b=e.target.closest('[data-extreme]');
    if(!b||!samples)return;
    const value=(b.dataset.extreme==='min'?Math.min:Math.max)(...samples);
    selectPercent(samples.indexOf(value)*1.25);
  });
  q('#survey-share').onclick=async e=>{
    updateInvitation();
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    e.preventDefault();const url=invitationHref(Number(slider.value));
    const method=await shareLink(place.name,url);
    if(!details.isConnected||method==='cancelled')return;
    if(method==='manual'){const field=q('#survey-url');field.value=url;field.hidden=false;field.focus();field.select();}
    else q('#survey-message').textContent=method==='shared'?t('Đã gửi lời mời.','Invitation shared.'):t('Đã chép liên kết vị trí.','Position link copied.');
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
  observer.observe(details);observer.observe(map);
  if(initial!==null) {
    details.open=true;
    requestAnimationFrame(()=>{
      if(!details.isConnected || !details.closest('dialog')?.open)return;
      slider.focus({preventScroll:true});
      map.scrollIntoView({block:'start',behavior:'instant'});
    });
  }
  return ()=>{observer.disconnect();cancelAnimationFrame(frame);mapButton.onclick=null;departure.removeEventListener('change',updateInvitation);window.removeEventListener('storage',syncSaved)};
}
