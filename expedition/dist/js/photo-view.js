import {gateSpacing,sceneSignature} from './drive-journal.js';

const scale = 1_000_000;
const cameras = ['chase','cockpit','mount'];
const between = (n,min,max) => Number.isInteger(n) && n>=min && n<=max;
function integer(field,min,max) {
  const n=Number(field);
  if (!between(n,min,max) || String(n)!==field) throw Error('viewpoint range');
  return n;
}
function angle(value) {
  return Math.round(Math.atan2(Math.sin(value),Math.cos(value))*scale);
}
export function readPhotoView(code,id) {
  if (typeof code!=='string' || code.length>320) return null;
  const [version,place,signature,mode,sun,fraction,...fields]=code.split('.');
  if (version!=='1' || place!==id || !/^[a-z0-9-]{1,64}$/.test(place) ||
    !/^route1-[a-z0-9]{1,7}$/.test(signature) || !['g','d'].includes(sun)) return null;
  try {
    const view={signature,light:sun==='g'?'golden':'day',fraction:integer(fraction,0,scale)/scale};
    if(mode==='m' && fields.length===1)
      return {...view,engine:'map',overview:!!integer(fields[0],0,1)};
    if(mode!=='c' || fields.length!==18)return null;
    const [u,v,heading,altitude,surface,camera,yaw,pitch,zoom]=fields;
    if(!/^[a-z0-9]{1,7}$/.test(surface) || !cameras.includes(camera))return null;
    const offset=fields.slice(9,12).map(s=>integer(s,-1000000,1000000)/1000);
    const rotation=fields.slice(12,16).map(s=>integer(s,-scale,scale)/scale);
    if(Math.abs(Math.hypot(...rotation)-1)>.00001)return null;
    const frame={offset,rotation,pitch:integer(fields[16],-3141593,3141593)/scale,
      bank:integer(fields[17],-3141593,3141593)/scale};
    return {...view,engine:'3d',frame,u:integer(u,0,scale)/scale,v:integer(v,0,scale)/scale,
      heading:integer(heading,-3141593,3141593)/scale,altitude:integer(altitude,-150000,600000)/10,
      surface,camera,yaw:integer(yaw,-3141593,3141593)/scale,pitch:integer(pitch,-650000,1050000)/scale,
      zoom:integer(zoom,640000,1800000)/scale};
  } catch {return null;}
}
export function capturePhotoView(id,scene,state,light,frame) {
  const parts=['1',id,sceneSignature(scene),state.engine==='3d'?'c':'m',light==='golden'?'g':'d',Math.round(state.fraction*scale)];
  if(state.engine==='map')parts.push(state.overview?1:0);
  else if(state.engine==='3d' && state.pose && frame) {
    const p=state.pose;
    parts.push(Math.round((p.x/scene.size[0]+.5)*scale),Math.round((p.z/scene.size[1]+.5)*scale),
      angle(p.heading),Math.round(p.altitude*10),p.surface,p.camera,angle(p.yaw),Math.round(p.pitch*scale),Math.round(p.zoom*scale),
      ...frame.offset.map(n=>Math.round(n*1000)),...frame.rotation.map(n=>Math.round(n*scale)),angle(frame.pitch),angle(frame.bank));
  } else return null;
  const code=parts.join('.');
  return readPhotoView(code,id)?code:null;
}
export function resolvePhotoView(id,code,scene,track) {
  const view=readPhotoView(code,id);
  if(!view || view.signature!==sceneSignature(scene))return null;
  const distance=track.total*view.fraction, point=track.at(distance);
  const marker=view.engine==='map' ? {u:point.x/scene.size[0],v:point.y/scene.size[1],heading:point.heading} :
    {u:view.u,v:view.v,heading:view.heading};
  const [west,south,east,north]=scene.bounds;
  const step=gateSpacing[scene.vehicle];
  const checkpoint={engine:view.engine,light:view.light,fraction:view.fraction,elapsed:0,travelled:0,
    gate:Math.min(Math.ceil(track.total/step),Math.floor(distance/step)+1)};
  if(view.engine==='map')checkpoint.overview=view.overview;
  else checkpoint.pose={x:(view.u-.5)*scene.size[0],z:(view.v-.5)*scene.size[1],surface:view.surface,
    altitude:view.altitude,heading:view.heading,camera:view.camera,yaw:view.yaw,pitch:view.pitch,zoom:view.zoom};
  return {view,marker,checkpoint,distance,lat:north-marker.v*(north-south),lon:west+marker.u*(east-west)};
}
export function photoViewUrl(id,code,lang,base=location.href) {
  const url=new URL('./',base);
  url.searchParams.set('place',id);url.searchParams.set('view',code);url.searchParams.set('lang',lang==='en'?'en':'vi');
  return url;
}
