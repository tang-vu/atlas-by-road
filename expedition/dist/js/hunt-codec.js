// Immutable, self-contained links. Titles and clues are always rendered as text.
const utf8 = new TextEncoder();
const decoder = new TextDecoder('utf-8', {fatal:true});

function pack(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function unpack(value, limit) {
  if (typeof value !== 'string' || !value.length || value.length > limit || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const bytes = Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), ch => ch.charCodeAt(0));
    return pack(bytes) === value ? bytes : null;
  } catch { return null; }
}
function field(value, max, required) {
  if (typeof value !== 'string') throw new TypeError('Invalid text');
  const text = value.trim();
  if ((required && !text) || text.length > max || /[\u0000-\u001f\u007f]/u.test(text)) throw new TypeError('Invalid text');
  return text;
}
function cleanHunt(hunt) {
  const title = field(hunt.title,64,true);
  if (!Array.isArray(hunt.stops) || hunt.stops.length !== 3) throw new TypeError('Three places required');
  const stops = hunt.stops.map(({id,clue}) => {
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) throw new TypeError('Invalid place ID');
    return {id,clue:field(clue ?? '',96,false)};
  });
  if (new Set(stops.map(stop => stop.id)).size !== 3) throw new TypeError('Places must be distinct');
  return {title,stops};
}
export function encodeHunt(value) {
  const {title,stops} = cleanHunt(value);
  if(value.language==='en'||value.language==='vi'){
    const otherTitle=field(value.otherTitle??'',64,false);
    const otherClues=value.stops.map(s=>field(s.otherClue??'',96,false));
    if(otherTitle||otherClues.some(Boolean)){
      // Short ASCII fields take one byte per unit. Wide fields keep their UTF-16
      // units, so even two full sets of accented clues fit on a printed QR.
      const bytes=[2,value.language==='en'?1:0];
      for(const text of [title,otherTitle,...stops.flatMap((s,i)=>[s.id,s.clue,otherClues[i]])]){
        const wide=/[^\x00-\x7f]/.test(text);
        bytes.push(text.length+(wide?128:0));
        for(let i=0;i<text.length;i++){
          const unit=text.charCodeAt(i);
          bytes.push(unit&255);
          if(wide)bytes.push(unit>>>8);
        }
      }
      return pack(Uint8Array.from(bytes));
    }
  }
  return pack(utf8.encode(JSON.stringify([1,title,...stops.map(({id,clue}) => [id,clue])])));
}

function bilingualHunt(bytes){
  if(bytes[1]!==0&&bytes[1]!==1)return null;
  let cursor=2;
  function text(){
    if(cursor>=bytes.length)throw Error('Missing field');
    const header=bytes[cursor++],wide=header>=128,count=header&127;
    if(cursor+count*(wide?2:1)>bytes.length)throw Error('Incomplete field');
    let result='';
    for(let i=0;i<count;i++){
      let unit=bytes[cursor++];
      if(wide)unit+=bytes[cursor++]*256;
      result+=String.fromCharCode(unit);
    }
    return result;
  }
  const title=text(),otherTitle=text();
  const stops=Array.from({length:3},()=>({id:text(),clue:text(),otherClue:text()}));
  return cursor===bytes.length?{language:bytes[1]?'en':'vi',title,otherTitle,stops}:null;
}

export function huntInLanguage(hunt,language){
  if(!hunt?.language)return hunt;
  const translated=hunt.language!==language;
  return {title:translated&&hunt.otherTitle?hunt.otherTitle:hunt.title,
    titleLanguage:translated&&hunt.otherTitle?language:hunt.language,
    stops:hunt.stops.map(s=>({id:s.id,clue:translated&&s.otherClue?s.otherClue:s.clue,
      clueLanguage:translated&&s.otherClue?language:hunt.language}))};
}
export function huntPlayUrl(code,lang,base=location.href) {
  const url=new URL("challenge.html",base);
  url.searchParams.set("hunt",code);
  url.searchParams.set("lang",lang==="en"?"en":"vi");
  return url;
}
export function decodeHunt(value, places) {
  const bytes = unpack(value,3000);
  if (!bytes) return null;
  try {
    if(bytes[0]===2){
      const hunt=bilingualHunt(bytes);
      return hunt&&encodeHunt(hunt)===value&&hunt.stops.every(s=>places.some(p=>p.id===s.id))?hunt:null;
    }
    const parts = JSON.parse(decoder.decode(bytes));
    if (!Array.isArray(parts) || parts.length !== 5 || parts[0] !== 1) return null;
    const lists = parts.slice(2);
    if (lists.some(stop => !Array.isArray(stop) || stop.length !== 2)) return null;
    const hunt = cleanHunt({title:parts[1],stops:lists.map(([id,clue]) => ({id,clue}))});
    return encodeHunt(hunt) === value && hunt.stops.every(s => places.some(p => p.id === s.id)) ? hunt : null;
  } catch { return null; }
}

export function validPin(pin) {
  return Array.isArray(pin) && pin.length === 2 && pin.every(Number.isFinite) &&
    Math.abs(pin[0]) <= 90 && Math.abs(pin[1]) <= 180;
}
// An accidental mix-up between courses must never show another course's pins.
// This checksum identifies the course locally. An invitation carries no identity claim.
function courseCheck(course) {
  let hash = 2166136261;
  for (const byte of utf8.encode(course)) hash = Math.imul(hash ^ byte,16777619);
  return hash >>> 0;
}
export function encodeRival(course, pins) {
  if (!Array.isArray(pins) || pins.length !== 3 || !pins.every(validPin)) throw new TypeError('Invalid race pins');
  const bytes = new Uint8Array(29), view = new DataView(bytes.buffer);
  bytes[0] = 1;
  view.setUint32(1,courseCheck(course));
  pins.flat().forEach((n,i) => view.setInt32(5+i*4,Math.round(n*100000)));
  return pack(bytes);
}
export function decodeRival(course, value) {
  const bytes = unpack(value,39);
  if (!bytes || bytes.length !== 29 || bytes[0] !== 1) return null;
  const view = new DataView(bytes.buffer);
  if (view.getUint32(1) !== courseCheck(course)) return null;
  const pins = [5,13,21].map(offset => [view.getInt32(offset)/100000,view.getInt32(offset+4)/100000]);
  return pins.every(validPin) ? pins : null;
}
