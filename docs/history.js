// Historique des trouvailles, célébrations et purge : commun à tous les outils
const H=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const readList=k=>{try{return JSON.parse(localStorage.getItem(k))||[]}catch{return[]}};
function logFind(tool,entry){localStorage.setItem(tool+"_log",JSON.stringify([{...entry,date:Date.now()},...readList(tool+"_log")].slice(0,5000)));}
function popup(html,party){
  let p=document.getElementById("popup");
  if(!p){p=document.createElement("div");p.id="popup";document.body.append(p);p.onclick=e=>{if(e.target.closest("[data-close]"))p.remove();};}
  const confetti=party?`<div class="confetti">${Array.from({length:70},()=>`<i style="left:${Math.random()*100}%;animation-delay:${Math.random()*3}s;background:hsl(${Math.random()*360} 85% 65%)"></i>`).join("")}</div>`:"";
  p.innerHTML=confetti+`<div class="popup-box">${html}<button class="primary" data-close>Fermer</button></div>`;
  return p;
}
function tally(rows){
  const all={};
  for(const r of rows){const s=all[r.user]||={user:r.user,count:0,pts:0};s.count++;s.pts+=r.pts||0;}
  return Object.values(all).sort((a,b)=>b.pts-a.pts||b.count-a.count);
}
function showVictory(user,word,channel){
  popup(`<div class="trophy">🏆</div><h2>VICTOIRE !</h2><div class="champion">${H(user)}</div><p>a trouvé « <b>${H(word)}</b> » sur le chat de ${H(channel)}</p>`,true);
}
function showTop(rows,unit){
  const top=tally(rows).slice(0,3);
  if(!top.length)return popup("<p>Aucun gagnant pour le moment.</p>");
  popup(`<h2>Le podium</h2><div class="steps">${[1,0,2].filter(i=>top[i]).map(i=>`<div class="step p${i+1}"><span>${["🥇","🥈","🥉"][i]}</span><b>${H(top[i].user)}</b><div>${top[i].count} ${unit}</div></div>`).join("")}</div>`,true);
}
function showHistory(rows,unit){
  const list=tally(rows),points=rows.some(r=>r.pts);
  const p=popup(`<h2>Historique</h2><p>Cliquez sur un pseudo pour voir le détail.</p><table><thead><tr><th>Pseudo</th><th>${H(unit)}</th>${points?"<th>Points</th>":""}</tr></thead><tbody>${list.map(s=>`<tr><td><button class="text-btn" data-user="${H(s.user)}">${H(s.user)}</button></td><td>${s.count}</td>${points?`<td>${s.pts}</td>`:""}</tr>`).join("")||"<tr><td>Rien pour le moment.</td></tr>"}</tbody></table><div id="detail"></div>`);
  p.querySelector("tbody").onclick=e=>{
    const user=e.target.dataset.user;if(user===undefined)return;
    const channels={};for(const r of rows.filter(r=>r.user===user))(channels[r.channel||"?"]||=[]).push(r);
    p.querySelector("#detail").innerHTML=`<h3>${H(user)}</h3>`+Object.entries(channels).map(([c,l])=>`<h4>Chaîne ${H(c)} : ${l.length}</h4><ul>${l.map(r=>`<li>${H(r.label||r.word)} <small>${H(typeof r.date==="number"?new Date(r.date).toLocaleString("fr-FR"):r.date)}</small></li>`).join("")}</ul>`).join("");
    p.querySelector("#detail").scrollIntoView();
  };
}
// Ajoute les boutons dans la barre du haut ; « prefix » désigne les données de l'outil
function dataButtons(prefix,host,rows,unit,withPodium){
  const add=(text,click)=>{const b=document.createElement("button");b.className="secondary";b.textContent=text;b.onclick=()=>click(b);host.append(b);};
  if(withPodium)add("🏆 Podium",()=>showTop(rows(),unit));
  add("📜 Historique",()=>showHistory(rows(),unit));
  let armed=0;
  add("🗑 Tout effacer",b=>{
    if(Date.now()-armed>4000){armed=Date.now();b.textContent="Confirmer : tout effacer ?";setTimeout(()=>b.textContent="🗑 Tout effacer",4000);return;}
    Object.keys(localStorage).filter(k=>k.startsWith(prefix+"_")).forEach(k=>localStorage.removeItem(k));
    location.reload();
  });
}
