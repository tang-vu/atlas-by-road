const en=document.documentElement.lang==='en';
const text=(english,vietnamese)=>en?english:vietnamese;
const video=document.querySelector('#demo'), track=document.querySelector('#chapter-track');
const menu=document.querySelector('#chapter-menu'), list=document.querySelector('#chapter-list');
const status=document.querySelector('#chapter-status'), language=document.querySelector('#entry-language');
const sceneName=document.querySelector('#scene-name'), action=document.querySelector('#scene-action');
const movie=video.querySelector('source').src;
const languagePage=new URL(language.href);
const url=new URL(location.href);
const desired=url.searchParams.get('lang');
if ((desired==='en' || desired==='vi') && desired!==document.documentElement.lang) {
  languagePage.search=url.search;languagePage.hash=url.hash;
  location.replace(languagePage.href);
} else {
  setupFilm();
}

function setupFilm(){
  const definitions=[
    ['pin', "film-race", "Race the film’s three pins", "Đấu với ba ghim trong phim"],
    ['score', "film-race", "Try to beat 2,739 points", "Thử vượt 2.739 điểm"],
    ['sella', "./?place=sella-pass", "Drive at Sella Pass", "Lái xe ở đèo Sella"],
    ['ha-long', "./?place=ha-long-bay", "Sail in Hạ Long Bay", "Lái tàu ở Hạ Long"],
    ['canyon', "./?place=grand-canyon", "Fly the canyon route", "Bay theo tuyến hẻm núi"],
    ['glaciers', "./?voyage=ice-and-water", "Start at Moraine Lake", "Khởi hành từ hồ Moraine"],
    ['postcard', "#glacier-postcard", "See the sample postcard", "Xem bưu thiếp mẫu"],
    ['circuit', "film-receipt", "Check the recorded X Layer block", "Đối chiếu khối X Layer đã ghi"],
    ['today', "challenge.html", "Play today’s three rounds", "Chơi ba lượt hôm nay"]
  ];
  const scenes=new Map(), cues=new Map();
  let current, edition=0, pending=null, failedScene=false, prepared, bufferedMovie, objectUrl, cancelSeek;
  const subtitle=video.querySelector('track[srclang="vi"][kind="subtitles"]').track;
  if(!en)subtitle.mode='showing';
  for(const [id,dest,english,vietnamese] of definitions){
    let href;
    if(dest==='film-race'||dest==='film-receipt')href=document.getElementById(dest).href;
    else if(dest.startsWith('#'))href=dest;
    else {
      const link=new URL(dest,location.href);link.searchParams.set('lang',en?'en':'vi');href=link.href;
    }
    const label=text(english,vietnamese);
    const li=document.createElement('li'), watch=document.createElement('button'), play=document.createElement('a');
    watch.type='button';watch.hidden=true;play.href=href;play.textContent=label;play.dataset.scene=id;
    watch.onclick=()=>selectScene(id,true);
    li.append(watch,play);list.append(li);scenes.set(id,{watch,href,label});
  }
  menu.hidden=false;

  function mark(id){
    const scene=scenes.get(id);
    if(!scene)return;
    current=id;action.href=scene.href;action.textContent=scene.label;
    sceneName.textContent=cues.get(id)?.text || (id==='pin'?text('Place a pin on the world map','Đặt ghim trên bản đồ thế giới'):'');
    for(const [key,s] of scenes){
      if(key===id)s.watch.setAttribute('aria-current','true');else s.watch.removeAttribute('aria-current');
    }
    const other=new URL(languagePage);
    if(id!=='pin'||url.searchParams.has('scene')||video.played.length){other.searchParams.set('scene',id);other.hash='demo';}
    language.href=other.href;
  }
  function remember(id){
    const next=new URL(location.href);next.searchParams.set('scene',id);next.hash='demo';
    history.replaceState(history.state,'',next);
  }
  function follow(){
    if(pending || failedScene || !cues.size || video.readyState===0)return;
    let active='pin';
    for(const [id,cue] of cues){if(cue.startTime>video.currentTime)break;active=id;}
    if(active!==current)mark(active);
  }
  function readyForSeek(){
    if(video.readyState>=HTMLMediaElement.HAVE_FUTURE_DATA)return Promise.resolve();
    if(video.error)return Promise.reject(video.error);
    return new Promise((resolve,reject)=>{
      const events=new AbortController();
      const timer=setTimeout(()=>finish(false),15000);
      function finish(ok){
        clearTimeout(timer);events.abort();
        if(ok)resolve();else reject(video.error || Error('No playable video source'));
      }
      video.addEventListener('canplay',()=>finish(true),{signal:events.signal});
      video.addEventListener('error',()=>finish(false),{signal:events.signal});
      video.querySelector('source').addEventListener('error',()=>finish(false),{signal:events.signal});
    });
  }
  async function prepareSeeking(){
    video.preload='auto';
    if(video.readyState===0)video.load();
    await readyForSeek();
  }
  async function bufferForSeeking(){
    const response=await fetch(movie);
    if(!response.ok)throw Error('Video unavailable');
    const modes=[...video.textTracks].filter(t=>t.kind==='captions'||t.kind==='subtitles').map(t=>[t,t.mode]);
    objectUrl=URL.createObjectURL(await response.blob());
    video.src=objectUrl;video.preload='auto';video.load();
    for(const [t,mode] of modes)t.mode=mode;
    await readyForSeek();
  }
  function seekTo(time){
    if(!video.seeking&&Math.abs(video.currentTime-time)<.12)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const events=new AbortController();cancelSeek=()=>finish(false);
      const timer=setTimeout(()=>finish(false),6000);
      function finish(ok){
        clearTimeout(timer);events.abort();cancelSeek=null;
        if(ok)resolve();else reject(Error('Seek did not reach the scene'));
      }
      video.addEventListener('seeked',()=>finish(Math.abs(video.currentTime-time)<.15),{signal:events.signal});
      video.addEventListener('error',()=>finish(false),{signal:events.signal});
      try{video.currentTime=time;}catch{finish(false);}
    });
  }
  async function selectScene(id,play){
    const cue=cues.get(id);if(!cue)return;
    const request=++edition;cancelSeek?.();pending=id;failedScene=false;mark(id);video.pause();
    if(play){
      remember(id);menu.open=false;
      video.focus({preventScroll:true});video.scrollIntoView({block:'nearest'});
    }
    status.textContent=text('Opening ','Đang mở cảnh ')+cue.text+'…';
    try{
      if(cue.startTime>0 || video.readyState>0 || prepared){
        status.textContent=text('Loading the video for chapter playback…','Đang tải phim để mở đúng cảnh…');
        prepared??=prepareSeeking().catch(error=>{prepared=null;throw error;});
        await (bufferedMovie||prepared);
        if(request!==edition)return;
        try{
          const range=video.seekable;
          if(!range.length || range.end(range.length-1)<cue.startTime)throw Error('Stream does not support seeking');
          try{await seekTo(cue.startTime);}
          catch{
            // Some native players finish their initial frame at zero while the
            // first seek is in flight. Retry on that decoder before changing source.
            if(request!==edition)return;
            await seekTo(cue.startTime);
          }
        }catch{
          if(request!==edition)return;
          bufferedMovie??=bufferForSeeking().catch(error=>{
            if(objectUrl){video.removeAttribute('src');video.load();URL.revokeObjectURL(objectUrl);objectUrl=null;}
            bufferedMovie=null;prepared=null;throw error;
          });
          await bufferedMovie;if(request!==edition)return;
          await seekTo(cue.startTime);
        }
      }
      if(request!==edition)return;
      status.textContent='';
      if(play){
        try{await video.play();}
        catch{if(request===edition)status.textContent=text('Scene selected. Press Play in the video.','Đã chọn cảnh. Nhấn phát ở khung video để xem.');}
      }
    }catch{
      if(request===edition){
        failedScene=true;
        status.textContent=text('Could not open the video. You can still try the scene in the game.','Chưa mở được phim. Bạn vẫn có thể chơi cảnh này bằng liên kết bên dưới.');
      }
    }finally{if(request===edition)pending=null;}
  }
  function connectCues(){
    if(cues.size || !track.track.cues?.length)return;
    for(const cue of track.track.cues){
      const scene=scenes.get(cue.id);if(!scene)continue;
      cues.set(cue.id,cue);const time=document.createElement('time'), seconds=Math.floor(cue.startTime);
      time.dateTime='PT'+cue.startTime+'S';time.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      scene.watch.append(time,document.createTextNode(cue.text));scene.watch.hidden=false;
      scene.watch.setAttribute('aria-label',text('Watch at ','Xem ở ')+time.textContent+' · '+cue.text);
    }
    const initial=url.searchParams.get('scene');
    if(cues.has(initial)&&initial!=='pin')selectScene(initial,false);
    else mark(current);
  }
  const initial=url.searchParams.get('scene');
  mark(scenes.has(initial)?initial:'pin');
  track.addEventListener('error',()=>{status.textContent=text('Chapter times are unavailable. You can still open the scenes in the game.','Chưa tải được mốc thời gian. Bạn vẫn có thể mở từng cảnh trong game.');});
  track.addEventListener('load',connectCues);track.track.mode='hidden';connectCues();
  video.addEventListener('playing',()=>{failedScene=false;follow();});
  for(const event of ['timeupdate','seeked','ended'])video.addEventListener(event,follow);
  function openPostcard(){
    const card=document.querySelector('#glacier-postcard');card.open=true;
  }
  const onAction=event=>{
    const link=event.target.closest('a');if(!link)return;
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    if(link.hash==='#glacier-postcard'){video.pause();openPostcard();return;}
    if(link===action || link.dataset.scene)remember(link.dataset.scene || current);
  };
  document.querySelector('.entry-hero figure').addEventListener('click',onAction);
  if(location.hash==='#glacier-postcard')openPostcard();
  window.addEventListener('hashchange',()=>{if(location.hash==='#glacier-postcard')openPostcard();});
  window.addEventListener('pagehide',event=>{if(!event.persisted&&objectUrl)URL.revokeObjectURL(objectUrl);});
}
