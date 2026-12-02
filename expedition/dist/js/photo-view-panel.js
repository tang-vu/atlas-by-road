import {drawRoute} from './maps.js';
import {surveyTrack} from './map-drive.js';
import {photoViewUrl,readPhotoView,resolvePhotoView} from './photo-view.js';

export function showPhotoView({place,scene,code,en,modal,safe,offline,detail,visit}) {
  const t=(vi,english)=>en?english:vi;
  const data=place && scene && resolvePhotoView(place.id,code,scene,surveyTrack(scene));
  if(!data) {
    const changed=place && readPhotoView(code,place.id);
    modal('<div class="modal-content"><h2>'+t('Chưa mở được vị trí chụp','Viewpoint unavailable')+'</h2><p>'+
      (changed?t('Tuyến đường đã thay đổi kể từ khi chụp.','The route has changed since this photo was taken.'):
        t('Liên kết vị trí chụp chưa đầy đủ.','The viewpoint link is incomplete.'))+'</p>'+
      (place?'<button class="outline" id="view-place">'+t('Mở địa danh','Open this place')+'</button>':'')+'</div>');
    if(place)document.getElementById('view-place').onclick=()=>detail(place);
    return;
  }
  const {view,checkpoint,marker,lat,lon}=data;
  const in3d=view.engine==='3d';
  const camera=in3d ? {chase:t('Góc nhìn phía sau','Chase camera'),cockpit:t('Buồng lái','Cockpit camera'),mount:t('Máy quay gắn ngoài','Mounted camera')}[view.camera] :
    view.overview?t('Vệ tinh · Toàn tuyến','Satellite · Route overview'):t('Vệ tinh · Theo phương tiện','Satellite · Chase view');
  const number=(n,digits)=>new Intl.NumberFormat(en?'en':'vi',{maximumFractionDigits:digits}).format(n);
  const where=number(Math.abs(lat),5)+'°\u00a0'+(lat>=0?t('B','N'):t('N','S'))+' · '+
    number(Math.abs(lon),5)+'°\u00a0'+(lon>=0?t('Đ','E'):t('T','W'));
  const light=in3d?' · '+(view.light==='golden'?t('Hoàng hôn','Golden hour'):t('Ban ngày','Daylight')):'';
  modal('<div class="modal-content photo-view-panel" id="photo-location"><h2>'+safe(place.name)+'</h2><p>'+
    t('Vị trí phương tiện khi chụp','Vehicle position at capture')+' · '+safe(place.country)+'</p>'+
    '<canvas id="photo-location-map" width="720" height="324" role="img" aria-label="'+
    t('Tuyến đường và vị trí chụp ảnh','Route and photo location')+'"></canvas>'+
    '<p id="photo-location-coords">'+where+'</p><p>'+camera+light+' · '+number(view.fraction*100,2)+'% '+t('tuyến','of route')+'</p>'+
    '<div class="modal-actions">'+(in3d&&!offline?'<button class="primary" id="photo-view-3d">'+t('Mở góc chụp 3D','Open the 3D viewpoint')+'</button>':'')+
    '<button class="'+(in3d&&!offline?'outline':'primary')+'" id="photo-view-map">'+(in3d?t('Xem đoạn tuyến trên bản đồ','View the route segment on the map'):
      t('Mở góc chụp vệ tinh','Open the satellite viewpoint'))+'</button></div>'+
    '<p>'+t('Bạn có thể khám phá từ đây. Dấu hộ chiếu dành cho chuyến đi đủ tuyến.','Explore from this spot. A full route earns the passport stamp.')+'</p>'+
    (in3d&&offline?'<p>'+t('Gói ngoại tuyến có bản đồ vệ tinh. Buồng lái 3D cần kết nối mạng.','The offline pack includes the satellite map. The 3D cockpit needs a connection.')+'</p>':'')+
    '<div class="photo-view-links"><button class="text-btn" id="view-place">'+t('Mở địa danh','Open this place')+'</button>'+
    '<a class="text-btn" id="photo-view-language" lang="'+(en?'vi':'en')+'" hreflang="'+(en?'vi':'en')+'">'+(en?'Tiếng Việt':'English')+'</a></div></div>');
  document.getElementById('photo-view-language').href=photoViewUrl(place.id,code,en?'vi':'en').href;
  const map=document.getElementById('photo-location-map');
  map.width=Math.max(1,Math.round(map.getBoundingClientRect().width));
  map.height=Math.max(1,Math.round(map.width*.45));
  drawRoute(map,scene,marker);
  const cockpit=document.getElementById('photo-view-3d');
  if(cockpit)cockpit.onclick=()=>visit('3d',checkpoint,view.frame);
  document.getElementById('photo-view-map').onclick=()=>visit('map',checkpoint,null);
  document.getElementById('view-place').onclick=()=>detail(place);
}
