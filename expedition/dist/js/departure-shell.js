import {en,languageLink,localizeDeparture} from './explorer-language.js';

export function start(){
  if(en){
    const preload=document.createElement('link');preload.rel='preload';preload.as='fetch';
    preload.crossOrigin='anonymous';preload.href='data/challenge-en.json';document.head.append(preload);
  }
  localizeDeparture();
  languageLink();
  const home=document.getElementById('home'), passport=document.getElementById('passport');
  const offline=document.getElementById('offline-atlas');
  const download=offline.querySelector('[data-download]');
  async function enableDownload(){
    download.disabled=true;
    try{
      const {offlineAtlas}=await import('./offline.js');
      download.disabled=false;offlineAtlas(offline);
    }catch{
      const status=offline.querySelector('[role=status]');
      status.textContent=en?'Offline tools could not load. Try again.':'Chưa tải được công cụ ngoại tuyến. Hãy thử lại.';
      download.textContent=en?'Retry':'Thử lại';download.disabled=false;download.onclick=enableDownload;
    }
  }
  enableDownload();
  // Downloading the atlas is independent of the catalog used by the driving screen.
  let earlyOffline=false;
  function route(){
    if(location.hash==='#offline'){
      home.hidden=true;passport.hidden=false;earlyOffline=true;
      offline.focus({preventScroll:true});offline.scrollIntoView({block:'center'});
    }else if(earlyOffline){
      home.hidden=false;passport.hidden=true;earlyOffline=false;
    }
  }
  window.addEventListener('hashchange',route);
  route();
  return ()=>window.removeEventListener('hashchange',route);
}
