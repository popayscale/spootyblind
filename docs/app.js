const $=id=>document.getElementById(id);
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const state={lists:load("bt_lists",{}),game:load("bt_game",{date:Date.now(),scores:{}}),history:load("bt_history",[]),queue:load("bt_queue",[]),scores:load("bt_scores2",{}),
  index:-1,current:null,revealed:true,waiting:false,paused:false,elapsed:0,duration:30,
  answers:[],found:{},messages:0,ws:null,controller:null,last:0,next:null,startedAt:0};

/* ---------- Listes Spotify (sans compte) ---------- */
const setStatus=s=>$("importStatus").textContent=s;
// Titres des listes cochées, sans doublons
const selected=()=>[...new Map(Object.values(state.lists).filter(l=>l.on).flatMap(l=>l.tracks.map(t=>[t.uri,t]))).values()];
function addSaved(tracks){
  Object.values(state.lists).forEach(l=>l.on=false);
  state.lists["liste:"+Date.now()]={name:"Liste du "+new Date().toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"}),tracks,on:true};
  state.shuffled=false;save("bt_lists",state.lists);renderCount();
}
async function importLinks(){
  const text=$("spotifyLinks").value;
  if(!trackIds(text).length)return setStatus("Collez des liens de titres (un lien de playlist seul ne suffit pas sur le web).");
  $("importBtn").disabled=true;
  const{tracks,failed}=await tracksFromText(text,setStatus);
  if(tracks.length){addSaved(tracks);$("spotifyLinks").value="";}
  $("importBtn").disabled=false;
  setStatus(`${tracks.length} titre(s) ajouté(s)${failed?`, ${failed} illisible(s)`:""}. Artistes non fournis : seuls les titres comptent, sauf avec un fichier CSV.`);
}
$("csvFile").onchange=async e=>{
  const tracks=e.target.files[0]?tracksFromCsv(await e.target.files[0].text()):[];
  if(tracks.length)addSaved(tracks);
  setStatus(tracks.length?`${tracks.length} titres importés avec les artistes.`:"Fichier non reconnu : colonnes Track URI et Track Name attendues.");
  e.target.value="";
};
function renderLists(){
  $("lists").innerHTML=Object.entries(state.lists).map(([k,l])=>`<div class="saved"><label><input type="checkbox" data-on="${esc(k)}"${l.on?" checked":""}> ${esc(l.name)} <small>(${l.tracks.length} titres)</small></label><button class="text-btn" data-del="${esc(k)}">Supprimer</button></div>`).join("")||'<div class="small-note">Aucune playlist enregistrée.</div>';
}
function pickTracks(){
  const all=selected();if(!all.length){state.queue=[];return setStatus("Cochez ou ajoutez au moins une playlist.");}
  for(let i=all.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[all[i],all[j]]=[all[j],all[i]];}
  clearTimeout(state.next);state.queue=all.slice(0,Math.max(1,+$("roundLimit").value||15));state.index=-1;state.current=null;state.revealed=true;
  state.controller?.pause();save("bt_queue",state.queue);renderCount();setStatus(`${state.queue.length} titres tirés pour la partie.`);
}
function renderCount(){renderLists();$("trackCount").textContent=`${selected().length} titres sélectionnés`;}

/* ---------- Lecteur (API iFrame Spotify) ---------- */
let spotifyApi;
const playIcon=on=>$("playPauseBtn").textContent=on?"⏸":"▶";
function createPlayer(uri){
  const slot=document.createElement("div");$("spotifyEmbed")?.remove();slot.id="spotifyEmbed";document.querySelector(".embed-wrap").prepend(slot);
  state.controller=null;
  spotifyApi.createController(slot,{width:"100%",height:152,...(uri&&{uri})},c=>{
    state.controller=c;
    c.addListener("ready",()=>{if(state.current&&!state.paused&&!state.playing)c.play();});
    c.addListener("playback_update",({data})=>{
      if(c!==state.controller||!state.current||Date.now()-state.startedAt<800)return;
      state.playing=!data.isPaused&&!data.isBuffering;
      if(state.playing){state.paused=false;playIcon(true);if(state.waiting){state.waiting=false;state.last=performance.now();}}
      else if(data.isPaused){
        playIcon(false);
        if(!state.waiting&&!state.paused&&!state.revealed&&!state.cutNotice&&state.elapsed>3&&state.elapsed<state.duration-2){state.cutNotice=true;notify(`⚠️ Spotify semble avoir coupé l'extrait à ${Math.round(state.elapsed)} s. Réduisez la durée dans Réglages.`);}
      }
      // Fin de l'extrait ou du morceau avant la fin du chrono
      if(!state.waiting&&data.duration>0&&data.position>=data.duration-600)finish();
    });
  });
}
window.onSpotifyIframeApiReady=api=>{spotifyApi=api;createPlayer();};
// Relance en 3 essais : reprise, rechargement du titre, puis lecteur neuf
function relaunch(){
  const round=state.index,uri=state.current.uri,stuck=()=>state.current&&state.index===round&&!state.playing&&!state.paused;
  clearTimeout(state.retry1);clearTimeout(state.retry2);clearTimeout(state.retry3);
  state.controller?.resume();
  state.retry1=setTimeout(()=>{if(stuck()){state.controller?.loadUri(uri);state.controller?.play();}},1200);
  state.retry2=setTimeout(()=>{if(stuck()){state.startedAt=Date.now();createPlayer(uri);}},4000);
  state.retry3=setTimeout(()=>{if(stuck()){playIcon(false);notify("⚠️ Spotify ne répond pas : cliquez de nouveau sur ▶ ou sur « Passer le titre ».");}},9000);
}
const mask=on=>$("mask").classList.toggle("hidden",!on);
function startRound(){
  if(state.counting)return;
  clearTimeout(state.next);
  if(!state.queue.length)pickTracks();
  if(!state.queue.length)return;
  if(!state.controller)return setStatus("Le lecteur Spotify charge encore, réessayez dans un instant.");
  if(++state.index>=state.queue.length)return endGame();
  const t=state.current=state.queue[state.index];
  Object.assign(state,{elapsed:0,duration:Math.max(5,+$("listenDuration").value||30),answers:[],found:{},first:{},cutNotice:false,revealed:false,waiting:true,paused:false,playing:false,done:false,startedAt:Date.now()});
  mask(true);$("answerReveal").classList.add("hidden");
  $("roundState").textContent="EN COURS";$("gameStatus").textContent="Écoute en cours";$("trackCounter").textContent=`Morceau ${state.index+1} / ${state.queue.length}`;
  $("answerTitle").textContent=t.title;$("answerArtist").textContent=t.artist;playIcon(true);
  state.controller.loadUri(t.uri);state.controller.play();
  const round=state.index;
  setTimeout(()=>{if(state.index===round&&state.waiting&&!state.paused)relaunch();},3000);
  renderTables();updateProgress();
}
function updateProgress(){
  const fmt=s=>`${String(Math.floor(s/60)).padStart(2,"0")}:${String(Math.floor(s%60)).padStart(2,"0")}`;
  $("progressBar").style.width=Math.min(100,state.elapsed/state.duration*100)+"%";$("elapsed").textContent=fmt(state.elapsed);$("duration").textContent=fmt(state.duration);
}
function tick(){
  const now=performance.now();
  if(state.current&&!state.done&&!state.waiting&&!state.paused){state.elapsed+=(now-state.last)/1000;updateProgress();if(state.elapsed>=state.duration)finish();}
  state.last=now;
}
setInterval(tick,100);
function reveal(){
  if(!state.current)return;
  state.revealed=true;mask(false);$("answerReveal").classList.remove("hidden");$("roundState").textContent="RÉPONSE";$("gameStatus").textContent="Réponse révélée";renderTables();
}
function finish(){
  if(state.done)return;state.done=true;reveal();
  state.next=setTimeout(startRound,5000);
}
function endGame(){
  clearTimeout(state.next);state.done=true;mask(false);showPodium(false);
  state.controller.pause();state.current=null;state.revealed=true;state.index=state.queue.length;
  $("roundState").textContent="TERMINÉ";$("gameStatus").textContent="Partie terminée !";$("playPauseBtn").textContent="▶";
}
function playPause(){
  if(!state.current)return startRound();
  state.last=performance.now();
  if(state.playing){state.paused=true;state.playing=false;state.controller?.pause();playIcon(false);}
  else{state.paused=false;playIcon(true);relaunch();}
}

/* ---------- Réponses et scores ---------- */
const clean=s=>(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
function levenshtein(a,b){let p=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){const c=[i];for(let j=1;j<=b.length;j++)c[j]=Math.min(c[j-1]+1,p[j]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c;}return p[b.length];}
// Mots utiles : sans accents, ponctuation ni articles
const words=s=>{const all=(s||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").split(/[^a-z0-9]+/).filter(Boolean);const k=all.filter(w=>!/^(the|le|la|les|l|and|et)$/.test(w));return k.length?k:all;};
function matches(guess,target){
  const g=words(guess),t=words(target),b=t.join("");if(!g.length||!b)return false;
  const level=$("tolerance").value;const max=level==="strict"||b.length<=3?0:Math.max(1,Math.floor(b.length*(level==="large"?.3:.15)));
  // La réponse peut être au milieu d'une phrase : « je dirais Daft Punk »
  for(let i=0;i<g.length;i++)for(let n=1;n<=t.length+1&&i+n<=g.length;n++)if(levenshtein(g.slice(i,i+n).join(""),b)<=max)return true;
  return false;
}
// Barème, séparément pour le titre et pour l'artiste :
// 1er trouveur 5 pts, suivants 2 pts, retardataires (après 60 % du temps) 1 pt.
// Bonus +5 si un joueur est le premier sur les deux dans le même message (15 pts).
function scoreGuess(user,msg){
  const t=state.current;if(!t||state.revealed||state.counting)return null;
  const mode=$("answerMode").value,f=state.found[user]||={},hit=[];
  if(mode!=="artist"&&(matches(msg,t.title.replace(/\s*(\(.*?\)|\[.*?\]| - .*)/g,""))||matches(msg,t.title)))hit.push("Titre");
  if(mode!=="title"&&t.artist.split(/,\s*/).some(a=>matches(msg,a)))hit.push("Artiste");
  if(!hit.length)return null;
  const fresh=hit.filter(k=>!f[k]);if(!fresh.length)return{fresh,pts:0};
  const late=state.elapsed/state.duration>.6,time=state.elapsed;let pts=0,firsts=0;
  for(const kind of fresh){
    f[kind]=true;
    if(!state.first[kind]){state.first[kind]=user;pts+=5;firsts++;}else pts+=late?1:2;
  }
  if(firsts===2)pts+=5;
  state.answers.push({user,kind:fresh.join(" + ")+(firsts===2?" ⭐":""),time,pts});
  for(const board of [state.scores,state.game.scores]){const s=board[user]||={pts:0,n:0,time:0};s.pts+=pts;s.n+=fresh.length;s.time+=time*fresh.length;}
  save("bt_scores2",state.scores);save("bt_game",state.game);renderTables();praise(user,"+"+pts);logFind("bt",{user,channel:$("channel").value.trim().replace(/^.*twitch\.tv\/|^#|\/.*$/g,"").toLowerCase(),label:`${t.title} – ${t.artist} (${fresh.join(" + ")})`,pts});
  return{fresh,pts};
}
function renderTables(){
  const row=c=>`<tr>${c.map(x=>`<td>${esc(x)}</td>`).join("")}</tr>`;
  const empty=(n,t)=>`<tr><td colspan="${n}" class="empty">${t}</td></tr>`;
  $("answersBody").innerHTML=state.answers.map(a=>row([a.user,a.kind,a.time.toFixed(1)+" s","+"+a.pts])).join("")||empty(4,"Pas encore de bonne réponse");
  const view=$("scoreView").value||"game",label=g=>"Partie du "+new Date(g.date).toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"});
  $("scoreView").innerHTML='<option value="game">Partie en cours</option><option value="global">Score global</option>'+state.history.map(g=>`<option value="${g.date}">${label(g)}</option>`).join("");
  $("scoreView").value=view;if(!$("scoreView").value)$("scoreView").value="game";
  $("scoresBody").innerHTML=ranking(board())
    .map(([u,s],i)=>row([i+1,u,s.n,s.n?(s.time/s.n).toFixed(1)+" s":"—",s.pts])).join("")||empty(5,"Aucun score");
}
const ranking=b=>Object.entries(b).sort((a,b)=>b[1].pts-a[1].pts||(a[1].time/a[1].n||999)-(b[1].time/b[1].n||999));
function board(){const v=$("scoreView").value;return v==="global"?state.scores:v==="game"||!v?state.game.scores:state.history.find(g=>g.date==v)?.scores||{};}
function showPodium(general){
  const top=ranking(general?state.scores:state.game.scores).slice(0,3);
  if(!top.length)return notify("Aucun score pour ce podium.");
  state.general=!!general;
  $("podiumTitle").textContent=general?"Podium général (toutes les parties)":"Les vainqueurs de la partie";
  $("switchPodium").textContent=general?"Podium de la partie":"Podium général";
  // Ordre d'affichage : 2e, 1er, 3e
  $("steps").innerHTML=[1,0,2].filter(i=>top[i]).map(i=>`<div class="step p${i+1}"><span>${["🥇","🥈","🥉"][i]}</span><b>${esc(top[i][0])}</b><div>${top[i][1].pts} pts</div></div>`).join("");
  $("confetti").innerHTML=Array.from({length:50},()=>`<i style="left:${Math.random()*100}%;animation-delay:${Math.random()*3}s;background:hsl(${Math.random()*360} 85% 65%)"></i>`).join("");
  $("podium").classList.remove("hidden");
}

/* ---------- Chat Twitch ---------- */
function emotes(msg,tag){
  const chars=Array.from(msg),spots=[];
  for(const e of (tag||"").split("/").filter(Boolean)){const [id,pos]=e.split(":");for(const p of pos.split(",")){const [a,b]=p.split("-").map(Number);spots.push({id,a,b});}}
  let out="",i=0;
  for(const {id,a,b} of spots.sort((x,y)=>x.a-y.a)){out+=esc(chars.slice(i,a).join(""))+`<img alt="${esc(chars.slice(a,b+1).join(""))}" src="https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(id)}/default/dark/1.0">`;i=b+1;}
  return out+esc(chars.slice(i).join(""));
}
function addChat(user,html,color,good){
  const box=$("chatMessages"),stick=box.scrollHeight-box.scrollTop-box.clientHeight<60;
  box.querySelector(".empty")?.remove();
  const d=document.createElement("div");d.className="chat-line"+(good?" good":"");
  d.innerHTML=`<b${/^#[0-9a-f]{6}$/i.test(color)?` style="color:${color}"`:""}>${esc(user)}</b>${html}`;
  box.append(d);while(box.children.length>500)box.firstChild.remove();
  if(stick)box.scrollTop=box.scrollHeight;
}
const system=t=>addChat("SYSTÈME",esc(t));
function setTwitch(ok){$("twitchState").textContent=ok?"Chat connecté":"Chat déconnecté";$("twitchState").className="pill "+(ok?"ok":"muted");$("chatOk").textContent=ok?"✅ Chat relié":"";}
// Sans jeton : lecture anonyme, seul le nom de la chaîne est nécessaire
function connectChat(){
  const channel=$("channel").value.trim().replace(/^.*twitch\.tv\/|^#|\/$/g,"").toLowerCase();
  if(!channel)return system("Saisissez le nom de la chaîne.");
  localStorage.setItem("bt_channel",channel);
  const old=state.ws;state.ws=null;old?.close();setTwitch(false);
  system("Connexion au chat de "+channel+"…");clearTimeout(state.joinTimer);
  state.joinTimer=setTimeout(()=>{system("Chat introuvable : vérifiez le nom de la chaîne et votre connexion.");notify("⚠️ Chat introuvable : vérifiez le nom de la chaîne.");},8000);
  const ws=state.ws=new WebSocket("wss://irc-ws.chat.twitch.tv:443");
  ws.onopen=()=>{ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands");ws.send("NICK "+"justinfan"+Math.floor(Math.random()*90000+10000));ws.send("JOIN #"+channel);};
  ws.onmessage=e=>{for(const line of e.data.split("\r\n")){
    if(line.startsWith("PING")){ws.send("PONG :tmi.twitch.tv");continue;}
    if(line.includes(" 366 ")){clearTimeout(state.joinTimer);setTwitch(true);system("Connecté au chat de "+channel);continue;}
    const m=line.match(/^(?:@(\S+) )?:([^!\s]+)!\S+ PRIVMSG #\S+ :(.*)$/);if(!m)continue;
    const tags=Object.fromEntries((m[1]||"").split(";").map(x=>x.split("="))),user=tags["display-name"]||m[2],msg=m[3].replace(/^\x01ACTION |\x01$/g,"");
    $("chatCount").textContent=++state.messages+" message(s)";
    const good=scoreGuess(user,msg);
    // La bonne réponse reste masquée tant qu'elle n'est pas révélée
    addChat(user,good?(good.fresh.length?`✔ ${good.fresh.join(" + ")} trouvé ! +${good.pts}`:"✔ déjà trouvé"):emotes(msg,tags.emotes),tags.color,!!good);
  }};
  ws.onclose=()=>{if(state.ws!==ws)return;setTwitch(false);system("Chat déconnecté, nouvel essai dans 5 s.");setTimeout(()=>{if(state.ws===ws)connectChat();},5000);};
}
let toastTimer;
function notify(text){$("toast").textContent=text;$("toast").classList.remove("hidden");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.add("hidden"),8000);}
function checkDuration(){const long=+$("listenDuration").value>20;$("durationWarn").classList.toggle("hidden",!long);if(long)notify("⚠️ Plus de 20 secondes : le lecteur Spotify peut couper l'écoute à 10 ou 15 secondes.");}
/* ---------- Gestion des scores ---------- */
const player=(board,u)=>board[u]||={pts:0,n:0,time:0};
function setPoints(u,kind,value){
  value=Math.max(0,Math.round(value)||0);
  if(kind==="game"){
    const s=player(state.game.scores,u),delta=value-s.pts;s.pts=value;
    const g=player(state.scores,u);g.pts=Math.max(0,g.pts+delta);
  }else player(state.scores,u).pts=value;
  saveScores();
}
function saveScores(){save("bt_scores2",state.scores);save("bt_game",state.game);renderTables();renderManage();}
function renderManage(){
  const q=$("search").value.toLowerCase();
  const users=[...new Set([...Object.keys(state.scores),...Object.keys(state.game.scores)])].filter(u=>u.toLowerCase().includes(q)).sort((a,b)=>a.localeCompare(b));
  const cell=(u,k,v)=>`<td class="edit"><button data-u="${esc(u)}" data-k="${k}" data-d="-1">−1</button><input type="number" min="0" value="${v}" data-u="${esc(u)}" data-k="${k}"><button data-u="${esc(u)}" data-k="${k}" data-d="1">+1</button></td>`;
  $("manageBody").innerHTML=users.map(u=>`<tr><td>${esc(u)}</td>${cell(u,"game",state.game.scores[u]?.pts||0)}${cell(u,"global",state.scores[u]?.pts||0)}<td><button class="text-btn" data-remove="${esc(u)}">Supprimer</button></td></tr>`).join("")||'<tr><td colspan="4" class="empty">Aucun joueur</td></tr>';
}
$("manageBtn").onclick=()=>{renderManage();$("manage").classList.remove("hidden");};
$("closeManage").onclick=()=>$("manage").classList.add("hidden");
$("search").oninput=renderManage;
$("addPlayer").onclick=()=>{const u=$("newPlayer").value.trim();if(!u)return;player(state.scores,u);player(state.game.scores,u);$("newPlayer").value="";saveScores();};
$("manageBody").onchange=e=>{const {u,k}=e.target.dataset;if(u)setPoints(u,k,+e.target.value);};
let removing="";
$("manageBody").onclick=e=>{
  const {u,k,d,remove}=e.target.dataset;
  if(d)setPoints(u,k,((k==="game"?state.game.scores:state.scores)[u]?.pts||0)+ +d);
  else if(remove){
    if(removing!==remove){removing=remove;e.target.textContent="Confirmer ?";return;}
    delete state.scores[remove];delete state.game.scores[remove];saveScores();
  }
};

/* ---------- Lanceur et démarrage ---------- */
const wizard=on=>$("wizard").classList.toggle("hidden",!on);
// Avant la partie : nouveau tirage. En cours : seuls les titres pas encore joués changent.
function reshuffle(){
  if(!state.current){pickTracks();state.shuffled=state.queue.length>0;if(state.shuffled)notify("Titres mélangés.");return;}
  const played=state.queue.slice(0,state.index+1),used=new Set(played.map(t=>t.uri)),rest=selected().filter(t=>!used.has(t.uri));
  const count=state.queue.length-played.length;
  if(!count||!rest.length)return notify("Il n'y a plus de titre à mélanger.");
  for(let i=rest.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[rest[i],rest[j]]=[rest[j],rest[i]];}
  state.queue=[...played,...rest.slice(0,count)];save("bt_queue",state.queue);notify("Titres suivants mélangés. Les scores sont conservés.");
}
function newGame(){
  if(state.counting)return;
  // Garde le tirage fait avec le bouton « Mélanger »
  if(!state.shuffled)pickTracks();else{state.index=-1;state.current=null;}
  state.shuffled=false;
  const played=load("bt_played",[]),key=g=>g.tracks.map(t=>t.uri).sort().join();
  const entry={date:Date.now(),tracks:state.queue};save("bt_played",[entry,...played.filter(g=>key(g)!==key(entry))].slice(0,20));renderPlayed();if(!state.queue.length)return;
  if(Object.keys(state.game.scores).length){state.history.unshift(state.game);state.history.length=Math.min(state.history.length,30);save("bt_history",state.history);}
  state.game={date:Date.now(),scores:{}};save("bt_game",state.game);$("scoreView").value="game";
  $("podium").classList.add("hidden");wizard(false);countdown(5);
}
function countdown(n){
  state.counting=n>0;$("countdown").classList.toggle("hidden",!n);
  if(!n)return startRound();
  mask(true);$("countValue").textContent=n;state.countTimer=setTimeout(countdown,1000,n-1);
}
$("goBtn").onclick=newGame;
function renderPlayed(){$("playedList").innerHTML=load("bt_played",[]).map((g,i)=>`<option value="${i}">Partie du ${new Date(g.date).toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"})} · ${g.tracks.length} titres</option>`).join("")||'<option value="">Aucune partie passée</option>';}
$("replayGame").onclick=()=>{
  const g=load("bt_played",[])[$("playedList").value];if(!g)return;
  state.queue=[...g.tracks].sort(()=>Math.random()-.5);state.shuffled=true;save("bt_queue",state.queue);newGame();
};
renderPlayed();
$("shuffleBtn").onclick=$("shuffleGame").onclick=reshuffle;
$("roundLimit").oninput=()=>state.shuffled=false;
$("startBtn").onclick=newGame;
$("settingsBtn").onclick=()=>{clearTimeout(state.countTimer);state.counting=false;$("countdown").classList.add("hidden");if(state.current&&!state.done){state.paused=true;state.playing=false;state.controller?.pause();playIcon(false);}clearTimeout(state.next);wizard(true);};
$("closeWizard").onclick=()=>{wizard(false);if(state.done&&state.current)startRound();};
$("nextBtn").onclick=()=>startRound();
$("revealBtn").onclick=reveal;
$("playPauseBtn").onclick=playPause;
$("importBtn").onclick=importLinks;
$("lists").onclick=e=>{
  const {on,del}=e.target.dataset;
  if(on)state.lists[on].on=e.target.checked;else if(del)delete state.lists[del];else return;
  state.shuffled=false;save("bt_lists",state.lists);renderCount();
};
$("endBtn").onclick=()=>{if(state.current)endGame();else showPodium(false);};
$("generalBtn").onclick=()=>showPodium(true);
$("switchPodium").onclick=()=>showPodium(!state.general);
$("closePodium").onclick=()=>$("podium").classList.add("hidden");
$("scoreView").onchange=renderTables;
$("connectTwitch").onclick=connectChat;
$("headerConnect").onclick=()=>{if(!$("channel").value.trim())return wizard(true);connectChat();};
$("clearChat").onclick=()=>$("chatMessages").innerHTML="";
let armed=0;
$("resetScores").onclick=e=>{
  const b=e.target;if(Date.now()-armed>3000){armed=Date.now();b.textContent="Cliquer encore pour confirmer";return;}
  armed=0;b.textContent="Effacer ce classement";const v=$("scoreView").value;
  if(v==="global"){state.scores={};save("bt_scores2",{});}
  else if(v==="game"){state.game.scores={};state.answers=[];save("bt_game",state.game);}
  else{state.history=state.history.filter(g=>g.date!=v);save("bt_history",state.history);}
  renderTables();
};
// Récupère les titres mis en cache par la version 0.4
const old=Object.values(load("bt_library",{}));
if(old.length){state.lists.ancien={name:"Titres déjà importés",tracks:old,on:true};save("bt_lists",state.lists);localStorage.removeItem("bt_library");}
for(const id of ["tolerance","answerMode"]){const v=localStorage.getItem("bt_"+id);if(v)$(id).value=v;if(!$(id).value)$(id).selectedIndex=0;$(id).onchange=()=>localStorage.setItem("bt_"+id,$(id).value);}
const warnDuration=()=>$("durationWarn").classList.toggle("hidden",!(+$("listenDuration").value>20));
$("listenDuration").value=localStorage.getItem("bt_duration")||$("listenDuration").value;
$("listenDuration").oninput=()=>{localStorage.setItem("bt_duration",$("listenDuration").value);warnDuration();};
warnDuration();
$("listenDuration").value=localStorage.getItem("bt_duration")||15;
$("listenDuration").onchange=()=>{localStorage.setItem("bt_duration",$("listenDuration").value);checkDuration();};
checkDuration();
$("channel").value=localStorage.getItem("bt_channel")||"";
renderTables();renderCount();
if($("channel").value)connectChat();

dataButtons("bt",$("settingsBtn").parentElement,()=>readList("bt_log"),"trouvailles");
