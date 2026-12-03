import {matchCourseRecord} from './match-result.js';
import {playableReceiptUrl} from './course-receipt-link.js';
import {showBlockReport} from './challenge-draw.js';

export async function showMatchSource(match,places,en,signal,races) {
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
  const opponents=races.map(url=>({code:url.searchParams.get('rival'),side:url.searchParams.get('against')}));
  link.href=playableReceiptUrl(record,en,{opponents}).href;
  link.textContent=t('Kiểm chứng bộ ảnh rồi chọn đối thủ','Verify the draw and choose an opponent');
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
        showBlockReport(report,saved,en,status,providers);
      } catch {
        if (!signal.aborted) status.textContent=t('Chưa tái tạo được biên nhận bộ ảnh trên thiết bị này.','This device could not reconstruct the course receipt.');
      } finally { if (!signal.aborted) check.disabled=false; }
    };
  }
  el('match-source').hidden=false;
}
