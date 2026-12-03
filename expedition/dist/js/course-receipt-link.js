export function receiptUrl(receipt, en, base = location.href) {
  const url = new URL("verify-course.html",base);
  url.searchParams.set("lang",en?"en":"vi");
  if (receipt) url.hash = "receipt="+encodeURIComponent(JSON.stringify(receipt));
  return url;
}

// Keep the place IDs out of a player's address bar while retaining the original
// receipt bytes. Older #receipt links and downloaded JSON use the same verifier.
export function playableReceiptUrl(receipt,en,{opponents=[],target=null}={},base=location.href) {
  const url=receiptUrl(null,en,base);
  if(receipt){
    const bytes=new TextEncoder().encode(JSON.stringify(receipt));
    const binary=Array.from(bytes,b=>String.fromCharCode(b)).join('');
    url.hash='course='+btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  }
  opponents.slice(0,2).forEach(({code,side},i)=>{
    const suffix=i?'2':'';
    url.searchParams.set('rival'+suffix,code);
    if(side)url.searchParams.set('against'+suffix,side);
  });
  if(!opponents.length && Number.isInteger(target)&&target>=0&&target<=3000)url.searchParams.set('target',String(target));
  return url;
}

export function receiptText(hash,limit) {
  if(hash.startsWith('#receipt=')&&hash.length<=limit*3+9)return decodeURIComponent(hash.slice(9));
  if(!hash.startsWith('#course=')||hash.length>8+Math.ceil(limit*4/3))throw Error('receipt size');
  const code=hash.slice(8);
  if(!/^[\w-]+$/.test(code))throw Error('receipt encoding');
  const binary=atob(code.replaceAll('-','+').replaceAll('_','/'));
  if(binary.length>limit)throw Error('receipt size');
  return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0)));
}
