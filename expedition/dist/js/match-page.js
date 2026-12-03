import { displayLanguage } from "./display-language.js";
import {huntInLanguage} from './hunt-codec.js';
import {exampleMatch,exampleSide,isFilmRace,matchUrl,readMatch,rematchUrl,sideName} from './match-result.js';
import {courseSource} from './tapeout.js';
import {passportImportKey,pointsFor,watchUtcDay} from './challenge-week.js';
import {resultTripUrl} from './challenge-finish.js';
import {matchJournal,scorecardHref,scorecardId,scorecardPrefix} from './match-journal.js';
import {shareLink} from './copy-link.js';

const el=id=>document.getElementById(id);
const lang = displayLanguage();
const en = lang === "en";
const t=(vi,english)=>en?english:vi;
const number=new Intl.NumberFormat(lang);
const title=t('Kết quả đối đầu','Match result');
document.documentElement.lang=lang;
document.title=title+' · Atlas by Road';el('match-title').textContent=title;
el('brand').href='./?lang='+lang;
el('language').lang=en?'vi':'en';el('language').textContent=en?'Tiếng Việt':'English';
el('daily').href='challenge.html?lang='+lang;el('daily').textContent=t('Mở thử thách hôm nay','Open today’s challenge');
el('retry').textContent=t('Tải lại kết quả','Retry loading result');
el('solo').textContent=t('Tự đoán bộ ảnh này','Play this course solo');
el('rounds-title').textContent=t('Điểm từng lượt','Points by round');
el('rounds-hint').textContent=t('Chọn một lượt để mở đáp án và xem các ghim trên bản đồ.','Choose a round to reveal the destination and compare the pins on a map.');
el('round-label').textContent=t('Lượt','Round');
el('score-rule').textContent=t('Thiết bị tính điểm từ sáu ghim trong liên kết. Đoán đúng vị trí được 1.000 điểm. Cách 1.600 km được '+pointsFor(1600)+' điểm.',
  'This device scores the six shared pins. An exact guess earns 1,000 points. A guess 1,600 km away earns '+pointsFor(1600)+'.');
