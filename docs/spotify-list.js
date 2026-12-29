// Tout se passe dans le navigateur : titres via l'oEmbed public de Spotify, gardés en cache
const trackIds=text=>[...new Set([...text.matchAll(/track[\/:]([A-Za-z0-9]{22})/g)].map(m=>m[1]))];
async function tracksFromText(text,progress){
  let cache={};try{cache=JSON.parse(localStorage.getItem("bt_titles"))||{}}catch{}
  const ids=trackIds(text),tracks=[];let failed=0;
  for(let i=0;i<ids.length;i+=5){
    await Promise.all(ids.slice(i,i+5).map(async id=>{
      try{
        if(!cache[id]){
          const r=await fetch("https://open.spotify.com/oembed?url="+encodeURIComponent("https://open.spotify.com/track/"+id));
          cache[id]=(await r.json()).title;
        }
        if(!cache[id])throw 0;
      }catch{failed++;delete cache[id];}
    }));
    progress?.(`Lecture des titres… ${Math.min(i+5,ids.length)} / ${ids.length}`);
  }
  for(const id of ids)if(cache[id])tracks.push({uri:"spotify:track:"+id,title:cache[id],artist:""});
  localStorage.setItem("bt_titles",JSON.stringify(cache));
  return{tracks,failed};
}
// Export CSV d'une playlist : colonnes Track URI, Track Name, Artist Name(s)
function tracksFromCsv(text){
  const rows=[[""]];let quoted=false;const sep=text.split("\n")[0].includes(",")?",":";";
  for(let i=0;i<text.length;i++){
    const c=text[i],row=rows[rows.length-1];
    if(c==='"'){if(quoted&&text[i+1]==='"'){row[row.length-1]+='"';i++;}else quoted=!quoted;}
    else if(!quoted&&c===sep)row.push("");
    else if(!quoted&&c==="\n")rows.push([""]);
    else if(c!=="\r")row[row.length-1]+=c;
  }
  const head=rows.shift().map(h=>h.replace("\ufeff","").trim()),find=re=>head.findIndex(h=>re.test(h));
  const u=find(/uri|url|lien/i),t=find(/track name|title|titre/i),a=find(/artist name|^artist|artiste/i);
  if(u<0||t<0)return[];
  return rows.flatMap(r=>{const id=trackIds(r[u]||"")[0];return id&&r[t]?[{uri:"spotify:track:"+id,title:r[t],artist:(r[a]||"").replace(/;/g,", ")}]:[];});
}
