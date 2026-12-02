import {qrCanvas} from "./field-qr.js";
import {worldMap} from "./maps.js";

let world;
async function artwork() {
  if(!world) {
    const host=document.createElement("div");
    world=worldMap(host,[],()=>{}).then(()=>[...host.querySelectorAll("path.country")].map(p=>new Path2D(p.getAttribute("d"))))
      .catch(()=>[]);
  }
  let timer;
  try {
    return await Promise.race([
      Promise.all([world,document.fonts.load("700 80px Barlow"),document.fonts.load("36px DM")]).then(([land])=>land),
      new Promise(resolve=>{timer=setTimeout(()=>resolve([]),2500);})
    ]);
  }catch{return [];}
  finally{clearTimeout(timer);}
}

function titleLines(ctx,text,width) {
  const lines=[];
  let line="";
  for(const word of text.split(/\s+/u)) {
    if(!word)continue;
    const joined=line ? line+" "+word : word;
    if(ctx.measureText(joined).width<=width){line=joined;continue;}
    if(line)lines.push(line);
    line="";
    for(const character of word) {
      if(line && ctx.measureText(line+character).width>width){lines.push(line);line="";}
      line+=character;
    }
  }
  if(line)lines.push(line);
  return lines;
}

export async function drawInvitation(url,title,en) {
  const label=en?"QR invitation to play":"Mã QR mời chơi";
  const [qr,land]=await Promise.all([qrCanvas(url,label).catch(()=>qrCanvas(url,label,"L")),artwork()]);
  const canvas=document.createElement("canvas");
  canvas.width=1200;canvas.height=1520;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#f6f3e9";ctx.fillRect(0,0,1200,1520);
  ctx.fillStyle="#17372f";ctx.fillRect(0,0,1200,420);
  ctx.save();
  ctx.beginPath();ctx.rect(670,0,530,420);ctx.clip();
  ctx.translate(641,71);ctx.scale(.82,.82);
  ctx.strokeStyle="#365c4e";ctx.lineWidth=1.4;
  for(let x=0;x<=720;x+=60){ctx.beginPath();ctx.moveTo(x,-90);ctx.lineTo(x,480);ctx.stroke();}
  for(let y=-76;y<=480;y+=60){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(720,y);ctx.stroke();}
  ctx.fillStyle="#76977e";ctx.strokeStyle="#355e50";ctx.lineWidth=.8;
  for(const country of land){ctx.fill(country,"evenodd");ctx.stroke(country);}
  ctx.restore();
  ctx.fillStyle="#c7f36c";ctx.font="700 38px Barlow, sans-serif";ctx.fillText("ATLAS BY ROAD",64,76);
  const heading=title || (en?"Where would you put your pin?":"Bạn sẽ đặt ghim ở đâu?");
  let lines,size;
  for(size=94;size>=26;size-=2) {
    ctx.font="700 "+size+"px Barlow, sans-serif";lines=titleLines(ctx,heading,590);
    if(lines.length*size*1.12<=235)break;
  }
  ctx.fillStyle="#f6f3e9";
  const middle=246,step=size*1.12;
  lines.forEach((line,i)=>ctx.fillText(line,64,middle+(i-(lines.length-1)/2)*step+size*.32));
  ctx.fillStyle="#afcfbc";ctx.fillRect(64,384,550,3);
  // Scale by whole modules to retain sharp edges and the four-module quiet zone.
  const side=qr.width/Number(qr.dataset.moduleScale);
  const pixels=Math.floor(900/side)*side;
  ctx.fillStyle="#fff";ctx.fillRect(122,455,956,932);
  ctx.imageSmoothingEnabled=false;
  ctx.drawImage(qr,Math.floor((1200-pixels)/2),Math.floor(921-pixels/2),pixels,pixels);
  ctx.imageSmoothingEnabled=true;
  ctx.fillStyle="#193b31";ctx.textAlign="center";ctx.font="700 53px Barlow, sans-serif";
  ctx.fillText(en?"Scan to play":"Quét mã để chơi",600,1446);
  ctx.font="30px DM, sans-serif";ctx.fillStyle="#466555";
  ctx.fillText(en?"Three photographs. Three guesses on the world map.":"Ba bức ảnh, ba lần đoán trên bản đồ thế giới.",600,1492);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error("PNG unavailable")),"image/png"));
  return blob;
}