const pinsDialog=el('pin-review');
let revision=0, catalog, courseDate, today, sourceController, currentCard;
el('card-passport').href='./?lang='+lang+'#passport';
el('card-passport').textContent=t('Mở Hộ chiếu','Open passport');
el('share-card').textContent=typeof navigator.share==='function'?t('Gửi bảng điểm','Share scorecard'):t('Chép liên kết','Copy link');
el('card-url').setAttribute('aria-label',t('Liên kết bảng điểm','Scorecard link'));
function paintCard() {
  const kept=['played','saved'].includes(matchJournal.stored(currentCard));
  el('keep-card').textContent=kept?t('Bỏ khỏi Hộ chiếu','Remove from passport'):t('Lưu vào Hộ chiếu','Save to passport');
  el('keep-card').dataset.action=kept?'remove':'save';
}
el('keep-card').onclick=()=>{
  if(!currentCard)return;
  const kept=el('keep-card').dataset.action==='remove';
  const ok=kept?matchJournal.remove(currentCard):matchJournal.save(currentCard);
  paintCard();
  el('card-status').textContent=!ok?t('Chưa cập nhật được Hộ chiếu trên thiết bị này. Bạn có thể giữ liên kết bảng điểm.','Could not update this device’s passport. You can keep the scorecard link.'):
    kept?t('Đã bỏ bảng điểm khỏi Hộ chiếu.','Scorecard removed from your passport.'):t('Đã lưu bảng điểm vào Hộ chiếu trên thiết bị này.','Scorecard saved in this device’s passport.');
};
el('share-card').onclick=async()=>{
  if(!currentCard)return;
  const version=revision, url=new URL(scorecardHref(currentCard,en),location.href).href;
  const method=await shareLink('Atlas by Road · '+title,url);
  if(version!==revision||method==='cancelled')return;
  const field=el('card-url');field.hidden=method!=='manual';
  el('card-status').textContent=method==='shared'?t('Đã chia sẻ bảng điểm.','Scorecard shared.'):method==='copied'?t('Đã chép liên kết bảng điểm.','Scorecard link copied.'):
    t('Sao chép liên kết bên dưới.','Copy the link below.');
  if(!field.hidden){field.value=url;field.focus();field.select();}
};
window.addEventListener('storage',e=>{if(currentCard && (!e.key || e.key===passportImportKey || e.key===scorecardPrefix+currentCard))paintCard();});
window.addEventListener('pageshow',()=>{if(currentCard)paintCard();});
watchUtcDay(day=>{today=day;el('today').hidden=day===courseDate;});
async function read(path){
  const r=await fetch(path);if(!r.ok)throw Error(path);return r.json();
}
function render(match,translations,version,example){
  const film=!match.duo&&!match.hunt&&isFilmRace(match.date,match.host);
  const refs=new URL(location.href).searchParams.getAll('ref');
  const hostRef=example?'a':!match.duo && refs.length===1?exampleSide(refs[0],match.date,match.host):null;
  const host=match.duo?sideName('p1',en):film?t('Ghim trong phim','Film pins'):match.demo?'Atlas':sideName(hostRef??'host',en);
  const guest=sideName(match.duo?'p2':example?'b':'guest',en);
  el('example-note').hidden=!example&&!film&&!hostRef;
  if(hostRef&&!example)el('example-note').textContent=t('Trận này dùng bộ ghim '+hostRef.toUpperCase()+' của bảng điểm minh họa ngày 02/12/2026.',
    'This race uses the '+hostRef.toUpperCase()+' pins from the December 2, 2026 example match.');
  if(film)el('example-note').textContent=t('Ba ghim đối thủ khớp với tọa độ hiển thị đến hai chữ số thập phân trong phim Atlas.','The opponent’s three pins match the coordinates shown to two decimal places in the Atlas film.');
  if (example) el('example-note').textContent=t('Sáu ghim minh họa trên bộ ảnh ngày 02/12/2026. Biên nhận bộ ảnh được ghi tại khối X Layer hiển thị bên dưới.',
    'Six illustrative guesses on the December 2, 2026 course. The course receipt was captured at the X Layer block shown below.');
  const names=p=>en?translations[p.id]:p, ids=match.stops.map(p=>p.id);
  currentCard=scorecardId(matchUrl({...match,ids,en,proof:match.source,reference:hostRef},location.href),example);
  paintCard();
  if(match.date){
    el('match-course').textContent=new Intl.DateTimeFormat(lang,{timeZone:'UTC',dateStyle:'long'}).format(new Date(match.date+'T00:00:00Z'))+' · UTC';
  }else el('match-course').textContent=match.demo?t('Đấu thử với Atlas','Atlas reference race'):huntInLanguage(match.huntText,lang).title;
  el('match-course').hidden=false;
  for(const [seat,name,link,total] of [['host',host,el('race'),match.hostTotal],['guest',guest,el('race-guest'),match.guestTotal]]){
    const score=number.format(total),action=t('Đấu với bộ ghim này','Race these pins');
    el(seat+'-name').textContent=el(seat+'-col').textContent=name;
    el(seat+'-score').textContent=score;
    link.querySelector('.seat-action').textContent=action;
    link.setAttribute('aria-label',name+' · '+score+t(' điểm',total===1?' point':' points')+' · '+action);
    link.href=rematchUrl(match,en,location.href,seat,seat==='host'?hostRef:example?'b':null).href;
  }
  const diff=match.hostTotal-match.guestTotal, winner=diff>0?host:guest;
  const margin=number.format(Math.abs(diff));
  const englishWinner=match.duo || example || (winner===host && hostRef) || winner==='Atlas'?winner:'The '+winner.toLowerCase();
  el('outcome').textContent=diff ? t(winner+' thắng cách biệt '+margin+' điểm.',englishWinner+' won by '+margin+(Math.abs(diff)===1?' point.':' points.')):
    match.sharedPins?t('Hai bên hòa điểm và đặt trùng cả ba ghim.','The match ended in a tie. Both players placed the same three pins.'):
      t('Hai bên hòa điểm.','The match ended in a tie.');
  const solo=new URL('challenge.html',location.href);solo.searchParams.set('lang',lang);
  if(match.hunt)solo.searchParams.set('hunt',match.hunt);else solo.searchParams.set('date',match.date);
  if(match.source)solo.searchParams.set('draw',courseSource(match.source));
  el('solo').href=solo.href;
  el('today').textContent=t('Chơi bộ ảnh hôm nay','Play today’s course');
  el('today').href='challenge.html?lang='+lang;
  courseDate=match.date;el('today').hidden=today===courseDate;
  const review=async(i,button)=>{
    try{
      const {openPinReview}=await import('./challenge-review.js');
      if(version!==revision||pinsDialog.open)return;
      el('review-status').textContent='';
      openPinReview({dialog:pinsDialog,en,stops:match.stops,names,latest:match.host,rival:match.guest,
        participants:{host,guest},source:'run',index:i,finished:true,pointsFor,
        tripUrl:resultTripUrl(ids,'Atlas'+(match.date?' · '+match.date:''),en).href,
        placeUrl:p=>'./?place='+encodeURIComponent(p.id)+'&lang='+lang,returnTo:button});
    }catch{if(version===revision)el('review-status').textContent=t('Chưa mở được bản đồ. Hãy thử lại.','Could not open the map. Please try again.');}
  };
  const rows=match.rounds.map((round,i)=>{
    const row=document.createElement('tr'), heading=document.createElement('th'), button=document.createElement('button');
    heading.scope='row';button.type='button';button.setAttribute('aria-haspopup','dialog');
    const label=t('Lượt ','Round ')+(i+1);
    button.textContent=label;button.setAttribute('aria-label',t('Mở đáp án và ghim · ','Reveal destination and pins · ')+label);
    button.onclick=()=>review(i,button);heading.append(button);row.append(heading);
    for(const seat of ['host','guest']){
      const cell=document.createElement('td');cell.textContent=number.format(round[seat].points);row.append(cell);
    }
    return row;
  });
  el('rounds').replaceChildren(...rows);
  el('match').hidden=false;el('load-status').hidden=true;
}
async function open(){
  const version=++revision;
  currentCard=null;el('card-url').hidden=true;el('card-status').textContent='';
  sourceController?.abort();
  sourceController=new AbortController();
  const {signal}=sourceController;
  el('match-source').hidden=true;
  if(pinsDialog.open)pinsDialog.close();
  const other=new URL(location.href);other.searchParams.set('lang',en?'vi':'en');el('language').href=other.href;
  el('match').hidden=el('match-course').hidden=el('unavailable').hidden=el('retry').hidden=true;
  el('review-status').textContent='';el('load-status').hidden=false;
  el('load-status').textContent=t('Đang mở kết quả…','Opening match result…');
  try{
    catalog ??= Promise.all([read('data/places.json'),en?read('data/challenge-en.json'):null]);
    const [places,translations]=await catalog;
    if(version!==revision)return;
    const example=!location.hash && new URL(location.href).searchParams.get('sample')==='daily';
    let hash=location.hash;
    if (example) {
      const receipt=await read('assets/daily-course-2026-12-02.json');
      if (version!==revision) return;
      hash=matchUrl({...exampleMatch,date:receipt.date,ids:receipt.stops,proof:receipt.proof,en},location.href).hash;
    }
    const match=readMatch(hash,places);
    if(!match){
      el('load-status').textContent=t('Liên kết kết quả chưa đầy đủ hoặc không khớp với bộ ảnh. Hãy mở lại toàn bộ liên kết đã nhận.',
        'This result link is incomplete or does not match the course. Reopen the complete link you received.');
      el('unavailable').hidden=false;return;
    }
    matchJournal.list(places);
    render(match,translations,version,example);
    if (match.date) {
      try {
        const {showMatchSource}=await import('./match-source.js');
        if (!signal.aborted) await showMatchSource(match,places,en,signal,[new URL(el('race').href),new URL(el('race-guest').href)]);
      } catch {
        if (!signal.aborted) el('review-status').textContent=t('Chưa mở được nguồn bộ ảnh. Hãy tải lại để thử lại.','Could not load the course source. Reload to try again.');
      }
    }
  }catch{
    if(version!==revision)return;
    catalog=null;el('load-status').textContent=t('Chưa tải được dữ liệu bộ ảnh.','Could not load the course data.');
    el('unavailable').hidden=el('retry').hidden=false;
  }
}
el('retry').onclick=open;
window.addEventListener('hashchange',open);
open();
