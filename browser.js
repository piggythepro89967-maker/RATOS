// OPSEC browser window. Uses $, esc, LS, openWin, typeInto from index.html.
function addSwitch(id,label,fn){const s=wins[id].el.querySelector(".tb>span:last-child");if(s.firstChild)return;s.style.width="auto";s.innerHTML=`<button title="Switch browser">${label}</button>`;s.firstChild.onpointerdown=e=>e.stopPropagation();s.firstChild.onclick=fn}
const ytId=v=>(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(v||"")||[])[1];
function openProxyWeb(){openWin("proxy","",900,620,(b,el)=>{
  typeInto(el.querySelector(".tb b"),"OPSEC Proxy",90);
  if(!$("#opcss")){const s=document.createElement("style");s.id="opcss";s.textContent=`
  .op-tabs,.op-nav,.op-marks{display:flex;gap:4px;align-items:center;padding:5px 8px;flex:none;background:#0a141c}.op-tabs,.op-marks{overflow-x:auto}
  .op-tab{display:flex;gap:6px;align-items:center;max-width:180px;flex:0 1 180px;min-width:90px;padding:5px 8px;border-radius:9px 9px 0 0;cursor:pointer;color:var(--mute);font-size:12px}
  .op-tab.on{background:#152836;color:#fff}.op-tab span,.op-marks button{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.op-tab span{flex:1}.op-tab img{width:14px;height:14px}
  .op-nav{background:#152836}.op-nav input{flex:1;min-width:0;border-radius:99px;text-align:center}.op-nav input:focus{text-align:left}
  .op-marks button{font-size:11px;max-width:150px;flex:none}.op-load{height:2px;flex:none}.op-load.on{background:linear-gradient(90deg,transparent,var(--acc),transparent) 0/40% 100% no-repeat;animation:opl 1s linear infinite}@keyframes opl{from{background-position:-70% 0}to{background-position:170% 0}}
  .op-view{flex:1;min-height:0;display:flex;flex-direction:column;position:relative}.op-pane{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column}.op-pane[hidden],.op-menu[hidden]{display:none}
  .op-menu{position:absolute;right:8px;top:0;z-index:5;width:280px;max-height:90%;overflow:auto;background:#101c26;border:1px solid var(--line);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:6px}`;document.head.appendChild(s)}
  b.innerHTML=`<div class="op-tabs"></div><div class="op-nav"><button data-a="back" title="Back">&#8249;</button><button data-a="fwd" title="Forward">&#8250;</button><button data-a="reload" title="Reload">&#8635;</button><button data-a="home" title="Home">&#8962;</button><input list="opsug" placeholder="Search or enter address" aria-label="Address"><datalist id="opsug"></datalist><button data-a="star" title="Bookmark">&#9734;</button><button data-a="shield" title="Privacy shield">&#128737;</button><button data-a="ext" title="Open in new tab">&#8599;</button><button data-a="menu" title="Settings and history">&#8942;</button></div><div class="op-marks"></div><div class="op-load"></div><div class="op-view"><div class="op-menu" hidden></div></div>`;
  const q=s=>b.querySelector(s),input=q("input"),view=q(".op-view"),menu=q(".op-menu"),tabs=[];let cur;
  let sid=LS.get("opsid","");if(!sid){sid=crypto.randomUUID();LS.set("opsid",sid)}
  let engine=LS.get("openg","ddg"),marks=LS.get("opmarks",[]),hist=LS.get("ophist",[]),shield=LS.get("opshield",true);
  const api=async path=>{const r=await fetch("/api/"+path,{headers:{"x-ratos":"1","x-key":"a9e49e9d41745f8c7510a35aa577270e"}});
    if(r.status===401)throw new Error("The browser password in browser.js does not match PROXY_PASSWORD on Render");
    const d=await r.json();if(!r.ok)throw new Error(d.error);return d};
  // privacy shield: strip tracking parameters before a page is requested
  const clean=u=>{if(!shield)return u;const x=new URL(u);[...x.searchParams.keys()].forEach(k=>/^(utm_\w+|fbclid|gclid|msclkid|mc_eid|igshid)$/.test(k)&&x.searchParams.delete(k));return x.href};
  const now=()=>cur.stack[cur.i];
  const paint=()=>{const e=now();input.value=e.v||"";q("[data-a=back]").disabled=cur.i<1;q("[data-a=fwd]").disabled=cur.i>=cur.stack.length-1;q("[data-a=star]").innerHTML=marks.some(m=>m.v===e.v)?"&#9733;":"&#9734;";q(".op-load").classList.toggle("on",!!cur.busy);
    q(".op-tabs").innerHTML=tabs.map((t,n)=>{const v=t.stack[t.i].v||"";let h="";try{if(/^https?:/.test(v))h=new URL(v).origin}catch(_){}return`<div class="op-tab${t===cur?" on":""}" data-t="${n}">${h&&!shield?`<img loading="lazy" referrerpolicy="no-referrer" src="${esc(h)}/favicon.ico" onerror="this.remove()">`:""}<span>${esc(t.title||"New tab")}</span><b data-x="${n}">&times;</b></div>`}).join("")+`<button data-a="new" title="New tab">+</button>`;
    q(".op-marks").innerHTML=marks.map((m,n)=>`<button data-m="${n}">${esc(m.title)}</button>`).join("");q(".op-marks").hidden=!marks.length};
  const remember=(v,title)=>{if(hist[0]?.v===v)hist[0].title=title;else hist.unshift({v,title});hist=hist.slice(0,100);LS.set("ophist",hist)};
  const home=p=>{p.innerHTML=`<div class="start"><h1>OPSEC</h1><p>Search or enter an address above.</p></div>`};
  const render=async t=>{const e=t.stack[t.i],p=t.pane,n=t.n=(t.n||0)+1;t.busy=false;t.title="";
    if(!e.v){home(p);return paint()}
    t.busy=true;paint();
    try{
      if(ytId(e.v)){t.title="YouTube video";t.busy=false;p.innerHTML=`<p class="note">Official YouTube player. It connects directly to YouTube, not through the proxy, so the privacy shield does not cover it.</p><iframe style="height:100%" allow="autoplay;encrypted-media;fullscreen;picture-in-picture" allowfullscreen sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube-nocookie.com/embed/${ytId(e.v)}"></iframe>`}
      else if(/^https?:\/\//.test(e.v)){t.title=new URL(e.v).hostname;const{src}=await api(`token?sid=${sid}&url=${encodeURIComponent(e.v)}`);if(n!==t.n)return;
        p.innerHTML=`<iframe style="height:100%" sandbox="allow-scripts allow-forms allow-modals" allow="fullscreen"></iframe>`;const f=p.firstChild;f.onload=()=>{t.busy=false;t===cur&&paint()};f.src=src}
      else{t.title=e.v;p.innerHTML="<p class='note'>Searching...</p>";
        if(e.engine==="google"){p.innerHTML=`<p class="note">Google results don't display reliably here. <a target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=${encodeURIComponent(e.v)}">Open Google results in a new tab</a></p>`}
        else{const list=await api(`search?engine=${e.engine}&q=${encodeURIComponent(e.v)}`);if(n!==t.n)return;
          const base=e.engine==="bing"?"https://www.bing.com":"https://duckduckgo.com",x=encodeURIComponent(e.v);
          const cats=e.engine==="bing"?[["Images","/images/search?q="],["Videos","/videos/search?q="],["News","/news/search?q="],["Maps","/maps?q="]]:[["Images","/?ia=images&iax=images&q="],["Videos","/?ia=videos&iax=videos&q="],["News","/?ia=news&iar=news&q="],["Maps","/?ia=maps&iaxm=maps&q="]];
          p.innerHTML=`<div class="bar">${cats.map(c=>`<a target="_blank" rel="noopener noreferrer" href="${base+c[1]+x}">${c[0]} &#8599;</a>`).join(" ")}</div>`+(list.map(r=>`<div class="res"><a href="#" data-u="${esc(r.url)}">${esc(r.title)}</a><small>${esc(r.url)}</small><p>${esc(r.snippet)}</p></div>`).join("")||"<p class='note'>No results came back. The search engine may be limiting this server; try the other engine.</p>")}
        t.busy=false}
    }catch(err){t.busy=false;p.innerHTML=`<p class="note">Couldn't load: ${esc(err.message)}. Press reload to try again.</p>`}
    t===cur&&paint()};
  const nav=(entry,t=cur)=>{t.stack.splice(t.i+1);t.stack.push(entry);t.i++;if(entry.v)remember(entry.v,entry.v);render(t)};
  const open=v=>{v=v.trim();if(!v)return;if(/^https?:\/\//i.test(v)||/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?([\/?#]\S*)?$/i.test(v)){try{nav({v:clean(new URL(/^https?:/i.test(v)?v:"https://"+v).href)})}catch(_){}}else if(engine==="lite")nav({v:"https://lite.duckduckgo.com/lite/?q="+encodeURIComponent(v)});else nav({v,engine})};
  const show=t=>{cur=t;tabs.forEach(x=>x.pane.hidden=x!==t);paint()};
  const add=v=>{if(tabs.length>=12)return;const t={stack:[{v:""}],i:0,pane:document.createElement("div")};t.pane.className="op-pane";view.appendChild(t.pane);tabs.push(t);home(t.pane);show(t);if(v)open(v)};
  const close=n=>{const[t]=tabs.splice(n,1);t.pane.remove();if(!tabs.length)add();else show(t===cur?tabs[Math.max(0,n-1)]:cur)};
  const drawMenu=()=>{menu.innerHTML=`<label class="f">Search engine<select>${[["ddg","DuckDuckGo"],["lite","DuckDuckGo Lite"],["bing","Bing"],["google","Google (new tab)"]].map(([v,l])=>`<option value="${v}"${v===engine?" selected":""}>${l}</option>`).join("")}</select></label><button data-a="shieldt">Privacy shield: ${shield?"on":"off"}</button><small class="note">Shield removes tracking parameters and site icons. It is not a full ad blocker or a VPN.</small><button data-a="clear">Clear history</button>`+hist.slice(0,30).map((h,n)=>`<a href="#" data-h="${n}">${esc(h.title)}</a>`).join("");menu.querySelector("select").onchange=e=>{engine=e.target.value;LS.set("openg",engine)}};
  b.onclick=e=>{const d=e.target.closest("[data-a],[data-x],[data-t],[data-m],[data-u],[data-h]")?.dataset;if(!d)return;e.preventDefault();const a=d.a;
    if(d.x!==undefined)return close(+d.x);if(d.t!==undefined)return show(tabs[+d.t]);if(d.m!==undefined)return nav({v:marks[+d.m].v,engine});if(d.u)return open(d.u);if(d.h!==undefined){menu.hidden=true;return nav({v:hist[+d.h].v,engine})}
    const v=now().v;
    if(a==="new")add();else if(a==="home")nav({v:""});else if(a==="reload")render(cur);
    else if(a==="back"&&cur.i>0){cur.i--;render(cur)}else if(a==="fwd"&&cur.i<cur.stack.length-1){cur.i++;render(cur)}
    else if(a==="star"&&v){marks=marks.some(m=>m.v===v)?marks.filter(m=>m.v!==v):[...marks,{v,title:cur.title||v}];LS.set("opmarks",marks);paint()}
    else if(a==="ext"){const u=!v?"https://duckduckgo.com":/^https?:/.test(v)?v:"https://duckduckgo.com/?q="+encodeURIComponent(v);window.open(u,"_blank","noopener")}
    else if(a==="menu"||a==="shield"){menu.hidden=!menu.hidden;drawMenu()}
    else if(a==="shieldt"){shield=!shield;LS.set("opshield",shield);drawMenu();paint()}
    else if(a==="clear"){hist=[];LS.set("ophist",hist);drawMenu()}};
  input.onkeydown=e=>{if(e.key==="Enter"){open(input.value);input.blur()}};
  let timer;input.oninput=()=>{clearTimeout(timer);const v=input.value;if(v.length<2||/^https?:/.test(v))return;timer=setTimeout(async()=>{try{const s=await api("suggest?q="+encodeURIComponent(v));q("#opsug").innerHTML=s.map(x=>`<option value="${esc(x)}">`).join("")}catch(_){}},250)};
  const onMsg=e=>{if(!el.isConnected)return removeEventListener("message",onMsg);const d=e.data,t=tabs.find(t=>t.pane.querySelector("iframe")?.contentWindow===e.source);if(!t||!d||d.ratos!==1)return;
    const v=t.stack[t.i].v;
    if(d.type==="external")return void window.open(v,"_blank","noopener");
    if(!/^https?:\/\//.test(d.url||""))return;
    if(d.type==="open"){const x=new URL(d.url);if(/(^|\.)duckduckgo\.com$/.test(x.hostname)&&x.searchParams.get("uddg"))d.url=x.searchParams.get("uddg");if(!/^https?:/.test(d.url))return;d.tab?add(d.url):nav({v:clean(d.url)},t)}
    else if(d.type==="redirect"){t.stack[t.i]={v:d.url};render(t)}
    else if(d.type==="page"){t.stack[t.i]={v:d.url};t.title=String(d.title||new URL(d.url).hostname).slice(0,80);t.busy=false;remember(d.url,t.title);if(ytId(d.url))return void render(t);t===cur?paint():0}};
  addEventListener("message",onMsg);
  add();input.focus();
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
