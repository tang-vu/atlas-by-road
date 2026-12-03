import {createCameraStore} from './camera-store.js';

export function createCameraAlbum({places,en,safe,legacy,modal,closeModal,view,toast}) {
  const t=(vi,eng)=>en?eng:vi, lang=en?'en-GB':'vi-VN';
  const placeMap=new Map(places.map(p=>[p.id,p])), ids=new Set(placeMap.keys());
  const root=document.getElementById('camera-album'), q=id=>document.getElementById(id);
  const selected=new Set();
  let rows=[],limit=12,run=0,previewGeneration=0,working=false,filter='';
  const visible=()=>!q('passport').hidden;
  const store=createCameraStore(()=>{if(visible())refresh()});
  function dateText(date) {return date?new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date)):t('Chưa ghi ngày','Undated');}
  function status(text){q('album-status').textContent=text;}
  function download(blob,name) {
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  root.innerHTML='<header class="album-heading"><div><h2>'+t('Album máy ảnh','Camera album')+'</h2><p id="album-count"></p></div>'+
    '<div class="album-file-actions"><label class="outline album-file-action">'+t('Đọc bưu thiếp hoặc thẻ mời QR','Read a postcard or invitation QR')+
    '<input type="file" id="postcard-file" accept="image/png,image/jpeg,image/webp"></label>'+
    '<label class="outline album-file-action">'+t('Nhập album ZIP','Import album ZIP')+'<input type="file" id="album-file" accept=".zip,application/zip"></label></div></header>'+
    '<p id="postcard-read-status" role="status"></p>'+
    '<p id="album-empty">'+t('Trong buồng lái, nhấn nút máy ảnh để chụp bức đầu tiên.','Use the camera in the cockpit to take your first photo.')+
    ' <a href="./?place=ha-long-bay&amp;lang='+(en?'en':'vi')+'">'+t('Khởi hành ở Vịnh Hạ Long','Set off in Hạ Long Bay')+'</a></p>'+
    '<div id="album-tools" hidden><label for="album-place">'+t('Địa danh trong album','Places in your album')+'</label> <select id="album-place"></select>'+
    '<div class="album-actions"><button id="album-export" class="outline">'+t('Xuất ảnh đã chọn (.zip)','Export selected photos (.zip)')+'</button>'+
    '<button id="album-sheet" class="outline">'+t('Tạo trang ảnh PNG','Make a contact sheet PNG')+'</button>'+
    '<button id="album-clear" class="text-btn">'+t('Bỏ chọn','Clear selection')+'</button></div>'+
    '<p id="album-selected"></p></div><ul id="album-grid"></ul>'+
    '<button class="outline" id="album-more" hidden>'+t('Xem thêm ảnh','Show more photos')+'</button><p id="album-status" role="status"></p>';
  function updateSelection() {
    const n=selected.size;
    q('album-selected').textContent=t('Đã chọn ','Selected ')+n+t(' · ZIP tối đa 32 ảnh, trang PNG tối đa 8 ảnh.',' · Up to 32 per ZIP or 8 per contact sheet.');
    q('album-export').disabled=working||!n||n>32;q('album-sheet').disabled=working||!n||n>8;
    q('album-clear').disabled=working||!n;
    for(const el of root.querySelectorAll('[data-album-select]')) {el.checked=selected.has(el.dataset.albumSelect);el.disabled=working;}
  }
  function cardsMatching(){return rows.filter(row=>!filter||row.id===filter);}
  async function paint() {
    const generation=++run, matching=cardsMatching(), shown=matching.slice(0,limit);
    q('album-empty').hidden=rows.length>0;q('album-tools').hidden=!rows.length;
    q('album-count').textContent=t(rows.length+' ảnh trên thiết bị này',rows.length+(rows.length===1?' photo':' photos')+' on this device');
    const placesInAlbum=[...new Set(rows.map(r=>r.id))].map(id=>placeMap.get(id)).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name,lang));
    q('album-place').replaceChildren(new Option(t('Tất cả địa danh','All places'),''),...placesInAlbum.map(p=>new Option(p.name,p.id)));
    q('album-place').value=filter;
    const grid=q('album-grid');grid.replaceChildren();
    for(const row of shown){
      const p=placeMap.get(row.id), li=document.createElement('li');
      li.innerHTML='<button class="album-open" data-album-photo="'+safe(row.key)+'"><img loading="lazy" alt=""><span><b>'+safe(p.name)+'</b><small>'+
        safe(dateText(row.date))+'</small></span></button><label class="album-pick"><input type="checkbox" data-album-select="'+safe(row.key)+'" aria-label="'+
        safe(t('Chọn ảnh ','Select photo ')+p.name+' · '+dateText(row.date))+'">'+t('Chọn','Select')+'</label>';
      grid.append(li);
      store.imageFor(row.key).then(image=>{if(generation===run && image)li.querySelector('img').src=image}).catch(()=>{});
    }
    q('album-more').hidden=matching.length<=limit;updateSelection();
  }
  let requestNumber=0;
  async function refresh() {
    const request=++requestNumber;
    await store.migrate(legacy(),ids);
    const next=(await store.list()).filter(r=>ids.has(r.id));
    if(request!==requestNumber)return;
    rows=next;
    if(filter&&!rows.some(r=>r.id===filter))filter='';
    for(const id of selected)if(!rows.some(r=>r.key===id))selected.delete(id);
    await paint();
  }
  async function full(row) {
    const p=placeMap.get(row.id), image=await store.imageFor(row.key);
    if(!image)throw Error('Missing image');
    return {id:p.id,name:p.name,country:p.country,date:row.date,image,...(row.view?{view:row.view}:{})};
  }
  async function exportSelected(sheet) {
    if(working || !selected.size || selected.size>(sheet?8:32))return;
    working=true;updateSelection();
    try {
      const chosen=rows.filter(r=>selected.has(r.key)).sort((a,b)=>(a.date||'~').localeCompare(b.date||'~')||a.key.localeCompare(b.key));
      const cards=await Promise.all(chosen.map(full));
      if(sheet){
        const {albumSheet}=await import('./album-sheet.js'),{blob,alt}=await albumSheet({cards,en});
        download(blob,'atlas-camera-sheet.png');status(alt);
      } else {
        const {encodePhotoPack}=await import('./photo-pack.js');
        download(encodePhotoPack(cards,ids),'atlas-camera-album.zip');status(t('Đã xuất ','Exported ')+cards.length+t(' ảnh gốc.',cards.length===1?' original photo.':' original photos.'));
      }
    } catch {status(t('Chưa xuất được ảnh. Hãy thử chọn ít ảnh hơn.','Could not export the selection. Try selecting fewer photos.'));}
    finally {working=false;updateSelection();}
  }
  q('album-export').onclick=()=>exportSelected(false);q('album-sheet').onclick=()=>exportSelected(true);
  q('album-clear').onclick=()=>{selected.clear();updateSelection();};
  q('album-more').onclick=()=>{limit+=12;paint();};
  q('album-place').onchange=e=>{filter=e.target.value;limit=12;paint();};
  q('album-grid').onchange=e=>{const key=e.target.dataset.albumSelect;if(key){if(e.target.checked)selected.add(key);else selected.delete(key);updateSelection();}};
  q('album-grid').onclick=async e=>{
    const b=e.target.closest('[data-album-photo]');if(!b)return;
    const row=rows.find(r=>r.key===b.dataset.albumPhoto);if(!row)return;
    try {view(await full(row),false);} catch {status(t('Không mở được ảnh.','Could not open this photo.'));}
  };
  q('postcard-file').onchange=async e=>{
    const file=e.target.files?.[0];e.target.value='';
    if(!file)return;
    const generation=++previewGeneration, startUrl=location.href, message=q('postcard-read-status');
    const current=()=>generation===previewGeneration&&location.href===startUrl&&visible()&&!q('dialog').open;
    message.textContent=t('Đang đọc mã trên ảnh…','Reading the code in your image…');
    try{
      const {scanPhotoCard}=await import('./photo-card.js');
      const {target,foundCode}=await scanPhotoCard(file,ids,en?'en':'vi');
      if(!current())return;
      if(!target){
        message.textContent=foundCode?t('Hãy chọn bưu thiếp, lời mời lái hoặc thẻ mời săn ảnh của Atlas.','Choose an Atlas postcard, ride invitation or mystery hunt invitation.'):
          t('Chưa thấy mã QR. Hãy chọn ảnh lớn hơn, có trọn ô QR.','No QR code found. Choose a larger image with the entire code visible.');
        return;
      }
      const p=placeMap.get(target.id);
      message.textContent='';
      const heading=target.hunt?t('Lời mời săn ảnh','Mystery hunt invitation'):p.name;
      const description=target.hunt?t('Đoán ba địa danh trên bản đồ.','Guess three places on the world map.'):
        p.country+' · '+(target.ride?t('Lời mời khởi hành','Ride invitation'):target.view?t('Bưu thiếp có vị trí chụp','Postcard with a viewpoint'):t('Bưu thiếp địa danh','Destination postcard'));
      const action=target.hunt?t('Chơi thử thách','Play this hunt'):target.ride?t('Mở lời mời','Open invitation'):
        target.view?t('Mở vị trí chụp','Open photo location'):t('Mở địa danh','Open this place');
      modal('<div class="modal-content"><h2>'+safe(heading)+'</h2><p>'+safe(description)+
        '</p><div class="modal-actions"><a id="postcard-visit" class="primary">'+action+'</a><button id="postcard-cancel" class="outline">'+t('Hủy','Cancel')+'</button></div></div>');
      q('postcard-visit').href=target.url.href;
      q('postcard-cancel').onclick=closeModal;
    }catch{
      if(current())message.textContent=t('Chưa đọc được ảnh. Hãy chọn PNG, JPEG hoặc WebP tối đa 16 MB.','Could not read the image. Choose a PNG, JPEG or WebP up to 16 MB.');
    }finally{
      if(generation===previewGeneration&&!current()&&message.textContent===t('Đang đọc mã trên ảnh…','Reading the code in your image…'))message.textContent='';
    }
  };
  q('album-file').onchange=async e=>{
    const file=e.target.files?.[0];e.target.value='';
    if(!file)return;
    const generation=++previewGeneration;
    q('postcard-read-status').textContent='';
    try{
      if(file.size>32*1024*1024)throw Error('size');
      const {decodePhotoPack}=await import('./photo-pack.js');
      const cards=await decodePhotoPack(await file.arrayBuffer(),ids);
      for(const card of cards) {
        const image=new Image();image.src=card.image;
        try {await image.decode();} finally {image.removeAttribute('src');}
        if(generation!==previewGeneration||!visible())return;
      }
      if(generation!==previewGeneration||!visible())return;
      let states;
      try{states=await store.importStatus(cards);}catch{status(t('Cần mở bộ nhớ trình duyệt để nhập album.','Browser storage must be available to import an album.'));return;}
      if(generation!==previewGeneration||!visible())return;
      const labels={new:t('Ảnh mới','New photo'),saved:t('Đã có','Already in album'),viewpoint:t('Bổ sung vị trí cho ảnh đã có','Add viewpoint to existing photo')};
      modal('<div class="modal-content" id="album-preview"><h2>'+t('Xem trước ảnh nhập','Preview imported photos')+'</h2><p>'+
        t('Chọn ảnh hoặc vị trí chụp để lưu vào album trên thiết bị này.','Choose photos or viewpoints to save to this device’s album.')+'</p><ul class="album-preview-grid">'+cards.map((c,i)=>
          '<li><label><img alt="" loading="lazy"><input data-import-photo="'+i+'" type="checkbox" '+(states[i]==='saved'?'disabled':'checked')+'><span><b>'+safe(placeMap.get(c.id).name)+'</b><small>'+
          safe(dateText(c.date))+' · '+labels[states[i]]+'</small></span></label></li>').join('')+
        '</ul><div class="album-actions"><button class="primary" id="album-apply"></button><button class="outline" id="album-cancel">'+t('Hủy','Cancel')+
        '</button></div><p id="album-import-status" role="status"></p></div>');
      const preview=q('album-preview'),apply=q('album-apply'),cancel=q('album-cancel');
      let importing=false;
      preview.querySelectorAll('img').forEach((img,i)=>{img.src=cards[i].image});
      const checked=()=>[...preview.querySelectorAll('[data-import-photo]:checked:not(:disabled)')].map(el=>cards[Number(el.dataset.importPhoto)]);
      const count=()=>{const n=checked().length;apply.disabled=!n;apply.textContent=t('Lưu mục đã chọn','Save selection')+' ('+n+')';};
      count();preview.onchange=()=>{if(!importing)count()};cancel.onclick=closeModal;
      apply.onclick=async()=>{
        const picked=checked();if(importing||!picked.length)return;
        importing=true;apply.disabled=true;cancel.disabled=true;
        const choices=preview.querySelectorAll('[data-import-photo]:not(:disabled)');
        for(const el of choices)el.disabled=true;
        try {
          const result=await store.write(picked), n=result.filter(r=>r.added).length, enriched=result.filter(r=>r.enriched).length;
          if(preview.isConnected&&q('dialog').open)closeModal();
          await refresh();status(t('Đã thêm ','Added ')+n+t(' ảnh vào album.',n===1?' photo to your album.':' photos to your album.')+
            (enriched?' '+t('Đã bổ sung vị trí chụp cho '+enriched+' ảnh.','Added a viewpoint to '+enriched+' existing photo'+(enriched===1?'':'s')+'.'):''));
        } catch {
          if(preview.isConnected){importing=false;cancel.disabled=false;for(const el of choices)el.disabled=false;
            q('album-import-status').textContent=t('Chưa lưu được ảnh. Kiểm tra dung lượng rồi thử lại.','The photos could not be saved. Check device storage and try again.');count();}
        }
      };
    }catch{status(t('Tệp album không hợp lệ hoặc vượt giới hạn 32 MB.','Invalid album file or file over the 32 MB limit.'));}
  };
  window.addEventListener('pageshow',()=>{if(visible())refresh()});
  return {refresh,migrate:()=>store.migrate(legacy(),ids),async capture(card){
    const durable=await store.capture(card);
    if(visible())await refresh();
    if(!durable)toast(t('Ảnh đang ở trong phiên này. Hãy tải ảnh hoặc xuất ZIP để giữ lại.','This photo is saved for this visit. Download it or export a ZIP to keep it.'));
    return durable;
  }};
}
