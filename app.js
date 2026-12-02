const form=document.getElementById("chatForm");
const input=document.getElementById("promptInput");
const messages=document.getElementById("messages");
const welcome=document.getElementById("welcome");
const sendButton=document.getElementById("sendButton");
const newChat=document.getElementById("newChat");
const clearChat=document.getElementById("clearChat");
const sidebar=document.getElementById("sidebar");
let history=[];
let busy=false;
function addMessage(role,text,extraClass=""){
  welcome.hidden=true;
  const row=document.createElement("div");row.className="message "+(role==="user"?"user":"assistant");
  const avatar=document.createElement("div");avatar.className="avatar";avatar.textContent=role==="user"?"Y":"Z";
  const bubble=document.createElement("div");bubble.className="bubble "+extraClass;bubble.textContent=text;
  row.append(avatar,bubble);messages.appendChild(row);row.scrollIntoView({behavior:"smooth",block:"end"});return bubble;
}
function resetChat(){history=[];messages.replaceChildren();welcome.hidden=false;input.focus();try{localStorage.removeItem("zentro-chat")}catch{}}
newChat.addEventListener("click",resetChat);clearChat.addEventListener("click",resetChat);
document.querySelectorAll(".suggestion").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.prompt;input.focus();}));
document.getElementById("homeButton").addEventListener("click",()=>{sidebar.classList.remove("open");});
document.getElementById("menuButton").addEventListener("click",()=>sidebar.classList.toggle("open"));
document.addEventListener("click",e=>{if(window.innerWidth<=720&&sidebar.classList.contains("open")&&!sidebar.contains(e.target)&&e.target.id!=="menuButton")sidebar.classList.remove("open");});
input.addEventListener("input",()=>{input.style.height="auto";input.style.height=Math.min(input.scrollHeight,160)+"px";});
input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();form.requestSubmit();}});
form.addEventListener("submit",async e=>{
  e.preventDefault();const message=input.value.trim();if(!message||busy)return;
  busy=true;sendButton.disabled=true;input.value="";input.style.height="auto";
  addMessage("user",message);history.push({role:"user",content:message});
  const pending=addMessage("assistant","ZENTRO is thinking…","typing");
  try{
    const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:history})});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||"Something went wrong. Please try again.");
    pending.classList.remove("typing");pending.textContent=data.reply||"I couldn't generate a response. Please try again.";
    history.push({role:"assistant",content:pending.textContent});
    try{localStorage.setItem("zentro-chat",JSON.stringify(history.slice(-20)))}catch{}
  }catch(err){pending.classList.add("error");pending.textContent=err.message||"Connection error. Please try again.";history.pop();}
  finally{busy=false;sendButton.disabled=false;input.focus();}
});
try{
 const saved=JSON.parse(localStorage.getItem("zentro-chat")||"[]");
 if(Array.isArray(saved)&&saved.length){history=saved.slice(-20);history.forEach(m=>addMessage(m.role==="assistant"?"assistant":"user",String(m.content||"")));}
}catch{}