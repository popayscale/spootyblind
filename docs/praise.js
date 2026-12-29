// Petits compliments affichés à chaque bonne réponse
const PRAISES=["Bravo {u} !","Excellent, {u} !","Chapeau, {u} !","Quel talent, {u} !","{u} est en feu 🔥","Superbe réponse, {u} !","Impressionnant, {u} !","Joli coup, {u} !","Merci {u}, c’était parfait !"];
function praise(user,detail){
  let box=document.getElementById("praise");
  if(!box){box=document.createElement("div");box.id="praise";box.setAttribute("aria-live","polite");document.body.append(box);}
  const card=document.createElement("div");
  card.textContent="🎉 "+PRAISES[Math.floor(Math.random()*PRAISES.length)].replace("{u}",()=>user)+(detail?" "+detail:"");
  box.append(card);while(box.children.length>3)box.firstChild.remove();
  setTimeout(()=>card.remove(),5000);
}
