import {readPhoto, wrap} from './album-sheet.js';
import {qrCanvas} from './field-qr.js';
import {photoViewUrl, readPhotoView, resolvePhotoView} from './photo-view.js';
import {surveyTrack} from './map-drive.js';
import {readRide,rideHref} from './route-waypoints.js';

export function photoCardUrl(id,view,lang,base=location.href) {
  if(readPhotoView(view,id))return photoViewUrl(id,view,lang,base);
  const url=new URL('./',base);
  url.searchParams.set('place',id);
  url.searchParams.set('lang',lang==='en'?'en':'vi');
  return url;
}

// A postcard from the published atlas also works on a local copy. Always open the local route.
export function readCardLink(text,places,lang,base=location.href) {
  if(typeof text!=='string'||text.length>1200)return null;
  let url;
  try {url=new URL(text);} catch {return null;}
  const home=new URL('./',base), query=url.searchParams;
  const local=url.origin===home.origin&&url.pathname===home.pathname;
  const published=url.origin==='https://atlas-by-road-expeditions.tang-vu.chatgpt.site'&&url.pathname==='/';
  const allowed=query.has('ride')?['place','at','lang','ride']:['place','view','lang'];
  if(!['https:','http:'].includes(url.protocol)||(!local&&!published)||
    url.username||url.password||url.hash||[...query.keys()].some(k=>!allowed.includes(k)))return null;
  const id=query.get('place'), view=query.get('view');
  if(query.getAll('place').length!==1||!places.has(id)||query.getAll('view').length>1||
    (query.has('view')&&!readPhotoView(view,id))||query.getAll('lang').length!==1||!['vi','en'].includes(query.get('lang')))return null;
  if(query.has('ride')){
    const ride=readRide(query);
    return ride?{id,view:null,ride,url:rideHref(ride,lang==='en',base)}:null;
  }
  return {id,view,url:photoCardUrl(id,view,lang,base)};
}

export async function renderPhotoCard({card,place,scene,en,base=location.href}) {
  const exact=!!readPhotoView(card.view,place.id);
  const url=photoCardUrl(place.id,card.view,en?'en':'vi',base);
  const [photo,qr]=await Promise.all([readPhoto(card.image),qrCanvas(url.href,'Atlas by Road','M'),document.fonts?.ready]);
  const width=1200, margin=48, modules=qr.width/Number(qr.dataset.moduleScale);
  const qrSide=modules*Math.min(9,Math.floor(680/modules)), photoW=width-2*margin;
  const photoH=Math.max(1,Math.round(Math.min(1300,photoW*photo.naturalHeight/photo.naturalWidth)));
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Canvas unavailable');
  const nameEnd=width-margin-qrSide-36, textWidth=nameEnd-margin;
  const titleFont='600 65px Georgia, serif';
  ctx.font=titleFont;
  const names=wrap(ctx,place.name,textWidth);
  ctx.font='36px DM, Arial, sans-serif';
  const countries=wrap(ctx,place.country,textWidth);
  const position=scene&&exact&&resolvePhotoView(place.id,card.view,scene,surveyTrack(scene));
  const degrees=new Intl.NumberFormat(en?'en':'vi',{minimumFractionDigits:4,maximumFractionDigits:4});
  const coordinates=position?[
    degrees.format(Math.abs(position.lat))+'° '+(position.lat>=0?(en?'N':'B'):(en?'S':'N')),
    degrees.format(Math.abs(position.lon))+'° '+(position.lon>=0?(en?'E':'Đ'):(en?'W':'T')),
  ]:[];
  const instruction=exact?(en?'Scan to visit this viewpoint':'Quét để đến góc chụp này'):(en?'Scan to visit this place':'Quét để đến địa danh này');
  ctx.font='600 38px DM, Arial, sans-serif';
  const prompt=wrap(ctx,instruction,textWidth);
  const body=Math.max(qrSide,155+names.length*70+countries.length*44+coordinates.length*38+prompt.length*44);
  const footerY=margin+photoH+34;
  canvas.width=width;canvas.height=footerY+body+margin;
  ctx.fillStyle='#f5f4eb';ctx.fillRect(0,0,width,canvas.height);
  ctx.fillStyle='#18372e';ctx.fillRect(margin,margin,photoW,photoH);
  const ratio=Math.min(photoW/photo.naturalWidth,photoH/photo.naturalHeight);
  const w=photo.naturalWidth*ratio,h=photo.naturalHeight*ratio;
  ctx.drawImage(photo,margin+(photoW-w)/2,margin+(photoH-h)/2,w,h);
  ctx.fillStyle='#315544';ctx.font='700 34px DM, Arial, sans-serif';
  ctx.fillText('ATLAS BY ROAD',margin,footerY+41);
  let y=footerY+116;
  ctx.fillStyle='#12392f';ctx.font=titleFont;
  for(const line of names){ctx.fillText(line,margin,y);y+=70;}
  ctx.font='36px DM, Arial, sans-serif';ctx.fillStyle='#395849';
  y-=15;for(const line of countries){ctx.fillText(line,margin,y);y+=44;}
  ctx.font='32px monospace';y+=13;
  for(const line of coordinates){ctx.fillText(line,margin,y);y+=38;}
  y=footerY+body-prompt.length*44+24;
  ctx.fillStyle='#a9b8aa';ctx.fillRect(margin,y-52,textWidth,2);
  ctx.fillStyle='#244c3e';ctx.font='600 38px DM, Arial, sans-serif';
  for(const line of prompt){ctx.fillText(line,margin,y);y+=44;}
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(qr,width-margin-qrSide,footerY+Math.floor((body-qrSide)/2),qrSide,qrSide);
  const alt=place.name+' · '+place.country+'. '+instruction+'.';
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label',alt);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(png=>png?resolve(png):reject(Error('PNG unavailable')),'image/png'));
  return {canvas,blob,alt};
}

