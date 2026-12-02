import { reconstruct, checkHistoricBlock, Inconclusive } from "../assets/verify-course.mjs";
import { receiptUrl } from "./course-receipt-link.js";
import { courseSource } from "./tapeout.js";

const $ = id => document.getElementById(id);
const labels = {
  title:["Kiểm chứng hành trình","Verify a daily course"],
  intro:["Xem cách mạch FabX chọn ba địa danh trong ngày. Mở biên nhận để tính lại lộ trình trên máy, rồi đối chiếu với đúng khối đã ghi trên X Layer.",
    "See how the FabX circuit picked the day’s three destinations. Replay a course receipt on this device, then check it against its recorded X Layer block."],
  open:["Mở tệp biên nhận","Open receipt file"], example:["Thử với ngày 02/12/2026","Try the 2 December 2026 example"],
  share:["Sao chép liên kết biên nhận","Copy receipt link"], json:["Tải biên nhận JSON","Download receipt JSON"],
  blockTitle:["Đối chiếu khối X Layer","Check the X Layer block"], block:["Khối được ghi","Recorded block"], hash:["Hash của khối","Block hash"],
  processor:["Bộ xử lý FabX","FabX processor"], cli:["Tải công cụ kiểm chứng cho Node.js","Download standalone Node.js verifier"],
  waiting:["Đang đọc biên nhận…","Reading receipt…"], invalid:["Biên nhận không khớp với hành trình FabX v1.","This receipt does not match a FabX v1 daily course."],
  unsupported:["Chưa thể kiểm tra phiên bản này trong trình duyệt.","This browser or receipt version does not support this check."],
  badfile:["Hãy chọn tệp biên nhận JSON của hành trình ngày, tối đa 64 KiB.","Choose a daily-course JSON receipt up to 64 KiB."],
  missing:["Chưa tải được biên nhận mẫu. Bạn có thể mở tệp đã tải về.","The example could not be loaded. You can open a downloaded receipt."],
  local:["Ba điểm dừng khớp trên thiết bị","All three stops match on this device"],
  localDetail:["Trình duyệt đã tính lại đầu vào từ ngày UTC, chạy 140 cổng NAND và đối chiếu dữ liệu gọi mạch, kết quả cùng thứ tự địa danh. Ghim và điểm số của người chơi được tính riêng.",
    "This device reconstructed the inputs from the UTC date, replayed 140 NAND gates and checked the calldata, outputs and ordered stops. Player pins and scores are calculated separately."],
  play:["Chơi thử thách của ngày này","Play this day’s challenge"],
  live:["Nguồn ghi trong biên nhận: lần đọc trực tiếp trên X Layer.","The receipt records a live X Layer read."],
  snapshot:["Nguồn ghi trong biên nhận: bản mạch FabX đã lưu. Khối bên dưới là nơi chụp bản mạch.","The receipt records a replay of the captured FabX circuit. The block below anchors that capture."],
  check:["Kiểm tra đúng khối này","Check this exact block"], retry:["Đối chiếu lại khối này","Check this block again"],
  checking:["Đang đọc X Layer…","Reading X Layer…"],
  idle:["Đã tính lại trên máy. Có thể đối chiếu lịch sử qua hai RPC công khai.","Local replay complete. Two public RPCs can check the historical state."],
  matched:["Đã đối chiếu khối lịch sử, đăng ký bộ xử lý, cấu trúc mạch và cả ba kết quả.","Historical block, processor registration, circuit netlist and all three outputs matched."],
  anchored:["Đã đối chiếu khối gốc của bản mạch và ba kết quả. Biên nhận này được tạo ở chế độ phát lại.","Historical capture and all three outputs matched. The original receipt was produced in replay mode."],
  unavailable:["Chưa xác nhận được khối lịch sử qua RPC. Kết quả tính lại trên máy vẫn xem được.","The RPCs could not confirm this historical block. The local replay is still available."],
  disagreement:["Các RPC trả về bằng chứng khác nhau. Chưa thể kết luận về khối này.","The RPCs returned conflicting evidence. The historical check is inconclusive."],
  mismatch:["Dữ liệu khối hoặc hợp đồng mà RPC trả về khác với biên nhận.","The responding RPC returned block or contract data that differs from the receipt."],
  rpcMatch:["Khớp tại khối đã ghi","Matched at recorded block"], rpcMismatch:["Dữ liệu khác biên nhận","Evidence differs"], rpcOff:["Không đọc được khối này","Historical read unavailable"],
  copied:["Đã sao chép liên kết đến đúng biên nhận này.","Link to this exact receipt copied."],
  manual:["Chọn và sao chép liên kết bên dưới.","Select and copy the link below."],
};
const params = new URLSearchParams(location.search);
let en = params.get("lang") === "en";
const t = key => labels[key][en ? 1 : 0];
let request = 0, controller, data, rounds, evidence, busy = false;
let sourceStatus = "", failure = null, shareStatus = "";
let names = new Map(), englishNames = {};
const sizeLimit = 65536;

