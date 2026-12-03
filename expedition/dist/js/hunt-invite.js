import { displayLanguage } from "./display-language.js";
import {decodeHunt,encodeHunt,huntInLanguage,huntPlayUrl} from "./hunt-codec.js";
import {drawInvitation} from "./hunt-invitation-art.js";
import {duoUrl} from "./duo-rounds.js";

const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const lang = displayLanguage();
const en = lang === "en";
const t=(vi,english)=>en?english:vi;
const other=new URL(location.href);other.searchParams.set("lang",en?"vi":"en");
$("language").href=other.href;$("language").lang=$("language").hreflang=en?"vi":"en";$("language").textContent=en?"Tiếng Việt":"English";
document.documentElement.lang=lang;
const heading=t("Thẻ mời thử thách","Mystery hunt invitation");
document.title=heading+" · Atlas by Road";$("title").textContent=heading;
$("home").href="./?lang="+lang;
$("studio").href="hunt-studio.html?lang="+lang;$("studio").textContent=t("Mở Studio","Open the hunt studio");
$("intro").textContent=t("In thẻ hoặc gửi ảnh cho bạn bè. Quét mã để mở bộ ba ảnh trên thiết bị của người chơi.",
  "Print the card or send the picture to a friend. Scanning opens your three-photo hunt on their device.");
$("title-label").textContent=t("Hiện tên do người tạo đặt trên thẻ","Include the creator’s hunt title on the card");
$("download").textContent=t("Tải thẻ PNG","Download PNG");$("print").textContent=t("In thẻ","Print card");
$("play").textContent=t("Chơi thử thách","Play this hunt");$("copy").textContent=t("Sao chép liên kết chơi","Copy play link");
$("copy-url").setAttribute("aria-label",t("Liên kết chơi","Play link"));
let revision=0,blobUrl=null;
function resetCard() {
  $("download").removeAttribute("href");$("download").setAttribute("aria-disabled","true");$("print").disabled=true;
  $("card").closest("figure").hidden=true;
  $("card").removeAttribute("src");
  if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null;}
}
async function showCard(target,hunt,translation) {
  const run=++revision;
  resetCard();$("status").textContent=t("Đang tạo thẻ mời…","Preparing invitation…");
  const title=$("include-title").checked?hunt.title:"";
  const otherTitle=translation?($("include-title").checked?translation.title:""):null;
  try {
    const blob=await drawInvitation(target,title,en,otherTitle);
    if(run!==revision)return;
    blobUrl=URL.createObjectURL(blob);
    const img=$("card");img.src=blobUrl;
    const names=[...new Set([title,otherTitle].filter(Boolean))];
    img.alt=t("Thẻ mời Atlas by Road có mã QR để mở thử thách ba ảnh.","Atlas by Road invitation with a QR code to play the three-photo hunt.")+
      (translation?t(" Hướng dẫn tiếng Việt và tiếng Anh."," Instructions in Vietnamese and English."):"")+(names.length?" "+names.join(" · "):"");
    await img.decode();
    if(run!==revision)return;
    img.closest("figure").hidden=false;
    $("download").href=blobUrl;$("download").removeAttribute("aria-disabled");$("print").disabled=false;$("status").textContent="";
  } catch {
    if(run!==revision)return;
    resetCard();$("status").textContent=t("Chưa tạo được ảnh QR. Bạn vẫn có thể chép liên kết đầy đủ để mời bạn bè.",
      "Could not create the QR image. You can still send the complete play link.");
  }
}
async function start(){
  try {
    let code=params.get("hunt");
    if(params.has("example")){
      if(params.getAll("example").length!==1||params.get("example")!=="pacific"||params.has("hunt"))throw Error("example");
      const sample=await fetch("data/pacific-hunt.json");
      if(!sample.ok)throw Error("example");
      code=encodeHunt(await sample.json());
    }else if(params.getAll("hunt").length!==1)throw Error("hunt");
    const res=await fetch("data/places.json");
    if(!res.ok)throw Error("catalog");
    const original=decodeHunt(code,await res.json());
    const hunt=huntInLanguage(original,lang),translation=original?.language?huntInLanguage(original,en?"vi":"en"):null;
    if(!hunt)throw Error("hunt");
    const url=huntPlayUrl(code,lang).href;
    $("duo").href=duoUrl({hunt:code},lang,location.href).href;
    $("duo").textContent=t("Hai người chơi trên một máy","Two players on one phone");
    const studio=new URL("hunt-studio.html",location.href);studio.searchParams.set("lang",lang);studio.searchParams.set("hunt",code);
    $("studio").href=studio.href;$("studio").textContent=t("Sửa bản sao trong Studio","Edit a copy in Studio");
    $("play").href=url;$("copy-url").value=url;$("options").hidden=false;
    $("include-title").checked=false;
    if(translation)$("intro").textContent=t("In thẻ hoặc gửi PNG. Trên thẻ có hướng dẫn bằng tiếng Việt và tiếng Anh. Người chơi có thể đổi ngôn ngữ trong cùng lượt.","Print the card or send the PNG. It carries Vietnamese and English instructions. Players can switch languages during the same game.");
    $("include-title").onchange=()=>showCard(url,hunt,translation);
    $("print").onclick=()=>window.print();
    $("copy").onclick=async()=>{
      try{await navigator.clipboard.writeText(url);$("copy-url").hidden=true;$("status").textContent=t("Đã sao chép liên kết chơi.","Play link copied.");}
      catch{const input=$("copy-url");input.hidden=false;input.focus();input.select();$("status").textContent=t("Sao chép liên kết đã chọn.","Copy the selected play link.");}
    };
    await showCard(url,hunt,translation);
  }catch{$("status").textContent=t("Chưa mở được thẻ mời. Hãy tạo thẻ từ phần xem trước bộ ảnh trong Studio.",
    "Could not open this invitation. Open the hunt preview in the studio to make a card.");}
}
start();
