const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
let history_=[];try{history_=JSON.parse(localStorage.getItem("devine_history"))||[]}catch{}
let ws,round=null,joinTimer,joined="";
const info=t=>$("info").textContent=t;
// Mots entiers : « chat » ne valide pas « château »
const normal=s=>" "+s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim()+" ";
const sentence=h=>`${h.user}, sur le chat de « ${h.channel} », a deviné « ${h.word} » le ${h.date}`;
const channelName=()=>$("channel").value.trim().replace(/^.*twitch\.tv\/|^#|\/.*$/g,"").toLowerCase();
function render(){
  $("history").innerHTML=history_.map((h,i)=>`<li>${esc(sentence(h))} <button class="text-btn" data-i="${i}">✕</button></li>`).join("")||"<li>Aucun gagnant pour le moment.</li>";
}
const keep=()=>{localStorage.setItem("devine_history",JSON.stringify(history_));render();};
function status(ok){$("chatState").textContent=ok?"Chat connecté":"Chat déconnecté";$("chatState").className="pill "+(ok?"ok":"muted");}
function disconnect(){clearTimeout(joinTimer);const old=ws;ws=null;joined="";old?.close();status(false);}
function connect(channel){
  disconnect();localStorage.setItem("devine_channel",channel);info("Connexion au chat…");
  const sock=ws=new WebSocket("wss://irc-ws.chat.twitch.tv:443");
  sock.onopen=()=>{sock.send("CAP REQ :twitch.tv/tags");sock.send("NICK justinfan"+Math.floor(Math.random()*90000+10000));sock.send("JOIN #"+channel);};
  joinTimer=setTimeout(()=>info("Chat introuvable : vérifiez le nom de la chaîne et votre connexion."),8000);
  sock.onmessage=e=>{for(const line of e.data.split("\r\n")){
    if(sock!==ws)return;
    if(line.startsWith("PING")){sock.send("PONG :tmi.twitch.tv");continue;}
    if(line.includes(" 366 ")){clearTimeout(joinTimer);joined=channel;status(true);info("✅ Le chat de « "+channel+" » est disponible.");}
    const m=line.match(/^(?:@(\S+) )?:([^!\s]+)!\S+ PRIVMSG #\S+ :(.*)$/);if(!m)continue;
    const user=/display-name=([^;]+)/.exec(m[1]||"")?.[1]||m[2],text=m[3],box=$("chat");
    box.insertAdjacentHTML("beforeend",`<div><b>${esc(user)}</b> ${esc(text)}</div>`);
    while(box.children.length>300)box.firstChild.remove();box.parentElement.scrollTop=1e9;
    if(!round||round.channel!==channel||!normal(text).includes(round.key))continue;
    const h={user,channel,word:round.word,date:new Date().toLocaleString("fr-FR",{dateStyle:"long",timeStyle:"medium"})};
    round=null;history_.unshift(h);keep();$("winner").textContent="🏆 "+sentence(h);showVictory(user,h.word,channel);info("Saisissez un nouveau mot pour rejouer.");
  }};
  sock.onclose=()=>{if(ws!==sock)return;joined="";status(false);setTimeout(()=>{if(ws===sock)connect(channel);},5000);};
}
$("connect").onclick=()=>{const c=channelName();if(!c)return info("Indiquez la chaîne.");if(round&&round.channel!==c){round=null;$("winner").textContent="Chaîne changée : relancez le mot.";}connect(c);};
$("start").onclick=()=>{
  const channel=channelName(),word=$("secret").value.trim();
  if(!channel||!normal(word).trim())return info("Indiquez la chaîne et le mot à deviner.");
  round={channel,word,key:normal(word)};$("secret").value="";$("secret").type="password";$("peek").checked=false;
  $("winner").textContent="Recherche en cours…";if(joined!==channel)connect(channel);
};
$("stop").onclick=()=>{round=null;disconnect();$("winner").textContent="Arrêté.";info("");};
$("peek").onchange=e=>$("secret").type=e.target.checked?"text":"password";
$("history").onclick=e=>{const i=e.target.dataset.i;if(i===undefined)return;history_.splice(+i,1);keep();};
let armed=0;
$("clear").onclick=()=>{if(Date.now()-armed>3000){armed=Date.now();return info("Cliquez encore sur Effacer pour confirmer.");}history_=[];armed=0;keep();info("");};
$("export").onclick=()=>{if(!history_.length)return;const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+history_.map(sentence).join("\r\n")],{type:"text/plain"}));a.download="devine-le-mot.txt";a.click();};
$("channel").value=localStorage.getItem("devine_channel")||"";render();
dataButtons("devine",document.querySelector(".bar"),()=>history_,"mots trouvés",true);