export async function showCardExport({card,place,scene,en,modal,back,after}) {
  const t=(vi,eng)=>en?eng:vi, hasView=!!readPhotoView(card.view,place.id);
  modal('<div class="modal-content photo-card-export"><h2>'+t('Bưu thiếp QR','QR postcard')+'</h2>'+
    '<p>'+(hasView?t('Người nhận có thể quét mã hoặc mở ảnh trong Album máy ảnh để đến góc chụp này.',
      'Scan the code or open the image in the camera album to visit this viewpoint.'):
      t('Ảnh này chỉ lưu địa danh. Mã QR mở địa danh trên bản đồ.','This photo records the place only. Its code opens the destination.'))+'</p>'+
    '<div id="card-art"></div><p id="card-export-status" role="status">'+t('Đang tạo bưu thiếp…','Creating postcard…')+'</p>'+
    '<div class="modal-actions"><button class="primary" id="card-download" hidden>'+t('Tải bưu thiếp PNG','Download postcard PNG')+'</button>'+
    '<button class="outline" id="card-share" hidden>'+t('Chia sẻ bưu thiếp','Share postcard')+'</button></div>'+
    '<button class="text-btn" id="card-back">'+t('Về ảnh gốc','Back to original photo')+'</button></div>',after);
  const root=document.getElementById('card-art');
  const status=document.getElementById('card-export-status'), save=document.getElementById('card-download'), share=document.getElementById('card-share');
  document.getElementById('card-back').onclick=back;
  try {
    const {canvas,blob}=await renderPhotoCard({card,place,scene,en});
    if(!root.isConnected||!root.closest('dialog')?.open)return;
    root.append(canvas);status.textContent='';save.hidden=false;
    const name='atlas-'+place.id+'-postcard.png';
    save.onclick=()=>{
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    };
    if(typeof File==='function'&&navigator.share&&navigator.canShare) {
      const files=[new File([blob],name,{type:'image/png'})];
      let supported=false;
      try{supported=navigator.canShare({files});}catch{ /* A download is always available. */ }
      if(supported) {
        share.hidden=false;
        share.onclick=async()=>{
          try{await navigator.share({files});}
          catch(e){if(e.name!=='AbortError')status.textContent=t('Hãy tải PNG để gửi bưu thiếp.','Download the PNG to send this postcard.');}
        };
      }
    }
  }catch {status.textContent=t('Chưa tạo được bưu thiếp. Bạn có thể quay về ảnh gốc và thử lại.','Could not create the postcard. Return to the original photo and try again.');}
}

export async function scanPhotoCard(file,places,lang,base=location.href) {
  if(!file||!file.size||file.size>16*1024*1024)throw Error('file');
  const header=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const starts=(bytes,at=0)=>bytes.every((byte,i)=>header[at+i]===byte);
  if(!starts([255,216,255])&&!starts([137,80,78,71,13,10,26,10])&&
    !(starts([82,73,70,70])&&starts([87,69,66,80],8)))throw Error('format');
  const image=new Image(), source=URL.createObjectURL(file);
  try {
    image.src=source;
    await image.decode();
    const {naturalWidth:w,naturalHeight:h}=image;
    if(!w||!h||w*h>48_000_000)throw Error('size');
    await import('../vendor/jsQR.js');
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
    // Atlas puts the code in the lower right. A full-frame pass also reads stand-alone codes and crops.
    let foundCode=false;
    for(const [x,y,width,height,max] of [[Math.floor(w*.36),Math.floor(h*.4),Math.ceil(w*.64),Math.ceil(h*.6),1250],[0,0,w,h,1500]]) {
      const scale=Math.min(1,max/Math.max(width,height));
      canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,x,y,width,height,0,0,canvas.width,canvas.height);
      const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
      const result=globalThis.jsQR(data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'});
      if(result) {
        foundCode=true;
        const target=readCardLink(result.data,places,lang,base);
        if(target)return {target,foundCode};
      }
    }
    return {target:null,foundCode};
  }finally{URL.revokeObjectURL(source);}
}