function stopCard(id,i) {
  const li = document.createElement("li"), img = document.createElement("img"), info = document.createElement("div");
  img.src = "assets/place-cards/"+id+".webp"; img.alt = "";
  const place = (en && englishNames[id]) || names.get(id);
  const name = document.createElement("strong"), country = document.createElement("span"), code = document.createElement("code");
  name.textContent = place?.name || id; country.textContent = place?.country || ""; country.className = "country";
  code.textContent = rounds[i].input+" → "+rounds[i].output;
  info.className = "stop-data"; info.append(name,country,code); li.append(img,info);
  const round = rounds[i], details = document.createElement("details"), summary = document.createElement("summary");
  summary.textContent = en ? "Why stop "+(round.index+1)+" of "+round.candidates.length+"?" :
    "Vì sao chọn điểm "+(round.index+1)+"/"+round.candidates.length+"?";
  const reason = document.createElement("p");
  reason.textContent = en ? "Adder output "+round.sum+" ÷ "+round.candidates.length+" leaves a remainder of "+round.index+
    ". Count from zero in the sorted list of places on continents still available." :
    "Mạch trả về "+round.sum+". Chia cho "+round.candidates.length+" còn dư "+round.index+
    ". Đếm từ số 0 trong danh sách mã địa danh đã sắp xếp của các châu lục chưa đi qua.";
  const candidates = document.createElement("ol"); candidates.start = 0;
  for (const placeId of round.candidates) {
    const candidate = document.createElement("li");
    candidate.textContent = placeId;
    if (placeId === id) { candidate.className = "picked"; const mark = document.createElement("strong"); mark.textContent = en?" · Selected":" · Được chọn"; candidate.append(mark); }
    candidates.append(candidate);
  }
  details.append(summary,reason,candidates); li.append(details);
  return li;
}
let lastCards;
function paintCards() {
  if (!data) return;
  if (lastCards?.data===data && lastCards.en===en && lastCards.names===names && lastCards.englishNames===englishNames) return;
  const list=$("stops"), previous=lastCards?.data===data ? [...list.querySelectorAll("details")] : [];
  const focused=previous.findIndex(item=>item.contains(document.activeElement));
  const cards=data.stops.map(stopCard);
  for (const [i,card] of cards.entries()) card.querySelector("details").open=!!previous[i]?.open;
  list.replaceChildren(...cards);
  if (focused>=0) cards[focused].querySelector("summary").focus({preventScroll:true});
  lastCards={data,en,names,englishNames};
}
function paint() {
  document.documentElement.lang = en ? "en" : "vi";
  document.title = t("title")+" · Atlas by Road";
  for (const el of document.querySelectorAll("[data-label]")) el.textContent = t(el.dataset.label);
  const language = $("switch-language"), other = new URL(location.href);
  other.searchParams.set("lang",en?"vi":"en");
  language.href = other.href; language.textContent = en?"Tiếng Việt":"English"; language.lang = language.hreflang = en?"vi":"en";
  $("home").href = en?"./?lang=en":"./";
  $("source-status").textContent = sourceStatus ? t(sourceStatus) : "";
  $("source-status").dataset.error = String(!!sourceStatus && sourceStatus!=="waiting");
  if (failure && sourceStatus==="invalid") {
    const reasons={fields:"Cấu trúc tệp hoặc dữ liệu mạch không hợp lệ.",date:"Ngày UTC không hợp lệ.",
      network:"Thông tin mạng, bộ xử lý hoặc nguồn đọc khác với cấu hình FabX.",block:"Thông tin khối hoặc bản mạch gốc không khớp.",
      round:"Đầu vào, đầu ra hoặc dữ liệu gọi mạch khác ở lượt "+failure.round+".",stop:"Địa danh khác ở lượt "+failure.round+".",
      summary:"Bản tổng hợp đầu vào và kết quả khác với dữ liệu từng lượt.",key:"Mã biên nhận khác với lộ trình tính lại."};
    $("source-status").append(" "+(en ? failure.message : reasons[failure.code] ?? reasons.fields));
  }
  $("course").hidden = !data;
  if (!data) return;
  const proof = data.proof;
  $("draw-title").textContent = t("local"); $("draw-check").textContent = t("localDetail");
  $("draw-source").textContent = data.date+" UTC · FabX #24";
  paintCards();
  $("original-mode").textContent = t(proof.mode);
  $("block-number").textContent = Intl.NumberFormat(en?"en":"vi").format(proof.block);
  $("block-number").href = proof.blockUrl; $("block-hash").textContent = proof.blockHash;
  $("processor").href = proof.explorerUrl; $("processor").textContent = proof.processor;
  $("factory").href = new URL(proof.factory,proof.explorerUrl).href; $("factory").textContent = proof.factory;
  const play = new URL("challenge.html", location.href);
  play.searchParams.set("date", data.date);
  play.searchParams.set("lang", en ? "en" : "vi");
  play.searchParams.set("draw", courseSource(proof));
  $("play-course").textContent = t("play"); $("play-course").href = play.href;
  $("download").href = "data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(data,null,2));
  $("download").download = "atlas-tour-"+data.date+".json";
  $("share-url").setAttribute("aria-label",t("share"));
  $("share-status").textContent = shareStatus ? t(shareStatus) : "";
  $("check-block").disabled = busy;
  $("check-block").textContent = t(busy?"checking":evidence?"retry":"check");
  const result = $("chain-result"), state = evidence?.status ?? "idle";
  result.dataset.state = state;
  result.textContent = t(busy?"checking":state==="matched" && proof.mode==="snapshot"?"anchored":state);
  $("providers").replaceChildren(...(evidence?.providers ?? []).map(row=>{
    const li = document.createElement("li");
    li.textContent = row.host+" · "+t(row.status==="matched"?"rpcMatch":row.status==="mismatch"?"rpcMismatch":"rpcOff");
    if (row.message) li.append(" · "+(en ? row.message : row.code==="chain-hash" ?
      "Hash của khối chính thức khác với biên nhận." : "Kết quả đọc hợp đồng tại khối này khác với giá trị dự kiến."));
    return li;
  }));
}
async function checkBlock() {
  if (!data || busy) return;
  const run = request;
  busy = true; evidence = null; paint();
  try {
    const checked = await checkHistoricBlock(data.proof,rounds,controller.signal);
    if (run === request) evidence = checked;
  } catch { if (run === request) evidence = {status:"unavailable",providers:[]}; }
  finally { if (run === request) { busy = false; paint(); } }
}
async function read(kind, input, verify = false, focusResult = false) {
  const run = ++request;
  controller?.abort(); controller = new AbortController();
  data = null; rounds = null; evidence = null; busy = false; shareStatus = ""; failure = null;
  sourceStatus = "waiting"; $("share-url").hidden = true; paint();
  let phase = kind === "sample" ? "missing" : "badfile";
  try {
    let text;
    if (kind === "sample") {
      const res = await fetch("assets/daily-course-2026-12-02.json",{signal:controller.signal});
      if (!res.ok) throw Error();
      text = await res.text();
    } else if (kind === "file") {
      if (!input.size || input.size > sizeLimit) throw Error();
      text = new TextDecoder("utf-8",{fatal:true}).decode(await input.arrayBuffer());
    } else {
      if (!input.startsWith("#receipt=") || input.length > sizeLimit*3+9) throw Error();
      text = decodeURIComponent(input.slice(9));
    }
    if (run !== request) return;
    phase = "badfile";
    if (new TextEncoder().encode(text).length > sizeLimit) throw Error();
    const receipt = JSON.parse(text);
    phase = "invalid";
    const replay = await reconstruct(receipt);
    if (run !== request) return;
    data = receipt; rounds = replay; sourceStatus = ""; paint();
    if (focusResult) $("draw-title").focus();
    if (verify) await checkBlock();
  } catch (error) {
    if (run !== request) return;
    sourceStatus = error instanceof Inconclusive ? "unsupported" : phase;
    if (phase === "invalid") failure = error;
    paint();
  }
}
$("switch-language").onclick = event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault(); history.replaceState(null,"",$("switch-language").href); en = !en; paint();
};
$("open-file").onclick = () => $("file").click();
$("file").onchange = () => {
  const file = $("file").files[0]; $("file").value = "";
  if (file) { history.replaceState(null,"",receiptUrl(null,en)); read("file",file,false,true); }
};
$("open-example").onclick = () => {
  const url = receiptUrl(null,en); url.searchParams.set("sample","1"); history.replaceState(null,"",url); read("sample",null,true,true);
};
$("check-block").onclick = checkBlock;
$("share").onclick = async () => {
  const run=request, url=receiptUrl(data,en).href;
  try { await navigator.clipboard.writeText(url); if (run===request) shareStatus = "copied"; }
  catch { if (run===request) { shareStatus="manual"; const box=$("share-url"); box.hidden=false; box.value=url; box.focus(); box.select(); } }
  if (run===request) paint();
};
function route() {
  if (location.hash) read("link",location.hash);
  else if (new URLSearchParams(location.search).get("sample")==="1") read("sample",null,true);
  else { ++request; controller?.abort(); data=null; sourceStatus=""; failure=null; paint(); }
}
window.addEventListener("hashchange",route);
route();
for (const [index,path] of ["data/places.json","data/challenge-en.json"].entries()) {
  fetch(path).then(r=>r.ok?r.json():null).then(catalog=>{
    if (!catalog) return;
    if (index) englishNames=catalog; else names=new Map(catalog.map(place=>[place.id,place]));
    paintCards();
  }).catch(()=>{});
}
