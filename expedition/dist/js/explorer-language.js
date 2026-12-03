import { displayLanguage } from "./display-language.js";

export const en = displayLanguage() === "en";
export const tr = (vi, english) => en ? english : vi;
const continents = {"Tất cả":"All","Châu Á":"Asia","Châu Âu":"Europe","Châu Phi":"Africa","Bắc Mỹ":"North America",
  "Nam Mỹ":"South America","Châu Đại Dương":"Oceania","Nam Cực":"Antarctica"};
export const continentName = c => en ? continents[c] || c : c;
const labels = {
  "Atlas by Road, về trang khởi hành": "Atlas by Road, return to departures",
  "Điều hướng chính": "Main navigation",
  "Vịnh Hạ Long nhìn từ đảo Ti Tốp": "Hạ Long Bay seen from Ti Tốp Island",
  "VIỆT NAM": "VIETNAM",
  "Vịnh Hạ Long": "Hạ Long Bay",
  "Lướt giữa những đảo đá vôi trên làn nước xanh của vịnh Bắc Bộ.": "Take a boat between limestone towers in the Gulf of Tonkin.",
  "Khám phá bản đồ": "Explore the atlas",
  "Bỏ điểm xuất phát": "Clear starting point",
  "Bản đồ chọn điểm đến": "Destination map",
  "Xem toàn thế giới": "Show the whole world",
  "Các điểm gần nhất": "Nearest destinations",
  "Chép liên kết kết quả": "Copy results link",
  "Xóa bộ lọc": "Clear filters",
  "Liên kết kết quả tìm kiếm": "Search results link",
  "Hộ chiếu bảy châu lục": "Seven-continent passport",
  "Xóa phần tải dở": "Discard partial download",
  "Đang tải gói ngoại tuyến": "Downloading offline atlas",
  "Chi tiết hành trình": "Journey details",
  "Buồng lái": "Cockpit",
  "Đổi góc nhìn (C)": "Change view (C)",
  "Đổi góc nhìn": "Change view",
  "Âm thanh": "Sound",
  "Tìm địa danh": "Locate landmark",
  "Tải lại ảnh": "Reload image",
  "Tiến độ tuyến": "Route progress",
  "Sẵn sàng": "Ready",
  "Chặng 1": "Leg 1",
  "Khám phá từ đây": "Explore from here",
  "Về vị trí chụp": "Return to photo location",
  "Đang mở buồng lái…": "Opening the cockpit…",
  "Tải lại": "Reload",
  "Ngày hành trình chưa hợp lệ": "Invalid tour date",
  "Liên kết kiểm chứng cần một ngày UTC theo dạng YYYY-MM-DD.": "Use a UTC date in YYYY-MM-DD format in the verification link.",
  "Mở chuyến hôm nay": "Open today’s tour",
  "Chưa dựng được hành trình": "Could not load the tour",
  "Hãy mở lại atlas để tải đủ danh mục điểm đến.": "Reopen the atlas to load the destination catalog.",
  "Album máy ảnh":"Camera album",
  "Bộ sưu tập lịch trình":"My saved trips",
  "Khởi hành":"Departures","Bản đồ":"Atlas","Hộ chiếu":"Passport","Nhà lữ hành":"Explorer",
  "46 ĐỊA DANH · 7 CHÂU LỤC":"46 PLACES · 7 CONTINENTS","Bắt đầu hành trình":"Take the controls",
  "Thử thách bản đồ":"Daily map challenge","LỘ TRÌNH":"ROUTE","Xem tuyến trên bản đồ":"See the route",
  "Chọn một chuyến thám hiểm":"Choose an expedition","Qua ba điểm dừng, mang về ba câu chuyện và một bưu thiếp của riêng bạn.":"Three stops, three discoveries and a postcard to keep.",
  "Xem 46 địa danh":"Browse all 46 places","Ba nơi bí ẩn hôm nay":"Today’s three mystery places",
  "Chơi chuyến khám phá một phút":"Play a one-minute mystery voyage",
  "Nhìn phong cảnh, ghim vị trí bạn đoán lên bản đồ rồi rủ bạn bè chơi cùng bộ ba do FabX chọn.":"Study a landscape, drop a pin and invite a friend to play the same three places picked by FabX.",
  "Chơi thử thách ngày":"Play today’s challenge","Xem cách chọn tuyến":"See how the route is picked","Tạo thử thách riêng":"Make a mystery hunt","Đấu thử với Atlas":"Race the Atlas pins",
  "Lịch thử thách ngày":"Daily challenge calendar",
  "Lịch trình của tôi":"My itinerary","Atlas ngoại tuyến":"Offline atlas","Chế độ hành trình":"Travel mode",
  "Buồng lái 3D":"3D cockpit","Bản đồ vệ tinh 2D":"2D satellite map","Ánh sáng khi khởi hành":"Departure light",
  "Ánh sáng khởi hành":"Lighting at departure","Ban ngày":"Daylight","Hoàng hôn":"Golden hour","NHÀ XE":"GARAGE",
  "Chọn phương tiện":"Choose a vehicle","Tất cả điểm đến":"All destinations",
  "Góc giáo viên":"Teacher resources (Vietnamese)","Bản đồ thế giới":"World atlas",
  "Phương tiện":"Vehicle","Tất cả":"All","Ô tô":"Car","Tàu thủy":"Boat","Máy bay":"Plane","Hộ chiếu của bạn":"Your passport",
  "Tìm địa danh, quốc gia":"Find a place or country","Cách chơi":"How to play","Nguồn ảnh & địa danh":"Photography and places",
  "Dữ liệu 3D":"Terrain and models","Đóng":"Close","Xem":"View","Cầm lái":"Take control","Rời buồng lái":"Leave cockpit",
  "Chụp bưu thiếp":"Take a postcard","Dừng":"Stop","Trợ lái":"Cruise","Ngắm cảnh":"Look around","Cách điều khiển":"Controls",
  "Ga":"Go","Phanh":"Brake","Lái trái":"Steer left","Lái phải":"Steer right","Lên cao":"Climb","Hạ thấp":"Descend",
  "Tạm dừng":"Pause","Tạm dừng (Esc)":"Pause (Esc)","Chụp bưu thiếp (P)":"Take a postcard (P)","Xem ảnh chụp thực địa":"View lookout photos",
  "Tạm dừng hành trình":"Journey paused","Tiếp tục cầm lái":"Resume","Trở lại lộ trình":"Return to route",
  "Điểm khởi hành trước":"Previous departure","Điểm khởi hành kế tiếp":"Next departure","Bật âm thanh":"Enable sound",
  "Tìm hiểu thêm":"Learn more","Ảnh và nguồn địa danh":"Photography and sources","Dữ liệu địa hình":"Terrain data",
  "Chiều dài lộ trình":"Route length","Chưa có dấu hành trình":"No stamps yet","Dấu đầu tiên của bạn":"Your first passport stamp",
  "Lái đến cuối một tuyến để đóng dấu địa danh vào hộ chiếu trên thiết bị này.":"Reach the end of a full route to collect its stamp on this device.",
  "Chọn hành trình":"Choose a journey","Điểm đã đến":"Places visited","Dấu hành trình":"Passport stamps",
  "Bưu thiếp đã chụp":"Your postcards","Tải bản đồ ngoại tuyến":"Download offline atlas","Hủy tải":"Cancel download","Gỡ gói đã tải":"Remove download",
  "Khám phá 46 điểm đến trên bản đồ vệ tinh, xem ảnh và chơi thử thách hằng ngày khi mất mạng. Gói tải khoảng 30 MB.":"Explore 46 destinations on the satellite map, view photos and play the daily challenge offline. About 30 MB.",
  "Đang đọc mạch FabX số 24…":"Reading FabX circuit 24…","Hành trình hôm nay":"Today’s itinerary",
  "Đã đọc trực tiếp trên X Layer":"Read live on X Layer","Đang dùng bản lưu mạch đã xác minh":"Replayed the saved circuit",
  "Cầm lái chặng đầu":"Drive the first leg","Tải ảnh":"Download image","BƯU THIẾP":"POSTCARD",
  "ẢNH ĐƯỜNG PHỐ":"STREET PHOTOGRAPHY","Lái qua ảnh thực địa":"Drive through street photos",
  "Liên kết có ngày và kết quả để đối chiếu":"Dated link and course receipt","Sao chép":"Copy",
  "Mở lại để kiểm chứng":"Open the reproducible course","Tải dữ liệu kiểm chứng (.json)":"Download course receipt (.json)",
  "Kiểm chứng hành trình · Verify itinerary":"Verify the itinerary",
  "HOÀN THÀNH LỊCH TRÌNH":"ITINERARY COMPLETE","HOÀN THÀNH HÀNH TRÌNH NGÀY":"DAILY ROUTE COMPLETE",
  "ĐÃ NHẬN DẤU HỘ CHIẾU":"PASSPORT STAMP COLLECTED","Quãng đường đã lái":"Distance travelled","Thời gian cầm lái":"Driving time",
  "Tải biên nhận JSON":"Download JSON receipt","Hủy khởi hành":"Cancel departure","Thử lại":"Try again",
  "Đi bằng bản đồ vệ tinh 2D":"Use the 2D satellite map","Rời hành trình":"Leave journey",
  "Địa hình tại vị trí chụp đã thay đổi. Hãy xem đoạn tuyến trên bản đồ vệ tinh.":"The terrain at this viewpoint has changed. You can explore the corresponding route segment on the satellite map.",
  "Theo phương tiện":"Chase view","Toàn tuyến":"Route overview","Góc nhìn buồng lái":"Cockpit view","Góc nhìn phía sau":"Rear view",
  "Camera trên nắp ca-pô":"Bonnet camera","Camera ở mũi ca nô":"Bow camera","Camera trên cánh phải":"Right wing camera",
  "Trợ lái đang theo tuyến vệ tinh.":"Cruise is following the satellite route.","Trợ lái đang theo tuyến. Kéo màn hình để ngắm cảnh.":"Cruise is following the route. Drag to look around.",
  "Bạn đã tiếp quản tay lái.":"You have the controls.","Chưa tải được mô hình phương tiện.":"The vehicle model could not load.",
  "Buồng lái cần WebGL 2. Hãy bật tăng tốc đồ họa trong trình duyệt và thử lại.":"The cockpit requires WebGL 2. Enable graphics acceleration in your browser and try again.",
};
export function localize(root, dictionary = en ? labels : null) {
  if (!dictionary || !root) return;
  const translated = value => dictionary[value.trim().replace(/\s+/g, " ")];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement?.closest("script,style")) continue;
    const next = translated(node.textContent);
    if (next) node.textContent = node.textContent.replace(node.textContent.trim(), next);
  }
  for (const el of root.querySelectorAll("[aria-label],[title],[placeholder],[alt]")) {
    for (const attr of ["aria-label","title","placeholder","alt"]) {
      const current = el.getAttribute(attr);
      const next = current && translated(current);
      if (next) el.setAttribute(attr, next);
    }
  }
}
// The initial HTML is English. Dynamic dialogs still use Vietnamese source strings.
export function localizeDeparture() {
  if (en) return;
  const vietnamese = Object.fromEntries(Object.entries(labels).map(([vi, english]) => [english, vi]));
  localize(document.body, vietnamese);
  document.title = "Atlas by Road · Khởi hành";
  document.querySelector('meta[name="description"]').content = "Khám phá 46 địa danh qua những chuyến lái xe, đi thuyền và bay. Ghim vị trí trong thử thách hằng ngày, viết hành trình và gửi lời mời cho bạn bè.";
}

export function syncLanguageLink() {
  const url=new URL(location.href);
  url.searchParams.set("lang",en?"vi":"en");
  document.querySelector("#language-link").href=url.href;
}
export function languageLink() {
  document.documentElement.lang = en ? "en" : "vi";
  const link = document.querySelector("#language-link");
  const other = en ? "vi" : "en";
  link.textContent = other.toUpperCase();
  link.lang = link.hreflang = other;
  link.setAttribute("aria-label", en ? "Chơi bằng tiếng Việt" : "Play in English");
  syncLanguageLink();
  const entryLink=document.querySelector('#entry-link');
  if(entryLink)entryLink.href=en?'entry.html':'entry-vi.html';
  link.addEventListener("click", () => {
    syncLanguageLink();
    try { localStorage.setItem("atlas-display-language-v1",other); } catch { /* The URL keeps the choice. */ }
  });
  for (const a of document.querySelectorAll(".challenge-link,.studio-link,.waterlines-link,.archive-link,.mystery-link")) {
    const target = new URL(a.href);
    target.searchParams.set("lang", en ? "en" : "vi");
    a.href = target.href;
  }
}
