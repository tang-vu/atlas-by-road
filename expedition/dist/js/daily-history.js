import { displayLanguage } from "./display-language.js";
import {dailyBestRecords,monthDates,passportImportKey,utcDay,watchUtcDay} from './challenge-week.js';
import {practiceFromBests,practiceHref} from './photo-practice.js';

const params=new URLSearchParams(location.search);
const lang = displayLanguage();
const en = lang === "en";
const t = (vi,eng)=>en?eng:vi;
const el=id=>document.getElementById(id);
const dateText=options=>new Intl.DateTimeFormat(lang,{...options,timeZone:'UTC'});
const fullDate=dateText({dateStyle:'full'}),monthText=dateText({month:'long',year:'numeric'});
const number=new Intl.NumberFormat(lang);
let today=utcDay(),bests=new Map(),limit=10,loading=true,readError=false,readVersion=0;
let places=[];
const monthQuery=params.get('month');
const validMonth=m=>m>='0001-01'&&monthDates(m).length>0;
const monthUrl=month=>'daily-history.html?'+new URLSearchParams({lang,month});
const challengeUrl=(date,review=false)=>'challenge.html?'+new URLSearchParams({lang,date})+(review?'#review-best':'');
const asDate=day=>new Date(day+'T00:00:00Z');
function otherMonth(month,offset){
  const first=asDate(month+'-01');first.setUTCMonth(first.getUTCMonth()+offset);
  return first.toISOString().slice(0,7);
}

