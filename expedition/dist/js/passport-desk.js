import {passportLog, validateRecord} from './passport-log.js';
import {continentName} from './explorer-language.js';

export function createPassportDesk({places,voyages,en,safe,openPlace,legacy,modal,closeModal,refresh,toast}) {
  const t=(vi,english)=>en?english:vi;
  const byId=new Map(places.map(p=>[p.id,p]));
  const root=document.getElementById('continent-passport');
  const q=id=>document.getElementById(id);
  const read=()=>passportLog.capture(places,voyages,legacy());
  const fileLimit=1024*1024;
  const groups=[...new Set(places.map(p=>p.continent))];
  let guide=[], selected='', guideLoading=false;
  const kinds={
    stamps:t('Dấu hành trình','Route stamps'),discoveries:t('Địa danh đã mở qua ảnh','Photo discoveries'),
    wishlist:t('Nơi muốn đến','Wishlist'),lookouts:t('Điểm quan sát','Voyage lookouts'),dailyTours:t('Hành trình ngày','Daily journeys'),
  };
  function regions(record) {
    const visited=new Set(record.stamps.map(s=>s.id)), seen=new Set(record.discoveries), wishes=new Set(record.wishlist);
    return groups.map(continent=>{
      const members=places.filter(p=>p.continent===continent), info=guide.find(g=>g.continent===continent);
      const starter=byId.get(info?.starter)||members[0];
      return {continent,name:continentName(continent),info,starter,total:members.length,visited:members.filter(p=>visited.has(p.id)).length,
        seen:members.filter(p=>seen.has(p.id)).length,wanted:members.filter(p=>wishes.has(p.id)).length};
    });
  }
  function card(region) {
    const r=region, p=r.starter;
    return '<div class="region-spotlight"><div class="region-cover"><img class="region-photo" src="'+safe(p.image)+'" alt="'+safe(p.name)+'"></div><div class="region-story">'+
      '<p class="region-name">'+safe(r.name)+'</p><h3>'+safe(p.name)+'</h3>'+
      '<p>'+safe((en?r.info?.en:r.info?.vi)||p.fact)+'</p>'+
      '<p class="region-counts">'+r.visited+'/'+r.total+' '+t('dấu hành trình','route stamps')+' · '+r.seen+' '+t('đã mở qua ảnh',r.seen===1?'photo discovery':'photo discoveries')+'</p>'+
      '<div class="region-actions"><button class="primary" data-region-starter="'+safe(p.id)+'">'+t('Khám phá tuyến này','Explore this route')+'</button>'+
      (r.info?'<a href="'+safe(r.info.sourceUrl)+'" target="_blank" rel="noopener">'+safe(r.info.sourceTitle)+'</a>':'')+
      '</div></div></div>';
  }
  function placeList(ids,wish) {
    return ids.map(id=>{
      const p=byId.get(id);
      return '<li><button class="journal-place" data-open-place="'+safe(id)+'"><img src="'+safe(p.image)+'" loading="lazy" alt=""><span><b>'+
        safe(p.name)+'</b><small>'+safe(p.country)+'</small></span></button>'+
        (wish?'<button class="journal-remove" data-remove-wish="'+safe(id)+'" aria-label="'+safe(t('Bỏ khỏi nơi muốn đến','Remove from wishlist')+' · '+p.name)+'">'+t('Bỏ','Remove')+'</button>':'')+'</li>';
    }).join('');
  }
  function render(record=read()) {
    const list=regions(record);
    const pending=passportLog.unfinished(places,en?'en':'vi');
    if (!selected) selected=(list.find(r=>r.visited===0)||list[0]).continent;
    const region=list.find(r=>r.continent===selected)||list[0];
    const discoveryOpen=q('journal-discoveries')?.open, toolsOpen=q('journal-transfer')?.open;
    root.innerHTML='<header class="journal-heading"><div><h2>'+t('Hộ chiếu bảy châu lục','Seven-continent passport')+'</h2><p>'+
      list.filter(r=>r.visited>0).length+'/7 '+t('châu lục có dấu. Hoàn thành một tuyến để đóng dấu nơi bạn đến.','continents stamped. Complete a route to collect its stamp.')+
      '</p></div><button id="passport-sheet" class="outline">'+t('Tải trang hộ chiếu PNG','Download passport PNG')+'</button></header>'+
      (pending.length?'<section class="journal-resume"><h3>'+t('Chơi tiếp','Continue playing')+'</h3>'+pending.map(g=>'<a href="'+safe(g.url)+'"><b>'+
        safe(g.title||g.day+' · UTC')+'</b><span>'+t('Ảnh ','Photo ')+g.round+'/3 · '+(g.draft?t('Tiếp tục chỉnh ghim','Continue your unconfirmed pin'):g.locked?t('Xem kết quả lượt này','See this round’s result'):t('Đặt ghim','Place your pin'))+'</span></a>').join('')+'</section>':'')+
      '<p><a href="daily-history.html?lang='+(en?'en':'vi')+'">'+t('Lịch thử thách và kỷ lục từng ngày','Daily challenge calendar and personal bests')+'</a></p>'+
      '<div class="region-tabs" role="group" aria-label="'+t('Châu lục','Continents')+'">'+list.map(r=>'<button data-continent="'+safe(r.continent)+'" aria-pressed="'+(r===region)+'">'+
        safe(r.name)+'<small>'+r.visited+'/'+r.total+'</small></button>').join('')+'</div><div id="region-feature">'+card(region)+'</div>'+
      '<section class="journal-places"><h3>'+kinds.wishlist+' <small>'+record.wishlist.length+'</small></h3>'+
      (record.wishlist.length?'':'<p>'+t('Lưu một địa danh từ bản đồ hoặc sau khi chốt ghim trong thử thách ảnh.','Save a place from the atlas or after locking a guess in a photo challenge.')+'</p>')+
      '<ul id="wish-list">'+placeList(record.wishlist,true)+'</ul></section>'+
      '<details class="journal-details" id="journal-discoveries"'+(discoveryOpen?' open':'')+'><summary>'+kinds.discoveries+' · '+record.discoveries.length+'</summary>'+
      (record.discoveries.length?'<ul id="discovered-list">'+placeList(record.discoveries,false)+'</ul>':'<a href="challenge.html?lang='+(en?'en':'vi')+'">'+t('Nhận diện thế giới','Play the photo challenge')+'</a>')+'</details>'+
      '<details class="journal-details" id="journal-transfer"'+(toolsOpen?' open':'')+'><summary>'+t('Chuyển nhật ký sang thiết bị khác','Transfer your journal to another device')+'</summary>'+
      '<p>'+t('Tệp JSON chứa dấu, địa danh đã mở, nơi muốn đến, điểm quan sát và hành trình ngày. Để mang theo ảnh gốc, hãy chọn ảnh trong album và xuất ZIP.','The JSON file carries route stamps, photo discoveries, your wishlist, voyage lookouts and daily journeys. To take the original photographs with you, select them in the camera album and export a ZIP.')+
      '</p><div class="region-actions"><button id="passport-export" class="outline">'+t('Xuất nhật ký JSON','Export journal JSON')+'</button>'+
      '<label class="journal-file">'+t('Mở tệp nhật ký','Open journal file')+'<input type="file" id="passport-file" accept="application/json,.json"></label></div></details>'+
      '<p id="passport-status" role="status"></p>';
  }
  function loadGuide() {
    if (guide.length || guideLoading) return;
    guideLoading=true;
    fetch('data/continent-guide.json').then(r=>r.ok?r.json():Promise.reject()).then(data=>{
      if (!Array.isArray(data)) return;
      guide=data.filter(g=>byId.get(g.starter)?.continent===g.continent && /^https:\/\//.test(g.sourceUrl));
      if (!q('passport').hidden && q('region-feature')) {
        const r=regions(read()).find(r=>r.continent===selected);
        if (r) q('region-feature').innerHTML=card(r);
      }
    }).catch(()=>{}).finally(()=>{guideLoading=false});
  }
  function download(blob,name) {
    const link=document.createElement('a'), url=URL.createObjectURL(blob);
    link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function status(text) { if(q('passport-status')) q('passport-status').textContent=text; }
  root.addEventListener('click',async e=>{
    const b=e.target.closest('button');
    if (!b) return;
    const data=b.dataset;
    if (data.continent) {
      selected=data.continent;
      const r=regions(read()).find(r=>r.continent===selected);
      for (const tab of root.querySelectorAll('[data-continent]')) tab.setAttribute('aria-pressed',String(tab===b));
      q('region-feature').innerHTML=card(r);
    } else if (data.openPlace || data.regionStarter) openPlace(byId.get(data.openPlace||data.regionStarter));
    else if (data.removeWish) {
      const index=[...root.querySelectorAll('[data-remove-wish]')].indexOf(b);
      const durable=passportLog.setWish(data.removeWish,false);render();
      const buttons=root.querySelectorAll('[data-remove-wish]');(buttons[Math.min(index,buttons.length-1)]||q('passport-sheet')).focus();
      status(durable?t('Đã bỏ khỏi nơi muốn đến.','Removed from your wishlist.'):t('Đã bỏ cho lần mở này.','Removed for this visit.'));
    } else if (b.id==='passport-export') download(new Blob([JSON.stringify(read(),null,2)],{type:'application/json'}),'atlas-passport.json');
    else if (b.id==='passport-sheet') {
      b.disabled=true;
      try {
        const {passportPage}=await import('./passport-page.js');
        const {blob,alt}=await passportPage({en,regions:regions(read()),date:new Date()});
        download(blob,'atlas-passport.png');status(alt);
      } catch {status(t('Chưa xuất được trang hộ chiếu. Hãy thử lại.','Could not draw your passport. Please try again.'));}
      finally {b.disabled=false;}
    }
  });
  root.addEventListener('change',async e=>{
    if(e.target.id!=='passport-file')return;
    const input=e.target,file=input.files?.[0];input.value='';
    if(!file)return;
    try {
      if(file.size>fileLimit) throw Error('size');
      const doc=validateRecord(JSON.parse(await file.text()),places,voyages);
      const changes=passportLog.preview(doc,places,voyages,legacy());
      modal('<div class="modal-content" id="passport-import-preview"><h2>'+t('Xem trước nhật ký','Preview journal')+'</h2><p>'+
        t('Các mục mới hoặc có ngày ghi nhận mới hơn sẽ được gộp vào hộ chiếu trên thiết bị này.','New entries and newer stamp records will be merged into this device’s passport.')+
        '</p><ul>'+Object.entries(kinds).map(([key,label])=>'<li>'+label+' · +'+changes[key]+'</li>').join('')+'</ul><div class="region-actions">'+
        '<button id="passport-apply" class="primary">'+t('Gộp nhật ký','Merge journal')+'</button><button id="passport-cancel" class="outline">'+t('Hủy','Cancel')+'</button></div><p id="import-status" role="status"></p></div>');
      q('passport-cancel').onclick=closeModal;
      q('passport-apply').onclick=async e=>{
        const button=e.currentTarget;button.disabled=true;
        try {await passportLog.transfer(doc,places,voyages);closeModal();refresh();status(t('Đã gộp nhật ký.','Journal merged.'));}
        catch {q('import-status').textContent=t('Chưa lưu được nhật ký. Kiểm tra bộ nhớ thiết bị rồi thử lại.','The journal could not be saved. Check device storage and try again.');button.disabled=false;}
      };
    } catch {status(t('Tệp nhật ký không hợp lệ hoặc quá lớn (tối đa 1 MB).','Invalid journal file or file over the 1 MB limit.'));toast(t('Chưa nhập nhật ký.','Journal was not imported.'));}
  });
  return {render(record){render(record);loadGuide();}};
}
