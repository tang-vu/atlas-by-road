import {en,languageLink,localize} from './explorer-language.js';
import {offlineAtlas} from './offline.js';

export async function start(){
  if(en){
    const preload=document.createElement('link');preload.rel='preload';preload.as='fetch';
    preload.crossOrigin='anonymous';preload.href='data/challenge-en.json';document.head.append(preload);
  }
  languageLink();
  localize(document.body);
  const home=document.getElementById('home'), passport=document.getElementById('passport');
  const offline=document.getElementById('offline-atlas');
  offlineAtlas(offline);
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
  await import('./app.js');
  window.removeEventListener('hashchange',route);
}
