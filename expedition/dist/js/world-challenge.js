import {installMapView} from './challenge-map-view.js';
import {installPlaceFinder} from './map-place-finder.js';
import {installPhotoInspection} from './challenge-photo.js';
import {createDraftStore,validDraftView,withRoundLock} from './challenge-draft.js';
import {worldMap} from './maps.js';
import {getDailyTour, tourReceipt, validTourDate, courseRecord, courseSource, readCourseSource} from './tapeout.js';
import {playableReceiptUrl} from './course-receipt-link.js';
import {createDrawPanel} from './challenge-draw.js';
import {decodeHunt, decodeRival, encodeHunt, encodeRival, huntInLanguage, validPin} from './hunt-codec.js';
import {atlasHunt,atlasPins,isFilmRace,matchUrl,raceKey,scorecardSide,sideName} from './match-result.js';
import {importedDailyBest,passportImportKey,pointsFor,utcDay,watchUtcDay,weekResults} from './challenge-week.js';
import {practiceComparison,practiceFromBests,practiceHref,practiceTitle,readPractice} from './photo-practice.js';
export {pointsFor} from './challenge-week.js';
import {passportLog} from './passport-log.js';
import {fullRun,lastFinish,resultTripUrl} from './challenge-finish.js';
import {matchJournal,scorecardId} from './match-journal.js';
import {shareLink} from './copy-link.js';
export {validPin} from './hunt-codec.js';
import {distanceKm,arcPoints,routeSummary,splitWrappedArc} from './itinerary-geo.js';
import {legText,pinDistanceText} from './itinerary-overview.js';
export {distanceKm} from './itinerary-geo.js';

export function readFriendTarget(params) {
  if (params.getAll('date').length !== 1 || !validTourDate(params.get('date')) ||
      params.getAll('target').length !== 1) return null;
  const value = params.get('target');
  return /^(0|[1-9]\d{0,3})$/.test(value) && Number(value) <= 3000 ? Number(value) : null;
}

export function restoreProgress(raw, ids) {
  const fresh = {course: ids, step: 0, guesses: [], best: null};
  if (!raw || !Array.isArray(raw.course) || raw.course.length !== ids.length ||
      !raw.course.every((id, i) => id === ids[i])) return fresh;
  if (Array.isArray(raw.best) && raw.best.length === ids.length && raw.best.every(validPin))
    fresh.best = raw.best;
  if (!Array.isArray(raw.guesses) || raw.guesses.length > ids.length ||
      !raw.guesses.every(validPin) || !Number.isInteger(raw.step) || raw.step < 0 ||
      raw.step > raw.guesses.length || raw.guesses.length - raw.step > 1) return fresh;
  const state={...fresh,step:raw.step,guesses:raw.guesses};
  if(typeof raw.attempt==='string'&&/^[a-zA-Z0-9-]{1,64}$/.test(raw.attempt))state.attempt=raw.attempt;
  if(Number.isSafeInteger(raw.lastPlayed))state.lastPlayed=raw.lastPlayed;
  if(readCourseSource(raw.draw))state.draw=raw.draw;
  return state;
}

// Different scores use different keys, so concurrent writers cannot replace a
// higher score with a lower one. Keep only the strongest observed record.
export function mergeDailyBest(storage, prefix, candidate, score, persist = true) {
  let best = candidate;
  let highest = best ? score(best) : -1;
  const records = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const suffix = key.slice(prefix.length);
    const rank = Number(suffix);
    if (!Number.isInteger(rank) || rank < 0 || rank > 3000 || String(rank) !== suffix) continue;
    records.push({key,rank});
    if (rank < highest) continue;
    let pins;
    try { pins = JSON.parse(storage.getItem(key)); } catch { continue; }
    if (Array.isArray(pins) && pins.length === 3 && pins.every(validPin) && score(pins) === rank) {
      highest = rank;
      best = pins;
    }
  }
  if (best && persist) {
    const key = prefix + highest, value = JSON.stringify(best);
    if (storage.getItem(key) !== value) storage.setItem(key,value);
    for (const record of records) if (record.rank < highest) storage.removeItem(record.key);
  }
  return best;
}

