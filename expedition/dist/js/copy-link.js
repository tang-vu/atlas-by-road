export async function shareLink(title,url) {
  if(typeof navigator.share==='function'){
    try{await navigator.share({title,url});return 'shared';}
    catch(error){if(error.name==='AbortError')return 'cancelled';}
  }
  try{await navigator.clipboard.writeText(url);return 'copied';}
  catch{return 'manual';}
}

export function wireCopy(selector,value,toast) {
  const input=document.querySelector(selector);
  input.value=value;
  input.nextElementSibling.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(value);toast("Đã sao chép liên kết.");
    }catch{
      input.focus();input.select();toast("Liên kết đã được chọn. Bạn có thể sao chép từ ô này.");
    }
  };
}
