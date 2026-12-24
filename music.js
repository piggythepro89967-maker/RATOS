// RatMusic: the shittify song list, played through YouTube's official embedded player.
function openRatMusic(){openWin("music","RatMusic",920,620,(b,el)=>{
  if(!$("#rmcss")){const s=document.createElement("style");s.id="rmcss";s.textContent=`
  .rm{flex:1;min-height:0;display:grid;grid-template-columns:170px 1fr;grid-template-rows:1fr auto}
  .rm nav{overflow:auto;padding:8px;background:#0a141c;display:flex;flex-direction:column;gap:4px}.rm nav button{text-align:left}
  .rm main{display:flex;flex-direction:column;min-height:0}.rm-list{overflow:auto;flex:1;padding:0 8px}
  .rm-row{display:grid;grid-template-columns:40px 1fr auto auto;gap:10px;align-items:center;padding:5px;border-radius:8px;cursor:pointer}
  .rm-row:hover,.rm-row.on{background:#152836}.rm-row img{width:40px;height:40px;object-fit:cover;border-radius:5px}.rm-row small{display:block;color:var(--mute)}.rm-row.on b{color:var(--acc)}
  .rm footer{grid-column:1/3;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px;background:#0a141c;border-top:1px solid var(--line)}
  .rm footer iframe{width:356px;height:200px;border:0;flex:none;background:#000}.rm footer span{flex:1;min-width:120px}
  @media(max-width:700px){.rm{grid-template-columns:1fr}.rm nav{flex-direction:row;grid-column:1}.rm footer{grid-column:1}}`;document.head.appendChild(s)}
  b.innerHTML=`<div class="rm"><nav></nav><main><div class="bar"><input placeholder="Search songs, artists or albums" aria-label="Search music"></div><div class="rm-list"><p class="note">Loading library...</p></div></main>
  <footer><iframe title="YouTube player" allow="autoplay;encrypted-media;fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe><span>Pick a song</span><button data-a="prev">Previous</button><button data-a="next">Next</button><button data-a="shuf">Shuffle: off</button><button data-a="rep">Repeat: off</button></footer></div>`;
  const q=s=>b.querySelector(s),frame=q("iframe"),list=q(".rm-list"),search=q("input");
  let songs=[],by={},shown=[],queue=[],at=-1,view="all",limit=200,shuf=false,rep=false,done=false;
  let pl=LS.get("ratmusic",{Liked:[]});const save=()=>LS.set("ratmusic",pl);
  const thumb=id=>`https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
  const nav=()=>{q("nav").innerHTML=`<button data-v="all">All songs</button><button data-v="artists">Artists</button><button data-v="albums">Albums</button>`+Object.keys(pl).map(n=>`<button data-v="p:${esc(n)}">${esc(n)} (${pl[n].length})</button>`).join("")+`<button data-a="newpl">New playlist</button>`};
  const draw=()=>{const s=search.value.trim().toLowerCase(),[k,...r]=view.split(":"),name=r.join(":");
    if(!s&&(view==="artists"||view==="albums")){const i=view==="artists"?2:3;list.innerHTML=[...new Set(songs.map(x=>x[i]))].filter(x=>x!=="single").sort((a,b)=>a.localeCompare(b)).map(x=>`<div class="rm-row" data-g="${i}:${esc(x)}"><span></span><b>${esc(x)}</b></div>`).join("");return}
    shown=k==="p"?(pl[name]||[]).map(id=>by[id]).filter(Boolean):k==="2"||k==="3"?songs.filter(x=>x[k]===name):songs;
    if(s)shown=songs.filter(x=>(x[1]+" "+x[2]+" "+x[3]).toLowerCase().includes(s));
    list.innerHTML=shown.slice(0,limit).map((x,n)=>`<div class="rm-row${queue[at]?.[0]===x[0]?" on":""}" data-n="${n}" tabindex="0"><img loading="lazy" alt="" src="${thumb(x[0])}"><span><b>${esc(x[1])}</b><small>${esc(x[2])}</small></span><button data-like="${x[0]}" title="Like">${pl.Liked.includes(x[0])?"&#9829;":"&#9825;"}</button><button data-add="${x[0]}" title="${k==="p"?"Remove from playlist":"Add to playlist"}">${k==="p"?"&times;":"+"}</button></div>`).join("")+(shown.length>limit?`<button data-a="more">Show more</button>`:"")||"<p class='note'>Nothing here yet. Add songs with + or the heart.</p>"};
  const play=n=>{if(!queue.length)return;at=(n+queue.length)%queue.length;const x=queue[at];done=false;
    frame.src=`https://www.youtube.com/embed/${x[0]}?autoplay=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;q("footer span").textContent=x[1]+" by "+x[2];draw()};
  const next=()=>play(shuf?Math.floor(Math.random()*queue.length):at+1);
  // ask the player to report its state so the next song can start by itself
  frame.onload=()=>frame.contentWindow.postMessage(JSON.stringify({event:"listening",id:1}),"https://www.youtube.com");
  const onMsg=e=>{if(!el.isConnected)return removeEventListener("message",onMsg);if(e.source!==frame.contentWindow||e.origin!=="https://www.youtube.com")return;
    let d;try{d=JSON.parse(e.data)}catch(_){return}const st=d.info?.playerState??(d.event==="onStateChange"?d.info:undefined);
    if(st===0&&!done){done=true;rep?play(at):next()}};
  addEventListener("message",onMsg);
  b.onclick=async e=>{const t=e.target.closest("button,[data-n],[data-g]");if(!t)return;const d=t.dataset;
    if(d.v){view=d.v;search.value="";limit=200;draw()}else if(d.g){view=d.g;draw()}
    else if(d.like){const i=pl.Liked.indexOf(d.like);i<0?pl.Liked.push(d.like):pl.Liked.splice(i,1);save();nav();draw()}
    else if(d.add){if(view.startsWith("p:")){const a=pl[view.slice(2)];a.splice(a.indexOf(d.add),1)}else{const n=await osPrompt("Add to which playlist?",Object.keys(pl)[1]||"My playlist","Type a new name to make a new playlist.","Add");if(!n||n==="__proto__")return;pl[n]=pl[n]||[];if(!pl[n].includes(d.add))pl[n].push(d.add)}save();nav();draw()}
    else if(d.n!==undefined){queue=shown.slice();play(+d.n)}
    else if(d.a==="newpl"){const n=await osPrompt("Name the playlist","","","Create");if(n&&n!=="__proto__"){pl[n]=pl[n]||[];save();nav()}}
    else if(d.a==="more"){limit+=200;draw()}else if(d.a==="next")next();else if(d.a==="prev")play(at-1);
    else if(d.a==="shuf"){shuf=!shuf;t.textContent="Shuffle: "+(shuf?"on":"off")}else if(d.a==="rep"){rep=!rep;t.textContent="Repeat: "+(rep?"on":"off")}};
  search.oninput=()=>{limit=200;draw()};nav();
  fetch("/music.json").then(r=>r.json()).then(d=>{songs=d;d.forEach(x=>by[x[0]]=x);draw()}).catch(()=>list.innerHTML="<p class='note'>Couldn't load the library. Close RatMusic and open it again.</p>");
})}