const en = {
  inspectPhoto:'Inspect photo',recheckPhoto:'Check photo again',closePhoto:'Close photo',fitPhoto:'Fit photo',photoDescription:'Photo description',toMap:'Go to map',retryPhoto:'Retry photo',
  aboutPlace:'Explore this landmark',photoKeys:'Pinch or use + and − to zoom. Drag or use the arrow keys to look around. Home fits the whole photo.',
  resultTrip:'Preview a three-stop trip',reviewPins:'Review pins',reviewHistory:'Review saved pins (reveals places)',reviewBest:'Review best',noHistory:'No complete set of pins for this course on this device.',
  passport:'My passport',wish:'Save for later',wished:'Saved to wishlist',sessionWish:'Wishlist change kept for this visit.',
  week:'Your seven-day atlas',weekCount:n=>n+' of 7 courses completed on this device. Pick a date to play.',weekOffline:'Pick a UTC date to play.',weekPlay:'Play',weekToday:'Today',
  home:'Atlas home',title:'Where in the world?',intro:'Three photographs from three continents. Where will you put your pin?',
  score:'Score',best:'Daily best',clue:'Field clue',visit:'Explore this place',source:'Read about this place',credits:'Photo credits',
  mapTitle:'Place your pin',coordinates:'Enter coordinates',latitude:'Latitude',longitude:'Longitude',placePin:'Place pin',
  confirm:'Lock in my guess',finish:'Three places discovered',again:'Play this course again',travel:'Explore the atlas',
  share:'Share the daily course',about:'How scoring works',mapSource:'Map credits',
  invite:'Race my three pins',inviteCopied:'Race link copied. Each pin appears after your friend locks in a guess.',
  ghostNote:'Lock in each guess to see both pins on the map.',ghostScore:n=>'Race a friend · '+n+' / 3,000',
  friendPin:'Friend’s pin',own:'You',other:'Friend',closer:'Your pin was closer.',farther:'Your friend was closer.',same:'Both pins were equally close.',
  invalidRival:'The rival pins could not be read for this course. You can play it solo.',
  distanceSum:'Total distance from the three landmarks',rivalLegend:'The blue triangle marks your friend’s guess.',
  spoilers:'Include place names and result maps',studio:'Make a mystery hunt',remix:'Remix this hunt',customType:'Player-made mystery hunt',customIntro:'A player picked these three places. Where will you put your pin?',
  badHunt:'This hunt link is incomplete or contains an unknown place.',huntLabel:'Hunt best',huntShare:'Share this hunt',huntCopied:'Hunt link copied.',
  customProof:'The author selected these three places and their order.',customStore:'Your progress and best on this hunt are saved in this browser.',
  authorClue:'Creator’s clue',postcard:'Download results postcard',postcardDone:'Your results postcard is ready.',postcardFail:'The postcard could not be drawn. Try again.',
  friendNote:'This target is the score shared by the sender.',friendScore:n=>'Friend’s target · '+n+' / 3,000',
  compare:(difference,amount)=>difference === 0 ? 'You tied your friend’s target. The difference is 0 points.' :
    'You finished '+amount+(Math.abs(difference) === 1 ? ' point ' : ' points ')+(difference > 0 ? 'ahead of' : 'behind')+' your friend’s target.',
  formula:'Distance follows a great circle. Each round awards 1,000 × exp(−distance in km ÷ 1,600), rounded to the nearest point.',
  loading:'Opening the challenge…',invalid:'That date is invalid. Use a real calendar date in YYYY-MM-DD format.',
  today:'Open today’s challenge',failed:'The course could not load. Retry when the atlas is available.',retry:'Retry',
  expand:'Expand map',closeMap:'Close expanded map',zoomIn:'Zoom in',zoomOut:'Zoom out',mapLabel:'World map for placing a guess',
  mapHelp:'Tap to place a pin. Pinch or use + to zoom. Drag across the Pacific in either direction. On the expanded map, the mouse wheel zooms where you point.',
  mapKeys:'Arrow keys move your pin. Zoom in for smaller steps or hold Shift for a fine adjustment. Alt + arrows pans. Use + and − to zoom, Home for the whole world and Enter to lock your guess.',
  fitPins:'Show all pins',
  mapLoading:'Loading country outlines. You can already place a pin or enter coordinates.',mapMissing:'Country outlines are unavailable. Use the grid or enter latitude and longitude.',resultTitle:'Your pin and the landmark',
  resultHelp:'The amber circle is your guess. The green diamond marks the landmark.',
  emptyPin:'Choose a point to enable your guess.',yourPin:'Your pin',actualPin:'Landmark',againNext:'Next photograph',
  finishNext:'See my results',missingPhoto:'Photo unavailable. Use the field clue below.',photoAlt:'Mystery landscape photograph',
  round:'Photo',away:length=>length+' away',points:'points',copied:'Dated link copied, with no answers.',copyManually:'Copy the link below.',
  shareLabel:'Challenge link',store:'Progress and daily best are saved in this browser.',noStore:'Progress is available for this session only.',
  live:'FabX circuit #24 selected the three places from the UTC date. This browser read the circuit on X Layer.',
  checking:'The saved FabX #24 gate circuit selected these places from the UTC date. Checking the same outputs on X Layer…',
  unconfirmed:'The saved FabX #24 gate circuit selected this course. The live check could not confirm these outputs.',
  snapshot:'This course uses the saved FabX circuit 24 and the UTC date to pick the three places.',
  readBlock:'View X Layer block',savedBlock:'View X Layer snapshot block',game:'World discovery challenge',
  receipt:'Open the dated route and download its circuit receipt',
  exactBlock:'Verify the draw and return to this game',
};
const vi = {
  inspectPhoto:'Xem ảnh lớn',recheckPhoto:'Xem lại ảnh',closePhoto:'Đóng ảnh',fitPhoto:'Toàn ảnh',photoDescription:'Mô tả ảnh',toMap:'Đến bản đồ',retryPhoto:'Tải lại ảnh',
  aboutPlace:'Khám phá địa danh này',photoKeys:'Dùng hai ngón hoặc phím + và − để phóng ảnh. Kéo hoặc dùng phím mũi tên để xem xung quanh. Phím Home hiện toàn ảnh.',
  resultTrip:'Xem lịch trình ba điểm',reviewPins:'Xem lại ghim',reviewHistory:'Xem ghim đã lưu (hiện đáp án)',reviewBest:'Xem kỷ lục',noHistory:'Thiết bị này chưa lưu đủ ba ghim cho bộ ảnh này.',
  passport:'Hộ chiếu của tôi',wish:'Lưu để đi sau',wished:'Đã lưu vào nơi muốn đến',sessionWish:'Thay đổi được giữ trong lần mở này.',
  week:'Bảy ngày khám phá',weekCount:n=>'Bạn đã hoàn thành '+n+'/7 bộ ảnh trên thiết bị này. Chọn một ngày để chơi.',weekOffline:'Chọn một ngày UTC để chơi.',weekPlay:'Chơi',weekToday:'Hôm nay',
  home:'Khởi hành',title:'Nhận diện thế giới',intro:'Ba bức ảnh từ ba châu lục. Bạn sẽ đặt ghim ở đâu?',
  score:'Điểm',best:'Kỷ lục ngày',clue:'Gợi ý thực địa',visit:'Đến địa danh này',source:'Tìm hiểu địa danh',credits:'Nguồn ảnh',
  mapTitle:'Đặt ghim của bạn',coordinates:'Nhập tọa độ',latitude:'Vĩ độ',longitude:'Kinh độ',placePin:'Đặt ghim',
  confirm:'Chốt vị trí',finish:'Đã khám phá đủ ba điểm',again:'Chơi lại bộ ảnh này',travel:'Khám phá Atlas',
  share:'Chia sẻ bộ ảnh theo ngày',about:'Cách tính điểm',mapSource:'Nguồn bản đồ',
  invite:'Thách bạn đấu ba ghim',inviteCopied:'Đã chép liên kết. Bạn của bạn sẽ thấy từng ghim sau khi chốt vị trí của họ.',
  ghostNote:'Chốt từng lượt để xem hai ghim trên cùng bản đồ.',ghostScore:n=>'Đấu với bạn bè · '+n+' / 3.000',
  friendPin:'Ghim của bạn chơi',own:'Bạn',other:'Bạn chơi',closer:'Ghim của bạn gần hơn.',farther:'Ghim của bạn chơi gần hơn.',same:'Hai ghim cách địa danh bằng nhau.',
  invalidRival:'Không đọc được ghim của bạn chơi cho bộ ảnh này. Bạn vẫn có thể chơi một mình.',
  distanceSum:'Tổng khoảng cách đến ba địa danh',rivalLegend:'Hình tam giác xanh lam đánh dấu ghim của bạn chơi.',
  spoilers:'Kèm đáp án và bản đồ ba lượt',studio:'Tạo thử thách riêng',remix:'Tạo biến thể từ bộ này',customType:'Thử thách do người chơi tạo',customIntro:'Một người chơi đã chọn ba địa danh này. Bạn sẽ đặt ghim ở đâu?',
  badHunt:'Liên kết thử thách bị thiếu hoặc có địa danh Atlas chưa biết.',huntLabel:'Kỷ lục bộ ảnh',huntShare:'Chia sẻ bộ ảnh này',huntCopied:'Đã chép liên kết đến bộ ảnh.',
  customProof:'Người tạo đã chọn ba địa danh và thứ tự các lượt.',customStore:'Trình duyệt này lưu tiến trình và kỷ lục của bạn cho bộ ảnh này.',
  authorClue:'Gợi ý của người tạo',postcard:'Tải bưu thiếp kết quả',postcardDone:'Bưu thiếp kết quả đã sẵn sàng.',postcardFail:'Chưa vẽ được bưu thiếp. Hãy thử lại.',
  friendNote:'Mốc điểm do người gửi chia sẻ qua liên kết.',friendScore:n=>'Mốc điểm bạn bè · '+n+' / 3.000',
  compare:(difference,amount)=>difference === 0 ? 'Bạn đã hòa với người gửi. Chênh lệch 0 điểm.' :
    'Bạn '+(difference > 0 ? 'cao hơn' : 'thấp hơn')+' mốc điểm của người gửi '+amount+' điểm.',
  formula:'Khoảng cách được đo theo đường tròn lớn. Mỗi lượt nhận 1.000 × exp(−khoảng cách theo km ÷ 1.600) điểm, làm tròn đến số nguyên gần nhất.',
  loading:'Đang mở thử thách…',invalid:'Ngày không hợp lệ. Hãy dùng một ngày có thực theo định dạng YYYY-MM-DD.',
  today:'Mở thử thách hôm nay',failed:'Chưa tải được bộ ảnh. Hãy thử lại khi truy cập được Atlas.',retry:'Thử lại',
  expand:'Mở rộng bản đồ',closeMap:'Đóng bản đồ mở rộng',zoomIn:'Phóng to',zoomOut:'Thu nhỏ',mapLabel:'Bản đồ thế giới để đặt ghim',
  mapHelp:'Chạm để đặt ghim. Dùng hai ngón hoặc nút + để phóng to. Kéo bản đồ qua hai bờ Thái Bình Dương. Trên bản đồ mở rộng, lăn chuột để phóng ngay chỗ đang trỏ.',
  mapKeys:'Phím mũi tên dịch ghim. Phóng to để dịch từng bước nhỏ hơn hoặc giữ Shift để chỉnh chính xác. Alt và mũi tên di chuyển bản đồ. Dùng + và − để thu phóng, Home để xem toàn thế giới, Enter để chốt ghim.',
  fitPins:'Xem tất cả ghim',
  mapLoading:'Đang tải đường biên các nước. Bạn có thể đặt ghim hoặc nhập tọa độ ngay.',mapMissing:'Chưa tải được đường biên các nước. Hãy dùng lưới bản đồ hoặc nhập tọa độ.',resultTitle:'Ghim và địa danh',
  resultHelp:'Hình tròn màu hổ phách là ghim của bạn. Hình thoi màu xanh là vị trí địa danh.',
  emptyPin:'Chọn một điểm để chốt vị trí.',yourPin:'Ghim của bạn',actualPin:'Địa danh',againNext:'Ảnh tiếp theo',
  finishNext:'Xem kết quả',missingPhoto:'Chưa tải được ảnh. Hãy dùng gợi ý bên dưới.',photoAlt:'Ảnh phong cảnh cần nhận diện',
  round:'Ảnh',away:length=>'Cách địa danh '+length,points:'điểm',copied:'Đã sao chép liên kết theo ngày, không kèm đáp án.',copyManually:'Sao chép liên kết bên dưới.',
  shareLabel:'Liên kết thử thách',store:'Tiến trình và kỷ lục ngày được lưu trong trình duyệt này.',noStore:'Tiến trình chỉ được giữ trong phiên này.',
  live:'Mạch FabX số 24 chọn ba địa danh từ ngày UTC. Trình duyệt đã đọc mạch trực tiếp trên X Layer.',
  checking:'Sơ đồ mạch FabX số 24 đã lưu chọn địa danh từ ngày UTC. Đang đối chiếu đầu ra trên X Layer…',
  unconfirmed:'Sơ đồ mạch FabX số 24 đã lưu chọn các địa danh này. Chưa xác nhận được đầu ra khi đối chiếu trực tiếp.',
  snapshot:'Bộ ảnh này dùng bản lưu của mạch FabX số 24 và ngày UTC để chọn ba địa danh.',
  readBlock:'Xem khối X Layer',savedBlock:'Xem khối X Layer của bản lưu',game:'Thử thách nhận diện thế giới',
  receipt:'Mở lộ trình và tải biên nhận của ngày này',
  exactBlock:'Kiểm chứng bộ ảnh rồi trở về lượt chơi',
};

