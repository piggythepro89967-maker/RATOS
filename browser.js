// OPSEC browser window. Uses $, esc, LS, openWin from the desktop shell; its looks come from shell/browser-themes.js (BT).
const ytId=v=>(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(v||"")||[])[1];
// Search engines: [id, name, results page]. The two without a page show results as a quick list inside OPSEC.
const ENGINES=[["google","Google",q=>"https://www.google.com/search?q="+q],["bing","Bing",q=>"https://www.bing.com/search?q="+q],["bfast","Bing Fast"],["ddg","DuckDuckGo"],["lite","DuckDuckGo Lite",q=>"https://lite.duckduckgo.com/lite/?q="+q],["html","DuckDuckGo HTML",q=>"https://html.duckduckgo.com/html/?q="+q],["yahoo","Yahoo",q=>"https://search.yahoo.com/search?p="+q],["mojeek","Mojeek",q=>"https://www.mojeek.com/search?q="+q]];
const enginePage=(id,q)=>{const e=ENGINES.find(e=>e[0]===id);return e&&e[2]?e[2](encodeURIComponent(q)):""};
// Fast page engine (Scramjet): a service worker loads the page and sends its traffic through this server's /wisp/ relay.
// Resolves to null when it can't run here (http site, blocked service workers, relay down); OPSEC then uses the classic /x/ proxy.
const SJ={ctl:null,p:null,failed:false};
const within=(p,ms,what)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error(what+" timed out")),ms))]);
// storage left half-made by an interrupted first run would break the engine for good, so rebuild it
const sjRepair=()=>new Promise(done=>{const r=indexedDB.open("$scramjet");r.onupgradeneeded=()=>r.transaction.abort();r.onerror=()=>done();
  r.onsuccess=()=>{const s=r.result.objectStoreNames,ok=s.contains("config")&&s.contains("cookies");r.result.close();if(ok)return done();const d=indexedDB.deleteDatabase("$scramjet");d.onsuccess=d.onerror=d.onblocked=()=>done()}});
function sjReady(api){
  if(SJ.ctl||SJ.failed||!window.isSecureContext||!("serviceWorker" in navigator))return Promise.resolve(SJ.ctl);
  return SJ.p=SJ.p||(async()=>{try{
    if(!(await api("relay")).ok)throw new Error("relay is not running");
    if(!window.$scramjetLoadController)await new Promise((ok,no)=>{const s=document.createElement("script");s.src="/sj/scramjet.all.js?v=6";s.onload=ok;s.onerror=()=>no(new Error("engine file did not load"));document.head.appendChild(s)});
    await within(sjRepair(),5000,"storage check");
    const{ScramjetController}=$scramjetLoadController(),ctl=new ScramjetController({prefix:"/scramjet/",wisp:location.origin.replace(/^http/,"ws")+"/wisp/",files:{wasm:"/sj/scramjet.wasm.wasm",all:"/sj/scramjet.all.js?v=6",sync:"/sj/scramjet.sync.js"},flags:{sourcemaps:!(navigator.deviceMemory<=4)}});
    await within(ctl.init(),12000,"engine setup"); // storage first, then the worker: the other order breaks it
    await navigator.serviceWorker.register("/sw.js",{scope:"/"});await within(navigator.serviceWorker.ready,10000,"service worker");
    return SJ.ctl=ctl}catch(e){console.warn("OPSEC fast engine is off, using the classic proxy:",e);SJ.failed=true;return null}finally{SJ.p=null}})()}
const sjReal=h=>{const i=String(h).indexOf("/scramjet/");if(i<0)return String(h);try{return SJ.ctl.decodeUrl(location.origin+String(h).slice(i))}catch(_){return""}};
// did a search engine show a robot check instead of results?
function searchBlocked(v,doc){const u=new URL(v),h=u.hostname,has=s=>!!doc.querySelector(s);
  if(/(^|\.)duckduckgo\.com$/.test(h))return has(".anomaly-modal__modal,.anomaly-modal,#challenge-form");
  if(/(^|\.)google\.com$/.test(h))return u.pathname.startsWith("/sorry");
  if(u.pathname!=="/search")return false;
  if(h==="www.bing.com")return!has(".b_algo")&&has('#b_captcha,.captcha,iframe[src*="challenge"]');
  if(h==="www.mojeek.com"||h==="search.yahoo.com")return/captcha|forbidden|403/i.test(doc.title)||doc.readyState==="complete"&&!doc.body?.textContent.trim();
  return false}
