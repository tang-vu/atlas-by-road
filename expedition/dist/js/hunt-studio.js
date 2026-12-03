import { decodeHunt, encodeHunt, huntInLanguage, huntPlayUrl } from './hunt-codec.js';
import {readHuntSeed} from './trip-hunt.js';
import { en, tr, continentName } from './explorer-language.js';
import {indexDestinations,regionKeys,searchDestinations} from './destination-search.js';

const labels = {
  daily:tr('Thử thách ngày','Daily challenge'), heading:tr('Tạo thử thách ảnh','Make a mystery hunt'),
  intro:tr('Chọn ba phong cảnh, để lại gợi ý rồi thách bạn bè ghim đúng địa điểm trên bản đồ.','Choose three landscapes, leave a clue and challenge a friend to put each place on the map.'),
  petra:tr('Petra · Jordan','Petra · Jordan'), library:tr('Thư viện ảnh','Photo library'),
  myHunt:tr('Bộ ảnh của bạn','Your hunt'), search:tr('Tìm địa danh hoặc quốc gia','Find a place or country'),
  continent:tr('Châu lục','Continent'), name:tr('Tên thử thách','Hunt name'),
  noPhotos:tr('Không có ảnh phù hợp. Hãy đổi từ khóa hoặc châu lục.','No matching photographs. Try another search or continent.'),
  previewShare:tr('Xem trước và chia sẻ','Preview and share'), credits:tr('Tác giả và giấy phép ảnh','Photo credits and licences'),
  edit:tr('Sửa bộ ảnh','Back to editor'), prev:tr('Ảnh trước','Previous photo'), next:tr('Ảnh sau','Next photo'),
  copy:tr('Sao chép liên kết','Copy hunt link'), open:tr('Chơi thử thách','Play this hunt'), link:tr('Liên kết thử thách','Hunt link'),
  invitation:tr('Tạo thẻ mời có mã QR','Make a QR invitation'),
  translation:tr('Thêm bản tiếng Anh hoặc tiếng Việt','Add a Vietnamese or English version'),
  baseLanguage:tr('Ngôn ngữ của tên và gợi ý gốc','Language of your original title and clues'),
  originalFallback:tr('Mục để trống sẽ dùng nội dung gốc. Một mã QR mở được cả hai bản.','Empty translations use the original text. One QR code opens both versions.'),
  visitorLanguage:tr('Ngôn ngữ người chơi','Player language')
};
const $ = id => document.getElementById(id);
const lang = en ? 'en' : 'vi';
const params = new URLSearchParams(location.search);
const legacyDraftKey = 'atlas.hunt.studio.v1';
let source = null, routeSeed = null;
let catalog = [], byId = new Map(), stops = [], previewRound = 0, visibleLimit = 12;
let storageOK = true;
let previewHunt,previewCode;
let fieldClues=new Map();

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function route(page, language = lang) {
  const url = new URL(page, location.href);
  url.searchParams.set('lang',language);
  return url;
}
let photoIndex=[];
async function json(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Catalog unavailable');
  return response.json();
}
const thumbnail = place => 'assets/place-cards/' + place.id + '.webp';
const roundText = i => tr('Ảnh ' + (i+1) + ' / 3','Photo ' + (i+1) + ' / 3');

function setupLanguage() {
  document.documentElement.lang = lang;
  document.title = labels.heading + ' · Atlas by Road';
  document.querySelector('meta[name="description"]').content = labels.intro;
  for (const el of document.querySelectorAll('[data-label]')) el.textContent = labels[el.dataset.label];
  $('studio-home').href = route('./');
  $('studio-daily').href = route('challenge.html');
  const other = en ? 'vi' : 'en', url = new URL(location.href);
  url.searchParams.set('lang',other);
  const link = $('studio-language');
  link.href = url; link.hreflang = other; link.lang = other; link.textContent = en ? 'Tiếng Việt' : 'English';
  $('hunt-search').placeholder = tr('Thử tìm Nhật Bản','e.g. Japan');
  $('hunt-title').placeholder = tr('Theo dấu núi và nước','e.g. Mountains and water');
  $('studio-loading').textContent = tr('Đang mở thư viện ảnh…','Opening photo library…');
}

