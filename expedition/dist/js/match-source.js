import {matchCourseRecord} from './match-result.js';
import {receiptUrl} from './course-receipt-link.js';

export async function showMatchSource(match,places,en,signal) {
  const t=(vi,english)=>en?english:vi, el=id=>document.getElementById(id);
  const record=await matchCourseRecord(match,places);
  if (!record || signal.aborted) return;
  const proof=record.proof, saved=proof.mode==='snapshot';
  el('source-title').textContent=t('Ba địa danh được chọn thế nào?','How were the three places selected?');
  el('source-detail').textContent=!match.source
    ? t('Liên kết đời đầu chỉ lưu ngày. Bạn có thể chạy lại mạch FabX số 24 cho ngày này. Khối dùng lúc chia sẻ chưa được ghi lại.',
      'This older link saved the date. You can replay FabX circuit 24 for that day. The original source block was not recorded.')
    : saved ? t('Bộ ảnh được chia sẻ dùng bản lưu của mạch FabX số 24. Bạn có thể đối chiếu ba kết quả với mạch tại khối đã lưu.',
      'The shared course used the saved FabX circuit 24. You can check its three outputs against the circuit at the capture block.')
    : t('Liên kết ghi nhận lượt đọc mạch FabX số 24 trên X Layer cho ngày UTC này. Đối chiếu khối để kiểm tra ba kết quả chọn bộ ảnh.',
      'The link records a live read of FabX circuit 24 for this UTC date. Check the recorded X Layer block to compare the three course outputs.');
  const link=el('source-receipt');
  link.href=receiptUrl(record,en).href;
  link.textContent=t('Mở biên nhận và xem ba đáp án','Open the course receipt and reveal all three places');
  link.hidden=false;
  el('source-block-line').hidden=!match.source;
  const check=el('source-check');
  check.hidden=!match.source;check.disabled=false;
  const status=el('source-status'), providers=el('source-providers');
  status.textContent='';providers.replaceChildren();
  if (match.source) {
    el('source-block').href=proof.blockUrl;
    el('source-block').textContent=t('Khối X Layer ','X Layer block ')+new Intl.NumberFormat(en?'en':'vi').format(proof.block);
    check.textContent=t('Đối chiếu khối','Check the recorded block');
    check.onclick=async()=>{
      if (signal.aborted || check.disabled) return;
      check.disabled=true;providers.replaceChildren();
      status.textContent=t('Đang kiểm tra mạch và ba lượt chọn tại khối đã ghi…','Checking the circuit and three draws at the recorded block…');
      try {
        const {reconstruct,checkHistoricBlock}=await import('../assets/verify-course.mjs');
        const rounds=await reconstruct(record);
        if (signal.aborted) return;
        const report=await checkHistoricBlock(proof,rounds,signal);
        if (signal.aborted) return;
        const summaries={
          matched:saved?t('Mạch và ba kết quả khớp tại khối chụp bản lưu.','The circuit and three outputs match at the snapshot capture block.'):
            t('Mạch và ba kết quả khớp tại khối đã ghi.','The circuit and three outputs match at the recorded block.'),
          unavailable:t('Chưa đọc được khối từ hai nguồn RPC. Bạn vẫn có thể chạy lại bộ ảnh trên thiết bị.','Neither RPC could read this block. You can still replay the course on this device.'),
          mismatch:t('Dữ liệu tại khối khác với biên nhận bộ ảnh.','The historical block data differs from the course receipt.'),
          disagreement:t('Hai nguồn RPC trả kết quả khác nhau.','The two RPC providers disagree about the recorded block.')
        };
        const labels={matched:t('khớp','match'),mismatch:t('khác biên nhận','mismatch'),unavailable:t('chưa đọc được','unavailable')};
        status.textContent=summaries[report.status];
        providers.replaceChildren(...report.providers.map(row=>{
          const li=document.createElement('li');li.textContent=row.host+' · '+labels[row.status];return li;
        }));
      } catch {
        if (!signal.aborted) status.textContent=t('Chưa tái tạo được biên nhận bộ ảnh trên thiết bị này.','This device could not reconstruct the course receipt.');
      } finally { if (!signal.aborted) check.disabled=false; }
    };
  }
  el('match-source').hidden=false;
}
