import { endpointsTitle } from "./itinerary-overview.js";
import { maxTripFileBytes, readTripFile, restoreTrips, reviewTrips, tripFile } from "./itinerary-transfer.js";

export function showTripTransfer({modal, library, catalog, normalize, en, onBack, onChange}) {
  const t = (vi, english) => en ? english : vi;
  const heading = t("Chuyển lịch trình sang thiết bị khác","Move itineraries between devices");
  const node = (tag, text) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const control = (text, id, action) => {
    const button = node("button",text);
    button.type = "button"; button.className = "outline"; button.id = id; button.onclick = action;
    return button;
  };
  modal('<section class="modal-content trip-transfer" id="trip-transfer"><h2>'+heading+'</h2></section>');
  const root = document.getElementById("trip-transfer");
  const live = () => root.isConnected && !!root.closest("dialog")?.open;
  const back = control(t("Về bộ sưu tập","Back to my itineraries"),"transfer-back",onBack);
  root.prepend(back);
  const main = node("div"), notice = node("p");
  notice.setAttribute("role","status");
  const actions = node("div");
  actions.className = "transfer-actions";
  const saveFile = control(t("Tải tệp lịch trình","Download itinerary file"),"transfer-download",() => {
    const file = tripFile(library);
    if (!file.trips.length) { notice.textContent = t("Bộ sưu tập đang trống.","Your library is empty."); return; }
    const blob = new Blob([JSON.stringify(file)],{type:"application/json"});
    if (blob.size > maxTripFileBytes) { notice.textContent = t("Bộ sưu tập vượt giới hạn tệp 16 MiB.","This collection exceeds the 16 MiB file limit."); return; }
    const link = node("a"), url = URL.createObjectURL(blob);
    link.download = "atlas-itineraries.json"; link.href = url;
    root.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url),30000);
    notice.textContent = t("Đã tạo tệp cho "+file.trips.length+" lịch trình.","Itinerary file prepared ("+file.trips.length+").");
  });
  const chooser = node("input");
  chooser.type = "file"; chooser.id = "transfer-file"; chooser.accept = ".json,application/json"; chooser.hidden = true;
  const openFile = control(t("Mở tệp để xem trước","Open file to preview"),"transfer-choose",() => chooser.click());
  actions.append(saveFile,openFile,chooser);
  const subtitle = node("p",t("Tải bộ sưu tập trên thiết bị này, rồi mở tệp trên thiết bị kia. Tệp chứa cả ghi chú cá nhân và các điểm dừng đã hoàn thành.",
    "Download your collection here, then open the file on your other device. It includes personal notes and completed stops."));
  root.append(subtitle,actions,notice,main);
  let readNumber = 0;
  const label = id => catalog.get(id).name;
  const reviewKey = item => JSON.stringify([item.target,item.kind,item.added,item.leg,item.plan]);
  const pageSize = 10;
  function preview(incoming, review, selected, page = 0) {
    main.replaceChildren();
    const title = node("h3",t("Chọn lịch trình để khôi phục","Choose itineraries to restore"));
    title.tabIndex = -1;
    const list = node("ul");
    list.className = "transfer-list";
    const apply = control(t("Khôi phục đã chọn","Restore selected"),"transfer-apply",async () => {
      apply.disabled = true;
      const commit = () => {
        if (!live() || !apply.isConnected) return;
        const fresh = reviewTrips(library,incoming);
        if (fresh.some((item,i) => selected.has(item.row.id) && reviewKey(item) !== reviewKey(review[i]))) {
          notice.textContent = t("Bộ sưu tập vừa thay đổi. Hãy xem lại trước khi khôi phục.","Your library changed. Review the updated list before restoring.");
          preview(incoming,fresh,selected,page);
          return;
        }
        const {saved,temporary} = restoreTrips(library,fresh,selected);
        onChange();
        main.replaceChildren();
        notice.textContent = t("Đã lưu "+saved+" lịch trình trên thiết bị này.","Itineraries saved on this device: "+saved+".") +
          (temporary ? t(" Có "+temporary+" lịch trình chỉ còn trong thẻ này. Hãy giữ tệp và thử lại khi còn dung lượng.",
            " "+temporary+" are held in this tab only. Keep the file and retry when storage is available.") : "");
        if (temporary) preview(incoming,reviewTrips(library,incoming),selected,page);
        else back.focus();
      };
      try {
        if (navigator.locks) await navigator.locks.request("atlas-itinerary-adoption",commit);
        else commit();
      } catch {
        if (live()) {
          notice.textContent = t("Chưa thể hoàn tất. Hãy mở lại tệp để kiểm tra những chuyến đã lưu.","Could not finish. Reopen the file to review what was saved.");
          apply.disabled = false;
        }
      }
    });
    const selection = node("p");
    selection.setAttribute("aria-live","polite");
    const sync = () => {
      const count = review.filter(item => item.kind !== "same" && selected.has(item.row.id)).length;
      apply.disabled = !count;
      selection.textContent = t("Đã chọn "+count+"/"+review.length+" lịch trình.",count+" of "+review.length+" itineraries selected.");
    };
    for (const item of review.slice(page*pageSize,(page+1)*pageSize)) {
      const {plan,leg} = item.row;
      const name = plan.title || endpointsTitle(plan.stops.map(id => catalog.get(id))) || t("Lịch trình chưa đặt tên","Untitled itinerary");
      const row = node("li"), choice = node("label"), check = node("input");
      check.type = "checkbox"; check.checked = item.kind !== "same" && selected.has(item.row.id);
      check.disabled = item.kind === "same";
      check.onchange = () => { if (check.checked) selected.add(item.row.id); else selected.delete(item.row.id); sync(); };
      choice.append(check,node("strong",name));
      const action = {new:t("Thêm lịch trình","Add itinerary"),copy:t("Giữ cả hai phiên bản","Keep both versions"),
        merge:t("Cập nhật bản đã lưu","Update saved itinerary"),same:t("Đã có trên thiết bị","Already on this device")}[item.kind];
      const summary = node("p",action+(item.added.length ? t(" · Khôi phục "+item.added.length+" điểm đã hoàn thành",
        " · Restore "+item.added.length+" completed "+(item.added.length===1?"stop":"stops")) : ""));
      const details = node("details"), detailsLink = node("summary",t("Xem điểm dừng và ghi chú","View stops and notes"));
      details.append(detailsLink);
      const stops = node("ol");
      for (const id of plan.stops) {
        const place = node("li",label(id)+(plan.done.includes(id)?t(" · Đã hoàn thành"," · Complete"):""));
        if (plan.notes[id]) place.append(node("p",plan.notes[id]));
        stops.append(place);
      }
      details.append(stops);
      if (!plan.stops.length) details.append(node("p",t("Chưa có điểm dừng.","No stops yet.")));
      if (leg.length) details.append(node("p",t("Chặng trong tệp · ","Map leg in file · ")+leg.map(label).join(" – ")));
      row.append(choice,summary,details); list.append(row);
    }
    const cancel = control(t("Hủy xem trước","Cancel preview"),"transfer-cancel",() => {
      main.replaceChildren(); notice.textContent = ""; openFile.focus();
    });
    const buttons = node("div"); buttons.className = "transfer-actions"; buttons.append(apply,cancel);
    main.append(title,selection,list);
    if (review.length > pageSize) {
      const pages = Math.ceil(review.length/pageSize), nav = node("div");
      nav.className = "transfer-actions transfer-pages";
      const prev = control(t("Trang trước","Previous page"),"transfer-prev",() => preview(incoming,review,selected,page-1));
      const next = control(t("Trang sau","Next page"),"transfer-next",() => preview(incoming,review,selected,page+1));
      prev.disabled = page===0; next.disabled = page===pages-1;
      nav.append(prev,node("span",t("Trang ","Page ")+(page+1)+"/"+pages),next);
      main.append(nav);
    }
    main.append(buttons); sync(); title.focus();
  }
  chooser.onchange = async () => {
    const file = chooser.files[0], current = ++readNumber;
    chooser.value = "";
    if (!file) return;
    main.replaceChildren(); notice.textContent = "";
    try {
      if (file.size > maxTripFileBytes) throw Error("size");
      const contents = await file.text();
      if (!live() || current !== readNumber) return;
      const incoming = readTripFile(JSON.parse(contents),catalog,normalize);
      const review = reviewTrips(library,incoming);
      preview(incoming,review,new Set(review.filter(item => item.kind !== "same").map(item => item.row.id)));
    } catch (error) {
      if (!live() || current !== readNumber) return;
      notice.textContent = error.message === "size" ? t("Tệp vượt quá 16 MiB.","This file exceeds 16 MiB.") :
        t("Không đọc được tệp lịch trình Atlas. Hãy kiểm tra tệp và các địa danh trong đó.",
          "Could not read this Atlas itinerary file. Check the file and its destinations.");
    }
  };
}
