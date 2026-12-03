import {huntInLanguage} from './hunt-codec.js';
import {passportLog, validateRecord} from './passport-log.js';
import {continentName} from './explorer-language.js';
import {isFilmRace,sideName} from './match-result.js';
import {matchJournal,scorecardHref} from './match-journal.js';
import {waypointHref} from './route-waypoints.js';

export function createPassportDesk({places,voyages,en,safe,openPlace,legacy,modal,closeModal,refresh,toast}) {
  const t=(vi,english)=>en?english:vi;
  const byId=new Map(places.map(p=>[p.id,p]));
  const root=document.getElementById('continent-passport');
  const q=id=>document.getElementById(id);
  const read=()=>passportLog.capture(places,voyages,legacy());
  const fileLimit=8*1024*1024;
  const numbers=new Intl.NumberFormat(en?'en':'vi');
  const when=new Intl.DateTimeFormat(en?'en':'vi',{dateStyle:'short',timeStyle:'short'});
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
  function resumeRow(game) {
    const modes={film:t('Đấu với phim','Film challenge'),atlas:t('Đấu với Atlas','Race Atlas'),
      friend:t('Đấu với bạn','Race a friend'),target:t('Mốc điểm của bạn chơi','Friend’s target')};
    const mode=sideName(game.opponent,en)||modes[game.opponent];
    const label=mode?mode+' · '+numbers.format(game.target)+t(' điểm',game.target===1?' point':' points'):
      t('Chơi một mình','Solo');
    const action=game.draft?t('Tiếp tục chỉnh ghim','Continue your unconfirmed pin'):
      game.locked?t('Xem kết quả lượt này','See this round’s result'):t('Đặt ghim','Place your pin');
    return '<a href="'+safe(game.url)+'"><b>'+safe(game.title||game.day+' · UTC')+' · '+label+
      '</b><span>'+t('Ảnh ','Photo ')+game.round+'/3 · '+action+'</span></a>';
  }
  function scorecardRow({id,tag,match,title,kind,at}) {
    const sample=tag==='sample', played=kind==='played';
    const host=match.duo?sideName('p1',en):sample?sideName('a',en):tag?sideName(tag,en):match.demo?'Atlas':
      isFilmRace(match.date,match.host)?t('Ghim trong phim','Film pins'):sideName('host',en);
    const guest=sideName(match.duo?'p2':sample?'b':'guest',en);
    const score=(name,total)=>name+' '+numbers.format(total);
    const totals=played&&!match.duo?score(t('Bạn','You'),match.guestTotal)+' · '+score(host,match.hostTotal):
      score(host,match.hostTotal)+' · '+score(guest,match.guestTotal);
    const stamp=new Date(at);
    const caption=(played?t('Đã chơi','Played'):t('Đã lưu','Saved'))+
      (at>0 && Number.isFinite(stamp.getTime())?' · '+when.format(stamp):'');
    const course=huntInLanguage(match.huntText,en?'en':'vi')?.title||title||t('Bộ ảnh ngày ','Daily course · ')+match.date+' UTC';
    return '<a href="'+safe(scorecardHref(id,en))+'"><b>'+safe(totals)+'</b><span>'+safe(course)+
      ' · '+caption+'</span></a>';
  }
  function waypointRow(row) {
    const p=byId.get(row.place),percent=row.percent.toLocaleString(en?'en':'vi')+'%';
    const title=row.name||p.name;
    return '<a data-waypoint href="'+safe(waypointHref(row.place,row.percent,en))+'"><b>'+safe(title)+'</b><span>'+
      safe((row.name?p.name+' · ':'')+percent+' · '+p.country)+'</span></a>';
  }
  function render(record=read()) {
    const list=regions(record);
    const pending=passportLog.unfinished(places,en?'en':'vi');
    const scorecards=matchJournal.list(places),moreCards=q('more-scorecards')?.open;
    const points=passportLog.waypoints.list(places),morePoints=q('more-points')?.open;
    const pendingOpen=q('more-pending-games')?.open;
    if (!selected) selected=(list.find(r=>r.visited===0)||list[0]).continent;
    const region=list.find(r=>r.continent===selected)||list[0];
    const discoveryOpen=q('journal-discoveries')?.open, toolsOpen=q('journal-transfer')?.open;
    root.innerHTML='<header class="journal-heading"><div><h2>'+t('Hộ chiếu bảy châu lục','Seven-continent passport')+'</h2><p>'+
      list.filter(r=>r.visited>0).length+'/7 '+t('châu lục có dấu. Hoàn thành một tuyến để đóng dấu nơi bạn đến.','continents stamped. Complete a route to collect its stamp.')+
      '</p></div><button id="passport-sheet" class="outline">'+t('Tải trang hộ chiếu PNG','Download passport PNG')+'</button></header>'+
      (points.length||location.hash==='#saved-points'?'<section id="saved-points" class="journal-points" tabindex="-1"><h3>'+
        t('Điểm đã lưu trên tuyến','Saved route points')+' · '+points.length+'</h3>'+
        (points.length?points.slice(0,4).map(waypointRow).join(''):'<p>'+t('Mở một địa danh rồi chọn điểm trên tuyến để lưu vào đây.','Open a place and select a point on its route to save it here.')+'</p>')+
        (points.length>4?'<details id="more-points"'+(morePoints?' open':'')+'><summary>'+t('Xem thêm điểm','More saved points')+' ('+(points.length-4)+')</summary>'+points.slice(4).map(waypointRow).join('')+'</details>':'')+'</section>':'')+
      (pending.length?'<section class="journal-resume"><h3>'+t('Chơi tiếp','Continue playing')+'</h3>'+pending.slice(0,3).map(resumeRow).join('')+
        (pending.length>3?'<details id="more-pending-games"'+(pendingOpen?' open':'')+'><summary>'+
          t('Các lượt chơi khác','More unfinished games')+' ('+(pending.length-3)+')</summary>'+pending.slice(3).map(resumeRow).join('')+'</details>':'')+'</section>':'')+
      (scorecards.length?'<section class="journal-scorecards" id="scorecard-list"><h3>'+t('Bảng điểm đối đầu','Match scorecards')+'</h3>'+
        scorecards.slice(0,3).map(scorecardRow).join('')+(scorecards.length>3?'<details id="more-scorecards"'+(moreCards?' open':'')+'><summary>'+
          t('Các bảng điểm khác','More scorecards')+' ('+(scorecards.length-3)+')</summary>'+scorecards.slice(3).map(scorecardRow).join('')+'</details>':'')+'</section>':'')+
      '<p><a href="daily-history.html?lang='+(en?'en':'vi')+'">'+t('Lịch thử thách và kỷ lục từng ngày','Daily challenge calendar and personal bests')+'</a></p>'+
      '<div class="region-tabs" role="group" aria-label="'+t('Châu lục','Continents')+'">'+list.map(r=>'<button data-continent="'+safe(r.continent)+'" aria-pressed="'+(r===region)+'">'+
        safe(r.name)+'<small>'+r.visited+'/'+r.total+'</small></button>').join('')+'</div><div id="region-feature">'+card(region)+'</div>'+
      '<section class="journal-places"><h3>'+kinds.wishlist+' <small>'+record.wishlist.length+'</small></h3>'+
      (record.wishlist.length?'':'<p>'+t('Lưu một địa danh từ bản đồ hoặc sau khi chốt ghim trong thử thách ảnh.','Save a place from the atlas or after locking a guess in a photo challenge.')+'</p>')+
      '<ul id="wish-list">'+placeList(record.wishlist,true)+'</ul></section>'+
      '<details class="journal-details" id="journal-discoveries"'+(discoveryOpen?' open':'')+'><summary>'+kinds.discoveries+' · '+record.discoveries.length+'</summary>'+
      (record.discoveries.length?'<ul id="discovered-list">'+placeList(record.discoveries,false)+'</ul>':'<a href="challenge.html?lang='+(en?'en':'vi')+'">'+t('Nhận diện thế giới','Play the photo challenge')+'</a>')+'</details>'+
      '<details class="journal-details" id="journal-transfer"'+(toolsOpen?' open':'')+'><summary>'+t('Chuyển nhật ký sang thiết bị khác','Transfer your journal to another device')+'</summary>'+
      '<p>'+t('Tệp JSON mang theo nhật ký, các điểm đã lưu trên tuyến, kỷ lục theo ngày và bảng điểm đối đầu. Điểm đã lưu giữ cả tên bạn đặt và vị trí trên tuyến. Ảnh gốc có thể xuất ZIP từ album.','Your JSON file carries your journal, saved route points, daily bests and match scorecards. Each saved point keeps its name and position. You can export original photos from the album as a ZIP.')+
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
  function scoreSummary(changes){
    return t('Ngày mới','New days')+' · '+changes.added+' / '+t('Kỷ lục tăng','Improved bests')+' · '+changes.improved+
      ' / '+t('Giữ ghim trên máy','Kept on this device')+' · '+changes.kept;
  }
  function cardSummary({added,played,kept,hidden}){
    const parts=[t('Bảng điểm mới','New scorecards')+' · '+added];
    if(played)parts.push(t('Chuyển thành đã chơi','Marked as played')+' · '+played);
    if(kept)parts.push(t('Đã có','Already in passport')+' · '+kept);
    if(hidden)parts.push(t('Tiếp tục ẩn trên máy này','Kept hidden on this device')+' · '+hidden);
    return parts.join(' / ');
  }
  function pointSummary({added,kept,hidden}){
    const pieces=[t('Điểm tuyến mới','New route points')+' · '+added];
    if(kept)pieces.push(t('Giữ tên trên máy','Kept with their local names')+' · '+kept);
    if(hidden)pieces.push(t('Đã bỏ trên máy này','Previously removed on this device')+' · '+hidden);
    return pieces.join(' / ');
  }
  root.addEventListener('click',async e=>{
    const point=e.target.closest('a[data-waypoint]');
    if(point && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey){
      e.preventDefault();
      const params=new URL(point.href).searchParams;
      openPlace(byId.get(params.get('place')),params);return;
    }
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
    } else if (b.id==='passport-export'){
      try{
        const file=passportLog.exportFile(places,voyages,legacy());
        const blob=new Blob([JSON.stringify(file)],{type:'application/json'});
        if(blob.size>fileLimit)throw Error('size');
        download(blob,'atlas-passport.json');
        status(t('Đã xuất nhật ký.','Journal exported.')+' '+t('Kỷ lục theo ngày','Daily bests')+' · '+(file.dailyBests?.length??0)+
          ' / '+t('Bảng điểm đối đầu','Match scorecards')+' · '+(file.scorecards?.length??0)+' / '+t('Điểm đã lưu trên tuyến','Saved route points')+' · '+(file.waypoints?.length??0));
      }catch{status(t('Chưa xuất được nhật ký. Kiểm tra bộ nhớ trình duyệt và giới hạn tệp 8 MB.','Could not export the journal. Check browser storage and the 8 MB file limit.'));}
    }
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
      const rows=doc.dailyBests??[];
      const journalList='<ul>'+Object.entries(kinds).map(([key,label])=>'<li>'+label+' · +'+changes[key]+'</li>').join('')+'</ul>';
      const journalCount=Object.keys(kinds).reduce((sum,key)=>sum+changes[key],0);
      const journalDetails=rows.length||doc.scorecards?.length||doc.waypoints?.length?'<details><summary>'+t('Mục nhật ký sẽ cập nhật','Other journal updates')+' · '+journalCount+'</summary>'+journalList+'</details>':journalList;
      const points=doc.waypoints?.length?'<h3>'+t('Điểm đã lưu trên tuyến','Saved route points')+'</h3><p>'+pointSummary(changes.waypoints)+'</p>':'';
      const cards=doc.scorecards?.length?'<h3>'+t('Bảng điểm đối đầu','Match scorecards')+'</h3><p>'+cardSummary(changes.scorecards)+'</p>':'';
      const scores=rows.length?'<p>'+scoreSummary(changes.dailyBests)+'</p><p>'+t('Mỗi ngày giữ bộ ba ghim có tổng điểm cao hơn. Nếu hòa điểm, giữ ghim đã có trên máy.','Each day keeps the higher-scoring set of three pins. Ties keep the pins already on this device.')+'</p>':
        '<p>'+t('Tệp này không kèm kỷ lục thử thách ảnh.','This file contains no daily photo challenge bests.')+'</p>';
      modal('<div class="modal-content" id="passport-import-preview"><h2>'+t('Xem trước nhật ký','Preview journal')+'</h2><p>'+
        t('Xem các thay đổi trước khi lưu vào thiết bị này.','Review the changes before saving them on this device.')+
        '</p>'+points+cards+journalDetails+'<h3>'+t('Kỷ lục thử thách ảnh','Daily photo challenge bests')+'</h3>'+scores+'<div class="region-actions">'+
        '<button id="passport-apply" class="primary">'+t('Gộp nhật ký','Merge journal')+'</button><button id="passport-cancel" class="outline">'+t('Hủy','Cancel')+'</button></div><p id="import-status" role="status"></p></div>');
      q('passport-cancel').onclick=closeModal;
      q('passport-apply').onclick=async e=>{
        const button=e.currentTarget;button.disabled=true;
        try {
          const applied=await passportLog.transfer(doc,places,voyages);
          closeModal();refresh();status(t('Đã gộp nhật ký.','Journal merged.')+(applied.waypoints?' '+pointSummary(applied.waypoints):'')+
            (applied.scorecards?' '+cardSummary(applied.scorecards):'')+(rows.length?' '+scoreSummary(applied):''));
          if(rows.length&&q('passport-status')){
            const link=document.createElement('a'),month=rows.map(r=>r.day).sort().at(-1).slice(0,7);
            link.href='daily-history.html?lang='+(en?'en':'vi')+'&month='+month+'#records';
            link.textContent=t('Xem kỷ lục trong lịch','Review your scores in the calendar');
            q('passport-status').append(' ',link);
            link.focus();
          }else if(q('passport-status')){
            q('passport-status').tabIndex=-1;q('passport-status').focus();
          }
        }
        catch {q('import-status').textContent=t('Chưa lưu được nhật ký. Kiểm tra bộ nhớ thiết bị rồi thử lại.','The journal could not be saved. Check device storage and try again.');button.disabled=false;}
      };
    } catch(error){
      const message=error?.message==='waypoints'?
        t('Một điểm trên tuyến không hợp lệ. Hãy xuất lại Hộ chiếu trên thiết bị gửi.','A route point is invalid. Export the passport again on the sending device.'):
        error?.message==='scorecards'?
        t('Bảng điểm đối đầu trong tệp không hợp lệ. Hãy xuất lại Hộ chiếu trên thiết bị gửi.','A match scorecard in this file is invalid. Export the passport again on the sending device.'):
        error?.message==='dailyBests'?
        t('Kỷ lục trong tệp không khớp với ngày chơi và ba ghim. Hãy xuất lại Hộ chiếu trên thiết bị gửi.','A daily score could not be verified for its course and three pins. Export the passport again on the sending device.'):
        t('Tệp nhật ký không hợp lệ hoặc vượt 8 MB. Hãy dùng tệp xuất trực tiếp từ Hộ chiếu.','Invalid journal or file over 8 MB. Use a file exported from the passport.');
      status(message);toast(t('Chưa nhập nhật ký.','Journal was not imported.'));
    }
  });
  return {render(record){render(record);loadGuide();}};
}
