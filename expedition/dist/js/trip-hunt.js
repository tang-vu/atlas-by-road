import {encodeStory,decodeStory,storyFor} from "./itinerary-story.js";

export function huntSeedUrl(stops,title,notes,en,base=location.href) {
  const url=new URL("hunt-studio.html",base);
  url.searchParams.set("fromTrip",stops.join(","));
  const story=encodeStory(storyFor(stops,title,notes));
  if(story)url.searchParams.set("seed",story);
  url.searchParams.set("lang",en?"en":"vi");
  return url;
}

export function readHuntSeed(params,places) {
  if(params.getAll("fromTrip").length!==1 || params.has("hunt") || params.getAll("seed").length>1)throw Error("source");
  const ids=params.get("fromTrip").split(","), catalog=new Set(places.map(p=>p.id));
  if(ids.length>3 || new Set(ids).size!==ids.length || ids.some(id=>!catalog.has(id)))throw Error("places");
  const story=decodeStory(params.get("seed"),ids);
  if(story.title.length>64 || Object.values(story.notes).some(note=>note.length>96))throw Error("text");
  return {identity:"trip/"+ids.join(",")+"/"+encodeStory(story),title:story.title,
    stops:ids.map(id=>({id,clue:story.notes[id] || ""}))};
}

export function pickHuntStops({modal,places,story,en,back}) {
  const t=(vi,english)=>en?english:vi;
  const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  const heading=t("Tạo thử thách từ chuyến đi","Make a hunt from this trip");
  modal('<section class="modal-content hunt-picker" id="hunt-picker"><h2>'+heading+'</h2></section>');
  const root=document.getElementById("hunt-picker"), chosen=new Set(places.length<=3?places.map(p=>p.id):[]);
  const intro=el("p",t("Chọn tối đa ba điểm theo thứ tự trong lịch trình. Bạn có thể thêm ảnh và sửa gợi ý ở bước sau.",
    "Choose up to three stops in itinerary order. You can add photographs and edit clues in the studio."));
  const list=el("ol"), actions=el("div"), selected=el("p");
  list.className="hunt-pick-list";actions.className="plan-actions";selected.setAttribute("role","status");selected.id="hunt-pick-status";
  const entries=[];
  function optional(parent,label,value,limit) {
    const toggle=el("label"), check=el("input"), field=el("label"), input=el("input"), count=el("span");
    check.type="checkbox";toggle.className="hunt-opt";toggle.append(check,el("span",label));
    field.className="hunt-edit-seed";field.hidden=true;
    input.type="text";input.value=value;input.maxLength=limit;input.setAttribute("aria-label",label);
    field.append(input,count);parent.append(toggle,field);
    check.onchange=()=>{field.hidden=!check.checked;sync();if(check.checked)input.focus();};
    input.oninput=sync;
    return {check,input,count,limit,field};
  }
  const titleBox=el("div");
  const title=story.title?optional(titleBox,t("Dùng tên lịch trình làm tên thử thách","Use the itinerary title for the hunt"),story.title,64):null;
  for(const [i,p] of places.entries()) {
    const row=el("li"), toggle=el("label"), check=el("input"), img=el("img"), name=el("strong",p.name), details=el("div");
    check.type="checkbox";check.dataset.huntPlace=p.id;check.checked=chosen.has(p.id);
    img.alt="";img.src="assets/place-cards/"+p.id+".webp";img.loading=i<3?"eager":"lazy";
    toggle.className="hunt-pick-place";toggle.append(check,img,name);
    const note=story.notes?.[p.id]?optional(details,t("Dùng ghi chú làm gợi ý","Use the stop note as a clue"),story.notes[p.id],96):null;
    row.append(toggle,details);list.append(row);entries.push({id:p.id,check,note,details});
    check.onchange=()=>{if(check.checked)chosen.add(p.id);else chosen.delete(p.id);sync();};
  }
  const cancel=el("button",t("Về lịch trình","Back to itinerary"));
  cancel.type="button";cancel.className="outline";cancel.onclick=back;
  const next=el("a",t("Mở bộ ảnh trong Studio","Open in the hunt studio"));
  next.id="hunt-pick-next";next.className="primary";
  actions.append(next,cancel);root.append(intro,list,titleBox,selected,actions);
  function sync() {
    let valid=chosen.size>0 && chosen.size<=3;
    function copyText(field,enabled) {
      if(!field || !enabled || !field.check.checked)return "";
      const len=field.input.value.trim().length, bad=len>field.limit || !len;
      field.count.textContent=len+"/"+field.limit;
      field.input.setAttribute("aria-invalid",String(bad));
      if(bad)valid=false;
      return field.input.value.trim();
    }
    const name=copyText(title,true),notes={},ids=[];
    for(const entry of entries) {
      const pick=chosen.has(entry.id);
      entry.check.disabled=!pick && chosen.size>=3;entry.details.hidden=!pick;
      const clue=copyText(entry.note,pick);
      if(pick)ids.push(entry.id);if(clue)notes[entry.id]=clue;
    }
    selected.textContent=t("Đã chọn "+ids.length+"/3 ảnh.",ids.length+" of 3 photos selected.")+
      (ids.length && !valid?t(" Hãy chỉnh phần văn bản đã chọn theo giới hạn hiển thị."," Edit the selected text to fit the displayed limits."):"");
    next.setAttribute("aria-disabled",String(!valid));
    if(valid)next.href=huntSeedUrl(ids,name,notes,en).href;else next.removeAttribute("href");
  }
  sync();
}
