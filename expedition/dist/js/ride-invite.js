import {drawRoute} from './maps.js';
import {surveyTrack} from './map-drive.js';
import {surveyPosition} from './route-book.js';
import {sceneSignature} from './drive-journal.js';
import {rideHref} from './route-waypoints.js';
import {shareLink} from './copy-link.js';

export function showRideInvitation({ride,place,scene,en,modal,safe,offline,start,detail,back,selection}) {
  const t=(vi,english)=>en?english:vi;
  const el=id=>document.getElementById(id);
  if(!ride||!place||!scene||ride.signature!==sceneSignature(scene)){
    modal('<div class="modal-content"><h2>'+t('Chưa mở được lời mời','Ride invitation unavailable')+'</h2><p>'+
      (ride&&place?t('Tuyến đã thay đổi kể từ khi tạo lời mời.','The route has changed since this invitation was created.'):
        t('Liên kết chưa có đủ thông tin khởi hành.','The link is missing valid departure details.'))+'</p>'+
      (place?'<button class="outline" id="ride-place">'+t('Mở địa danh','Open this place')+'</button>':'')+'</div>',back);
    if(place)el('ride-place').onclick=()=>detail(place);
    return;
  }
  const fmt=new Intl.NumberFormat(en?'en':'vi',{maximumFractionDigits:2});
  const track=surveyTrack(scene), marker=surveyPosition(scene,track,ride.percent/100);
  const remaining=Math.max(0,track.total-marker.distance);
  const length=remaining<1000?fmt.format(Math.round(remaining))+' m':fmt.format(remaining/1000)+' km';
  const labels={map:t('Bản đồ vệ tinh','Satellite map'),day:t('Buồng lái 3D · Ban ngày','3D cockpit · Daylight'),
    golden:t('Buồng lái 3D · Hoàng hôn','3D cockpit · Golden hour')};
  const original=ride.engine==='map'?'map':ride.light;
  const percent=fmt.format(ride.percent)+'%';
  modal('<div class="modal-content ride-invite" id="ride-invite"><p class="eyebrow">'+
    t('Lời mời khởi hành','Ride invitation')+'</p><h2>'+safe(place.name)+'</h2><p>'+safe(place.country)+' · '+
    (ride.percent===100?t('Điểm cuối tuyến','End of the route'):t('Còn ','Remaining ')+length)+'</p>'+
    '<canvas id="ride-map" width="720" height="288" role="img" aria-label="'+t('Vị trí khởi hành trên tuyến','Departure point on the route')+'"></canvas>'+
    '<p class="ride-position"><strong>'+percent+'</strong> · '+fmt.format(marker.bearing)+'° · '+
    marker.lat.toFixed(5)+'°, '+marker.lon.toFixed(5)+'°</p>'+
    '<p>'+t('Chế độ trong lời mời','Invited mode')+' · '+labels[original]+'</p>'+
    (back?'':'<label class="ride-choice">'+t('Mở bằng','Open with')+' <select id="ride-mode"></select></label>'+
      '<p id="ride-offline" hidden>'+t('Bạn có thể đi từ điểm này bằng bản đồ ngoại tuyến.','This point is playable on the offline map.')+'</p>'+
      '<button type="button" class="primary" id="ride-start">'+
      (ride.percent===100?t('Xem điểm cuối tuyến','View the finish'):t('Khởi hành từ ','Set off at ')+percent)+'</button>')+
    '<div class="ride-actions"><a class="outline" id="ride-share">'+t('Gửi lời mời','Share invitation')+'</a>'+
    (back?'<button class="text-btn" id="ride-back">'+t('Quay lại','Go back')+'</button>':'')+'</div>'+
    '<input id="ride-url" hidden readonly aria-label="'+t('Liên kết mời','Invitation link')+'"><p role="status" id="ride-status"></p>'+
    '<details id="ride-qr"><summary>'+t('Mở mã QR','Show QR code')+'</summary><div></div></details>'+
    (back?'':'<a class="text-btn" id="ride-language" lang="'+(en?'vi':'en')+'" hreflang="'+(en?'vi':'en')+'">'+(en?'Tiếng Việt':'English')+'</a>')+'</div>',back);
  const root=el('ride-invite'), share=el('ride-share'), qr=el('ride-qr'), field=el('ride-url'), status=el('ride-status');
  drawRoute(el('ride-map'),scene,marker,2);
  let choice=selection?(selection.engine==='map'?'map':selection.light):original, qrRun=0, activeUrl='';
  function options(){
    const mapOnly=offline(), select=el('ride-mode');
    if(select){
      const entries=mapOnly?['map']:['map','day','golden'];
      select.replaceChildren(...entries.map(key=>new Option(labels[key],key)));
      select.value=mapOnly?'map':choice;select.disabled=mapOnly;
      el('ride-offline').hidden=!mapOnly;
    }
    return select?.value??original;
  }
  function selected(mode){
    return {...ride,engine:mode==='map'?'map':'3d',light:mode==='map'?ride.light:mode};
  }
  async function drawQR(){
    const host=qr.querySelector('div'), run=++qrRun;
    host.replaceChildren();
    if(!qr.open)return;
    const url=activeUrl;
    try{
      const {qrCanvas}=await import('./field-qr.js');
      const canvas=await qrCanvas(url,t('Mã QR mở lời mời khởi hành','QR code for this departure'));
      if(run!==qrRun||!root.isConnected||!qr.open)return;
      const download=document.createElement('a');
      download.download='atlas-'+ride.place+'-'+ride.percent+'.png';download.href=canvas.toDataURL('image/png');
      download.textContent=t('Tải mã QR','Download QR code');host.append(canvas,download);
    }catch{if(run===qrRun&&root.isConnected)host.textContent=t('Chưa tạo được mã QR. Bạn có thể gửi liên kết.','The QR code is unavailable. You can still share the link.');}
  }
  function refresh(){
    if(!root.isConnected)return;
    const url=rideHref(selected(options()),en).href;
    if(url===activeUrl)return;
    activeUrl=url;share.href=url;field.hidden=true;status.textContent='';drawQR();
  }
  share.onclick=async event=>{
    if(event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
    event.preventDefault();const url=activeUrl;
    const method=await shareLink(place.name,url);
    if(!root.isConnected||url!==activeUrl||method==='cancelled')return;
    if(method==='manual'){field.value=url;field.hidden=false;field.focus();field.select();}
    else status.textContent=method==='shared'?t('Đã gửi lời mời.','Invitation shared.'):t('Đã chép lời mời.','Invitation copied.');
  };
  qr.ontoggle=drawQR;
  if(back)el('ride-back').onclick=back;
  else {
    el('ride-language').href=rideHref(ride,!en).href;
    const mode=el('ride-mode');
    mode.onchange=()=>{choice=mode.value;refresh();};
    el('ride-start').onclick=()=>start(selected(offline()?'map':mode.value));
  }
  refresh();
  // The app owns connection events and the lifetime of the current modal.
  return refresh;
}
