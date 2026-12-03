// The historical verifier checks all three draws. Only confirmed guesses may
// disclose individual selections or their circuit outputs on the game page.
export function createDrawPanel(en, stopNames) {
  const el = id => document.getElementById(id);
  const t = (vi, english) => en ? english : vi;
  const panel = el('daily-draw'), button = el('draw-check');
  const local = el('draw-local'), chain = el('draw-chain'), providers = el('draw-providers');
  const list = el('draw-rounds'), hint = el('draw-hint');
  let active, confirmed = 0;

  panel.querySelector('summary').textContent = t('Vì sao mọi người nhận cùng bộ ảnh?', 'Why does everyone get the same photos?');
  button.textContent = t('Đối chiếu khối này trên X Layer', 'Check this block on X Layer');
  hint.textContent = t('Chốt ghim để xem mạch đã chọn địa danh của lượt đó thế nào.',
    'Lock a pin to see how the circuit picked that destination.');

  function showRounds() {
    const visible = active?.rounds?.slice(0, confirmed) ?? [];
    hint.hidden = confirmed === stopNames.length;
    list.replaceChildren(...visible.map((round, i) => {
      const row = document.createElement('li'), title = document.createElement('strong');
      const detail = document.createElement('p');
      title.textContent = stopNames[i];
      const count = round.candidates.length, position = round.index + 1;
      detail.textContent = en
        ? `Circuit output ${round.output} gives ${round.sum}. Dividing by ${count} leaves remainder ${round.index}, selecting place ${position} of ${count} in the sorted list of places on unused continents.`
        : `Đầu ra ${round.output} của mạch cho tổng ${round.sum}. Chia cho ${count} dư ${round.index}, nên chọn địa danh thứ ${position} trong ${count} địa danh xếp theo mã trên các châu lục chưa xuất hiện.`;
      row.append(title, detail);
      return row;
    }));
  }

  async function replay(run) {
    if (run.started) return;
    run.started = true;
    local.textContent = t('Đang chạy lại mạch trên thiết bị…', 'Replaying the circuit on this device…');
    try {
      run.verifier = await import('../assets/verify-course.mjs');
      const rounds = await run.verifier.reconstruct(run.record);
      if (active !== run) return;
      run.rounds = rounds;
      local.textContent = t('Đã chạy lại mạch FabX số 24 trên thiết bị. Cả ba lượt chọn đều khớp với biên nhận của ngày UTC này.',
        'Replayed FabX circuit 24 on this device. All three selections match the receipt for this UTC day.');
      showRounds();
      button.disabled = false;
    } catch (error) {
      if (active !== run) return;
      local.textContent = error.code
        ? t('Biên nhận khác với kết quả chạy lại mạch trên thiết bị.', 'The receipt differs from the circuit replay on this device.')
        : t('Thiết bị chưa chạy lại được mạch. Mở lại mục này để thử lại.', 'Local replay is unavailable. Reopen this panel to retry.');
      run.started = false;
    }
  }

  panel.addEventListener('toggle', () => { if (panel.open && active) replay(active); });
  button.addEventListener('click', async () => {
    const run = active;
    if (!run?.rounds || button.disabled) return;
    button.disabled = true;
    providers.replaceChildren();
    chain.textContent = t('Đang đọc mạch và ba đầu ra tại đúng khối đã ghi…', 'Reading the circuit and three outputs at the recorded block…');
    try {
      const report = await run.verifier.checkHistoricBlock(run.record.proof, run.rounds, run.controller.signal);
      if (active === run) showBlockReport(report, run.record.proof.mode === 'snapshot', en, chain, providers);
    } catch {
      if (active === run) chain.textContent = t('Chưa đọc được khối. Bạn có thể thử lại.', 'The block check could not finish. You can retry.');
    } finally {
      if (active === run) button.disabled = false;
    }
  });
  if (location.hash === '#daily-draw') panel.open = true;
  return {
    setRecord(record) {
      const key = JSON.stringify(record);
      if (active?.key === key) return;
      active?.controller.abort();
      active = {key, record, controller:new AbortController()};
      panel.hidden = false;
      local.textContent = '';
      chain.textContent = '';
      providers.replaceChildren();
      button.disabled = true;
      showRounds();
      if (panel.open) replay(active);
    },
    setConfirmed(count) {
      if (count === confirmed) return;
      confirmed = count;
      showRounds();
    }
  };
}

export function showBlockReport(report, saved, en, status, providers) {
  const t = (vi, english) => en ? english : vi;
  const messages = {
    matched:saved ? t('Mạch và ba đầu ra khớp tại khối chụp bản lưu.', 'The circuit and three outputs match at the snapshot capture block.')
      : t('Mạch và ba đầu ra khớp tại khối đã ghi.', 'The circuit and three outputs match at the recorded block.'),
    unavailable:t('Cả hai nguồn RPC đều chưa đọc được khối này.', 'Neither RPC could read this block.'),
    mismatch:t('Dữ liệu tại khối khác với biên nhận bộ ảnh.', 'The historical block data differs from the course receipt.'),
    disagreement:t('Hai nguồn RPC trả kết quả trái ngược về khối này.', 'The two RPC providers disagree about this block.')
  };
  const labels = {matched:t('khớp','match'), mismatch:t('khác biên nhận','mismatch'), unavailable:t('chưa đọc được','unavailable')};
  status.textContent = messages[report.status];
  providers.replaceChildren(...report.providers.map(row => {
    const li = document.createElement('li');
    li.textContent = row.host + ' · ' + labels[row.status];
    return li;
  }));
}
