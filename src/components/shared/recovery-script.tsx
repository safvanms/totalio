/**
 * Last line of defence against Next's bare "Application error: a client-side exception has
 * occurred" screen.
 *
 * The in-app recovery (app-error-fallback.tsx) only works when React and its error pages could
 * load. When they can't (the browser still has an old page after a deploy and asks for app files
 * that were replaced, or the dev server is recompiling), Next replaces the whole page with that
 * line of text and nothing ever retries. This plain inline script runs before any app code, so it
 * works even then:
 *   - a "couldn't load app files" error: reload straight away;
 *   - any uncaught error that leaves the bare "Application error" text on screen: reload.
 * Reloads share the in-app recovery's budget (3 in 2 minutes, in sessionStorage), so a real bug
 * can never loop. Past that budget it shows a short message with a Try again button instead.
 */

const KEY = "totalio:recover-reloads"; // same key as app-error-fallback.tsx

const SCRIPT = `(function(){
var K=${JSON.stringify(KEY)},W=120000,MAX=3,done=false,last=null,sent=0;
function report(kind,err){try{if(sent++>=5)return;var b=JSON.stringify({kind:kind,message:err?String(err.message||err).slice(0,500):"",stack:err&&err.stack?String(err.stack).slice(0,3000):"",path:location.pathname});if(navigator.sendBeacon)navigator.sendBeacon("/api/client-error",new Blob([b],{type:"application/json"}));else fetch("/api/client-error",{method:"POST",body:b,keepalive:true,headers:{"content-type":"application/json"}})}catch(e){}}
var STALE=/ChunkLoadError|Loading (CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;
function recent(){try{return JSON.parse(sessionStorage.getItem(K)||"[]").filter(function(t){return Date.now()-t<W})}catch(e){return null}}
function giveUp(){
  if(done)return;done=true;report("gave-up",last);
  var dark=document.documentElement.classList.contains("dark");
  var bg=dark?"#0b0d14":"#f7f8fc",fg=dark?"#f4f4f5":"#18181b",mu=dark?"#a1a1aa":"#52525b";
  document.body.innerHTML='<main style="min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px;background:'+bg+';color:'+fg+';font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:center"><div style="max-width:360px"><img src="/brand/logo-128.png" width="64" height="64" alt="" style="display:block;margin:0 auto 24px"/><h1 style="font-size:20px;font-weight:600;margin:0">Totalio couldn&#39;t load</h1><p style="margin:8px 0 0;font-size:14px;line-height:24px;color:'+mu+'">Please try again in a moment.</p><p style="margin:4px 0 0;font-size:14px;line-height:24px;color:'+mu+'">Your data is safe.</p><button id="totalio-retry" style="margin-top:24px;height:40px;padding:0 24px;border:0;border-radius:8px;background:#7c32f9;color:#fff;font-size:14px;font-weight:500;cursor:pointer">Try again</button></div></main>';
  document.getElementById("totalio-retry").onclick=function(){try{sessionStorage.removeItem(K)}catch(e){}location.reload()};
}
function reload(){
  if(done)return;
  var l=recent();
  if(!l||l.length>=MAX)return giveUp();
  l.push(Date.now());
  try{sessionStorage.setItem(K,JSON.stringify(l))}catch(e){return giveUp()}
  done=true;location.reload();
}
function bare(){var b=document.body;return !!b&&/Application error: a (client|server)-side exception has occurred/.test(b.innerText||"")}
function check(){setTimeout(function(){if(bare()){report("application-error",last);reload()}},400)}
function text(x){return x?((x.name||"")+" "+(x.message||String(x))):""}
addEventListener("error",function(e){if(!e||e.target!==window&&e.target&&e.target.nodeType)return check();last=e.error||{message:e.message};if(STALE.test((e.message||"")+" "+text(e.error))){report("stale-files",last);reload()}else check()},true);
addEventListener("unhandledrejection",function(e){var r=e&&e.reason;if(STALE.test(text(r))){last=r;report("stale-files",r);reload()}else{if(!last)last=r;check()}});
addEventListener("load",check);
})();`;

export function RecoveryScript() {
  // eslint-disable-next-line react/no-danger -- static inline script, no user input
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