const byId = id => document.getElementById(id);
const xy = ([lat, lon]) => [(lon + 180) * 2, (82 - lat) * 2];
const actual = p => [p.lat, p.lon];

function markerMap(svg, tr, choose, getPin, isLocked, onNavigate) {
  let unitsPerPixel = 1;
  const shape = (tag, attrs) => {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const grid = shape('path', {class:'grid-line','aria-hidden':'true'});
  const lines = [];
  for (let x = 0; x < 720; x += 60) lines.push('M' + x + ' -16v360');
  for (let y = 44; y < 344; y += 60) lines.push('M0 ' + y + 'h720');
  grid.setAttribute('d', lines.join(''));
  const world={x:0,y:-16,width:720,height:360};
  const defs=shape('defs',{}), tileClip=shape('clipPath',{id:'guess-tile-clip'}), viewClip=shape('clipPath',{id:'guess-view-clip'});
  const viewRect=shape('rect',world);
  tileClip.append(shape('rect',world)); viewClip.append(viewRect); defs.append(tileClip,viewClip);
  const terrain=shape('g',{id:'guess-terrain','clip-path':'url(#guess-tile-clip)'});
  terrain.append(shape('rect',{...world,fill:'#1b3440'}),grid);
  const marks=shape('g',{id:'guess-marks'}), tracks=shape('g',{}), pins=shape('g',{});
  marks.append(tracks,pins);
  const layer=shape('g',{'aria-hidden':'true','clip-path':'url(#guess-view-clip)'});
  // Repeat shapes across the date line without duplicating data or keyboard stops.
  for(const group of [terrain,marks]) {
    layer.append(shape('use',{href:'#'+group.id,x:-720}),group,shape('use',{href:'#'+group.id,x:720}));
  }
  svg.append(defs,layer);
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', tr.mapLabel);
  svg.setAttribute('aria-describedby', 'round map-description selection reference-name');
  let visiblePin, visibleTarget, visibleRival, reference, comparison=[];
  function track(start, target, className) {
    const arc=arcPoints({lat:start[0],lon:start[1]},{lat:target[0],lon:target[1]}).map(([lon,lat])=>xy([lat,lon]));
    comparison.push(...arc);
    const d=splitWrappedArc(arc,720).map(line=>line.map(([x,y],i)=>(i?'L':'M')+x.toFixed(3)+' '+y.toFixed(3)).join('')).join('');
    return shape('path',{class:className,d});
  }
  function draw(pin, target, rival) {
    visiblePin = pin;
    visibleTarget = target;
    visibleRival = rival;
    comparison=[]; tracks.replaceChildren();
    if (pin && target) tracks.append(track(pin,target,'track'));
    if (pin && target && rival) tracks.append(track(rival,target,'track rival-track'));
    drawMarkers();
  }
  function drawMarkers() {
    pins.replaceChildren();
    const pin=visiblePin,target=visibleTarget,rival=visibleRival;
    if(reference){
      const [cx,cy]=xy(reference);
      pins.append(shape('circle',{class:'reference-ring',cx,cy,r:10*unitsPerPixel}));
    }
    if(!pin)return;
    const [x, y] = xy(pin);
    pins.append(shape('circle', {class:'guess', cx:x, cy:y, r:(target ? 8 : 5.5) * unitsPerPixel}));
    if (target) {
      const [cx, cy] = xy(target);
      const r = 6 * unitsPerPixel;
      pins.append(shape('path', {class:'actual', d:'M' + cx + ' ' + (cy-r) + 'l' + r + ' ' + r + 'l-' + r + ' ' + r + 'l-' + r + ' -' + r + 'Z'}));
    }
    if (target && rival) {
      const [rx,ry] = xy(rival), r = 9 * unitsPerPixel;
      pins.append(shape('path',{class:'rival-pin',d:'M'+rx+' '+(ry-r)+'l'+r+' '+(r*1.8)+'h'+(-2*r)+'Z'}));
    }
  }
  const view = installMapView(svg,{choose,getPin,getReference:()=>reference,isLocked,onNavigate,boundsChanged(bounds){
    ['x','y','width','height'].forEach((key,i)=>viewRect.setAttribute(key,bounds[i]));
  },resolutionChanged(value) {
    unitsPerPixel = value;
    drawMarkers();
  }});
  return {...view,draw,reference(pin){reference=pin;drawMarkers();},fitResult:()=>view.fit(comparison)};
}

async function readJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path);
  return response.json();
}
async function play() {
  const params = new URLSearchParams(location.search);
  const english = params.get('lang') === 'en';
  const lang = english ? 'en' : 'vi';
  const sample = params.get('demo') === 'waterlines' && params.getAll('demo').length === 1 &&
    !['hunt','rival','date','target'].some(key => params.has(key));
  const tr = {...(english ? en : vi)};
  if (sample) Object.assign(tr,english ? {
    customType:'Atlas reference race',customIntro:'A bay, a waterfall and a passage through ice. How close can you get to each?',
    customProof:'Atlas selected three landscapes shaped by water and placed three reference guesses for this race.',
    ghostScore:n=>'Race Atlas · '+n+' / 3,000',friendPin:'Atlas pin',other:'Atlas',farther:'Atlas was closer.',
    ghostNote:'These are three preset Atlas guesses. Lock in yours to see how close you came.',
    rivalLegend:'The blue triangle marks the Atlas guess.',
    compare:(difference,amount)=>difference === 0 ? 'You tied Atlas.' : 'You finished '+amount+' points '+(difference>0 ? 'ahead of' : 'behind')+' Atlas.',
  } : {
    customType:'Đấu thử với Atlas',customIntro:'Một vịnh biển, một thác nước và một eo biển giữa băng. Bạn đoán được gần đến đâu?',
    customProof:'Atlas đã chọn ba cảnh quan do nước tạo hình và đặt sẵn ba ghim cho lượt đấu này.',
    ghostScore:n=>'Đấu với Atlas · '+n+' / 3.000',friendPin:'Ghim Atlas',other:'Atlas',farther:'Ghim Atlas gần hơn.',
    ghostNote:'Atlas đã đặt sẵn ba ghim. Chốt ghim của bạn để so khoảng cách.',rivalLegend:'Hình tam giác xanh lam là ghim Atlas.',
    compare:(difference,amount)=>difference === 0 ? 'Bạn hòa với Atlas.' : 'Bạn '+(difference>0 ? 'cao hơn' : 'thấp hơn')+' Atlas '+amount+' điểm.',
  });
  const fmt = new Intl.NumberFormat(lang);
  const write = (id, value) => { byId(id).textContent = value; };
  const show = (id, visible) => { byId(id).hidden = !visible; };
  const fixed = n => new Intl.NumberFormat(lang,{maximumFractionDigits:2}).format(n);
  const coords = pin => fixed(pin[0]) + '°, ' + fixed(pin[1]) + '°';
  const home = english ? './?lang=en' : './';
  byId('open-passport').href = home+'#passport';
  byId('summary-passport').href = home+'#passport';
  byId('draft-passport').href=home+'#passport';
  write('draft-passport',english?'Return to passport':'Về hộ chiếu');
  write('draft-clear',english?'Clear unconfirmed pin':'Bỏ ghim chưa chốt');
  const theDay = params.has('date') ? params.get('date') : new Date().toISOString().slice(0,10);
  const practiceRequested=params.getAll('mode').includes('practice');
  const practiceCode=location.hash.slice(1);
  let huntCode = sample ? atlasHunt : params.get('hunt'), practice=null;
  let hunt = null, rival = null;
  let target = null;
  document.documentElement.lang = lang;
  document.title = tr.title + ' · Atlas by Road';
  document.querySelector('meta[name=description]').content = tr.intro;
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = tr[node.dataset.t];
  for (const id of ['home','atlas-home']) byId(id).href = home;
  document.querySelector('.brand').href = home;
  const otherLanguage = new URL(location.href);
  otherLanguage.searchParams.set('lang',english ? 'vi' : 'en');
  if (!practiceRequested && !params.has('date') && huntCode === null) otherLanguage.searchParams.set('date',theDay);
  byId('language').href = otherLanguage.href;
  byId('language').lang = english ? 'vi':'en';
  write('language',english ? 'Tiếng Việt':'English');
  byId('play').setAttribute('aria-label',tr.game);
  byId('in').setAttribute('aria-label',tr.zoomIn);
  byId('out').setAttribute('aria-label',tr.zoomOut);
  byId('share-url').setAttribute('aria-label',tr.shareLabel);
  write('photo-error-text',tr.missingPhoto);
  function failure(text, label, url) {
    write('loading',text);
    write('restart-load',label);
    byId('restart-load').href = url;
    show('restart-load',true);
  }
  const studioUrl = new URL('hunt-studio.html',location.href);
  studioUrl.searchParams.set('lang',lang);
  byId('create-hunt').href = studioUrl.href;
  if (huntCode === null && (!validTourDate(theDay) || params.getAll('date').length > 1)) {
    failure(tr.invalid,tr.today,'challenge.html?lang='+lang); return;
  }
  const sharedSource=readCourseSource(params.get('draw'));
  if (params.has('draw') && (!sharedSource || params.getAll('draw').length!==1 ||
      huntCode!==null || params.getAll('date').length!==1)) {
    failure(english?'The shared course source could not be read. Reopen the complete invitation.':
      'Chưa đọc được nguồn bộ ảnh. Hãy mở lại toàn bộ liên kết mời.',tr.today,'challenge.html?lang='+lang);return;
  }
  write('loading',tr.loading);
  let places, tour, names;
  let descriptions={};
  const descriptionRequest=readJson('data/photo-descriptions.json').catch(()=>({}));
  const at = theDay + 'T00:00:00Z';
  try {
    let translations;
    [places, translations] = await Promise.all([readJson('data/places.json'), english ? readJson('data/challenge-en.json') : null]);
    if(practiceRequested){
      const solo=params.getAll('mode').length===1 && !['hunt','date','demo','rival','target','against','draw'].some(k=>params.has(k));
      practice=solo&&readPractice(practiceCode,places);
      if(!practice){
        failure(english?'This practice set could not be read. Open your calendar to choose three places again.':
          'Chưa mở được bộ ảnh chơi lại. Bạn có thể chọn lại ba địa danh từ lịch.',
          english?'Open the calendar':'Mở lịch thử thách','daily-history.html?lang='+lang);return;
      }
      huntCode=encodeHunt({title:'Atlas Replay',stops:practice});
      tr.customType=english?'Personal photo challenge':'Thử thách ảnh cá nhân';
      tr.customIntro=english?'Place your pin, then compare its distance with the saved daily guess for each photo.':
        'Đặt ghim rồi so khoảng cách với ghim của lượt giữ kỷ lục ngày cho từng ảnh.';
      tr.customProof=english?'These photos come from completed daily records. Their saved distances are the targets for this set.':
        'Bộ ảnh lấy từ các lượt giữ kỷ lục ngày. Khoảng cách của các ghim trong những lượt đó là mốc để bạn thử lại.';
    }
    if (huntCode !== null) {
      hunt = (practice || sample || params.getAll('hunt').length === 1) && !params.has('date') && decodeHunt(huntCode,places);
      if (!hunt) { failure(tr.badHunt,tr.studio,studioUrl.href); return; }
      hunt=huntInLanguage(hunt,lang);
      tour = {stops:hunt.stops.map(stop => places.find(p => p.id === stop.id))};
      const title=practice ? practiceTitle(english) : hunt.title;
      write('day',tr.customType); write('course-title',title);
      if(hunt.titleLanguage)byId('course-title').lang=hunt.titleLanguage;
      document.title = title + ' · Atlas by Road';
      write('course-intro',tr.customIntro); document.querySelector('meta[name=description]').content = tr.customIntro;
      document.querySelector('[data-t="best"]').textContent = tr.huntLabel;
      write('share',tr.huntShare);
    } else {
      tour = await getDailyTour(places,at,{snapshotOnly:true});
      write('day',new Intl.DateTimeFormat(lang,{dateStyle:'full',timeZone:'UTC'}).format(new Date(at)) + ' · UTC');
    }
    if (tour.stops.length !== 3 || (!hunt && new Set(tour.stops.map(p => p.continent)).size !== 3) ||
        tour.stops.some(p => !validPin(actual(p)) || (english && !translations[p.id]))) throw new Error('Incomplete course');
    names = p => english ? translations[p.id] : p;
  } catch {
    failure(tr.failed,tr.retry,location.href); return;
  }
  const ids = tour.stops.map(p => p.id);
  const drawPanel = hunt ? null : createDrawPanel(english,tour.stops.map(p => names(p).name));
  let activeProof=hunt?null:{...tour.proof,...sharedSource};
  let drawFixed=!!sharedSource;
  const course = raceKey(huntCode,tour.date,ids);
  const courseUrl = (pins = null, score = null) => {
    const url = new URL('challenge.html',location.href);
    if (hunt) url.searchParams.set('hunt',huntCode);
    else {
      url.searchParams.set('date',tour.date);
      url.searchParams.set('draw',courseSource(activeProof));
    }
    if (english) url.searchParams.set('lang','en');
    if (pins) {
      url.searchParams.set('rival',encodeRival(course,pins));
      if (!hunt) url.searchParams.set('target',score);
    }
    return url.href;
  };
  if (sample) {
    rival = atlasPins;
  } else if (params.has('rival')) {
    rival = params.getAll('rival').length === 1 ? decodeRival(course,params.get('rival')) : null;
    if (!rival) { write('invalid-rival',tr.invalidRival); show('invalid-rival',true); }
  } else if (!hunt) {
    target = readFriendTarget(params);
  }
  const against=!sample && params.getAll('against').length===1 ? scorecardSide(params.get('against'),tour.date,rival) : null;
  const rivalName=sideName(against,english);
  const filmRace=!against && !hunt && isFilmRace(tour.date,rival);
  if(rivalName)Object.assign(tr,{
    ghostScore:n=>rivalName+' · '+n+(english?' / 3,000':' / 3.000'),
    friendPin:rivalName,other:rivalName,
    farther:english?'The opposing pin was closer.':'Ghim đối thủ gần hơn.',
    rivalLegend:english?'The blue triangle marks the opposing pin.':'Hình tam giác xanh lam đánh dấu ghim đối thủ.',
    compare:(diff,n)=>diff===0?(english?'The scores are tied.':'Hai bên hòa điểm.') :
      (english?'You finished '+n+(Math.abs(diff)===1?' point ':' points ')+(diff>0?'ahead.':'behind.'):
        'Bạn '+(diff>0?'thắng ':'thua ')+n+' điểm.'),
  });
  if(filmRace)Object.assign(tr,english ? {
    ghostScore:n=>'Film challenge · '+n+' / 3,000',friendPin:'Film pin',other:'Film',
    ghostNote:'The three Atlas pins reproduce the coordinates shown to two decimal places in the film. Lock each guess to compare.',
    farther:'The film pin was closer.',rivalLegend:'The blue triangle marks the film pin.',
    compare:(diff,n)=>diff===0?'You matched the film’s score.':'You finished '+n+(Math.abs(diff)===1?' point ':' points ')+(diff>0?'above':'below')+' the film score.',
  } : {
    ghostScore:n=>'Thử thách trong phim · '+n+' / 3.000',friendPin:'Ghim trong phim',other:'Trong phim',
    ghostNote:'Ba ghim của Atlas được dựng lại từ tọa độ hiển thị đến hai chữ số thập phân trong phim. Chốt từng lượt để so ghim.',
    farther:'Ghim trong phim gần hơn.',rivalLegend:'Hình tam giác xanh lam đánh dấu ghim trong phim.',
    compare:(diff,n)=>diff===0?'Bạn bằng điểm với lượt trong phim.':'Bạn '+(diff>0?'cao hơn':'thấp hơn')+' lượt trong phim '+n+' điểm.',
  });
  const baseKey = 'atlas.world-challenge.v1.' + (practice ? 'practice.'+practiceCode : hunt ? course : tour.date);
  const key = rival ? baseKey + '.race.' + encodeRival(course,rival) : baseKey;
  const bestPrefix = baseKey + '.best.' + ids.join('.') + '.';
  let storage=null, savedRaw=null, storageOK=true;
  try {
    storage=window.localStorage;savedRaw=storage.getItem(key);
  } catch { storageOK = false; }
  const historyStore=lastFinish(storage,key,ids);
  if(rival && historyStore.read())matchJournal.list(places);
  let drafts=createDraftStore(storageOK?storage:null,key);
  const tripHref=()=>resultTripUrl(ids,hunt?.title || 'Atlas · '+tour.date,english).href;
  function readRun(raw) {
    let stored=null;
    try{stored=JSON.parse(raw);}catch{}
    const run=restoreProgress(stored,ids);
    if(sample)run.atlasReference=true;
    if(against)run.against=against;
    if(!rival&&target!==null)run.resumeTarget=target;
    return run;
  }
  let state=readRun(savedRaw),draft=drafts.read(state);
  let map=null,mapStatus='loading',hintRound=-1,viewTimer=null,busy=false;
  let photoPath=null,retryImageUrl=null,photoRequest=null;
  function releasePhoto(){
    photoRequest?.abort();photoRequest=null;photoPath=null;
    if(retryImageUrl)URL.revokeObjectURL(retryImageUrl);
    retryImageUrl=null;
  }
  const inspector=installPhotoInspection({en:english,goToMap(){
    const svg=byId('map').querySelector('svg');
    if(svg){svg.focus({preventScroll:true});svg.scrollIntoView({block:'center'});}
  }});
  const locked = () => state.step >= 3 || state.guesses.length > state.step;
  const currentPin = () => state.guesses[state.step] || draft?.pin;
  let beforeSearch = null;
  const finder = installPlaceFinder({en:english,coords,load:()=>readJson('data/map-places.json'),
    preview(item){
      if(busy||syncFromDisk()||locked()||!map)return false;
      flushView();beforeSearch ??= map.snapshot();
      map.reference(item.pin);map.locate(item.pin,item.zoom);return true;
    },
    clearMarker(restore){
      map?.reference(null);
      if(restore&&beforeSearch)map.restore(beforeSearch);
      beforeSearch=null;
    },
    usePin(pin){
      if(select(pin)){map?.center(pin);byId('confirm').focus();}
    }
  });
  const delta = (pin,i) => distanceKm(pin,actual(tour.stops[i]));
  const total = pins => pins.reduce((sum,pin,i) => sum + pointsFor(delta(pin,i)),0);
  const readCarried=()=>hunt?null:importedDailyBest(storage,tour.date,tour.stops);
  let carried=readCarried();
  function personalBest(){
    return carried&&(!state.best||carried.score>total(state.best))?carried.pins:state.best;
  }
  function paintBest(){
    const best=personalBest();
    write('best',best?fmt.format(total(best)):'—');
    updateHistory();
  }
  let weekVersion=0;
  async function showWeek() {
    const version=++weekVersion;
    if (hunt || !byId('week').open) return;
    const scores = (pin,p) => pointsFor(distanceKm(pin,actual(p)));
    let days;
    try { days = await weekResults(places,window.localStorage,scores); }
    catch { days = await weekResults(places,null,scores); }
    if(version!==weekVersion||!byId('week').open)return;
    const completed = days.filter(item => item.best !== null).length;
    write('week-status',storageOK ? tr.weekCount(completed) : tr.weekOffline);
    const dayFormat = new Intl.DateTimeFormat(lang,{month:'short',day:'numeric',timeZone:'UTC'});
    byId('week-days').replaceChildren(...days.map(({day,best},i) => {
      const link = document.createElement('a'), label = document.createElement('span'), value = document.createElement('strong');
      const dateLabel = dayFormat.format(new Date(day+'T00:00:00Z'));
      link.href = 'challenge.html?date='+day+'&lang='+lang;
      if (day === tour.date) link.setAttribute('aria-current','page');
      if (best !== null) link.className = 'stamped';
      if (best !== null) link.hash = 'review-best';
      label.textContent = i === 6 ? tr.weekToday : dateLabel;
      value.textContent = best === null ? tr.weekPlay : fmt.format(best)+' · '+tr.reviewBest;
      link.setAttribute('aria-label',dateLabel+' · '+(best === null ? tr.weekPlay : tr.reviewBest+' · '+fmt.format(best)+' '+tr.points));
      link.append(label,value); return link;
    }));
  }
  show('week',!hunt);
  byId('week').addEventListener('toggle',showWeek);
  if(!hunt){
    const historyHref='daily-history.html?lang='+lang+'&month='+tour.date.slice(0,7);
    for(const id of ['week-archive','result-archive']){
      byId(id).href=historyHref;
      write(id,english?'Daily challenge calendar':'Lịch thử thách ngày');
    }
    show('result-archive',true);
    byId('new-daily').href='challenge.html?lang='+lang;
    write('new-daily',tr.today);
    watchUtcDay(day=>{
      show('new-daily',day!==tour.date);
      showWeek();
    });
  }
  if (rival) target = total(rival);
  if (target !== null) {
    write('friend-score',(rival ? tr.ghostScore : tr.friendScore)(fmt.format(target)));
    write('friend-note',rival ? tr.ghostNote : tr.friendNote); show('friend-benchmark',true);
  }
  function save(interacted=false) {
    if (interacted) {
      state.lastPlayed=Date.now();
      if(!hunt)state.draw=drawForMove();
    }
    if (storageOK) {
      try {
        state.best = mergeDailyBest(localStorage,bestPrefix,state.best,total,interacted);
        if(interacted) {
          const next=JSON.stringify(state);
          storage.setItem(key,next);savedRaw=next;
        }
      } catch { storageOK = false; }
    }
    write('store-note',storageOK ? hunt ? tr.customStore : tr.store : tr.noStore);
  }
  window.addEventListener('storage',event => {
    if(event.key===key||event.key===drafts.key||event.key===null)syncFromDisk();
    if(event.key===null||event.key===passportImportKey){carried=readCarried();paintBest();}
    if (event.key === null || event.key===passportImportKey || event.key.startsWith('atlas.world-challenge.v1.')) showWeek();
    if (event.key===null || event.key===historyStore.key) updateHistory();
    if (!storageOK || !event.key?.startsWith(bestPrefix) || !event.newValue) return;
    let pins;
    try { pins = JSON.parse(event.newValue); } catch { return; }
    if (!Array.isArray(pins) || pins.length !== 3 || !pins.every(validPin)) return;
    const value = total(pins);
    if (event.key !== bestPrefix + value || (state.best && value <= total(state.best))) return;
    state.best = pins;
    paintBest();
  });
  const placeUrl = p => './?place=' + encodeURIComponent(p.id) + (english ? '&lang=en' : '');
  function updateHistory() {
    show('review-history',state.step<3 && !!(historyStore.read() || personalBest()));
    write('review-history',tr.reviewHistory);
  }
  let reviewRequest=0;
  async function review(source,index,returnTo) {
    const request=++reviewRequest, step=state.step;
    const finished=state.step===3, latest=finished?state.guesses:historyStore.read();
    const best=personalBest();
    if(!fullRun(best) && (source==='best' || !fullRun(latest))) {
      write('history-note',tr.noHistory);show('history-note',true);return false;
    }
    try {
      const {openPinReview}=await import('./challenge-review.js');
      if(request!==reviewRequest || state.step!==step || !returnTo?.isConnected)return false;
      show('history-note',false);
      return openPinReview({dialog:byId('pin-review'),en:english,stops:tour.stops,names,latest,best,rival,
        atlas:sample||filmRace,rivalName,finished,source,index,pointsFor,tripUrl:tripHref(),placeUrl,returnTo});
    } catch {
      if(request===reviewRequest) {
        write('history-note',english?'Could not open the review map. Try again.':'Chưa mở được bản đồ ghim. Hãy thử lại.');
        show('history-note',true);
      }
      return false;
    }
  }
  byId('review-history').onclick=event=>review('run',0,event.currentTarget);
  function reviewFromLink() {
    if(location.hash==='#review-best')review('best',0,byId(state.step===3?'finish-title':'review-history'));
  }
  byId('pin-review').addEventListener('close',()=>{
    if(location.hash==='#review-best'){const url=new URL(location.href);url.hash='';history.replaceState(history.state,'',url);}
  });
  window.addEventListener('hashchange',reviewFromLink);
  function shortScore(pin,i) {
    const km=delta(pin,i), points=pointsFor(km);
    return tr.away(pinDistanceText(km,english))+' · +'+fmt.format(points)+' '+(english&&points===1?'point':tr.points);
  }
  function stopViewTimer(){clearTimeout(viewTimer);viewTimer=null;}
  function flushView() {
    if(viewTimer===null)return;
    stopViewTimer();
    if(draft&&map&&!locked()){
      const wasTemporary=drafts.isTemporary();
      draft=drafts.updateView(state,draft,map.snapshot())??draft;
      if(wasTemporary!==drafts.isTemporary())showDraftLocation();
    }
  }
  function movedMap(){
    if(beforeSearch||!draft||locked())return;
    stopViewTimer();viewTimer=setTimeout(flushView,160);
  }
  function showDraftLocation() {
    const temporary=drafts.isTemporary();
    show('draft-passport',!temporary);
    write('draft-note',temporary?(english?'Unconfirmed pin kept in this tab only. Lock it before leaving.':'Ghim chỉ lưu trong thẻ này. Hãy chốt trước khi rời trang.'):
      (english?'Unconfirmed pin saved on this device.':'Đã lưu ghim chưa chốt trên thiết bị này.'));
  }
  function paintDraft(restoreView) {
    const pending=draft?.pin;
    byId('lat').value=pending?pending[0]:'';
    byId('lon').value=pending?pending[1]:'';
    byId('confirm').disabled=!pending;
    write('selection',pending?tr.yourPin+' · '+coords(pending):tr.emptyPin);
    show('round-draft',!!draft);
    if(draft)showDraftLocation();
    map?.draw(pending);
    if(restoreView&&validDraftView(draft?.view))map?.restore(draft.view);
  }
  function syncFromDisk() {
    let raw=savedRaw;
    if(storageOK)try{raw=storage.getItem(key);}catch{storageOK=false;}
    if(raw!==savedRaw){
      const focusOnRound=byId('photo-inspector').open || byId('place-finder').open || byId('expanded-map').open ||
        byId('place-reference').contains(document.activeElement) || byId('reveal').contains(document.activeElement);
      inspector.close(false);
      stopViewTimer();savedRaw=raw;state=readRun(raw);draft=drafts.read(state);
      restoreDraw();
      closeMap(false);save();render();
      if(focusOnRound){
        if(state.step===3)byId('finish-title').focus();
        else if(locked())focusResult();
        else focusPhoto();
      }
      write('challenge-update',english?'This game was updated in another tab.':'Lượt chơi đã được cập nhật từ thẻ khác.');
      return true;
    }
    const next=drafts.read(state);
    if(draft?.edit!==next?.edit){
      stopViewTimer();draft=next;
      if(!locked()){
        restoreDraw();
        const referenceFocused=byId('place-reference').contains(document.activeElement);
        finder.clear();
        paintDraft(true);
        if(referenceFocused)byId('map').querySelector('svg')?.focus({preventScroll:true});
        write('challenge-update',draft?(english?'Another tab moved the unconfirmed pin.':'Ghim chưa chốt vừa được di chuyển ở thẻ khác.'):
          (english?'Another tab cleared the unconfirmed pin.':'Ghim chưa chốt đã được bỏ ở thẻ khác.'));
      }
    }else if(next&&JSON.stringify(next.view)!==JSON.stringify(draft.view)){
      stopViewTimer();draft=next;
    }
    return false;
  }
  function select(pin) {
    if (busy||syncFromDisk()||locked()||!validPin(pin))return false;
    finder.clear();
    stopViewTimer();write('challenge-update','');
    const run=hunt?state:{...state,draw:drawForMove()};
    draft=drafts.place(run,pin.map(n=>Number(n.toFixed(5))),map?.snapshot());
    paintDraft(false);return true;
  }
  byId('draft-clear').onclick=()=>{
    const expected=draft?.edit;
    if(busy||syncFromDisk()||locked()||!expected||draft?.edit!==expected)return;
    finder.clear();
    stopViewTimer();drafts.clear(state,draft);draft=null;
    paintDraft(false);byId('map').querySelector('svg')?.focus();
  };
  window.addEventListener('pagehide',flushView);
  function resumeTab(){carried=readCarried();syncFromDisk();paintBest();}
  window.addEventListener('pageshow',event=>{if(event.persisted)resumeTab();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flushView();else resumeTab();});
  function updateResultLinks() {
    byId('invite').href = courseUrl(state.guesses,total(state.guesses));
    if (rival) byId('match-view').href=matchUrl({hunt:huntCode,date:tour.date,demo:sample,ids,
      host:rival,guest:state.guesses,en:english,proof:activeProof,reference:against},location.href).href;
  }
  function results() {
    const score = total(state.guesses);
    write('final-score',fmt.format(score) + ' / ' + fmt.format(3000));
    if (!hunt) {
      const record={day:tour.date,course:ids,pins:personalBest()??state.guesses};
      const code=practiceFromBests([record],places,utcDay());
      show('result-practice',!!code);
      if(code){
        byId('result-practice').href=practiceHref(code,lang);
        write('result-practice',english?'Retry these photos against my daily best':'Đoán lại ba ảnh để so với kỷ lục ngày');
      }
    }
    if(practice){
      const closer=practice.filter((round,i)=>Math.round(delta(state.guesses[i],i)*1000)<round.meters).length;
      write('practice-outcome',english?`You placed ${closer} of 3 pins closer than the saved daily guesses.`:
        `Bạn đặt ${closer}/3 ghim gần địa danh hơn so với ghim trong các lượt giữ kỷ lục ngày.`);
      show('practice-outcome',true);
    }
    updateResultLinks();
    show('match-share',!!rival);
    if(rival){
      write('match-view',english?'View match result':'Xem kết quả đối đầu');
      write('match-copy',typeof navigator.share==='function'?(english?'Share match result':'Gửi kết quả đối đầu'):
        (english?'Copy match result':'Chép liên kết kết quả'));
      write('match-note',english?'The link includes both sets of pins. Viewers choose when to reveal each destination.':
        'Liên kết chứa ghim của cả hai bên. Người xem tự chọn thời điểm mở đáp án từng lượt.');
    }
    show('match-url',false);
    byId('result-trip').href=tripHref();
    show('friend-outcome',target !== null);
    if (target !== null) write('friend-outcome',tr.compare(score - target,fmt.format(Math.abs(score - target))));
    show('duel-distance',!!rival);
    if (rival) {
      const kmTotal = pins => pinDistanceText(pins.reduce((sum,pin,i) => sum + delta(pin,i),0),english);
      write('duel-distance',tr.distanceSum + ' · ' + tr.own + ' ' + kmTotal(state.guesses) + ' · ' + tr.other + ' ' + kmTotal(rival));
    }
    const items = tour.stops.map((p,i) => {
      const item = document.createElement('li'), img = document.createElement('img'), info = document.createElement('div');
      const link = document.createElement('a'), detail = document.createElement('small');
      img.src = p.image; img.alt = ''; img.width = 70; img.height = 50;
      link.textContent = names(p).name + ' · ' + names(p).country; link.href = placeUrl(p);
      detail.textContent = rival ? tr.own + ' · ' + shortScore(state.guesses[i],i) + ' / ' + tr.other + ' · ' + shortScore(rival[i],i) : shortScore(state.guesses[i],i);
      if(practice)detail.append(' · '+practiceComparison(practice[i],delta(state.guesses[i],i),english));
      const button=document.createElement('button');button.type='button';button.textContent=tr.reviewPins;
      button.dataset.reviewStop=String(i+1);button.setAttribute('aria-label',tr.reviewPins+' · '+names(p).name);
      button.onclick=()=>review('run',i,button);
      info.append(link,detail); item.append(img,info,button); return item;
    });
    byId('recap').replaceChildren(...items);
  }
  function describeMap() {
    const guide = locked() ? tr.resultHelp + (rival ? ' ' + tr.rivalLegend : '') : tr.mapHelp;
    const status = mapStatus === 'loading' ? tr.mapLoading : mapStatus === 'failed' ? tr.mapMissing : '';
    write('map-description',status ? status + ' ' + guide : guide);
  }
  function describePhoto(){
    if(state.step>=3)return;
    const p=tour.stops[state.step],description=descriptions?.[p.id]?.[lang]||'';
    const title=locked()?names(p).name:tr.round+' '+(state.step+1)+' / 3';
    const alt=description?(locked()?title+'. '+description:description):locked()?title:tr.photoAlt+' '+(state.step+1);
    byId('photo').alt=alt;
    write('photo-words',description);show('photo-text',!!description);
    inspector.update([state.attempt??'',state.step,p.id].join('/'),title,alt,tr.toMap);
  }
  function render() {
    const finished = state.step === 3;
    finder.reset();
    show('find-place',!locked());
    updateHistory();
    if (hunt) {
      if (finished) studioUrl.searchParams.set('hunt',huntCode);
      else studioUrl.searchParams.delete('hunt');
      byId('create-hunt').href = studioUrl.href; write('create-hunt',finished ? tr.remix : tr.studio);
    }
    show('play',!finished); show('summary',finished);
    drawPanel?.setConfirmed(state.guesses.length);
    if (!hunt) showReceiptLinks(finished);
    show('invite',finished);
    write('score',fmt.format(total(state.guesses)));
    const best=personalBest();write('best',best?fmt.format(total(best)):'—');
    if (finished) { releasePhoto();results();showWeek();return; }
    const i = state.step, p = tour.stops[i], info = names(p), revealed = locked();
    const pin = currentPin();
    const photo = byId('photo');
    if (photoPath !== p.image) {
      releasePhoto();photoPath=p.image;
      enablePhotoInspection(false);
      show('photo',true); show('photo-missing',false); photo.src = p.image;
    }
    describePhoto();
    write('round',tr.round + ' ' + (i+1) + ' / 3');
    const creatorClue = hunt?.stops[i].clue;
    write('clue',creatorClue || info.clue);
    byId('clue').lang=(creatorClue&&hunt.stops[i].clueLanguage)||lang;
    document.querySelector('#clue-wrap summary').textContent = creatorClue ? tr.authorClue : tr.clue;
    if (hintRound !== i) { byId('photo-text').open=false;byId('place-story').open=false;byId('clue-wrap').open = !!creatorClue; hintRound = i; }
    show('clue-wrap',!revealed); show('reveal',revealed);
    byId('credit').href = revealed ? 'credits.html#' + p.id : 'credits.html';
    write('credit',revealed ? tr.credits + ' · ' + p.photo.author + ' · ' + p.photo.license : tr.credits);
    show('confirm',!revealed);show('manual',!revealed);show('fit-result',revealed);
    show('rival-round',revealed && !!rival);
    show('practice-round',revealed && !!practice);
    write('practice-round',revealed && practice ? practiceComparison(practice[i],delta(pin,i),english) : '');
    byId('confirm').disabled = !pin;
    write('map-title',revealed ? tr.resultTitle : tr.mapTitle);
    describeMap();
    map?.reset();
    if (revealed) {
      show('round-draft',false);
      const wanted=passportLog.wanted(p.id);
      write('wish-place',wanted?tr.wished:tr.wish);byId('wish-place').setAttribute('aria-pressed',String(wanted));
      write('country',info.country); write('landmark',info.name); write('fact',info.fact);
      byId('visit').href = placeUrl(p); byId('source').href = p.article || p.source;
      write('selection',tr.yourPin + ' · ' + coords(pin) + ' | ' + tr.actualPin + ' · ' + coords(actual(p)));
      const [leg]=routeSummary([{lat:pin[0],lon:pin[1]},p]).legs;
      write('distance',legText(leg,english,shortScore(pin,i))); write('next',i === 2 ? tr.finishNext : tr.againNext);
      if (rival) {
        const gap = delta(pin,i) - delta(rival[i],i);
        write('rival-round',tr.friendPin + ' · ' + coords(rival[i]) + ' · ' + shortScore(rival[i],i) + '. ' + (Math.abs(gap)<1e-8 ? tr.same : gap<0 ? tr.closer : tr.farther));
      }
      const resultDescription='country distance'+(rival?' rival-round':practice?' practice-round':'');
      byId('landmark').setAttribute('aria-describedby',resultDescription);
      byId('next').setAttribute('aria-describedby','landmark '+resultDescription);
      map?.draw(pin,actual(p),rival?.[i]);map?.fitResult();
    }else paintDraft(true);
  }
  const playArea = byId('play'), enlarged = byId('expanded-map'), expand = byId('expand-map');
  const inlinePosition = document.createComment('challenge play area');
  playArea.before(inlinePosition);
  const pinAction=byId('pin-action'), inlineAction=document.createComment('inline pin action');
  pinAction.before(inlineAction);
  expand.textContent = tr.expand;
  byId('close-map').textContent = tr.closeMap;
  enlarged.setAttribute('aria-label',tr.expand);
  function restoreMap() {
    if (playArea.parentNode !== enlarged) return;
    inlineAction.after(pinAction);
    delete enlarged.dataset.pinning;
    inlinePosition.after(playArea);
    expand.setAttribute('aria-expanded','false');
    map?.resize();
  }
  function closeMap(restoreFocus = true) {
    if (!enlarged.open) return;
    enlarged.close();
    restoreMap();
    if (restoreFocus) expand.focus();
  }
  expand.onclick = () => {
    if (enlarged.open) return;
    enlarged.append(playArea);
    if(!locked()){
      enlarged.dataset.pinning='';
      enlarged.append(pinAction);
    }
    expand.setAttribute('aria-expanded','true');
    enlarged.showModal();
    map?.resize();
    byId('map').querySelector('svg')?.focus({preventScroll:true});
  };
  byId('close-map').onclick = () => closeMap();
  byId('fit-result').onclick = () => {if(locked())map?.fitResult();};
  enlarged.addEventListener('cancel', event => { event.preventDefault(); closeMap(); });
  enlarged.addEventListener('close', () => { if (!enlarged.open) restoreMap(); });
  function focusPhoto() {
    byId('round').focus({preventScroll:true});
    byId('photo').closest('figure').scrollIntoView({block:'start'});
  }
  function focusResult() {
    byId('landmark').focus({preventScroll:true});
    if (byId('country').getBoundingClientRect().top<0 || byId('next').getBoundingClientRect().bottom>document.documentElement.clientHeight)
      byId('reveal').scrollIntoView({block:'center'});
  }
  function enablePhotoInspection(available){
    for(const id of ['inspect-photo','inspect-draft','inspect-result'])show(id,available);
  }
  function photoUnavailable(){
    write('photo-error-text',tr.missingPhoto);byId('retry-photo').removeAttribute('aria-disabled');
    inspector.close(false);enablePhotoInspection(false);show('photo',false);show('photo-missing',true);
    byId('photo-text').open=true;byId('clue-wrap').open=true;
  }
  byId('photo').onerror=photoUnavailable;
  byId('photo').onload = () => {
    const wasRetry=document.activeElement===byId('retry-photo');
    enablePhotoInspection(true);show('photo',true);show('photo-missing',false);
    byId('retry-photo').removeAttribute('aria-disabled');
    if(wasRetry)byId('inspect-photo').focus({preventScroll:true});
  };
  byId('retry-photo').onclick=async()=>{
    if(!photoPath||state.step>=3||byId('retry-photo').getAttribute('aria-disabled')==='true')return;
    const request=new AbortController();photoRequest=request;
    byId('retry-photo').setAttribute('aria-disabled','true');
    write('photo-error-text',english?'Loading the photograph…':'Đang tải ảnh…');
    try{
      const response=await fetch(photoPath,{cache:'reload',signal:request.signal});
      if(!response.ok)throw Error('photo unavailable');
      const blob=await response.blob();
      if(photoRequest!==request)return;
      if(retryImageUrl)URL.revokeObjectURL(retryImageUrl);
      retryImageUrl=URL.createObjectURL(blob);byId('photo').src=retryImageUrl;
    }catch{if(photoRequest===request)photoUnavailable();}
    finally{if(photoRequest===request)photoRequest=null;}
  };
  byId('coord-form').onsubmit = event => {
    event.preventDefault();
    const pin = [byId('lat').valueAsNumber,byId('lon').valueAsNumber];
    if (select(pin)) { map?.center(pin); byId('confirm').focus(); }
  };
  async function changeRound(commit,checkDraft=false) {
    if(busy)return;
    busy=true;
    const expectedRun=savedRaw,expectedDraft=draft?.edit;
    let acquired=false;
    function apply(){
      acquired=true;
      if(syncFromDisk()||expectedRun!==savedRaw)return;
      if(checkDraft&&expectedDraft!==draft?.edit){
        write('challenge-update',english?'The pin changed in another tab. Check it before locking.':'Ghim vừa thay đổi ở thẻ khác. Hãy xem lại trước khi chốt.');
        return;
      }
      stopViewTimer();write('challenge-update','');commit();
    }
    try{
      if(storageOK)await withRoundLock(key,apply);else apply();
    }catch{
      if(!acquired){storageOK=false;apply();}
      else write('challenge-update',english?'Could not save this turn. Please try again.':'Chưa lưu được lượt này. Hãy thử lại.');
    }finally{busy=false;}
  }
  byId('confirm').onclick = () => changeRound(()=>{
    const pending=draft?.pin;
    if (locked() || !validPin(pending)) return;
    const previous=state,oldDraft=draft;
    closeMap(false);
    passportLog.discover(tour.stops[state.step].id);
    state={...state,guesses:[...state.guesses,pending]};draft=null;
    if (state.guesses.length === 3 && (!state.best || total(state.guesses) > total(state.best))) state.best = [...state.guesses];
    save(true);
    if(storageOK)drafts.clear(previous,oldDraft);
    else drafts=createDraftStore(null,key);
    render();focusResult();
  },true);
  byId('wish-place').onclick = () => {
    if(state.step>=3 || !locked())return;
    const id=tour.stops[state.step].id, wanted=!passportLog.wanted(id);
    const stored=passportLog.setWish(id,wanted);
    write('wish-place',wanted?tr.wished:tr.wish);byId('wish-place').setAttribute('aria-pressed',String(wanted));
    if(!stored)write('store-note',tr.sessionWish);
  };
  byId('next').onclick = () => changeRound(()=>{
    if (state.step >= 3 || !locked()) return;
    closeMap(false);
    state.step++;draft=null;
    if(state.step===3)historyStore.remember(state.guesses);
    save(true); render();
    if (state.step === 3) {
      if(rival){
        const id=scorecardId(new URL(byId('match-view').href));
        const kept=matchJournal.save(id,'played');
        write('match-note',kept?(english?'This scorecard is in your passport. You can send it to a friend.':'Bảng điểm đã có trong Hộ chiếu. Bạn có thể gửi lại cho bạn bè.'):
          (english?'Keep this result link to reopen the scorecard. Device storage is unavailable.':'Hãy giữ liên kết để mở lại bảng điểm. Bộ nhớ thiết bị chưa khả dụng.'));
      }
      byId('finish-title').focus();
    }
    else focusPhoto();
  });
  byId('round').tabIndex = -1;
  byId('replay').onclick = () => changeRound(()=>{
    if(state.step!==3)return;
    historyStore.remember(state.guesses,true);
    state = {...state,step:0,guesses:[],attempt:globalThis.crypto?.randomUUID?.()??Math.random().toString(36).slice(2)};draft=null;
    show('share-url',false); write('share-note',''); write('postcard-note',''); byId('postcard-reveal').checked = false;
    save(true); render(); focusPhoto();
  });
  async function copyLink(url, message) {
    try { await navigator.clipboard.writeText(url); show('share-url',false); write('share-note',message); }
    catch {
      byId('share-url').value = url; show('share-url',true);
      write('share-note',tr.copyManually); byId('share-url').focus(); byId('share-url').select();
    }
  }
  byId('share').onclick = () => copyLink(courseUrl(),hunt ? tr.huntCopied : tr.copied);
  byId('match-copy').onclick = async () => {
    const url=byId('match-view').href;
    const method=await shareLink(english?'Atlas by Road · Match result':'Atlas by Road · Kết quả đối đầu',url);
    if(method==='cancelled')return;
    show('match-url',method==='manual');
    if(method==='manual'){
      const input=byId('match-url');input.value=url;show('match-url',true);
      input.setAttribute('aria-label',english?'Match result link':'Liên kết kết quả đối đầu');
      write('match-note',tr.copyManually);input.focus();input.select();
    }else write('match-note',method==='shared'?(english?'Match result shared.':'Đã chia sẻ kết quả đối đầu.'):
      (english?'Match result copied. The link is ready to share.':'Đã chép liên kết kết quả đối đầu.'));
  };
  byId('invite').onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (state.step === 3) copyLink(byId('invite').href,tr.inviteCopied);
  };
  byId('postcard-download').onclick = async () => {
    const button = byId('postcard-download');
    button.disabled = true;
    try {
      const {challengePostcard} = await import('./challenge-postcard.js');
      const rounds = tour.stops.map((p,i) => ({
        name:names(p).name,actual:actual(p),pin:state.guesses[i],km:delta(state.guesses[i],i),points:pointsFor(delta(state.guesses[i],i)),
        ...(rival ? {friendPin:rival[i],friendKm:delta(rival[i],i),friendPoints:pointsFor(delta(rival[i],i))} : {})
      }));
      const {blob,alt} = await challengePostcard({en:english,date:tour.date,title:hunt?.title,rounds,friendTarget:target,atlasOpponent:sample||filmRace,rivalName,reveal:byId('postcard-reveal').checked});
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = 'atlas-'+(tour.date || 'hunt')+'-results.png'; a.click();
      setTimeout(() => URL.revokeObjectURL(url),60000);
      write('postcard-note',tr.postcardDone + ' ' + alt);
    } catch { write('postcard-note',tr.postcardFail); }
    finally { button.disabled = false; }
  };
  function showReceiptLinks(finished) {
    const route = byId('receipt');
    show('receipt-line',true);
    byId('receipt-finished').hidden=!finished;
    if(!finished){route.removeAttribute('href');return;}
    const url=new URL('./',location.href);
    url.searchParams.set('tour',tour.date);
    url.searchParams.set('receipt',tourReceipt(tour));
    if (english) url.searchParams.set('lang','en');
    route.href=url.href;
  }
  function displayProof(proof,status) {
    activeProof=proof;
    const record=courseRecord({...tour,proof});
    const opponents=rival?[{code:encodeRival(course,rival),side:against}]:[];
    byId('exact-block').href=playableReceiptUrl(record,english,{opponents,target}).href;
    if(state.step===3){updateResultLinks();showReceiptLinks(true);}
    drawPanel.setRecord(record);
    write('provenance',status);
    byId('block').href=proof.blockUrl;
    write('block',(proof.mode==='live'?tr.readBlock:tr.savedBlock)+' '+fmt.format(proof.block));
  }
  function drawForMove() {
    if(!drawFixed)displayProof(activeProof,activeProof.mode==='live'?tr.live:tr.snapshot);
    drawFixed=true;
    return courseSource(activeProof);
  }
  function restoreDraw() {
    if(hunt)return false;
    const source=sharedSource ?? readCourseSource(draft?.draw) ?? readCourseSource(state.draw);
    if(!source)return false;
    drawFixed=true;
    displayProof({...tour.proof,...source},source.mode==='live'?
      (english?'Everyone on this UTC date gets the same FabX circuit 24 selections. This course records a live X Layer read at the block below.':'Cùng ngày UTC, mạch FabX số 24 chọn cùng ba địa danh cho mọi người. Bộ ảnh này ghi nhận lượt đọc trực tiếp tại khối X Layer bên dưới.'):
      tr.snapshot);
    return true;
  }
  if (hunt) {
    write('hunt-source',tr.customProof); show('hunt-source',true);
  } else {
    const expectedReceipt = tourReceipt(tour);
    if (!restoreDraw()) {
      displayProof(tour.proof,tr.checking);
      getDailyTour(places,at).then(checked => {
        if(drawFixed)return;
        if (checked.date !== tour.date || tourReceipt(checked) !== expectedReceipt)
          displayProof(tour.proof,tr.unconfirmed);
        else if (checked.proof.mode === 'live') displayProof(checked.proof,tr.live);
        else displayProof(tour.proof,tr.snapshot);
      }).catch(() => {if(!drawFixed)displayProof(tour.proof,tr.unconfirmed);});
    }
  }
  save();
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  byId('map').replaceChildren(svg);
  map = markerMap(svg,tr,select,currentPin,locked,movedMap);
  show('loading',false); show('scoreboard',true); show('tools',true); render();reviewFromLink();
  descriptionRequest.then(data=>{descriptions=data;describePhoto();});
  const geography = document.createElement('div');
  worldMap(geography,[],() => {}).then(() => {
    svg.querySelector('.grid-line').before(...geography.querySelectorAll('path.country'));
    mapStatus = 'ready';
  }).catch(() => {
    mapStatus = 'failed'; byId('manual').open = true;
  }).finally(describeMap);
}

if (typeof document !== 'undefined') play();
