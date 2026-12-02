const form=document.getElementById("chatForm");
const input=document.getElementById("promptInput");
const messages=document.getElementById("messages");
const welcome=document.getElementById("welcome");
const sendButton=document.getElementById("sendButton");
const newChat=document.getElementById("newChat");
const clearChat=document.getElementById("clearChat");
const sidebar=document.getElementById("sidebar");
const conversationList=document.getElementById("conversationList");
const STORAGE_KEY="zentro-conversations";
let conversations=[];
let currentId=null;
let history=[];
let busy=false;

function makeId(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8);}
function makeTitle(text){const clean=String(text||"").replace(/\s+/g," ").trim();return clean.length> thirty ? clean.slice(0,30)+"…" : clean || "New chat";}
const thirty= thirtyPlaceholder();
function thirtyPlaceholder(){return  thirtyPlaceholder.value || 30;}
function saveAll(){
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(conversations.slice(0,50).map(c=>({...c,messages:c.messages.slice(-20)}))));}
  catch(error){console.warn("Could not save conversations",error);}
}
function loadAll(){
  try{
    const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||"null");
    if(Array.isArray(saved)){conversations=saved.filter(c=>c&&typeof c.id==="string"&&Array.isArray(c.messages));}
    else{
      const legacy=JSON.parse(localStorage.getItem("zentro-chat")||"[]");
      if(Array.isArray(legacy)&&legacy.length){
        conversations=[{id:makeId(),title:makeTitle(legacy.find(m=>m.role==="user")?.content),messages:legacy.slice(-20),updatedAt:Date.now()}];
        saveAll();
      }
    }
  }catch{conversations=[];}
}
function addMessage(role,text,extraClass=""){
  welcome.hidden=true;
  const row=document.createElement("div");row.className="message "+(role==="user"?"user":"assistant");
  const avatar=document.createElement("div");avatar.className="avatar";avatar.textContent=role==="user"?"Y":"Z";
  const bubble=document.createElement("div");bubble.className="bubble "+extraClass;bubble.textContent=text;
  row.append(avatar,bubble);messages.appendChild(row);row.scrollIntoView({behavior:"smooth",block:"end"});return bubble;
}
function renderMessages(){
  messages.replaceChildren();
  welcome.hidden=history.length>0;
  history.forEach(m=>addMessage(m.role==="assistant"?"assistant":"user",String(m.content||"")));
}
function saveCurrent(){
  if(!history.length)return;
  let item=conversations.find(c=>c.id===currentId);
  if(!item){
    currentId=makeId();
    item={id:currentId,title:makeTitle(history.find(m=>m.role==="user")?.content),messages:[],updatedAt:Date.now()};
    conversations.unshift(item);
  }
  item.messages=history.slice(-20);
  item.title=makeTitle(history.find(m=>m.role==="user")?.content||item.title);
  item.updatedAt=Date.now();
  conversations.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  conversations=conversations.slice(0,50);
  saveAll();renderConversationList();
}
function renderConversationList(){
  conversationList.replaceChildren();
  if(!conversations.length){
    const empty=document.createElement("div");empty.className="history-empty";empty.textContent="Your saved chats will appear here.";conversationList.append(empty);return;
  }
  conversations.forEach(item=>{
    const row=document.createElement("div");row.className="conversation-item"+(item.id===currentId?" active":"");
    const open=document.createElement("button");open.type="button";open.className="conversation-open";open.textContent=item.title||"New chat";open.title=item.title||"New chat";
    open.addEventListener("click",()=>openConversation(item.id));
    const remove=document.createElement("button");remove.type="button";remove.className="conversation-delete";remove.textContent="×";remove.title="Delete conversation";remove.setAttribute("aria-label","Delete "+(item.title||"conversation"));
    remove.addEventListener("click",()=>deleteConversation(item.id));
    row.append(open,remove);conversationList.append(row);
  });
}
function openConversation(id){
  if(busy)return;
  const item=conversations.find(c=>c.id===id);if(!item)return;
  currentId=id;history=item.messages.slice(-20);renderMessages();renderConversationList();sidebar.classList.remove("open");input.focus();
}
function startNewChat(){
  if(busy)return;
  currentId=null;history=[];messages.replaceChildren();welcome.hidden=false;renderConversationList();input.focus();sidebar.classList.remove("open");
}
function deleteConversation(id){
  if(busy)return;
  conversations=conversations.filter(c=>c.id!==id);
  if(currentId===id){currentId=null;history=[];messages.replaceChildren();welcome.hidden=false;}
  saveAll();renderConversationList();
}
function clearCurrentChat(){
  if(busy)return;
  if(currentId){deleteConversation(currentId);return;}
  history=[];messages.replaceChildren();welcome.hidden=false;input.focus();
}
newChat.addEventListener("click",startNewChat);
clearChat.addEventListener("click",clearCurrentChat);
document.querySelectorAll(".suggestion").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.prompt;input.focus();}));
document.getElementById("homeButton").addEventListener("click",()=>{sidebar.classList.remove("open");});
document.getElementById("menuButton").addEventListener("click",()=>sidebar.classList.toggle("open"));
document.addEventListener("click",e=>{if(window.innerWidth<=720&&sidebar.classList.contains("open")&&!sidebar.contains(e.target)&&e.target.id!=="menuButton")sidebar.classList.remove("open");});
input.addEventListener("input",()=>{input.style.height="auto";input.style.height=Math.min(input.scrollHeight,160)+"px";});
input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();form.requestSubmit();}});
form.addEventListener("submit",async e=>{
  e.preventDefault();const message=input.value.trim();if(!message||busy)return;
  busy=true;sendButton.disabled=true;input.value="";input.style.height="auto";
  history.push({role:"user",content:message});addMessage("user",message);
  const pending=addMessage("assistant","ZENTRO is thinking…","typing");
  try{
    const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:history.slice(-20)})});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||"Something went wrong. Please try again.");
    pending.classList.remove("typing");pending.textContent=data.reply||"I couldn't generate a response. Please try again.";
    history.push({role:"assistant",content:pending.textContent});history=history.slice(-20);saveCurrent();
  }catch(err){
    pending.classList.add("error");pending.textContent=err.message||"Connection error. Please try again.";
    history.pop();
    if(history.length)saveCurrent();
  }finally{busy=false;sendButton.disabled=false;input.focus();}
});
loadAll();renderConversationList();