document.documentElement.lang=lang;
document.title=t('Lịch thử thách ngày','Daily challenge calendar')+' · Atlas by Road';
const labels={
  title:t('Lịch thử thách ngày','Daily challenge calendar'),
  intro:t('Mỗi ngày mở một bộ ba ảnh mới lúc 00:00 UTC. Chọn ngày để chơi, hoặc chọn một kỷ lục để xem lại ba ghim của bạn.',
    'Three new photos open each day at 00:00 UTC. Pick a date to play, or select a score to review the three guesses that earned it.'),
  passport:t('Hộ chiếu','Passport'),language:t('English','Tiếng Việt'),today:t('Chơi thử thách hôm nay','Play today’s challenge'),
  transfer:t('Chuyển kỷ lục sang thiết bị khác','Transfer scores to another device'),
  prev:t('Tháng trước','Previous month'),next:t('Tháng sau','Next month'),go:t('Mở','Go'),more:t('Xem thêm','Show more'),
  'records-title':t('Kỷ lục đã lưu','Your saved daily bests'),'pick-label':t('Đến tháng','Go to month'),
  'practice-title':t('Lần này bạn đoán gần hơn chứ?','Can you get closer this time?'),
  'practice-note':t('Thử lại ba địa danh có ghim xa đáp án nhất trong các lượt giữ kỷ lục ngày. Nếu một nơi xuất hiện nhiều lần, Atlas lấy ghim của ngày gần nhất có kỷ lục.',
    'Retry the three places you missed by the greatest distance in your daily personal bests. For places that appear more than once, Atlas uses the most recent dated record.'),
  'practice-play':t('Đoán lại ba địa danh','Retry three places')
};
if(location.hash==='#records')el('records').open=true;
for(const [id,label] of Object.entries(labels))el(id).textContent=label;
el('home').href='./?lang='+lang;el('passport').href='./?lang='+lang+'#passport';
el('transfer').href='./?lang='+lang+'#journal-transfer';
el('language').lang=en?'vi':'en';
el('today').href='challenge.html?lang='+lang;
el('months').setAttribute('aria-label',t('Chọn tháng','Choose a month'));
const weekday=dateText({weekday:'short'});
for(const day of monthDates('2024-01').slice(0,7)){ // 1 January 2024 was a Monday.
  const label=document.createElement('span'),date=asDate(day);
  label.textContent=en?weekday.format(date):['CN','T2','T3','T4','T5','T6','T7'][date.getUTCDay()];
  el('weekdays').append(label);
}
let catalog;
function loadPlaces(){
  if(!catalog)catalog=fetch('data/places.json').then(response=>{
    if(!response.ok)throw Error('Atlas catalog unavailable');
    return response.json();
  }).catch(error=>{catalog=null;throw error;});
  return catalog;
}
function displayMonth(){
  const current=today.slice(0,7);
  return validMonth(monthQuery)&&monthQuery<=current?monthQuery:current;
}
function paintRecords(){
  const rows=[...bests].filter(([date])=>date<=today).sort(([a],[b])=>b.localeCompare(a));
  el('history-note').textContent=loading?t('Đang mở kỷ lục…','Opening your records…'):readError?
    t('Chưa đọc được kỷ lục trên trình duyệt này.','Saved scores could not be read in this browser.'):
    rows.length?t('Kỷ lục trên trình duyệt này, từ mới đến cũ.','Personal bests in this browser, newest first.'):
      t('Hoàn thành ba lượt của một ngày để lưu kỷ lục đầu tiên.','Finish all three rounds of a daily course to save your first score.');
  el('history-list').replaceChildren(...rows.slice(0,limit).map(([day,{score}])=>{
    const item=document.createElement('li'),link=document.createElement('a'),value=document.createElement('strong');
    link.href=challengeUrl(day,true);link.dataset.day=day;
    link.append(fullDate.format(asDate(day)));value.textContent=number.format(score)+' / '+number.format(3000);
    link.append(value);item.append(link);return item;
  }));
  el('more').hidden=rows.length<=limit;
}
function paint(){
  const active=document.activeElement,focusedDay=active?.dataset.day,oldList=active?.parentElement?.closest('#history-list, #days');
  const month=displayMonth(),days=monthDates(month),current=today.slice(0,7);
  el('month-title').textContent=monthText.format(asDate(days[0]));
  const languageUrl=new URL(location.href);languageUrl.searchParams.set('lang',en?'vi':'en');
  el('language').href=languageUrl.href;
  el('prev').hidden=month==='0001-01';
  if(!el('prev').hidden)el('prev').href=monthUrl(otherMonth(month,-1));
  el('next').hidden=month>=current;
  if(!el('next').hidden)el('next').href=monthUrl(otherMonth(month,1));
  el('pick').max=current;
  if(!el('pick').value||el('pick').value===el('pick').defaultValue){
    el('pick').value=month;el('pick').defaultValue=month;
  }
  let count=0;
  const nodes=days.map((day,index)=>{
    const available=day<=today,score=available?bests.get(day)?.score:undefined,hasScore=score!==undefined;
    const cell=document.createElement(available?'a':'span');cell.className='calendar-day';
    cell.textContent=String(index+1);
    if(!index)cell.style.gridColumnStart=String((asDate(day).getUTCDay()+6)%7+1);
    if(available){
      cell.dataset.day=day;cell.href=challengeUrl(day,hasScore);
      if(day===today)cell.setAttribute('aria-current','date');
    }
    const status=hasScore?t('Xem lại kỷ lục','Review best')+' · '+number.format(score)+' '+t('điểm','points'):
      available?t('Chơi','Play'):t('Chưa mở','Upcoming');
    cell.setAttribute('aria-label',fullDate.format(asDate(day))+' · '+status);
    if(hasScore){
      count++;cell.classList.add('completed');
      const value=document.createElement('small');value.textContent=number.format(score);cell.append(value);
    }
    return cell;
  });
  el('days').replaceChildren(...nodes);
  el('month-status').textContent=loading?t('Đang mở kỷ lục…','Opening your records…'):readError?
    t('Có thể chọn một ngày để chơi. Chưa đọc được kỷ lục.','Select a date to play. Saved scores are unavailable.'):
    t('Số ngày có kỷ lục trong tháng','Days with a personal best this month')+' · '+number.format(count);
  paintRecords();
  const practice=practiceFromBests(bests,places,today);
  el('practice').hidden=!practice;
  if(practice)el('practice-play').href=practiceHref(practice,lang);
  else el('practice-play').removeAttribute('href');
  if(focusedDay&&oldList){
    const replacement=oldList.querySelector('[data-day="'+focusedDay+'"]')??
      (oldList===el('days')?(oldList.querySelector('[aria-current="date"]')??oldList.querySelector('a')):el('records-title'));
    replacement?.focus({preventScroll:true});
  }
}
async function refreshScores(){
  const version=++readVersion;
  try{
    const catalog=await loadPlaces();
    const result=dailyBestRecords(catalog,window.localStorage);
    if(version!==readVersion)return;
    bests=result;places=catalog;readError=false;
  }catch{if(version!==readVersion)return;readError=true;bests=new Map();}
  loading=false;paint();
}
el('jump').onsubmit=event=>{
  event.preventDefault();
  const month=el('pick').value;
  if(validMonth(month)&&month<=today.slice(0,7))location.assign(monthUrl(month));
  else{el('pick').setCustomValidity(t('Chọn tháng này hoặc tháng trước đó.','Choose this month or an earlier month.'));el('pick').reportValidity();}
};
el('pick').oninput=()=>el('pick').setCustomValidity('');
el('more').onclick=()=>{
  const previous=limit;limit+=10;paintRecords();
  el('history-list').children[previous]?.querySelector('a')?.focus();
};
window.addEventListener('storage',event=>{
  if(event.key===null||event.key===passportImportKey||event.key.startsWith('atlas.world-challenge.v1.'))refreshScores();
});
window.addEventListener('pageshow',event=>{if(event.persisted)refreshScores();});
window.addEventListener('online',()=>{if(readError)refreshScores();});
watchUtcDay(day=>{today=day;paint();});
refreshScores();
