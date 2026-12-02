import {worldMap} from './maps.js';
import {getDailyTour, tourReceipt, validTourDate} from './tapeout.js';

export function validPin(pin) {
  return Array.isArray(pin) && pin.length === 2 && pin.every(Number.isFinite) &&
    Math.abs(pin[0]) <= 90 && Math.abs(pin[1]) <= 180;
}

export function distanceKm(pin, target) {
  if (!validPin(pin) || !validPin(target)) throw new RangeError('Invalid coordinates');
  const rad = Math.PI / 180;
  const a = Math.sin((target[0] - pin[0]) * rad / 2) ** 2 +
    Math.cos(pin[0] * rad) * Math.cos(target[0] * rad) *
    Math.sin((target[1] - pin[1]) * rad / 2) ** 2;
  return 12742.0176 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, a))));
}

export function pointsFor(km) {
  return Math.round(1000 * Math.exp(-km / 1600));
}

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
  return {...fresh, step: raw.step, guesses: raw.guesses};
}

// Different scores use different keys, so concurrent writers cannot replace a
// higher score with a lower one. Keep only the strongest observed record.
export function mergeDailyBest(storage, prefix, candidate, score) {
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
  if (best) {
    const key = prefix + highest, value = JSON.stringify(best);
    if (storage.getItem(key) !== value) storage.setItem(key,value);
    for (const record of records) if (record.rank < highest) storage.removeItem(record.key);
  }
  return best;
}

