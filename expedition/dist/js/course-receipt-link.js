export function receiptUrl(receipt, en, base = location.href) {
  const url = new URL("verify-course.html",base);
  url.searchParams.set("lang",en?"en":"vi");
  if (receipt) url.hash = "receipt="+encodeURIComponent(JSON.stringify(receipt));
  return url;
}