function draftKey() {
  if(routeSeed)return 'atlas.hunt.studio.v2/'+routeSeed.identity;
  return 'atlas.hunt.studio.v2/' + (source ? 'remix/' + source : 'original');
}
function showStorageStatus() {
  $('draft-status').textContent = storageOK
    ? tr('Bản nháp được lưu trên thiết bị này. Liên kết chia sẻ chứa cả gợi ý của bạn.','This device saves your draft. Your shared link includes the clues you write.')
    : tr('Bản nháp chỉ được giữ trong trang đang mở. Hãy sao chép liên kết khi hoàn tất.','This draft lasts for this visit. Copy the link when you finish.');
}
function saveDraft() {
  try { localStorage.setItem(draftKey(),JSON.stringify({source,...editorHunt()})); storageOK = true; }
  catch { storageOK = false; }
  showStorageStatus();
}
function restoreDraft(places) {
  const requested = params.get('hunt');
  const fromTrip=params.has('fromTrip') || params.has('seed');
  if(fromTrip) {try{routeSeed=readHuntSeed(params,places);}catch{/* Show the invalid-source notice below. */}}
  const remix = !fromTrip && params.getAll('hunt').length === 1 && decodeHunt(requested,places);
  source = routeSeed ? routeSeed.identity : remix ? requested : null;
  if ((fromTrip && !routeSeed) || (requested !== null && !remix)) {
    $('studio-notice').textContent = tr('Liên kết bộ ảnh chưa hợp lệ. Bạn vẫn có thể tạo thử thách ở đây.','This hunt link is incomplete. You can still make a hunt here.');
    $('studio-notice').hidden = false;
  }
  let raw, saved;
  try {
    raw = localStorage.getItem(draftKey()) ?? (routeSeed ? null : localStorage.getItem(legacyDraftKey));
    // Some privacy modes permit reads while denying writes.
    const probe = 'atlas.hunt.studio.v2/write-check';
    localStorage.setItem(probe,'1');
    localStorage.removeItem(probe);
  } catch { storageOK = false; }
  try { saved = JSON.parse(raw || 'null'); }
  catch { /* A malformed draft can start from the shared hunt. */ }
  const safeSaved = saved && saved.source === source && typeof saved.title === 'string' && saved.title.length <= 64 &&
    Array.isArray(saved.stops) && saved.stops.length <= 3 && saved.stops.every(s => s && byId.has(s.id) && typeof s.clue === 'string' && s.clue.length <= 96) &&
    new Set(saved.stops.map(s=>s.id)).size === saved.stops.length;
  const draft = safeSaved ? saved : routeSeed || remix;
  $('hunt-title').value = draft?.title || '';
  const otherText=(s,limit)=>typeof s==='string'&&s.length<=limit?s:'';
  $('base-language').value=['vi','en'].includes(draft?.language)?draft.language:lang;
  $('other-title').value=otherText(draft?.otherTitle,64);
  stops = (draft?.stops || []).map(({id,clue,otherClue})=>({id,clue,otherClue:otherText(otherClue,96)}));
  $('hunt-translation').open=!!$('other-title').value||stops.some(s=>s.otherClue);
  if(routeSeed){
    $('studio-notice').textContent=safeSaved?tr('Đã mở lại bản nháp cho các điểm bạn đã chọn.','Reopened your draft for these stops.'):
      tr('Đã thêm các điểm từ lịch trình vào một bản nháp riêng.','Your selected stops are ready in a separate draft.');
    $('studio-notice').hidden=false;
  }
}
function interleaveContinents(places) {
  const groups = new Map();
  for (const place of places) {
    if (!groups.has(place.continent)) groups.set(place.continent,[]);
    groups.get(place.continent).push(place);
  }
  const lists = [...groups.values()];
  const result = [];
  for (let i=0; result.length<places.length; i++) {
    for (const group of lists) if (group[i]) result.push(group[i]);
  }
  return result;
}
function renderGallery() {
  const matches=searchDestinations(photoIndex,$('hunt-search').value,regionKeys[$('hunt-region').value]);
  const buttons = matches.slice(0,visibleLimit).map(p=>{
    const b = node('button',undefined,'photo-card');
    b.type = 'button'; b.dataset.pick = p.id;
    const img = node('img');
    img.alt = ''; img.src = thumbnail(p); img.loading = 'lazy'; img.decoding = 'async';
    const pick = node('span','+','pick'); pick.setAttribute('aria-hidden','true');
    const caption = node('span',undefined,'place'); caption.append(node('b',p.name),node('small',p.country));
    b.append(img,pick,caption);
    return b;
  });
  $('photo-grid').replaceChildren(...buttons);
  $('result-count').textContent = en ? matches.length + (matches.length === 1 ? ' photograph' : ' photographs') : matches.length + ' ảnh';
  $('empty-search').hidden = !!matches.length;
  $('hunt-more').hidden = visibleLimit >= matches.length;
  const next = Math.min(12,matches.length-visibleLimit);
  $('hunt-more').textContent = tr('Xem thêm '+next+' ảnh','Show '+next+' more photographs');
  updatePicks();
}
function updatePicks() {
  for (const b of $('photo-grid').querySelectorAll('[data-pick]')) {
    const i = stops.findIndex(s=>s.id === b.dataset.pick);
    const p = byId.get(b.dataset.pick);
    b.setAttribute('aria-pressed',String(i >= 0));
    b.disabled = i < 0 && stops.length === 3;
    b.querySelector('.pick').textContent = i < 0 ? '+' : String(i+1);
    b.setAttribute('aria-label',i < 0 ? tr('Thêm ','Add ') + p.name + ' · ' + p.country : tr('Bỏ ','Remove ') + p.name + ' · '+roundText(i));
  }
}
function rowButton(action, text, name, disabled = false) {
  const button = node('button',text);
  button.type = 'button'; button.dataset.action = action; button.disabled = disabled;
  button.setAttribute('aria-label',text+' · '+name);
  return button;
}
function editorHunt(){
  return {title:$('hunt-title').value,language:$('base-language').value,otherTitle:$('other-title').value,stops};
}
function translationFields(){
  const base=$('base-language').value,other=base==='en'?'vi':'en';
  const name=other==='en'?tr('tiếng Anh','English'):tr('tiếng Việt','Vietnamese');
  $('hunt-title').lang=base;$('other-title').lang=other;
  $('other-title-label').textContent=tr('Tên thử thách bằng ','Hunt name in ')+name;
  for(const field of $('hunt-stops').querySelectorAll('[data-clue]'))field.lang=base;
  $('other-clues').replaceChildren(...stops.map(stop=>{
    const label=node('label',tr('Gợi ý bằng ','Clue in ')+name+' · '+byId.get(stop.id).name);
    const input=node('input');input.lang=other;input.type='text';input.autocomplete='off';
    input.maxLength=96;input.value=stop.otherClue||'';input.dataset.otherClue=stop.id;
    label.append(input);return label;
  }));
}
function selectionChanged() {
  const rows = Array.from({length:3},(_,i)=>{
    const stop = stops[i];
    if (!stop) {
      const li = node('li',undefined,'empty-stop');
      li.append(node('span','0'+(i+1)),document.createTextNode(tr('Chọn một bức ảnh','Choose a photograph')));
      return li;
    }
    const p = byId.get(stop.id), li = node('li',undefined,'stop');
    li.dataset.stopId = p.id;
    const top = node('div',undefined,'stop-top');
    const img = node('img'); img.src = thumbnail(p); img.alt = '';
    const title = node('div'); title.append(node('small',roundText(i)),node('b',p.name,'stop-name'));
    const remove = rowButton('remove',tr('Bỏ','Remove'),p.name);
    remove.className = 'quiet'; top.append(img,title,remove);
    const actions = node('div',undefined,'stop-options');
    actions.append(rowButton('up',tr('Đưa lên','Move up'),p.name,i===0),rowButton('down',tr('Đưa xuống','Move down'),p.name,i===stops.length-1));
    const label = node('label',tr('Gợi ý riêng (tùy chọn)','Your clue (optional)'));
    const input = node('input'); input.type='text'; input.maxLength=96; input.value=stop.clue; input.autocomplete='off'; input.dataset.clue=p.id;
    input.setAttribute('aria-label',tr('Gợi ý cho ','Clue for ')+p.name);
    input.placeholder = tr('Để trống để dùng gợi ý Atlas','Leave blank for the atlas clue'); label.append(input);
    li.append(top,actions,label);
    return li;
  });
  $('hunt-stops').replaceChildren(...rows);
  const count = stops.length + '/3';
  $('picked-count').textContent = count;
  document.querySelector('.mobile-count').textContent = count;
  updatePicks(); updateReady(); translationFields();
}
function updateReady() {
  const need = 3-stops.length;
  const titled = !!$('hunt-title').value.trim();
  $('hunt-preview').disabled = !!need || !titled;
  $('edit-hint').textContent = need
    ? tr('Chọn thêm '+need+' ảnh trong thư viện.','Choose '+need+(need===1?' more photograph':' photographs')+' from the library.')
    : !titled ? tr('Đặt tên cho thử thách để xem trước.','Give your hunt a name to preview it.')
      : tr('Xem từng ảnh như người chơi trước khi gửi.','Preview each photograph as a player before you share.');
}
function switchPane(pane) {
  $('studio').dataset.pane = pane;
  $('tab-library').setAttribute('aria-pressed',String(pane==='library'));
  $('tab-editor').setAttribute('aria-pressed',String(pane==='editor'));
  if (matchMedia('(max-width:760px)').matches && document.querySelector('.pane-switch').getBoundingClientRect().top <= 0)
    $('studio').scrollIntoView({block:'start'});
}
function renderPreview() {
  const visitor=$('preview-language').value;
  const copy=huntInLanguage(previewHunt,visitor),stop=copy.stops[previewRound],p=byId.get(stop.id),clue=stop.clue;
  const url=huntPlayUrl(previewCode,visitor);
  $('hunt-open').href=url;$('hunt-link').value=url.href;
  const invitation=route('hunt-invite.html',visitor);invitation.searchParams.set('hunt',previewCode);
  $('hunt-invitation').href=invitation.href;
  $('preview-title').textContent=copy.title;$('preview-title').lang=copy.titleLanguage||visitor;
  $('preview-photo').alt = tr('Phong cảnh bí ẩn · ','Mystery landscape · ') + roundText(previewRound);
  $('preview-photo').src = p.image;
  $('preview-position').textContent = roundText(previewRound);
  $('clue-text').textContent = clue || fieldClues.get(stop.id)[visitor];
  $('clue-text').lang=clue?(stop.clueLanguage||visitor):visitor;
  $('clue-label').textContent = clue ? tr('Gợi ý của tác giả','Author’s clue') : tr('Gợi ý thực địa','Field clue');
  $('preview-clue').open = !!clue;
  $('prev-round').disabled = previewRound===0; $('next-round').disabled = previewRound===2;
}
function openPreview() {
  try {
    previewCode=encodeHunt(editorHunt());previewHunt=decodeHunt(previewCode,catalog);
    if(!previewHunt)throw Error('Unreadable hunt');
  }
  catch {
    $('edit-hint').textContent = tr('Hãy kiểm tra tên và gợi ý. Chỉ dùng văn bản trên một dòng.','Check the hunt name and clues. Use a single line of text for each.');
    return;
  }
  $('preview-language-row').hidden=!previewHunt.language;$('preview-language').value=lang;
  $('manual-share').hidden=true; $('share-status').textContent='';
  previewRound=0; renderPreview();
  $('hunt-dialog').showModal();
}
async function copyLink() {
  $('manual-share').hidden=false;
  $('share-status').textContent=tr('Bạn cũng có thể chép liên kết bên dưới.','You can also copy the link below.');
  try {
    await navigator.clipboard.writeText($('hunt-link').value);
    $('manual-share').hidden=true;
    $('share-status').textContent=tr('Đã sao chép liên kết thử thách.','Hunt link copied.');
  } catch {
    $('manual-share').hidden=false; $('hunt-link').focus(); $('hunt-link').select();
    $('share-status').textContent=tr('Sao chép liên kết đã chọn.','Copy the selected link.');
  }
}