const en = {
  home:'Atlas home',title:'Where in the world?',intro:'Three photographs from three continents. Where will you put your pin?',
  score:'Score',best:'Daily best',clue:'Field clue',visit:'Explore this place',source:'Read about this place',credits:'Photo credits',
  mapTitle:'Place your pin',coordinates:'Enter coordinates',latitude:'Latitude',longitude:'Longitude',placePin:'Place pin',
  confirm:'Lock in my guess',finish:'Three places discovered',again:'Play this course again',travel:'Explore the atlas',
  share:'Share the daily course',about:'How scoring and daily places work',mapSource:'Map credits',
  invite:'Challenge a friend to beat my score',inviteCopied:'Invitation copied with your score and the date.',
  friendNote:'This target is the score shared by the sender.',friendScore:n=>'Friend’s target · '+n+' / 3,000',
  compare:(difference,amount)=>difference === 0 ? 'You tied your friend’s target. The difference is 0 points.' :
    'You finished '+amount+(Math.abs(difference) === 1 ? ' point ' : ' points ')+(difference > 0 ? 'ahead of' : 'behind')+' your friend’s target.',
  formula:'Distance follows a great circle. Each round awards 1,000 × exp(−distance in km ÷ 1,600), rounded to the nearest point.',
  loading:'Opening the challenge…',invalid:'That date is invalid. Use a real calendar date in YYYY-MM-DD format.',
  today:'Open today’s challenge',failed:'The course could not load. Retry when the atlas is available.',retry:'Retry',
  zoomIn:'Zoom in around your pin',zoomOut:'Zoom out',mapLabel:'World map for placing a guess',
  mapHelp:'Tap or click the map. With the map focused, use arrow keys to move 5°, or Shift + arrows for 0.5°.',
  mapMissing:'The map could not load. Enter latitude and longitude to play.',resultTitle:'Your pin and the landmark',
  resultHelp:'The amber circle is your guess. The green diamond marks the landmark.',
  emptyPin:'Choose a point to enable your guess.',yourPin:'Your pin',actualPin:'Landmark',againNext:'Next photograph',
  finishNext:'See my results',missingPhoto:'Photo unavailable. Use the field clue below.',photoAlt:'Mystery landscape photograph',
  round:'Photo',away:'km away',points:'points',copied:'Dated link copied, with no answers.',copyManually:'Copy the link below.',
  shareLabel:'Challenge link',store:'Progress and daily best are saved in this browser.',noStore:'Progress is available for this session only.',
  live:'FabX circuit #24 selected the three places from the UTC date. This browser read the circuit on X Layer.',
  checking:'The saved FabX #24 gate circuit selected these places from the UTC date. Checking the same outputs on X Layer…',
  unconfirmed:'The saved FabX #24 gate circuit selected this course. The live check could not confirm these outputs.',
  snapshot:'FabX circuit #24 selected the three places from the UTC date. Live access was unavailable, so this browser replayed the saved gate circuit.',
  readBlock:'View the live block',savedBlock:'View the snapshot block',raw:'Circuit outputs',game:'World discovery challenge',
  receipt:'Open the dated route and download its circuit receipt',
};
const vi = {
  home:'Khởi hành',title:'Nhận diện thế giới',intro:'Ba bức ảnh từ ba châu lục. Bạn sẽ đặt ghim ở đâu?',
  score:'Điểm',best:'Kỷ lục ngày',clue:'Gợi ý thực địa',visit:'Đến địa danh này',source:'Tìm hiểu địa danh',credits:'Nguồn ảnh',
  mapTitle:'Đặt ghim của bạn',coordinates:'Nhập tọa độ',latitude:'Vĩ độ',longitude:'Kinh độ',placePin:'Đặt ghim',
  confirm:'Chốt vị trí',finish:'Đã khám phá đủ ba điểm',again:'Chơi lại bộ ảnh này',travel:'Khám phá Atlas',
  share:'Chia sẻ bộ ảnh theo ngày',about:'Cách tính điểm và chọn địa danh',mapSource:'Nguồn bản đồ',
  invite:'Thách bạn vượt điểm của tôi',inviteCopied:'Đã sao chép lời mời kèm ngày chơi và điểm của bạn.',
  friendNote:'Mốc điểm do người gửi chia sẻ qua liên kết.',friendScore:n=>'Mốc điểm bạn bè · '+n+' / 3.000',
  compare:(difference,amount)=>difference === 0 ? 'Bạn đã hòa với người gửi. Chênh lệch 0 điểm.' :
    'Bạn '+(difference > 0 ? 'cao hơn' : 'thấp hơn')+' mốc điểm của người gửi '+amount+' điểm.',
  formula:'Khoảng cách được đo theo đường tròn lớn. Mỗi lượt nhận 1.000 × exp(−khoảng cách theo km ÷ 1.600) điểm, làm tròn đến số nguyên gần nhất.',
  loading:'Đang mở thử thách…',invalid:'Ngày không hợp lệ. Hãy dùng một ngày có thực theo định dạng YYYY-MM-DD.',
  today:'Mở thử thách hôm nay',failed:'Chưa tải được bộ ảnh. Hãy thử lại khi truy cập được Atlas.',retry:'Thử lại',
  zoomIn:'Phóng to quanh ghim',zoomOut:'Thu nhỏ',mapLabel:'Bản đồ thế giới để đặt ghim',
  mapHelp:'Chạm hoặc nhấp vào bản đồ. Khi ở trên bản đồ, dùng phím mũi tên để di chuyển 5°, hoặc Shift + mũi tên để di chuyển 0,5°.',
  mapMissing:'Chưa tải được bản đồ. Bạn vẫn có thể nhập vĩ độ và kinh độ để chơi.',resultTitle:'Ghim và địa danh',
  resultHelp:'Hình tròn màu hổ phách là ghim của bạn. Hình thoi màu xanh là vị trí địa danh.',
  emptyPin:'Chọn một điểm để chốt vị trí.',yourPin:'Ghim của bạn',actualPin:'Địa danh',againNext:'Ảnh tiếp theo',
  finishNext:'Xem kết quả',missingPhoto:'Chưa tải được ảnh. Hãy dùng gợi ý bên dưới.',photoAlt:'Ảnh phong cảnh cần nhận diện',
  round:'Ảnh',away:'km cách địa danh',points:'điểm',copied:'Đã sao chép liên kết theo ngày, không kèm đáp án.',copyManually:'Sao chép liên kết bên dưới.',
  shareLabel:'Liên kết thử thách',store:'Tiến trình và kỷ lục ngày được lưu trong trình duyệt này.',noStore:'Tiến trình chỉ được giữ trong phiên này.',
  live:'Mạch FabX số 24 chọn ba địa danh từ ngày UTC. Trình duyệt đã đọc mạch trực tiếp trên X Layer.',
  checking:'Sơ đồ mạch FabX số 24 đã lưu chọn địa danh từ ngày UTC. Đang đối chiếu đầu ra trên X Layer…',
  unconfirmed:'Sơ đồ mạch FabX số 24 đã lưu chọn các địa danh này. Chưa xác nhận được đầu ra khi đối chiếu trực tiếp.',
  snapshot:'Mạch FabX số 24 chọn ba địa danh từ ngày UTC. Do chưa truy cập được mạng trực tiếp, trình duyệt đã chạy lại sơ đồ cổng logic đã lưu.',
  readBlock:'Xem khối đọc trực tiếp',savedBlock:'Xem khối của bản ghi',raw:'Đầu ra của mạch',game:'Thử thách nhận diện thế giới',
  receipt:'Mở lộ trình và tải biên nhận của ngày này',
};

