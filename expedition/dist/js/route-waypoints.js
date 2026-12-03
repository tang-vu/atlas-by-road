export const waypointPrefix='atlas.passport.v1/point/';
export const quarterPercent=fraction=>Math.round(Math.max(0,Math.min(1,fraction))*400)/4;
const keyOf=row=>row.place+'/'+row.percent*4;
const validPercent=percent=>typeof percent==='number' && Number.isInteger(percent*4) && percent>=0 && percent<=100;
const validName=name=>typeof name==='string' && name.length<=64 && !/[\u0000-\u001f\u007f]/u.test(name);
const validRow=row=>row && typeof row.place==='string' && validPercent(row.percent) && validName(row.name) &&
  Number.isSafeInteger(row.savedAt) && row.savedAt>=0 && row.savedAt<=8640000000000000;
export function waypointHref(place,percent,en) {
  return './?'+new URLSearchParams({place,at:String(percent),lang:en?'en':'vi'});
}
export function surveyParam(params) {
  if (params.getAll('at').length!==1) return null;
  const value=params.get('at');
  return /^(?:0|[1-9]\d?|100)(?:\.(?:25|5|75))?$/.test(value) && Number(value)<=100 ? Number(value) : null;
}
export function rideHref(ride,en,base=location.href) {
  const url=new URL(waypointHref(ride.place,ride.percent,en),base);
  url.searchParams.set('ride',['1',ride.signature,ride.engine,ride.light].join('.'));
  return url;
}
export function readRide(params) {
  const place=params.get('place'),percent=surveyParam(params);
  if(params.getAll('place').length!==1||!/^[a-z0-9-]{1,64}$/.test(place)||percent===null||
     params.getAll('ride').length!==1||['view','trip','field','classroom','voyage','tour'].some(k=>params.has(k)))return null;
  const match=/^1\.(route1-[a-z0-9]{1,7})\.(map|3d)\.(day|golden)$/.exec(params.get('ride'));
  return match?{place,percent,signature:match[1],engine:match[2],light:match[3]}:null;
}
export function validateWaypoints(rows,places) {
  const ids=new Set(places.map(p=>p.id)),seen=new Set();
  if(!Array.isArray(rows)||rows.length>ids.size*401)throw Error('waypoints');
  return rows.map(row=>{
    if(!validRow(row)||!ids.has(row.place)||seen.has(keyOf(row)))throw Error('waypoints');
    seen.add(keyOf(row));
    return {place:row.place,percent:row.percent,name:row.name.trim(),savedAt:row.savedAt};
  });
}
export function createWaypointBook({get,put,keys,archived}) {
  function model(row,key) {
    return validRow(row) && keyOf(row)===key ? row : null;
  }
  function local(key) {
    const raw=get(waypointPrefix+key);
    if(raw==='0')return null;
    if(raw!==null)try{return model(JSON.parse(raw),key)??undefined;}catch{}
  }
  function rows(doc) {
    return doc?.format==='atlas-by-road/passport' && doc.version===1 && Array.isArray(doc.waypoints)?doc.waypoints:[];
  }
  function find(place,percent) {
    const key=keyOf({place,percent}),own=local(key);
    if(own!==undefined)return own;
    return rows(archived()).find(row=>validRow(row)&&keyOf(row)===key)??null;
  }
  function index(places,doc=archived()) {
    const result=new Map(),ids=new Set(places.map(p=>p.id));
    for(const row of rows(doc))if(validRow(row)&&ids.has(row.place))result.set(keyOf(row),row);
    for(const item of keys()){
      if(!item.startsWith(waypointPrefix))continue;
      const key=item.slice(waypointPrefix.length),[place,tick]=key.split('/');
      if(!ids.has(place)||!/^\d{1,3}$/.test(tick)||Number(tick)>400||key!==place+'/'+Number(tick))continue;
      const own=local(key);if(own!==undefined)result.set(key,own);
    }
    return result;
  }
  function list(places) {
    return [...index(places).values()].filter(Boolean).sort((a,b)=>b.savedAt-a.savedAt || a.place.localeCompare(b.place,'en') || a.percent-b.percent);
  }
  function keep(place,percent) {
    if(!validPercent(percent))throw Error('waypoints');
    const old=find(place,percent);
    return put(waypointPrefix+keyOf({place,percent}),JSON.stringify(old??{place,percent,name:'',savedAt:Date.now()}));
  }
  function rename(row,name) {
    if(!validName(name))throw Error('waypoints');
    const old=find(row.place,row.percent);
    if(!old || old.savedAt!==row.savedAt || old.name!==row.name)return null;
    return put(waypointPrefix+keyOf(row),JSON.stringify({...old,name:name.trim()}));
  }
  function plan(incoming,places,doc) {
    const changes={added:0,kept:0,hidden:0},accepted=[];
    if(!incoming?.length)return {changes,accepted};
    const current=index(places,doc);
    for(const row of incoming){
      const key=keyOf(row);
      if(!current.has(key)){accepted.push(row);changes.added++;}
      else if(current.get(key))changes.kept++;
      else changes.hidden++;
    }
    return {changes,accepted};
  }
  return {list,find,keep,rename,plan,remove:(place,percent)=>put(waypointPrefix+keyOf({place,percent}),'0')};
}
