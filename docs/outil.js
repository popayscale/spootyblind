const $=id=>document.getElementById(id);
const MODE=new URLSearchParams(location.search).get("mode")==="quiz"?"quiz":"mix",QUIZ=MODE==="quiz";
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const mix=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
const info=t=>$("info").textContent=t;
// Chaque outil garde ses propres scores
const scores={global:load(MODE+"_global",{}),game:load(MODE+"_game",{})};
const S={queue:[],index:-1,item:null,open:false};let spotifyApi,timer,later;
window.onSpotifyIframeApiReady=a=>spotifyApi=a;
function levenshtein(a,b){let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const c=[i];for(let j=1;j<=b.length;j++)c[j]=Math.min(c[j-1]+1,p[j]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c;}return p[b.length];}
// Mots utiles : sans accents, ponctuation ni articles
const words=s=>{const all=(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").split(/[^a-z0-9]+/).filter(Boolean);const k=all.filter(w=>!/^(the|le|la|les|l|and|et)$/.test(w));return k.length?k:all;};
function matches(guess,target){
  const g=words(guess),t=words(target),b=t.join("");if(!g.length||!b)return false;
  const level=$("tolerance").value;const max=level==="strict"||b.length<=3||/^\d+$/.test(b)?0:Math.max(1,Math.floor(b.length*(level==="large"?.3:.15)));
  // La réponse peut être au milieu d'une phrase : « je dirais Daft Punk »
  for(let i=0;i<g.length;i++)for(let n=1;n<=t.length+1&&i+n<=g.length;n++)if(levenshtein(g.slice(i,i+n).join(""),b)<=max)return true;
  return false;
}

/* Préparation */
async function getQuestions(params){
  const r=await fetch("https://quizzapi.jomoreschi.fr/api/v2/quiz?"+new URLSearchParams(params));
  if(!r.ok)throw new Error("base de questions injoignable, vérifiez Internet");
  return (await r.json()).quizzes||[];
}
async function loadThemes(){
  try{
    const names=[...new Set((await getQuestions({limit:1000})).map(q=>q.category))].sort();
    $("themes").innerHTML=names.map(n=>`<label><input type="checkbox" value="${esc(n)}"> ${esc(n.replace(/_/g," "))}</label>`).join("");
  }catch(e){info(e.message);}
}
async function buildQuiz(){
  const themes=[...document.querySelectorAll("#themes input:checked")].map(i=>i.value),level=$("level").value,seen=new Set(load("quiz_seen",[]));
  const lists=await Promise.all((themes.length?themes:[""]).map(c=>getQuestions({limit:1000,...(c&&{category:c}),...(level&&{difficulty:level})})));
  const fresh=new Map(lists.flat().map(q=>[q.id||q._id||q.question,q]).filter(([id])=>!seen.has(id)));
  return mix([...fresh]).map(([id,q])=>({id,type:"text",q:q.question,answers:[{label:"Réponse",value:q.answer}],options:$("choices").checked?mix([q.answer,...q.badAnswers]):null}));
}
const media=(type,src,parts)=>{
  const names=parts.filter(Boolean),labels=names.length>1?["Titre","Artiste"]:["Réponse"];
  return{type,src,q:type==="image"?"Que voyez-vous ?":"Qu’est-ce qu’on écoute ?",answers:names.slice(0,2).map((value,i)=>({label:labels[i],value}))};
};
async function buildMix(){
  const items=[],bad=[];save("mix_list",$("list").value);
  for(const [n,line] of $("list").value.split(/\r?\n/).entries()){
    const p=line.split(line.includes("\t")?/\t/:/\s*[;|]\s*/).map(s=>s.trim().replace(/^"|"$/g,"")),src=p[0];if(!src)continue;
    const sp=src.match(/spotify\.com\/.*?(track|playlist|album)\/([A-Za-z0-9]{22})/),yt=src.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*?v=|shorts\/|embed\/))([\w-]{11})/);
    let item;
    try{
      if(sp){
        const t=p[1]?{uri:"spotify:track:"+sp[2],title:p[1],artist:p[2]||""}:sp[1]==="track"?(await tracksFromText(src)).tracks[0]:null;
        if(!t)throw 0;items.push(media("spotify",t.uri,[t.title,t.artist]));continue;}
      if(yt){let names=p.slice(1).filter(Boolean);
        if(!names.length){const d=await (await fetch("https://noembed.com/embed?url="+encodeURIComponent("https://youtu.be/"+yt[1]))).json(),parts=d.title.replace(/\(.*?\)|\[.*?\]/g,"").split(/ [-–|] /);names=parts.length>1?[parts[1].trim(),parts[0].trim()]:[parts[0].trim()];}
        item=media("youtube",yt[1],names);}
      else if(/^([a-z]:[\\/]|\\\\)/i.test(src))throw 0; // fichiers du PC non pris en charge
      else if(/^https?:/.test(src))item=media(/\.(mp3|ogg|wav|m4a)(\?|$)/i.test(src)?"audio":/\.(png|jpe?g|gif|webp)(\?|$)/i.test(src)?"image":"",src,p.slice(1));
      else item={type:"text",q:src,answers:p[1]?[{label:"Réponse",value:p[1]}]:[]};
      if(!item.type||!item.answers.length)throw 0;
      items.push(item);
    }catch{bad.push(n+1);}
  }
  info(bad.length?"Lignes ignorées : "+bad.join(", "):"");
  return mix(items);
}
/* Manches */
const hidden=t=>["youtube","spotify","audio"].includes(t);
function mount(){
  const m=$("media"),it=S.item;m.innerHTML="";if(!it||it.type==="text")return;
  if(it.type==="image")m.innerHTML=`<img alt="" src="${esc(it.src)}">`;
  if(it.type==="audio")m.innerHTML=`<audio autoplay controls src="${esc(it.src)}"></audio>`;
  if(it.type==="audio")m.firstChild.onerror=()=>info("Son illisible : vérifiez le lien.");
  if(it.type==="youtube")m.innerHTML=`<iframe allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin" src="https://www.youtube.com/embed/${it.src}?autoplay=1&enablejsapi=1"></iframe>`;
  if(it.type==="spotify"){const slot=document.createElement("div");m.append(slot);
    if(!spotifyApi)return info("Lecteur Spotify en chargement : cliquez sur Relancer.");
    spotifyApi.createController(slot,{uri:it.src,width:"100%",height:152},c=>{S.spotify=c;c.addListener("ready",()=>{if(!S.paused)c.play();});c.play();});}
  if(S.open&&hidden(it.type))m.insertAdjacentHTML("beforeend",'<div class="cover">♫</div>');
}
function show(){
  clearTimeout(later);clearInterval(timer);
  const it=S.item=S.queue[++S.index];
  S.spotify=null;S.paused=false;$("pause").textContent="⏸ Pause";
  if(!it){S.open=false;$("media").innerHTML="";$("question").textContent="Partie terminée !";$("options").innerHTML=$("solution").textContent="";return podium("game");}
  const limit=QUIZ?Math.max(0,+$("qseconds").value||0):+$("seconds").value||20;
  $("track").classList.toggle("hidden",!limit);$("bar").style.width="0";
  Object.assign(S,{open:true,found:{},tried:new Set(),left:limit,total:limit});
  if(QUIZ){save("quiz_seen",[...load("quiz_seen",[]),it.id]);}
  $("question").textContent=it.q;$("solution").textContent="";
  $("options").innerHTML=(it.options||[]).map((o,i)=>`<div>${"ABCD"[i]}. ${esc(o)}</div>`).join("");
  const label=()=>{$("progress").textContent=`${S.index+1} / ${S.queue.length}`+(limit?` · ${Math.ceil(S.left)} s`:"");if(limit)$("bar").style.width=(1-S.left/S.total)*100+"%";};
  label();mount();
  if(limit){let last=performance.now();timer=setInterval(()=>{const now=performance.now();if(!S.paused){S.left=Math.max(0,S.left-(now-last)/1000);label();if(!S.left)reveal();}last=now;},100);}
}
function reveal(){
  if(!S.open)return;S.open=false;clearInterval(timer);
  document.querySelector(".cover")?.remove();
  $("solution").textContent=S.item.answers.map(a=>a.value).join(" · ");
  if(S.item.options)$("options").children[S.item.options.indexOf(S.item.answers[0].value)]?.classList.add("good");
  if(!S.paused)later=setTimeout(show,6000);
}
function setPause(on){
  S.paused=on;$("pause").textContent=on?"▶ Reprendre":"⏸ Pause";
  const t=S.item?.type,el=$("media").querySelector("iframe,audio");
  if(t==="audio"&&el)on?el.pause():el.play();
  if(t==="youtube"&&el)el.contentWindow.postMessage(JSON.stringify({event:"command",func:on?"pauseVideo":"playVideo",args:[]}),"*");
  if(t==="spotify")on?S.spotify?.pause():S.spotify?.resume();
  if(!S.open&&S.item){clearTimeout(later);if(!on)later=setTimeout(show,3000);}
}
/* Réponses : quiz = 1 point au premier ; mélange = 5, puis 2, puis 1 après 60 % */
function answer(user,msg){
  const it=S.item;if(!S.open||(QUIZ&&S.paused))return false;
  let pts=0;
  if(QUIZ){
    const good=it.answers[0].value;let ok;
    if(it.options){
      const letter=msg.trim().match(/^[a-d]$/i),same=o=>words(o).join("")===words(msg).join("");
      const pick=letter?it.options["abcd".indexOf(msg.trim().toLowerCase())]:it.options.find(same)||it.options.find(o=>matches(msg,o));
      if(!pick||S.tried.has(user))return false;S.tried.add(user);ok=pick===good;
    }else ok=matches(msg,good);
    if(!ok)return false;pts=1;
  }else{
    const f=S.found[user]||={},hit=it.answers.filter(a=>a.value.split(/[\/,]/).concat(a.value).some(v=>matches(msg,v)));
    if(!hit.length)return false;
    let firsts=0;S.first=S.first?.item===it?S.first:{item:it};
    for(const a of hit){if(f[a.label])continue;f[a.label]=true;
      if(!S.first[a.label]){S.first[a.label]=user;pts+=5;firsts++;}else pts+=S.left/S.total<.4?1:2;}
    if(firsts===2)pts+=5;
    if(!pts)return true;
  }
  for(const k in scores){scores[k][user]=(scores[k][user]||0)+pts;save(MODE+"_"+k,scores[k]);}
  render();praise(user,"+"+pts);logFind(MODE,{user,channel:$("channel").value.trim().replace(/^.*twitch\.tv\/|^#|\/.*$/g,"").toLowerCase(),label:QUIZ?it.q:it.answers.map(a=>a.value).join(" – "),pts});if(QUIZ){reveal();$("solution").textContent+=` : point pour ${user} !`;}
  return true;
}
const ranking=k=>Object.entries(scores[k]).sort((a,b)=>b[1]-a[1]);
function render(){
  $("scores").innerHTML=ranking($("view").value).map(([u,p],i)=>`<tr><td>${i+1}. ${esc(u)}</td><td>${p}</td><td><button data-u="${esc(u)}" data-d="-1">−1</button> <button data-u="${esc(u)}" data-d="1">+1</button></td></tr>`).join("")||'<tr><td>Aucun score</td></tr>';
}
function podium(k){
  const top=ranking(k).slice(0,3);if(!top.length)return info("Aucun score pour le podium.");
  $("podiumTitle").textContent=k==="game"?"Podium de la partie":"Podium général";
  $("steps").innerHTML=[1,0,2].filter(i=>top[i]).map(i=>`<div class="step p${i+1}"><span>${["🥇","🥈","🥉"][i]}</span><b>${esc(top[i][0])}</b><div>${top[i][1]} pts</div></div>`).join("");
  $("podium").classList.remove("hidden");
}
/* Chat Twitch, en lecture seule */
let ws;
function connect(){
  const channel=$("channel").value.trim().replace(/^.*twitch\.tv\/|^#|\/$/g,"").toLowerCase();if(!channel)return;
  localStorage.setItem("bt_channel",channel);
  const old=ws;ws=null;old?.close();clearTimeout(S.join);info("Connexion au chat…");S.join=setTimeout(()=>info("Chat introuvable : vérifiez le nom de la chaîne et votre connexion."),8000);const sock=ws=new WebSocket("wss://irc-ws.chat.twitch.tv:443");
  const state=ok=>{if(ok){clearTimeout(S.join);info("✅ Le chat de « "+channel+" » est disponible.");}$("chatState").textContent=ok?"Chat connecté":"Chat déconnecté";$("chatState").className="pill "+(ok?"ok":"muted");};
  sock.onopen=()=>{sock.send("CAP REQ :twitch.tv/tags");sock.send("NICK justinfan"+Math.floor(Math.random()*90000+10000));sock.send("JOIN #"+channel);};
  sock.onmessage=e=>{for(const line of e.data.split("\r\n")){
    if(line.startsWith("PING")){sock.send("PONG :tmi.twitch.tv");continue;}
    if(line.includes(" 366 "))state(true);
    const m=line.match(/^(?:@(\S+) )?:([^!\s]+)!\S+ PRIVMSG #\S+ :(.*)$/);if(!m)continue;
    const user=/display-name=([^;]+)/.exec(m[1]||"")?.[1]||m[2],good=answer(user,m[3]),box=$("chat");
    box.insertAdjacentHTML("beforeend",`<div><b>${esc(user)}</b> ${good?"✔":esc(m[3])}</div>`);
    while(box.children.length>300)box.firstChild.remove();box.parentElement.scrollTop=1e9;
  }};
  sock.onclose=()=>{if(ws!==sock)return;state(false);setTimeout(()=>{if(ws===sock)connect();},5000);};
}
/* Boutons */
/* Lancement, historique et remélange */
const past=()=>load(MODE+"_history",[]);
function renderPast(){$("past").innerHTML=past().map((h,i)=>`<option value="${i}">${esc(h.name)}</option>`).join("")||'<option value="">Aucune partie enregistrée</option>';}
function remember(entry){
  const key=JSON.stringify(entry.data);
  save(MODE+"_history",[entry,...past().filter(h=>JSON.stringify(h.data)!==key)].slice(0,20));renderPast();
}
function play(all,want){
  S.all=all;S.queue=all.slice(0,want);S.index=-1;scores.game={};save(MODE+"_game",{});render();
  clearTimeout(later);clearInterval(timer);clearTimeout(S.counter);
  S.open=false;S.item=null;$("media").innerHTML="";countdown(5);
}
function countdown(n){
  $("countdown").classList.toggle("hidden",!n);
  if(!n)return show();
  $("countValue").textContent=n;S.counter=setTimeout(countdown,1000,n-1);
}
$("start").onclick=async()=>{
  $("start").disabled=true;info("Préparation…");
  try{
    const all=await (QUIZ?buildQuiz():buildMix()),want=+$("count").value||10;
    if(!all.length)info(QUIZ?"Plus de question inédite pour ce choix : changez de thème ou de difficulté.":"Aucun élément reconnu. "+$("info").textContent);
    else{
      const date=new Date().toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"});
      remember(QUIZ?{name:`${date} · ${Math.min(want,all.length)} questions`,data:all.slice(0,want)}:{name:`${date} · ${all.length} éléments`,data:$("list").value});
      if(QUIZ)info(all.length<want?`Seulement ${all.length} disponibles.`:"");
      play(all,want);
    }
  }catch(e){info("Erreur : "+e.message);}
  $("start").disabled=false;
};
$("again").onclick=async()=>{
  const h=past()[$("past").value];if(!h)return;
  if(QUIZ)return play(mix([...h.data]),h.data.length);
  $("list").value=h.data;save("mix_list",h.data);$("start").click();
};
// En cours de partie : seuls les éléments à venir changent ; sinon on rejoue dans un autre ordre
$("shuffle").onclick=()=>{
  if(!S.all)return info("Lancez d’abord une partie.");
  if(!S.item)return play(mix([...S.all]),S.queue.length);
  const done=S.queue.slice(0,S.index+1),rest=mix(S.all.filter(x=>!done.includes(x))).slice(0,S.queue.length-done.length);
  if(!rest.length)return info("Plus rien à mélanger.");
  S.queue=[...done,...rest];info("Suite mélangée.");
};
$("export").onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([$("list").value],{type:"text/plain"}));a.download="ma-liste.txt";a.click();};
renderPast();
$("next").onclick=()=>{if(S.item)show();};
$("reveal").onclick=reveal;$("replay").onclick=()=>{setPause(false);mount();};$("pause").onclick=()=>{if(S.item)setPause(!S.paused);};$("connect").onclick=connect;
$("view").onchange=render;
$("scores").onclick=e=>{const {u,d}=e.target.dataset;if(!u)return;const k=$("view").value;scores[k][u]=Math.max(0,scores[k][u]+ +d);save(MODE+"_"+k,scores[k]);render();};
$("podiumBtn").onclick=()=>podium($("view").value);$("close").onclick=()=>$("podium").classList.add("hidden");
let armed=0;
$("clear").onclick=()=>{if(Date.now()-armed>3000){armed=Date.now();return info("Cliquez encore sur Effacer pour confirmer.");}const k=$("view").value;scores[k]={};save(MODE+"_"+k,{});armed=0;info("");render();};
$("forget").onclick=()=>{save("quiz_seen",[]);info("Les questions peuvent de nouveau sortir.");};
$("file").onchange=async e=>{const f=e.target.files[0];if(f)$("list").value=await f.text();};
$("name").textContent=QUIZ?"Quiz du chat":"Blind test mélangé";
$(QUIZ?"mixSetup":"quizSetup").classList.add("hidden");
$("replay").classList.toggle("hidden",QUIZ);$("track").classList.add("hidden");
$("qseconds").value=localStorage.getItem("quiz_seconds")||0;$("qseconds").onchange=()=>localStorage.setItem("quiz_seconds",$("qseconds").value);
$("list").value=load("mix_list","");$("channel").value=localStorage.getItem("bt_channel")||"";
render();if($("channel").value)connect();if(QUIZ)loadThemes();

dataButtons(MODE,document.querySelector(".bar"),()=>readList(MODE+"_log"),"bonnes réponses");

const clean=t=>(t||"").replace(/[;|\t\r\n]+/g,",");
const asLine=t=>`https://open.spotify.com/track/${t.uri.split(":")[2]} ; ${clean(t.title)}${t.artist?" ; "+clean(t.artist):""}`;
function appendLines(lines){
  const old=$("list").value.trim().split("\n").filter(Boolean),fresh=lines.filter(l=>!old.includes(l));
  $("list").value=[...old,...fresh].join("\n");save("mix_list",$("list").value);
  info(`${fresh.length} titre(s) ajouté(s), ${old.length+fresh.length} ligne(s) dans la liste.`);
}
$("addList").onclick=async()=>{
  const text=$("addLink").value,yt=text.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*?v=|shorts\/|embed\/))([\w-]{11})/);
  if(!trackIds(text).length&&!yt)return info("Collez des liens de titres Spotify (Ctrl+A puis Ctrl+C dans la playlist) ou un lien YouTube.");
  $("addList").disabled=true;info("Lecture…");
  try{
    let lines=(await tracksFromText(text,info)).tracks.map(asLine);
    if(yt){
      const d=await (await fetch("https://noembed.com/embed?url="+encodeURIComponent("https://youtu.be/"+yt[1]))).json();
      if(!d.title)throw new Error("titre introuvable, écrivez : lien ; Titre ; Artiste");
      const p=d.title.replace(/\(.*?\)|\[.*?\]/g,"").split(/ [-–|] /);
      lines.push(`https://youtu.be/${yt[1]} ; ${clean(p[1]||p[0]).trim()}${p[1]?" ; "+clean(p[0]).trim():""}`);
    }
    appendLines(lines);$("addLink").value="";
  }catch(e){info("Problème : "+e.message);}
  $("addList").disabled=false;
};
$("file").onchange=async e=>{
  if(!e.target.files[0])return;
  const text=await e.target.files[0].text(),csv=tracksFromCsv(text);
  if(csv.length)appendLines(csv.map(asLine));else{$("list").value=text;save("mix_list",text);}
  e.target.value="";
};