const byId = id => document.getElementById(id);
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const xy = ([lat, lon]) => [(lon + 180) * 2, (82 - lat) * 2];
const actual = p => [p.lat, p.lon];

function markerMap(svg, tr, choose, getPin, isLocked) {
  let zoom = 1;
  let bounds = [0, -16, 720, 360];
  const shape = (tag, attrs) => {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const grid = shape('path', {class:'grid-line','aria-hidden':'true'});
  const lines = [];
  for (let x = 60; x < 720; x += 60) lines.push('M' + x + ' -16v360');
  for (let y = 44; y < 344; y += 60) lines.push('M0 ' + y + 'h720');
  grid.setAttribute('d', lines.join(''));
  const pins = shape('g', {'aria-hidden':'true'});
  svg.append(grid, pins);
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', tr.mapLabel);
  svg.setAttribute('aria-describedby', 'map-description selection');
  let visiblePin, visibleTarget;
  function draw(pin, target) {
    visiblePin = pin;
    visibleTarget = target;
    pins.replaceChildren();
    if (!pin) return;
    const [x, y] = xy(pin);
    if (target) {
      const [endX, endY] = xy(target);
      // Repeat a crossing segment one world width away so it meets both map edges.
      const offset = endX - x > 360 ? -720 : endX - x < -360 ? 720 : 0;
      pins.append(shape('path', {class:'track', d:'M' + x + ' ' + y + 'L' + (endX + offset) + ' ' + endY +
        (offset ? 'M' + (x - offset) + ' ' + y + 'L' + endX + ' ' + endY : '')}));
    }
    pins.append(shape('circle', {class:'guess', cx:x, cy:y, r:(target ? 9 : 6) / zoom}));
    if (target) {
      const [cx, cy] = xy(target);
      const r = 6 / zoom;
      pins.append(shape('path', {class:'actual', d:'M' + cx + ' ' + (cy-r) + 'l' + r + ' ' + r + 'l-' + r + ' ' + r + 'l-' + r + ' -' + r + 'Z'}));
    }
  }
  function scale(value, center = getPin()) {
    zoom = clamp(value, 1, 8);
    const [cx, cy] = center ? xy(center) : [bounds[0] + bounds[2]/2, bounds[1] + bounds[3]/2];
    const w = 720 / zoom, h = 360 / zoom;
    bounds = [clamp(cx - w/2, 0, 720-w), clamp(cy - h/2, -16, 344-h), w, h];
    svg.setAttribute('viewBox', bounds.join(' '));
    byId('out').disabled = zoom === 1;
    byId('in').disabled = zoom === 8;
    byId('scale').textContent = zoom + '×';
    draw(visiblePin, visibleTarget);
  }
  svg.addEventListener('click', event => {
    if (isLocked()) return;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    choose([clamp(82-pt.y/2,-90,90), clamp(pt.x/2-180,-180,180)]);
  });
  svg.addEventListener('keydown', event => {
    if (isLocked()) return;
    const axes = {ArrowUp:[1,0],ArrowDown:[-1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
    if (!Object.hasOwn(axes, event.key)) return;
    event.preventDefault();
    const old = getPin() || [0,0];
    const delta = event.shiftKey ? 0.5 : 5;
    const pin = [clamp(old[0] + axes[event.key][0]*delta,-90,90), ((old[1] + axes[event.key][1]*delta + 540)%360)-180];
    choose(pin);
    if (zoom > 1) scale(zoom, pin);
  });
  byId('in').onclick = () => scale(zoom*2);
  byId('out').onclick = () => scale(zoom/2);
  scale(1);
  return {draw, reset:() => scale(1), center:pin => scale(zoom,pin)};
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
  const tr = english ? en : vi;
  const fmt = new Intl.NumberFormat(lang);
  const write = (id, value) => { byId(id).textContent = value; };
  const show = (id, visible) => { byId(id).hidden = !visible; };
  const fixed = n => new Intl.NumberFormat(lang,{maximumFractionDigits:2}).format(n);
  const coords = pin => fixed(pin[0]) + '°, ' + fixed(pin[1]) + '°';
  const home = english ? './?lang=en' : './';
  const theDay = params.has('date') ? params.get('date') : new Date().toISOString().slice(0,10);
  const target = readFriendTarget(params);
  const dated = (day, language, benchmark = null) => {
    const url = new URL('challenge.html', location.href);
    if (day) url.searchParams.set('date',day);
    if (language === 'en') url.searchParams.set('lang','en');
    if (benchmark !== null) url.searchParams.set('target',String(benchmark));
    return url.href;
  };
  document.documentElement.lang = lang;
  document.title = tr.title + ' · Atlas by Road';
  document.querySelector('meta[name=description]').content = tr.intro;
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = tr[node.dataset.t];
  for (const id of ['home','atlas-home']) byId(id).href = home;
  document.querySelector('.brand').href = home;
  byId('language').href = dated(theDay,english ? 'vi':'en',target);
  byId('language').lang = english ? 'vi':'en';
  write('language',english ? 'Tiếng Việt':'English');
  byId('play').setAttribute('aria-label',tr.game);
  byId('in').setAttribute('aria-label',tr.zoomIn);
  byId('out').setAttribute('aria-label',tr.zoomOut);
  byId('share-url').setAttribute('aria-label',tr.shareLabel);
  write('photo-missing',tr.missingPhoto);
  function failure(text, label, url) {
    write('loading',text);
    write('restart-load',label);
    byId('restart-load').href = url;
    show('restart-load',true);
  }
  if (!validTourDate(theDay)) { failure(tr.invalid,tr.today,dated(null,lang)); return; }
  write('day',new Intl.DateTimeFormat(lang,{dateStyle:'full',timeZone:'UTC'}).format(new Date(theDay + 'T00:00:00Z')) + ' · UTC');
  write('loading',tr.loading);
  let places, tour, names;
  const at = theDay + 'T00:00:00Z';
  try {
    let translations;
    [places, translations] = await Promise.all([readJson('data/places.json'), english ? readJson('data/challenge-en.json') : null]);
    tour = await getDailyTour(places,at,{snapshotOnly:true});
    if (tour.stops.length !== 3 || new Set(tour.stops.map(p => p.continent)).size !== 3 ||
        tour.stops.some(p => !validPin(actual(p)) || (english && !translations[p.id]))) throw new Error('Incomplete course');
    names = p => english ? translations[p.id] : p;
  } catch {
    failure(tr.failed,tr.retry,dated(theDay,lang,target)); return;
  }
  if (target !== null) {
    write('friend-score',tr.friendScore(fmt.format(target))); show('friend-benchmark',true);
  }
  const key = 'atlas.world-challenge.v1.' + tour.date;
  const ids = tour.stops.map(p => p.id);
  const bestPrefix = key + '.best.' + ids.join('.') + '.';
  let stored = null, storageOK = true;
  try {
    const saved = localStorage.getItem(key);
    if (saved) { try { stored = JSON.parse(saved); } catch { /* Start a fresh course. */ } }
  } catch { storageOK = false; }
  let state = restoreProgress(stored,ids);
  let pending = null, map = null, hasMap = false;
  const locked = () => state.step >= 3 || state.guesses.length > state.step;
  const currentPin = () => state.guesses[state.step] || pending;
  const delta = (pin,i) => distanceKm(pin,actual(tour.stops[i]));
  const total = pins => pins.reduce((sum,pin,i) => sum + pointsFor(delta(pin,i)),0);
  function save() {
    if (storageOK) {
      try {
        state.best = mergeDailyBest(localStorage,bestPrefix,state.best,total);
        localStorage.setItem(key,JSON.stringify(state));
      } catch { storageOK = false; }
    }
    write('store-note',storageOK ? tr.store:tr.noStore);
  }
  window.addEventListener('storage',event => {
    if (!storageOK || !event.key?.startsWith(bestPrefix) || !event.newValue) return;
    let pins;
    try { pins = JSON.parse(event.newValue); } catch { return; }
    if (!Array.isArray(pins) || pins.length !== 3 || !pins.every(validPin)) return;
    const value = total(pins);
    if (event.key !== bestPrefix + value || (state.best && value <= total(state.best))) return;
    state.best = pins;
    write('best',fmt.format(value));
  });
  const placeUrl = p => './?place=' + encodeURIComponent(p.id) + (english ? '&lang=en' : '');
  const shortScore = (pin,i) => fmt.format(Math.round(delta(pin,i))) + ' ' + tr.away + ' · +' + fmt.format(pointsFor(delta(pin,i))) + ' ' + tr.points;
  function select(pin) {
    if (locked() || !validPin(pin)) return;
    pending = pin.map(n => Number(n.toFixed(5)));
    byId('lat').value = pending[0];
    byId('lon').value = pending[1];
    byId('confirm').disabled = false;
    write('selection',tr.yourPin + ' · ' + coords(pending));
    map?.draw(pending);
  }
  function results() {
    const score = total(state.guesses);
    write('final-score',fmt.format(score) + ' / ' + fmt.format(3000));
    byId('invite').href = dated(tour.date,lang,score);
    show('friend-outcome',target !== null);
    if (target !== null) write('friend-outcome',tr.compare(score - target,fmt.format(Math.abs(score - target))));
    const items = tour.stops.map((p,i) => {
      const item = document.createElement('li'), img = document.createElement('img'), info = document.createElement('div');
      const link = document.createElement('a'), detail = document.createElement('small');
      img.src = p.image; img.alt = ''; img.width = 70; img.height = 50;
      link.textContent = names(p).name + ' · ' + names(p).country; link.href = placeUrl(p);
      detail.textContent = shortScore(state.guesses[i],i);
      info.append(link,detail); item.append(img,info); return item;
    });
    byId('recap').replaceChildren(...items);
  }
  function render() {
    const finished = state.step === 3;
    show('play',!finished); show('summary',finished); show('receipt-line',finished);
    show('invite',finished);
    write('score',fmt.format(total(state.guesses)));
    write('best',state.best ? fmt.format(total(state.best)) : '—');
    if (finished) { results(); return; }
    const i = state.step, p = tour.stops[i], info = names(p), revealed = locked();
    const pin = currentPin();
    const photo = byId('photo');
    if (photo.getAttribute('src') !== p.image) {
      show('photo',true); show('photo-missing',false); photo.src = p.image;
    }
    photo.alt = revealed ? info.name : tr.photoAlt + ' ' + (i+1);
    write('round',tr.round + ' ' + (i+1) + ' / 3');
    write('clue',info.clue);
    show('clue-wrap',!revealed); show('reveal',revealed);
    byId('credit').href = revealed ? 'credits.html#' + p.id : 'credits.html';
    write('credit',revealed ? tr.credits + ' · ' + p.photo.author + ' · ' + p.photo.license : tr.credits);
    show('confirm',!revealed); show('next',revealed); show('distance',revealed); show('manual',!revealed);
    byId('confirm').disabled = !pin;
    write('map-title',revealed ? tr.resultTitle : tr.mapTitle);
    write('map-description',!hasMap ? tr.mapMissing : revealed ? tr.resultHelp : tr.mapHelp);
    if (revealed) {
      write('country',info.country); write('landmark',info.name); write('fact',info.fact);
      byId('visit').href = placeUrl(p); byId('source').href = p.article || p.source;
      write('selection',tr.yourPin + ' · ' + coords(pin) + ' | ' + tr.actualPin + ' · ' + coords(actual(p)));
      write('distance',shortScore(pin,i)); write('next',i === 2 ? tr.finishNext : tr.againNext);
    } else {
      byId('lat').value = pin ? pin[0] : ''; byId('lon').value = pin ? pin[1] : '';
      write('selection',pin ? tr.yourPin + ' · ' + coords(pin) : tr.emptyPin);
    }
    map?.reset(); map?.draw(pin,revealed ? actual(p) : null);
  }
  byId('photo').onerror = () => { show('photo',false); show('photo-missing',true); };
  byId('photo').onload = () => { show('photo',true); show('photo-missing',false); };
  byId('coord-form').onsubmit = event => {
    event.preventDefault();
    const pin = [byId('lat').valueAsNumber,byId('lon').valueAsNumber];
    select(pin); if (validPin(pin)) map?.center(pin);
  };
  byId('confirm').onclick = () => {
    if (locked() || !validPin(pending)) return;
    state.guesses.push(pending); pending = null;
    if (state.guesses.length === 3 && (!state.best || total(state.guesses) > total(state.best))) state.best = [...state.guesses];
    save(); render(); byId('next').focus();
  };
  byId('next').onclick = () => {
    if (state.step >= 3 || !locked()) return;
    state.step++; pending = null;
    save(); render();
    (state.step === 3 ? byId('finish-title') : byId('round')).focus();
  };
  byId('round').tabIndex = -1;
  byId('replay').onclick = () => {
    state = {...state,step:0,guesses:[]}; pending = null;
    show('share-url',false); write('share-note','');
    save(); render(); byId('round').focus();
  };
  async function copyLink(url, message) {
    try { await navigator.clipboard.writeText(url); show('share-url',false); write('share-note',message); }
    catch {
      byId('share-url').value = url; show('share-url',true);
      write('share-note',tr.copyManually); byId('share-url').focus(); byId('share-url').select();
    }
  }
  byId('share').onclick = () => copyLink(dated(tour.date,lang),tr.copied);
  byId('invite').onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (state.step === 3) copyLink(byId('invite').href,tr.inviteCopied);
  };
  const receiptUrl = new URL('./',location.href);
  receiptUrl.searchParams.set('tour',tour.date);
  const expectedReceipt = tourReceipt(tour);
  receiptUrl.searchParams.set('receipt',expectedReceipt);
  if (english) receiptUrl.searchParams.set('lang','en');
  byId('receipt').href = receiptUrl.href;
  function displayProof(proof, status) {
    write('provenance',status + ' ' + tr.raw + ' · ' + proof.rounds.map(r => r.output).join(' / '));
    byId('block').href = proof.blockUrl;
    write('block',(proof.mode === 'live' ? tr.readBlock : tr.savedBlock) + ' ' + fmt.format(proof.block));
  }
  displayProof(tour.proof,tr.checking);
  getDailyTour(places,at).then(checked => {
    if (checked.date !== tour.date || tourReceipt(checked) !== expectedReceipt)
      displayProof(tour.proof,tr.unconfirmed);
    else if (checked.proof.mode === 'live') displayProof(checked.proof,tr.live);
    else displayProof(tour.proof,tr.snapshot);
  }).catch(() => displayProof(tour.proof,tr.unconfirmed));
  save();
  try {
    await worldMap(byId('map'),[],() => {});
    map = markerMap(byId('map').querySelector('svg'),tr,select,currentPin,locked); hasMap = true;
  } catch {
    byId('manual').open = true;
    byId('in').disabled = true; byId('out').disabled = true;
    show('stage',false);
  }
  show('loading',false); show('scoreboard',true); show('tools',true); render();
}

if (typeof document !== 'undefined') play();
