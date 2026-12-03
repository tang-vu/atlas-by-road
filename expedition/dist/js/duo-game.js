import { displayLanguage } from "./display-language.js";
import {worldMap} from './maps.js';
import {markerMap} from './challenge-markers.js';
import {decodeHunt,huntInLanguage,validPin} from './hunt-codec.js';
import {matchUrl,sideName} from './match-result.js';
import {courseSource,getDailyTour,readCourseSource,validTourDate} from './tapeout.js';
import {pointsFor,scoreGuess,utcDay} from './challenge-week.js';
import {distanceKm} from './itinerary-geo.js';
import {duoUrl,freshDuo,lockGuess,nextPhoto,nextSeat,restoreDuo,roundIndex,seatPins,startGuess} from './duo-rounds.js';

const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const lang = displayLanguage();
const en = lang === "en";
const t=(vi,english)=>en?english:vi;
const write=(id,text)=>{$(id).textContent=text;};
const show=(id,visible)=>{$(id).hidden=!visible;};
const player=n=>sideName('p'+n,en);
const numbers=new Intl.NumberFormat(lang,{maximumFractionDigits:0});
const coord=new Intl.NumberFormat(lang,{maximumFractionDigits:4});
const coordText=pin=>pin.map(n=>coord.format(n)+'°').join(' / ');
const photoNumber=i=>t('Ảnh ','Photo ')+(i+1)+' / 3';

function languageLink(url) {
  const other=new URL(url);
  other.searchParams.set('lang',en?'vi':'en');
  const link=$('language');
  link.href=other.href;
  link.lang=link.hreflang=en?'vi':'en';
  link.textContent=en?'Tiếng Việt':'English';
}
document.documentElement.lang=lang;
$('home').href='./?lang='+lang;
languageLink(location.href);
write('title',t('Hai người, một bản đồ','Two players, one map'));
document.title=$('title').textContent+' · Atlas by Road';
write('intro',t('Chuyền máy để mỗi người đoán cùng một bức ảnh. Sau ba ảnh, ai có nhiều điểm hơn sẽ thắng.',
  'Pass the phone so each of you can guess the same landscape. The higher total after three photos wins.'));
write('status',t('Đang mở bộ ảnh…','Opening the course…'));
write('confirm',t('Chốt ghim của tôi','Lock my pin'));
write('manual-label',t('Nhập tọa độ','Enter coordinates'));
write('lat-label',t('Vĩ độ','Latitude'));write('lon-label',t('Kinh độ','Longitude'));
write('place-pin',t('Đặt ghim','Place pin'));write('desc-label',t('Mô tả ảnh','Photo description'));
write('photo-error',t('Chưa tải được ảnh. Bạn có thể dùng gợi ý bên dưới.','The photo could not load. You can use the clue below.'));
write('retry-photo',t('Tải lại ảnh','Retry photo'));
write('scorecard',t('Mở bảng điểm của hai người','Open your match scorecard'));
write('replay',t('Chơi lại từ đầu','Start a new match'));
write('next',t('Đến ảnh tiếp theo','Continue to the next photo'));
$('in').setAttribute('aria-label',t('Phóng to bản đồ','Zoom in on map'));
$('out').setAttribute('aria-label',t('Thu nhỏ bản đồ','Zoom out on map'));

async function json(path) {
  const response=await fetch(path);
  if(!response.ok)throw Error(path);
  return response.json();
}
function fail(message,invalid=false) {
  write('status',message);
  show('status',true);
  write('retry',invalid?t('Chơi bộ ảnh hôm nay','Play today’s course'):t('Tải lại','Retry'));
  $('retry').href=invalid?'duo.html?lang='+lang:location.href;
  show('retry',true);
}