const searchText=v=>{try{const u=new URL(v),p=u.searchParams;return p.get("continue")?searchText(p.get("continue")):p.get("q")||p.get("p")||""}catch(_){return""}};
function openProxyWeb(first){openWin("proxy","",900,620,(b,el)=>{
  el.querySelector(".tb b").textContent="OPSEC";
  b.innerHTML=`<div class="opb"><aside class="op-side"></aside><div class="op-main"><div class="op-tabs"></div><div class="op-nav"><button data-a="back" title="Back"></button><button data-a="fwd" title="Forward"></button><button data-a="reload" title="Reload"></button><button data-a="home" title="Home"></button><div class="op-box"><span data-i0></span><input class="op-addr" list="opsug" placeholder="Search or enter address" aria-label="Address" autocomplete="off" spellcheck="false"><datalist id="opsug"></datalist><button data-a="star" title="Bookmark"></button></div><button data-a="shield" title="Privacy shield"></button><button data-a="theme" title="Browser themes"></button><button data-a="ext" title="Open in new tab"></button><button data-a="panic" title="Panic: open your link now"></button><button data-a="menu" title="Settings and history"></button></div><div class="op-marks"></div><div class="op-load"></div><div class="op-view"><div class="op-menu" hidden></div><div class="op-cust" hidden></div></div></div></div>`;
  const q=s=>b.querySelector(s),input=q(".op-addr"),view=q(".op-view"),menu=q(".op-menu"),cust=q(".op-cust"),root=q(".opb"),side=q(".op-side"),main=q(".op-main"),strip=q(".op-tabs"),bar=q(".op-nav"),tabs=[];let cur,look=BT.cfg();
  const put=(e,h)=>{if(e.__h!==h){e.__h=h;e.innerHTML=h}}; // only touches the page when something really changed
  let sid=LS.get("opsid","");if(!sid){sid=crypto.randomUUID();LS.set("opsid",sid)}
  let engine=LS.get("openg","ddg"),marks=LS.get("opmarks",[]),hist=LS.get("ophist",[]),shield=LS.get("opshield",true),fast=LS.get("opfast",true);
  const api=async path=>{const r=await fetch("/api/"+path,{headers:{"x-ratos":"1","x-key":"a9e49e9d41745f8c7510a35aa577270e"}});
    if(r.status===401)throw new Error("The browser password in browser.js does not match PROXY_PASSWORD on Render");
    const d=await r.json();if(!r.ok)throw new Error(d.error);return d};
  // privacy shield: strip tracking parameters before a page is requested
  const clean=u=>{if(!shield)return u;const x=new URL(u);[...x.searchParams.keys()].forEach(k=>/^(utm_\w+|fbclid|gclid|msclkid|mc_eid|igshid)$/.test(k)&&x.searchParams.delete(k));return x.href};
  const now=()=>cur.stack[cur.i];
  const paint=()=>{const e=now();if(document.activeElement!==input)input.value=e.v||"";q("[data-a=back]").disabled=cur.i<1;q("[data-a=fwd]").disabled=cur.i>=cur.stack.length-1;{const on=marks.some(m=>m.v===e.v),s=q(".op-box [data-a=star]");s.classList.toggle("on",on);s.title=on?"Remove bookmark":"Bookmark"}q(".op-load").classList.toggle("on",!!cur.busy);
    put(strip,tabs.map((t,n)=>{const v=t.stack[t.i].v||"";let h="";try{if(/^https?:/.test(v))h=new URL(v).origin}catch(_){}return`<div class="op-tab${t===cur?" on":""}" data-t="${n}">${h&&!shield?`<img loading="lazy" referrerpolicy="no-referrer" src="${esc(h)}/favicon.ico" onerror="this.remove()">`:BT.icon("globe",look)}<span title="${esc(t.title||"New tab")}">${esc(t.title||"New tab")}</span><button data-x="${n}" title="Close tab" aria-label="Close tab">${BT.icon("close",look)}</button></div>`}).join("")+`<button class="op-new" data-a="new" title="New tab" aria-label="New tab">${BT.icon("plus",look)}<span>New tab</span></button>`);
    put(q(".op-marks"),marks.map((m,n)=>`<button data-m="${n}" title="${esc(m.v)}">${esc(m.title)}</button>`).join(""));q(".op-marks").hidden=!marks.length||!look.marks};
  const remember=(v,title)=>{if(hist[0]?.v===v)hist[0].title=title;else hist.unshift({v,title});hist=hist.slice(0,100);LS.set("ophist",hist)};
  const home=p=>{p.innerHTML=`<div class="op-home">${btHome(look,marks,hist)}</div>`;const h=p.firstChild,f=h.querySelector("form");btHomeBg(h,look);if(f)f.onsubmit=e=>{e.preventDefault();open(f.q.value)}};
  // puts the chosen browser theme on this window. Pages are never moved or reloaded, only the parts around them
  const dress=()=>{look=BT.cfg();BT.paint(root,look);const v=look.sb==="tabs";for(const x of["back","fwd","reload","home","star","shield","theme","ext","panic"]){const e=x==="star"?q(".op-box [data-a=star]"):bar.querySelector(`[data-a=${x}]`);put(e,BT.icon(x,look));e.setAttribute("aria-label",BT.BTNS[x]);e.hidden=!look.btns[x]||x==="panic"&&!PANIC.button}
    put(bar.querySelector("[data-a=menu]"),BT.icon("menu",look));put(q("[data-i0]"),BT.icon("find",look));side.querySelectorAll(".rb,.gap").forEach(e=>e.remove());if(look.sb==="rail")side.insertAdjacentHTML("beforeend",btRail(look));
    const wantBar=v&&look.inside?side:main;if(bar.parentNode!==wantBar)wantBar===side?side.prepend(bar):q(".op-marks").before(bar);if(v?strip.parentNode!==side:strip.parentNode!==main)v?side.append(strip):main.prepend(strip);
    strip.__h=null;for(const t of tabs)if(!t.stack[t.i].v)home(t.pane);if(cur)paint()};
  const onLook=()=>{if(!el.isConnected){removeEventListener("panicset",onLook);return removeEventListener("btheme",onLook)}BT.reload();dress()};addEventListener("btheme",onLook);addEventListener("panicset",onLook);
  const render=async t=>{const e=t.stack[t.i],p=t.pane,n=t.n=(t.n||0)+1;t.busy=false;t.title="";t.sj=null;
    if(!e.v){home(p);return paint()}
    t.busy=true;paint();
    try{
      if(ytId(e.v)){t.title="YouTube video";t.busy=false;p.innerHTML=`<p class="note">Official YouTube player. It connects directly to YouTube, not through the proxy, so the privacy shield does not cover it.</p><iframe style="height:100%" allow="autoplay;encrypted-media;fullscreen;picture-in-picture" allowfullscreen sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube-nocookie.com/embed/${ytId(e.v)}"></iframe>`}
      else if(/^https?:\/\//.test(e.v)){t.title=new URL(e.v).hostname;
        const ctl=fast&&!e.classic?await sjReady(api):null;if(n!==t.n)return;
        if(ctl){p.innerHTML=`<iframe style="height:100%" sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads allow-pointer-lock allow-presentation" allow="fullscreen;autoplay;encrypted-media;picture-in-picture"></iframe>`;
          t.sj={at:Date.now()};const f=p.firstChild;f.onload=()=>check(t,true);f.src=ctl.encodeUrl(e.v);return}
        const{src}=await api(`token?sid=${sid}&url=${encodeURIComponent(e.v)}`);if(n!==t.n)return;
        p.innerHTML=`<iframe style="height:100%" sandbox="allow-scripts allow-forms allow-modals" allow="fullscreen"></iframe>`;const f=p.firstChild;f.onload=()=>{t.busy=false;t===cur&&paint()};f.src=src}
      else{t.title=e.v;p.innerHTML="<p class='note'>Searching...</p>";
        {const bing=e.engine==="bfast",list=await api(`search?engine=${bing?"bing":"ddg"}&q=${encodeURIComponent(e.v)}`);if(n!==t.n)return;
          const base=bing?"https://www.bing.com":"https://duckduckgo.com",x=encodeURIComponent(e.v);
          const from=list[0]?.from,asked=bing?"Bing":"DuckDuckGo",cats=bing?[["Images","/images/search?q="],["Videos","/videos/search?q="],["News","/news/search?q="],["Maps","/maps?q="]]:[["Images","/?ia=images&iax=images&q="],["Videos","/?ia=videos&iax=videos&q="],["News","/?ia=news&iar=news&q="],["Maps","/?ia=maps&iaxm=maps&q="]];
          p.innerHTML=`<div class="bar">${cats.map(c=>`<a target="_blank" rel="noopener noreferrer" href="${base+c[1]+x}">${c[0]} &#8599;</a>`).join(" ")}</div>`+(e.blocked?`<p class="note">${esc(new URL(e.blocked).hostname)} wouldn't show its results here (usually a robot check), so these are quick results instead. <a href="#" data-r="${esc(e.blocked)}">Show its page anyway</a></p>`:"")+(from&&from!==asked?`<p class="note">${asked} didn't answer, so these results are from ${from}.</p>`:"")+(list.map(r=>`<div class="res"><a href="#" data-u="${esc(r.url)}">${esc(r.title)}</a><small>${esc(r.url)}</small><p>${esc(r.snippet)}</p></div>`).join("")||"<p class='note'>No results came back. The search engine may be limiting this server; try the other engine.</p>")}
        t.busy=false}
    }catch(err){t.busy=false;p.innerHTML=`<p class="note">Couldn't load: ${esc(err.message)}. Press reload to try again.</p>`}
    t===cur&&paint()};
  // Scramjet pages load inside the frame, so follow them: address, title, links to new tabs, errors and robot checks
  const classic=(t,v)=>{t.stack[t.i]={v,classic:true};render(t)};
  const quick=(t,v)=>{const q=searchText(v);if(!q)return false;t.stack[t.i]={v:q,engine:"bfast",blocked:v};render(t);return true};
  const check=(t,loaded)=>{const s=t.sj,w=t.pane.querySelector("iframe")?.contentWindow;if(!s||!w)return;
    let doc,v="";try{doc=w.document;if(w.location.pathname.startsWith("/scramjet/"))v=sjReal(w.location.href)}catch(_){}
    if(!/^https?:/.test(v)){if(!s.doc&&(loaded||Date.now()-s.at>25000))classic(t,t.stack[t.i].v);return}
    if(doc!==s.doc){s.doc=doc;const act=e=>{if(e.isTrusted&&(e.type!=="keydown"||e.key==="Enter"))s.acted=true};
      doc.addEventListener("keydown",act,true);doc.addEventListener("submit",act,true);
      doc.addEventListener("click",e=>{act(e);const a=e.target.closest?.("a[href]");if(!a||!(a.target==="_blank"||e.ctrlKey||e.metaKey))return;const u=sjReal(a.href);if(/^https?:/.test(u)&&tabs.length<12){e.preventDefault();e.stopPropagation();s.acted=false;add(u)}},true)}
    if(doc.getElementById("errorTrace")&&doc.getElementById("fetchedURL"))return classic(t,v);
    const e=t.stack[t.i];if(doc.readyState!=="loading"&&!e.raw&&searchBlocked(v,doc)&&quick(t,v))return;
    const title=(doc.title||"").trim().slice(0,80)||new URL(v).hostname,busy=doc.readyState==="loading",moved=v!==s.v;
    if(moved){ // only something the person did makes a new Back step; redirects just update the current one
      if(s.v&&s.acted){t.stack.splice(t.i+1);t.stack.push({v,raw:e.raw});t.i++}else t.stack[t.i]={v,raw:e.raw};
      s.v=v;s.acted=false;if(ytId(v))return void render(t)}
    if(moved||title!==t.title||busy!==t.busy){t.title=title;t.busy=busy;remember(v,title);paint()}};
  const watch=setInterval(()=>el.isConnected?tabs.forEach(t=>check(t)):clearInterval(watch),400);
  const nav=(entry,t=cur)=>{if(entry.v&&!/^https?:/.test(entry.v)){const v=enginePage(entry.engine,entry.v);if(v)entry={v}}t.stack.splice(t.i+1);t.stack.push(entry);t.i++;if(entry.v)remember(entry.v,entry.v);render(t)};
  const open=v=>{v=v.trim();if(!v)return;if(/^https?:\/\//i.test(v)||/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?([\/?#]\S*)?$/i.test(v)){try{nav({v:clean(new URL(/^https?:/i.test(v)?v:"https://"+v).href)})}catch(_){}}else nav({v,engine})};
  const show=t=>{cur=t;if(!t.stack[t.i].v)home(t.pane);tabs.forEach(x=>x.pane.hidden=x!==t);paint()};
  const add=v=>{if(tabs.length>=12)return;const t={stack:[{v:""}],i:0,pane:document.createElement("div")};t.pane.className="op-pane";view.appendChild(t.pane);tabs.push(t);home(t.pane);show(t);if(v)open(v)};
  const close=n=>{const[t]=tabs.splice(n,1);t.pane.remove();if(!tabs.length)add();else show(t===cur?tabs[Math.max(0,n-1)]:cur)};
  const drawMenu=()=>{const v=menu.dataset.v,li=(l,k)=>l.map((h,n)=>`<a href="#" data-${k}="${n}">${esc(h.title||h.v)}</a>`).join("");
    if(v==="marks"){menu.innerHTML="<b>Bookmarks</b>"+(li(marks,"m")||'<small class="note">Press the star in the address bar to keep a page here.</small>');return}
    if(v==="hist"){menu.innerHTML='<b>History</b><button data-a="clear">Clear history</button>'+(li(hist.slice(0,60),"h")||'<small class="note">Nothing yet.</small>');return}
    menu.innerHTML=`<button data-a="theme">Browser themes</button><button data-a="cloak">Panic and tab cloak</button><label class="f">Search engine<select>${ENGINES.map(([v,l])=>`<option value="${v}"${v===engine?" selected":""}>${l}</option>`).join("")}</select></label><button data-a="shieldt">Privacy shield: ${shield?"on":"off"}</button><small class="note">Shield removes tracking parameters and site icons. It is not a full ad blocker or a VPN.</small><button data-a="fastt">Fast engine: ${fast?"on":"off"}</button><small class="note">Fast (Scramjet) runs full sites and keeps you signed in to them. Off uses the classic proxy, which is more locked down but breaks more sites.</small><button data-a="clear">Clear history</button>`+hist.slice(0,30).map((h,n)=>`<a href="#" data-h="${n}">${esc(h.title)}</a>`).join("");menu.querySelector("select").onchange=e=>{engine=e.target.value;LS.set("openg",engine)}};
  b.onclick=e=>{if(e.target.closest(".btp,.pnl"))return;const d=e.target.closest("[data-a],[data-x],[data-t],[data-m],[data-u],[data-h],[data-r]")?.dataset;if(!d)return;e.preventDefault();const a=d.a;
    if(d.x!==undefined)return close(+d.x);if(d.t!==undefined)return show(tabs[+d.t]);if(d.m!==undefined)return menu.hidden=true,nav({v:marks[+d.m].v,engine});if(d.u)return open(d.u);if(d.r)return nav({v:d.r,raw:true});if(d.h!==undefined){menu.hidden=true;return nav({v:hist[+d.h].v,engine})}
    const v=now().v;
    if(a==="new")add();else if(a==="home")nav({v:""});else if(a==="reload"){delete now().classic;SJ.failed=false;render(cur)}
    else if(a==="back"&&cur.i>0){cur.i--;render(cur)}else if(a==="fwd"&&cur.i<cur.stack.length-1){cur.i++;render(cur)}
    else if(a==="star"&&v){marks=marks.some(m=>m.v===v)?marks.filter(m=>m.v!==v):[...marks,{v,title:cur.title||v}];LS.set("opmarks",marks);paint()}
    else if(a==="ext"){const u=!v?"https://duckduckgo.com":/^https?:/.test(v)?v:"https://duckduckgo.com/?q="+encodeURIComponent(v);window.open(u,"_blank","noopener")}
    else if(a==="menu"||a==="shield"||a==="rmarks"||a==="rhist"){const m=a==="rmarks"?"marks":a==="rhist"?"hist":"";cust.hidden=true;menu.hidden=!menu.hidden&&menu.dataset.v===m;menu.dataset.v=m;drawMenu()}
    else if(a==="panic")panicGo();
    else if(a==="cloak"){menu.hidden=true;cust.hidden=!cust.hidden&&cust.dataset.v==="cloak";cust.dataset.v="cloak";if(!cust.hidden){cust.innerHTML=`<div class="cuh">Panic and tab cloak<button data-a="cloak" aria-label="Close">${BT.icon("close",look)}</button></div><div></div>`;panicPanel(cust.lastChild)}}
    else if(a==="theme"){menu.hidden=true;cust.hidden=!cust.hidden&&cust.dataset.v!=="cloak";cust.dataset.v="theme";if(!cust.hidden){cust.innerHTML=`<div class="cuh">Browser themes<button data-a="theme" aria-label="Close">${BT.icon("close",look)}</button></div><div></div>`;btPanel(cust.lastChild)}}
    else if(a==="rai")openAI();else if(a==="rmusic")openMusic();
    else if(a==="shieldt"){shield=!shield;LS.set("opshield",shield);drawMenu();paint()}
    else if(a==="fastt"){fast=!fast;LS.set("opfast",fast);drawMenu()}
    else if(a==="clear"){hist=[];LS.set("ophist",hist);drawMenu()}};
  input.onkeydown=e=>{if(e.key==="Enter"){input.blur();open(input.value)}};
  let timer;input.oninput=()=>{clearTimeout(timer);const v=input.value;if(v.length<2||/^https?:/.test(v))return;timer=setTimeout(async()=>{try{const s=await api("suggest?q="+encodeURIComponent(v));q("#opsug").innerHTML=s.map(x=>`<option value="${esc(x)}">`).join("")}catch(_){}},250)};
  const onMsg=e=>{if(!el.isConnected)return removeEventListener("message",onMsg);const d=e.data,t=tabs.find(t=>t.pane.querySelector("iframe")?.contentWindow===e.source);if(!t||!d||d.ratos!==1)return;
    const v=t.stack[t.i].v;
    if(d.type==="external")return void window.open(v,"_blank","noopener");
    if(!/^https?:\/\//.test(d.url||""))return;
    if(d.type==="fallback")return classic(t,d.url);
    if(d.type==="blocked"&&quick(t,d.url))return;
    if(d.type==="open"){const x=new URL(d.url);if(/(^|\.)duckduckgo\.com$/.test(x.hostname)&&x.searchParams.get("uddg"))d.url=x.searchParams.get("uddg");if(!/^https?:/.test(d.url))return;d.tab?add(d.url):nav({v:clean(d.url)},t)}
    else if(d.type==="redirect"){t.stack[t.i]={v:d.url};render(t)}
    else if(d.type==="page"){t.stack[t.i]={v:d.url};t.title=String(d.title||new URL(d.url).hostname).slice(0,80);t.busy=false;remember(d.url,t.title);if(ytId(d.url))return void render(t);t===cur?paint():0}};
  addEventListener("message",onMsg);
  // right-click or middle-click a tab
  strip.addEventListener("contextmenu",e=>{const x=e.target.closest(".op-tab");if(!x)return;e.preventDefault();const n=+x.dataset.t,t=tabs[n];ctxMenu(e.clientX,e.clientY,[["Reload",()=>{show(t);render(t)},{ico:"restart"}],["Duplicate",()=>add(t.stack[t.i].v),{ico:"copy",dis:tabs.length>=12}],0,["Close other tabs",()=>{for(let i=tabs.length-1;i>=0;i--)if(tabs[i]!==t)close(i)},{dis:tabs.length<2}],["Close tab",()=>close(tabs.indexOf(t)),{ico:"close"}]])});
  strip.addEventListener("auxclick",e=>{const x=e.target.closest(".op-tab");if(e.button===1&&x){e.preventDefault();close(+x.dataset.t)}});
  view.addEventListener("pointerdown",e=>{if(!e.target.closest(".op-menu"))menu.hidden=true},true);
  dress();add(first);wins.proxy.go=v=>cur.stack[cur.i].v?add(v):open(v);if(!first)input.focus();if(fast)sjReady(api);
})}
// The original browser, run unchanged inside the new one's window.
function classicToggle(){
  const w=wins.proxy.el,body=w.querySelector(".body"),btn=w.querySelector('button[title="Switch browser"]');
  let c=body.querySelector(":scope>.op-classic");
  if(!c){c=document.createElement("div");c.className="op-classic";c.style.cssText="flex:1;min-height:0;display:none;flex-direction:column";body.appendChild(c);
    const real=openWin;openWin=(id,t,wd,h,build)=>build(c,{querySelector:()=>document.createElement("b")});
    try{openWeb()}finally{openWin=real}}
  const show=c.style.display==="none";
  for(const x of body.children)x.style.display=x===c?(show?"flex":"none"):(show?"none":"");
  btn.textContent=show?"New browser":"Classic";
}
