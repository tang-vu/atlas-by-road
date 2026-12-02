const fold = value => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  .replaceAll('đ','d').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

function names(values) {
  return [...new Set(values.filter(Boolean).map(fold).filter(Boolean))];
}

export function indexPlaces(data, en) {
  const local = row => en ? row.en : row.vi || row.en;
  function entry(row, kind, parent, aliases) {
    const titles = names([row.en,row.vi]);
    const terms = [...new Set([...titles,...names(aliases)])];
    return {name:local(row), kind, parent, area:row.area, pin:[row.lat,row.lon], zoom:row.zoom ?? 16,
      rank:row.rank ?? -1, titles, terms,
      spellings:new Set([row.en,row.vi,...aliases].filter(Boolean).map(s=>s.toLowerCase().normalize('NFC'))),
      compact:terms.map(term=>term.replaceAll(' ','')),
      words:[...new Set(terms.flatMap(term=>term.split(' ')))]};
  }
  const regions = Object.entries(data.regions).map(([code,row]) =>
    entry(row,'region','',[code,...row.aliases]));
  const places = data.places.map(row=>{
    const region = data.regions[row.region];
    const item = entry(row,row.kind || 'place',region ? local(region) : row.parent,row.aliases || []);
    item.context = names([row.area,row.region,region?.en,region?.vi,row.parent,...(region?.aliases || [])])
      .flatMap(term=>term.split(' '));
    return item;
  });
  return [...regions,...places];
}

export function searchPlaces(index, text) {
  const query = fold(text);
  if (!query) return [];
  const words = query.split(' '), compact = words.join(''), hits = [];
  const spelling = text.trim().toLowerCase().normalize('NFC');
  for (const item of index) {
    let score;
    if (item.titles.includes(query)) score = 0;
    else if (item.compact.includes(compact)) score = 1;
    else if (item.terms.some(term=>term.startsWith(query))) score = 2;
    else if (words.every(word=>item.words.some(term=>term.startsWith(word)))) score = 3;
    else if (words.length > 1 && words.some(word=>item.words.includes(word)) &&
      words.every(word=>item.words.includes(word) || item.context?.some(term=>term.startsWith(word)))) score = 4;
    else continue;
    hits.push({item,score,exact:item.spellings.has(spelling)});
  }
  hits.sort((a,b)=>a.score-b.score || Number(b.exact)-Number(a.exact) ||
    a.item.rank-b.item.rank || a.item.name.localeCompare(b.item.name));
  return hits.map(hit=>hit.item);
}

export function installPlaceFinder({en,coords,load,preview,usePin,clearMarker}) {
  const el = id => document.getElementById(id);
  const dialog = el('place-finder'), trigger = el('find-place'), query = el('place-query');
  const results = el('place-results'), status = el('place-status'), more = el('place-more');
  const reference = el('place-reference'), note = el('reference-name');
  const label = en ? {
    open:'Find a place', close:'Close', prompt:'Country, territory or city', hint:'Choose a result to view it on the map.',
    loading:'Loading place names…', failed:'Place names could not be loaded.', retry:'Try again', more:'Show more',
    none:'No matches. Try another spelling or a nearby city.', count:(n,total)=>`Showing ${n} of ${total} results.`,
    region:'Country or territory', place:'Populated place', station:'Station', historic:'Historic place',
    preview:'Map reference', pin:'Place pin here', dismiss:'Clear reference', source:'Map data'
  } : {
    open:'Tìm địa danh', close:'Đóng', prompt:'Quốc gia, lãnh thổ hoặc thành phố', hint:'Chọn một kết quả để xem trên bản đồ.',
    loading:'Đang tải tên địa danh…', failed:'Chưa tải được danh sách địa danh.', retry:'Thử lại', more:'Xem thêm',
    none:'Không có kết quả. Hãy thử cách viết khác hoặc tên thành phố gần đó.', count:(n,total)=>`Hiển thị ${n} trong ${total} kết quả.`,
    region:'Quốc gia hoặc lãnh thổ', place:'Khu dân cư', station:'Trạm', historic:'Địa danh lịch sử',
    preview:'Điểm tham chiếu', pin:'Đặt ghim tại đây', dismiss:'Bỏ điểm tham chiếu', source:'Nguồn bản đồ'
  };
  for (const [id,key] of Object.entries({'find-place':'open','place-title':'open','place-close':'close','place-label':'prompt',
    'place-hint':'hint','place-retry':'retry','place-more':'more','place-source':'source','reference-pin':'pin','reference-clear':'dismiss'}))
    el(id).textContent = label[key];
  let index, request, current = null, matches = [], limit = 8;
  const details = item => [label[item.kind],item.area,item.parent,coords(item.pin)].filter(Boolean).join(' · ');
  function pick(item) {
    if (!preview(item)) return;
    current = item;
    note.textContent = label.preview + ' · ' + item.name + ' · ' + details(item);
    reference.hidden = false;
    dialog.close();
    note.focus();
  }
  function display(append=false) {
    const start = append ? results.children.length : 0;
    if (!append) {
      results.replaceChildren(); limit = 8;
      matches = index ? searchPlaces(index,query.value) : [];
    }
    const shown = matches.slice(start,limit);
    for (const item of shown) {
      const li = document.createElement('li'), button = document.createElement('button');
      const title = document.createElement('strong'), subtitle = document.createElement('span');
      button.type = 'button'; title.textContent = item.name; subtitle.textContent = details(item);
      button.append(title,subtitle); button.onclick = ()=>pick(item);
      li.append(button); results.append(li);
    }
    more.hidden = matches.length <= limit;
    if (index) status.textContent = matches.length ? label.count(results.children.length,matches.length) :
      (query.value.trim() ? label.none : '');
    if (append) results.children[start]?.firstElementChild.focus();
  }
  async function prepare() {
    if (index) { display(); return; }
    el('place-retry').hidden = true; status.textContent = label.loading;
    try {
      request ??= load().then(data=>indexPlaces(data,en));
      index = await request;
      display();
    } catch {
      request = null; status.textContent = label.failed; el('place-retry').hidden = false;
    }
  }
  function clear(restore=false) {
    current = null; reference.hidden = true; note.textContent = ''; clearMarker(restore);
  }
  trigger.onclick = ()=>{
    query.value = ''; dialog.showModal(); query.focus(); prepare();
  };
  el('place-close').onclick = ()=>{dialog.close();trigger.focus();};
  dialog.addEventListener('cancel',event=>{event.preventDefault();dialog.close();trigger.focus();});
  el('place-retry').onclick = ()=>{query.focus();prepare();};
  query.oninput = ()=>display();
  more.onclick = ()=>{limit += 8;display(true);};
  dialog.addEventListener('keydown',event=>{
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();event.stopPropagation();dialog.close();trigger.focus();return;
    }
    const buttons = [...results.querySelectorAll('button')], i = buttons.indexOf(event.target);
    if (!buttons.length || (event.target !== query && i === -1)) return;
    if (event.key === 'ArrowDown') { event.preventDefault();buttons[Math.min(i+1,buttons.length-1)].focus(); }
    else if (event.key === 'ArrowUp' && i >= 0) { event.preventDefault();(buttons[i-1] || query).focus(); }
    else if (event.target === query && event.key === 'Enter') { event.preventDefault();pick(matches[0]); }
  });
  el('reference-pin').onclick = ()=>{if(current)usePin(current.pin);};
  el('reference-clear').onclick = ()=>{clear(true);trigger.focus();};
  return {clear, reset(){if(dialog.open)dialog.close();clear();}};
}
