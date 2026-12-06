import {configuredYouTube} from '@/lib/youtube-oauth';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const HTML_HEADERS={
 'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
 'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
};
const esc=(x:string)=>x.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export function GET(req:Request){
 const config=configuredYouTube(),values=new URL(req.url).searchParams;
 const state=values.get('state'),code=values.get('code'),error=values.get('error');
 let dest='/#channels';
 if(config&&state&&/^[A-Za-z0-9_-]{43}$/.test(state)){
  const fragment=new URLSearchParams({state});
  if(code&&/^[!-~]{10,2048}$/.test(code)&&!error)fragment.set('code',code);else fragment.set('result',error==='access_denied'?'cancelled':'failed');
  dest='/#youtube-return='+encodeURIComponent(fragment.toString());
 }
 // A first-party landing document preserves the strict Studio session cookie.
 // The temporary code is only carried in the fragment, never to the Studio
 // homepage request; the client strips it before the authenticated POST.
 const to=esc(dest);
 return new Response('<!doctype html><html lang="de"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url='+to+'"><title>Zurück zu Videomaker</title></head><body><p>Zurück zu Videomaker.</p><a rel="noreferrer" href="'+to+'">Zu den Kanälen</a></body></html>',{headers:HTML_HEADERS});
}