function wire() {
  $('tab-library').onclick = ()=>switchPane('library');
  $('tab-editor').onclick = ()=>switchPane('editor');
  for (const id of ['hunt-search','hunt-region']) $(id).addEventListener(id==='hunt-region'?'change':'input',()=>{visibleLimit=12;renderGallery()});
  $('hunt-more').onclick=()=>{
    const shown=$('photo-grid').children.length; visibleLimit+=12;renderGallery();
    $('photo-grid').children[shown]?.focus();
  };
  $('photo-grid').onclick=e=>{
    const b=e.target.closest('[data-pick]'); if(!b || b.disabled)return;
    const i=stops.findIndex(s=>s.id===b.dataset.pick);
    if(i>=0)stops.splice(i,1); else if(stops.length<3)stops.push({id:b.dataset.pick,clue:''});
    selectionChanged(); saveDraft();
  };
  $('hunt-title').oninput=()=>{updateReady();saveDraft()};
  $('base-language').onchange=()=>{translationFields();saveDraft();};
  $('other-title').oninput=saveDraft;
  $('other-clues').oninput=e=>{
    const stop=stops.find(s=>s.id===e.target.dataset.otherClue);
    if(stop){stop.otherClue=e.target.value;saveDraft();}
  };
  $('preview-language').onchange=()=>{$('manual-share').hidden=true;$('share-status').textContent='';renderPreview();};
  $('hunt-stops').oninput=e=>{
    const stop=stops.find(s=>s.id===e.target.dataset.clue);
    if(stop){stop.clue=e.target.value;saveDraft()}
  };
  $('hunt-stops').onclick=e=>{
    const b=e.target.closest('[data-action]'); if(!b || b.disabled)return;
    const id=b.closest('[data-stop-id]').dataset.stopId, from=stops.findIndex(s=>s.id===id);
    const action=b.dataset.action;
    if(action==='remove')stops.splice(from,1);
    else { const to=from+(action==='up'?-1:1); [stops[from],stops[to]]=[stops[to],stops[from]]; }
    selectionChanged();saveDraft();
    const newRow=$('hunt-stops').querySelector('[data-stop-id="'+id+'"]') || $('hunt-stops').querySelectorAll('.stop')[Math.min(from,stops.length-1)];
    const target=newRow?.querySelector('[data-action="'+action+'"]:enabled') || newRow?.querySelector('button:enabled') || $('hunt-title');
    target.focus();
  };
  $('hunt-preview').onclick=openPreview;
  $('prev-round').onclick=()=>{previewRound--;renderPreview()};
  $('next-round').onclick=()=>{previewRound++;renderPreview()};
  $('hunt-copy').onclick=copyLink;
  $('close-preview').onclick=()=>$('hunt-dialog').close();
  $('hunt-dialog').addEventListener('close',()=>$('hunt-preview').focus());
}

async function start() {
  setupLanguage();
  try {
    const [places,translations]=await Promise.all([json('data/places.json'),json('data/challenge-en.json')]);
    fieldClues=new Map(places.map(p=>[p.id,{vi:p.clue,en:translations[p.id]?.clue||p.clue}]));
    catalog=interleaveContinents(places).map(p=>{
      const translation=translations[p.id] || p;
      return {...p,...(en?translation:{})};
    });
    photoIndex=indexDestinations(catalog);
    byId=new Map(catalog.map(p=>[p.id,p]));
    const regions=[...new Set(catalog.map(p=>p.continent))];
    const select=$('hunt-region');
    select.add(new Option(tr('Tất cả','All continents'),''));
    for (const region of regions) select.add(new Option(continentName(region),region));
    restoreDraft(places);
    wire(); renderGallery(); selectionChanged();
    showStorageStatus();
    $('studio-loading').hidden=true; $('studio').hidden=false;
    if(routeSeed && stops.length===3)switchPane('editor');
  } catch {
    $('studio-loading').textContent=tr('Chưa tải được thư viện ảnh. Hãy tải lại trang để thử lại.','The photo library could not load. Reload this page to try again.');
  }
}
start();