async function start() {
  const date=params.get('date')??utcDay(),hunt=params.get('hunt');
  const source=readCourseSource(params.get('draw'));
  const invalid=()=>fail(t('Liên kết bộ ảnh chưa đầy đủ. Hãy mở lại toàn bộ liên kết mời.',
    'This course link is incomplete. Reopen the full invitation.'),true);
  if(['date','hunt','draw'].some(k=>params.getAll(k).length>1) || !validTourDate(date) ||
      ['rival','target','demo','mode','against'].some(k=>params.has(k)) ||
      (hunt!==null && (params.has('date') || !hunt)) || (params.has('draw') && (!source || !params.has('date'))))return invalid();
  const [places,translations,descriptions]=await Promise.all([json('data/places.json'),en?json('data/challenge-en.json'):null,
    json('data/photo-descriptions.json').catch(()=>({}))]);
  let stops,proof=null,authored=null;
  if(hunt){
    authored=huntInLanguage(decodeHunt(hunt,places),lang);
    if(!authored)return invalid();
    stops=authored.stops.map(stop=>places.find(p=>p.id===stop.id));
    write('course',t('Bộ ảnh do người chơi chọn','Player-made course'));
  }else{
    const tour=await getDailyTour(places,date,{snapshotOnly:!!source});
    stops=tour.stops;
    proof={...tour.proof,...source};
    write('course',new Intl.DateTimeFormat(lang,{dateStyle:'long',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'))+' · UTC');
  }
  const url=duoUrl({hunt,date,proof},lang,location.href);
  history.replaceState(null,'',url.href);
  languageLink(url);
  const key='atlas.duo.v1/'+(hunt?'hunt/'+hunt:date+'/'+courseSource(proof));
  let state=freshDuo(),stored=true;
  function read(){
    try{return restoreDuo(JSON.parse(sessionStorage.getItem(key)));}catch{return freshDuo();}
  }
  state=read();
  function persist() {
    try{sessionStorage.setItem(key,JSON.stringify(state));}
    catch{
      stored=false;
      write('storage-note',t('Trình duyệt chỉ giữ ván này trong khi trang còn mở.',
        'This match lasts while this page stays open.'));
      show('storage-note',true);
    }
  }
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  $('map').replaceChildren(svg);
  const map=markerMap(svg,{mapLabel:t('Bản đồ thế giới để đặt ghim','World map for placing a pin')},
    select,()=>state.pending,()=>state.phase!=='play',()=>{});
  svg.setAttribute('aria-describedby','round map-description selection');
  let boundariesMissing=false;
  function mapHelp(){
    const normal=state.phase==='reveal'?t('Vòng tròn là ghim người chơi 1, tam giác là người chơi 2. Hình thoi đánh dấu địa danh.',
      'The circle is Player 1, the triangle is Player 2. The diamond marks the landmark.'):
      t('Chạm bản đồ để đặt ghim hoặc dùng phím mũi tên để dịch ghim. Dùng + và − để thu phóng.',
        'Tap the map to place a pin or move it with the arrow keys. Use + and − to zoom.');
    write('map-description',(boundariesMissing?t('Chưa tải được đường biên các nước. ','Country borders could not load. '):'')+normal);
  }
  function setSelection() {
    const pin=state.pending;
    $('confirm').disabled=!pin;
    write('selection',pin?coordText(pin):t('Chọn một điểm trên bản đồ.','Choose a point on the map.'));
    $('lat').value=pin?Number(pin[0].toFixed(5)):'';
    $('lon').value=pin?Number(pin[1].toFixed(5)):'';
    map.draw(pin);
  }
  function select(pin) {
    if(state.phase!=='play'||!validPin(pin))return false;
    state={...state,pending:pin};
    persist();setSelection();return true;
  }
  function transition(next,focus) {
    state=next;persist();render(focus);
  }
  function focusOn(id) {
    $(id).focus({preventScroll:true});
    if(id==='ready')window.scrollTo(0,0);
    else $(id).scrollIntoView({block:'center'});
  }
  function render(focus) {
    const i=roundIndex(state),reveal=state.phase==='reveal',passing=state.phase==='pass';
    const p=stops[i],info=en?translations[p.id]:p,seat=nextSeat(state);
    // Clear the previous turn before making any panel available to the next player.
    show('play',false);show('reveal',false);show('pass',false);
    map.reset();map.draw(null);$('manual').open=false;$('description').open=false;
    $('results').replaceChildren();$('coord-form').reset();$('scorecard').removeAttribute('href');
    for(const id of ['selection','landmark','country','words','clue','round','map-title','map-description','outcome'])write(id,'');
    $('photo').removeAttribute('src');$('photo').alt='';$('credit').href='credits.html';write('credit','');
    $('confirm').disabled=true;
    if(passing){
      write('pass-round',photoNumber(i));
      write('holder',state.pins.length===0?t('Người chơi 1 mở màn','Player 1 goes first'):
        t('Đến lượt ','Your turn, ')+player(seat));
      write('pass-help',state.pins.length%2?t('Ghim đầu tiên đã được cất đi. Hãy chuyền máy để người còn lại tự đoán.',
        'The first pin is hidden. Pass the phone so the other player can make a guess.'):
        t('Cầm máy và giữ bí mật vị trí bạn chọn. Sau khi cả hai chốt ghim, cùng xem đáp án.',
          'Take the phone and keep your guess to yourself. You’ll see the answer once you’ve both locked a pin.'));
      write('ready',t('Tôi là ','I’m ')+player(seat)+t(' · Xem ảnh',' · Show photo'));
      show('pass',true);
      if(focus)focusOn('ready');
      return;
    }
    write('round',photoNumber(i));
    $('photo').alt=t('Phong cảnh cần nhận diện','Mystery landscape');
    show('photo-missing',false);$('photo').src=p.image;
    const clue=authored?.stops[i];
    write('clue',clue?.clue||info.clue);$('clue').lang=clue?.clue && clue.clueLanguage ||lang;
    const words=descriptions[p.id]?.[lang];
    write('words',words||'');show('description',!!words);
    write('credit',t('Nguồn ảnh','Photo credits')+(reveal?' · '+p.photo.author+' · '+p.photo.license:''));
    if(reveal)$('credit').href='credits.html#'+p.id;
    write('map-title',reveal?t('Hai ghim trên bản đồ','Both pins on the map'):player(seat)+t(' đặt ghim',', place your pin'));
    show('play',true);map.resize();mapHelp();
    show('pin-action',!reveal);show('manual',!reveal);show('reveal',reveal);
    if(!reveal){
      setSelection();if(boundariesMissing)$('manual').open=true;
      if(focus){window.scrollTo(0,0);$('photo').closest('figure').focus({preventScroll:true});}
      return;
    }
    write('landmark',info.name);write('country',info.country);
    const target=[p.lat,p.lon],first=seatPins(state,1),second=seatPins(state,2);
    map.draw(first[i],target,second[i]);map.fitResult();
    for(const [n,pins] of [[1,first],[2,second]]){
      const km=distanceKm(pins[i],target),row=document.createElement('li');
      row.textContent=player(n)+' · '+numbers.format(pointsFor(km))+t(' điểm · ',' points · ')+numbers.format(km)+' km';
      $('results').append(row);
    }
    const finished=state.pins.length===6;
    show('next',!finished);show('finish-actions',finished);show('outcome',finished);
    if(finished){
      const total=pins=>pins.reduce((sum,pin,i)=>sum+scoreGuess(pin,stops[i]),0);
      const a=total(first),b=total(second);
      const winner=a===b?t('Hai người hòa điểm.','The match is a tie.'):
        player(a>b?1:2)+t(' thắng.',' wins.');
      write('outcome',winner+' '+player(1)+' · '+numbers.format(a)+' / '+player(2)+' · '+numbers.format(b));
      $('scorecard').href=matchUrl({duo:true,hunt,date,ids:stops.map(p=>p.id),host:first,guest:second,en,proof},location.href).href;
    }
    if(focus)focusOn('landmark');
  }
  $('photo').onerror=()=>{if(state.phase!=='pass'&&$('photo').hasAttribute('src'))show('photo-missing',true);};
  $('photo').onload=()=>show('photo-missing',false);
  $('retry-photo').onclick=()=>{$('photo').src=stops[roundIndex(state)].image;};
  $('ready').onclick=()=>transition(startGuess(state),true);
  $('coord-form').onsubmit=event=>{
    event.preventDefault();
    const pin=[$('lat').valueAsNumber,$('lon').valueAsNumber];
    if(select(pin)){map.center(pin);$('confirm').focus();}
  };
  $('confirm').onclick=()=>{if(state.phase==='play'&&state.pending)transition(lockGuess(state),true);};
  $('next').onclick=()=>transition(nextPhoto(state),true);
  $('replay').onclick=()=>{if(state.phase==='reveal'&&state.pins.length===6)transition(freshDuo(),true);};
  window.addEventListener('pageshow',event=>{if(event.persisted&&stored){state=read();render(false);}});
  show('status',false);render(false);
  const geography=document.createElement('div');
  worldMap(geography,[],()=>{}).then(()=>{
    svg.querySelector('.grid-line').before(...geography.querySelectorAll('path.country'));
  }).catch(()=>{boundariesMissing=true;if(state.phase==='play')$('manual').open=true;if(state.phase!=='pass')mapHelp();});
}
start().catch(()=>fail(t('Chưa tải được bộ ảnh trên thiết bị này.','Could not load the course on this device.')));
