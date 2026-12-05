const form=document.getElementById("chatForm");
const input=document.getElementById("promptInput");
const messages=document.getElementById("messages");
const welcome=document.getElementById("welcome");
const sendButton=document.getElementById("sendButton");
const newChat=document.getElementById("newChat");
const clearChat=document.getElementById("clearChat");
const sidebar=document.getElementById("sidebar");
const conversationList=document.getElementById("conversationList");
const fileInput=document.getElementById("fileInput");
const attachButton=document.getElementById("attachButton");
const attachmentPreview=document.getElementById("attachmentPreview");
const voiceButton=document.getElementById("voiceButton");
const speakToggle=document.getElementById("speakToggle");
const programmerToggle=document.getElementById("programmerToggle");
const webSearchToggle=document.getElementById("webSearchToggle");
const imageModeToggle=document.getElementById("imageModeToggle");
let STORAGE_KEY="zentro-conversations";
let supabaseClient=null;
let currentSession=null;
let authMode="signin";
let currentUser=null;
const MAX_FILE_SIZE=3*1024*1024;
const ALLOWED_TYPES=["image/jpeg","image/png","image/webp","application/pdf"];
let conversations=[];
let currentId=null;
let history=[];
let busy=false;
let currentAttachment=null;
let recognition=null;
let voiceShouldSend=false;
let speakReplies=false;
let voiceModeActive=false;
let programmerMode=false;
let webSearchMode=false;
let imageMode=false;
let finalTranscript="";

const authScreen=document.getElementById("authScreen");
const appShell=document.getElementById("appShell");
const authForm=document.getElementById("authForm");
const authEmail=document.getElementById("authEmail");
const authPassword=document.getElementById("authPassword");
const authSubmit=document.getElementById("authSubmit");
const authSwitch=document.getElementById("authSwitch");
const authTitle=document.getElementById("authTitle");
const authSubtitle=document.getElementById("authSubtitle");
const authMessage=document.getElementById("authMessage");
const googleAuth=document.getElementById("googleAuth");
const accountEmail=document.getElementById("accountEmail");
const signOutButton=document.getElementById("signOutButton");
const sidebarAuthButton=document.getElementById("sidebarAuthButton");

async function readJsonResponse(response, label){
  const raw=await response.text();
  try{return raw?JSON.parse(raw):{};}
  catch{
    throw new Error(`${label}: الخادم رجّع استجابة غير صالحة بدل JSON (HTTP ${response.status}). راجع Vercel Runtime Logs.`);
  }
}
function showAuthMessage(message,isError=false){
  authMessage.textContent=message||"";
  authMessage.classList.toggle("error",isError);
}
function renderAuthMode(){
  const signup=authMode==="signup";
  authTitle.textContent=signup?"Create your account":"Welcome back";
  authSubtitle.textContent=signup?"Create an account to save your ZENTRO workspace.":"Sign in to continue to ZENTRO AI.";
  authSubmit.textContent=signup?"Create account":"Sign in";
  authPassword.autocomplete=signup?"new-password":"current-password";
  authSwitch.textContent=signup?"Already have an account? Sign in":"New to ZENTRO? Create an account";
  showAuthMessage("");
}
async function getAuthHeaders(){
  const {data,error}=await supabaseClient.auth.getSession();
  if(error||!data.session)throw new Error("Your session expired. Please sign in again.");
  currentSession=data.session;
  return {"Content-Type":"application/json","Authorization":"Bearer "+data.session.access_token};
}
function showAuthScreen(mode="signin"){authScreen.hidden=false;authMode=mode;renderAuthMode();authEmail.focus();}
function isLoggedIn(){return !!currentUser;}
function requireLogin(feature){if(isLoggedIn())return true;showAuthScreen();showAuthMessage("سجّل الدخول لاستخدام "+feature+".");return false;}
function getAccountDisplayName(user){
  const metadata=user?.user_metadata||{};
  const name=metadata.full_name||metadata.name||metadata.display_name;
  if(typeof name==="string"&&name.trim())return name.trim();
  const email=String(user?.email||"");
  return email.includes("@")?email.split("@")[0]:"Guest mode";
}
function preferredNameStorageKey(){
  return "zentro-preferred-name:"+(currentUser?.id||"guest");
}
function isLikelyPreferredName(value){
  const name=String(value||"").trim();
  if(!name||name.length>40||/\s/.test(name))return false;
  const commonWords=new Set(["عايز","عاوزه","عاوز","محتاج","محتاجه","بحب","بكره","عندي","عندك","اسمي","اسمه","انا","أريد","اريد","ممكن","عاوزة","please","want","need","love","like","the"]);
  return !commonWords.has(name.toLowerCase());
}
function getPreferredName(){
  try{
    const saved=localStorage.getItem(preferredNameStorageKey())||"";
    if(saved&&!isLikelyPreferredName(saved)){localStorage.removeItem(preferredNameStorageKey());return "";}
    return saved;
  }catch{return "";}
}
function rememberPreferredName(message){
  const text=String(message||"").trim();
  const patterns=[
    /(?:انا|أنا)\s+اسمي\s+([\p{L}][\p{L}\p{M}'’-]{1,24})/iu,
    /(?:اسمي|ناديني|ينفع\s+تناديني)\s+([\p{L}][\p{L}\p{M}'’-]{1,24})/iu,
    /(?:انا|أنا)\s+([\p{L}][\p{L}\p{M}'’-]{1,24})/iu,
    /(?:my name is|call me)\s+([a-z][a-z' -]{1,24})/i
  ];
  for(const pattern of patterns){
    const match=text.match(pattern);
    if(match?.[1]){
      const name=match[1].trim().replace(/[،,.!?؟]+$/g,"").slice(0,40);
      if(isLikelyPreferredName(name)){
        try{localStorage.setItem(preferredNameStorageKey(),name);}catch{}
        return name;
      }
    }
  }
  return getPreferredName();
}
function showAccountPhotoAfterConsent(){
  const metadata=currentUser?.user_metadata||{};
  const photoUrl=metadata.avatar_url||metadata.picture;
  const avatarId="zentroAccountAvatar";
  const existing=document.getElementById(avatarId);
  if(!photoUrl||!/^https:\/\//i.test(photoUrl)){existing?.remove();return;}
  let allowed=false;
  try{allowed=sessionStorage.getItem("zentro-photo-consent:"+currentUser.id)==="yes";}catch{}
  if(!allowed){
    allowed=window.confirm("هل تسمح لـ ZENTRO AI باستخدام صورة حسابك وعرضها بجوار اسمك؟ لن نعرض الصورة إلا بعد موافقتك.");
    if(!allowed){existing?.remove();return;}
    try{sessionStorage.setItem("zentro-photo-consent:"+currentUser.id,"yes");}catch{}
  }
  let avatar=document.getElementById(avatarId);
  if(!avatar){
    avatar=document.createElement("img");
    avatar.id=avatarId;avatar.alt="صورة الحساب";avatar.width=28;avatar.height=28;
    avatar.style.cssText="width:28px;height:28px;object-fit:cover;border-radius:50%;vertical-align:middle;margin-inline-end:8px";
    accountEmail.before(avatar);
  }
  avatar.src=photoUrl;
}
function updateAccountControl(){
  accountEmail.textContent=currentUser?getAccountDisplayName(currentUser):"Guest mode";
  signOutButton.textContent="↪";signOutButton.title=currentUser?"Sign out":"Open sign in";
  if(sidebarAuthButton){sidebarAuthButton.hidden=false;sidebarAuthButton.textContent=currentUser?"♙ Account":"♙ Sign in / Create account";}
  if(currentUser)showAccountPhotoAfterConsent();
  else document.getElementById("zentroAccountAvatar")?.remove();
}
async function enterApp(session){
  if(!session?.user)return;
  currentSession=session;currentUser=session.user;
  STORAGE_KEY="zentro-conversations:"+session.user.id;
  updateAccountControl();
  authScreen.hidden=true;appShell.hidden=false;
  conversations=[];currentId=null;history=[];
  loadAll();renderConversationList();renderMessages();
}
function leaveApp(){
  currentSession=null;currentUser=null;STORAGE_KEY="zentro-guest-conversations";conversations=[];currentId=null;history=[];
  messages.replaceChildren();welcome.hidden=false;conversationList.replaceChildren();
  appShell.hidden=false;authScreen.hidden=true;updateAccountControl();loadAll();renderConversationList();renderMessages();
}
async function initializeAuth(){
  try{
    const configResponse=await fetch("/api/config",{cache:"no-store"});
    const config=await readJsonResponse(configResponse,"إعدادات تسجيل الدخول");
    if(!configResponse.ok||!config.supabaseUrl||!config.supabaseAnonKey)throw new Error(config.error||"Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel.");
    if(!window.supabase?.createClient)throw new Error("The authentication library could not load. Refresh the page and try again.");
    supabaseClient=window.supabase.createClient(config.supabaseUrl,config.supabaseAnonKey,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
    });
    const {data,error}=await supabaseClient.auth.getSession();
    if(error)throw error;
    if(data.session)await enterApp(data.session);
    else leaveApp();
    supabaseClient.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_IN"&&session)enterApp(session);
      if(event==="SIGNED_OUT")leaveApp();
      if(event==="TOKEN_REFRESHED"&&session)currentSession=session;
    });
  }catch(error){
    leaveApp();
    showAuthMessage(error.message||"Authentication setup failed.",true);
  }
}
authSwitch.addEventListener("click",()=>{authMode=authMode==="signin"?"signup":"signin";renderAuthMode();});
sidebarAuthButton?.addEventListener("click",(event)=>{event.preventDefault();event.stopPropagation();showAuthScreen("signup");});
authForm.addEventListener("submit",async event=>{
  event.preventDefault();
  if(!supabaseClient)return;
  authSubmit.disabled=true;googleAuth.disabled=true;showAuthMessage(authMode==="signup"?"Creating your account…":"Signing in…");
  try{
    const email=authEmail.value.trim();
    const password=authPassword.value;
    const result=authMode==="signup"
      ? await supabaseClient.auth.signUp({email,password})
      : await supabaseClient.auth.signInWithPassword({email,password});
    if(result.error)throw result.error;
    if(authMode==="signup"&&!result.data.session){
      showAuthMessage("Account created. Check your email to confirm it, then sign in.");
    }else if(result.data.session){
      await enterApp(result.data.session);
      showAuthMessage("");
    }
  }catch(error){showAuthMessage(error.message||"Could not complete authentication.",true);}
  finally{authSubmit.disabled=false;googleAuth.disabled=false;}
});
googleAuth.addEventListener("click",async()=>{
  if(!supabaseClient)return;
  googleAuth.disabled=true;showAuthMessage("Connecting to Google…");
  try{
    const {error}=await supabaseClient.auth.signInWithOAuth({
      provider:"google",
      options:{redirectTo:window.location.origin}
    });
    if(error)throw error;
  }catch(error){showAuthMessage(error.message||"Google sign-in failed.",true);googleAuth.disabled=false;}
});
signOutButton.addEventListener("click",async()=>{
  if(!currentUser){showAuthScreen();return;}
  if(!supabaseClient)return;
  signOutButton.disabled=true;
  try{const {error}=await supabaseClient.auth.signOut();if(error)throw error;}
  catch(error){alert(error.message||"Could not sign out.");}
  finally{signOutButton.disabled=false;}
});

function makeId(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8);}
function makeTitle(text){
  let clean=String(text||"").replace(/\s+/g," ").trim();
  clean=clean.replace(/^(يا\s+)?(ممكن|عايز|عاوزه|عاوز|لو سمحت|من فضلك|اشرحلي|قولي|اعمل|ساعدني|can you|please|help me|tell me)\s+/i,"");
  const words=clean.split(" ").filter(Boolean).slice(0,6);
  clean=words.join(" ").replace(/[؟?!.,،]+$/,"");
  return clean.length>38?clean.slice(0,38).trim()+"…":clean||"محادثة جديدة";
}
function getRelatedConversationContext(currentText){
  const words=String(currentText||"").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[];
  const stop=new Set(["اللي","على","من","في","عن","مع","ده","دي","هو","هي","انا","انت","عايز","عاوزه","ممكن","please","what","when","where","this","that","with","from","have","your","about"]);
  const terms=[...new Set(words.filter(word=>!stop.has(word)))];
  if(!terms.length)return [];
  return conversations.filter(item=>item.id!==currentId&&Array.isArray(item.messages)&&item.messages.length)
    .map(item=>{
      const sample=[item.title,...item.messages.slice(-8).map(message=>message.content)].join(" ").toLowerCase();
      const score=terms.reduce((total,term)=>total+(sample.includes(term)?1:0),0);
      return {item,score};
    }).filter(entry=>entry.score>0).sort((x,y)=>y.score-x.score||(y.item.updatedAt||0)-(x.item.updatedAt||0)).slice(0,3)
    .map(({item})=>({title:String(item.title||"محادثة سابقة").slice(0,100),messages:item.messages.slice(-6).map(message=>({role:message.role,content:String(message.content||"").slice(0,1200)}))}));
}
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
function renderAssistantContent(element,text){
  element.replaceChildren();
  const source=String(text||"");
  const pattern=/\x60{3}([a-zA-Z0-9_+#.-]*)[ \t]*\n([\s\S]*?)\x60{3}/g;
  let last=0,match;
  while((match=pattern.exec(source))!==null){
    if(match.index>last)element.append(document.createTextNode(source.slice(last,match.index)));
    const wrap=document.createElement("div");wrap.className="code-card";
    const header=document.createElement("div");header.className="code-card-header";
    const lang=document.createElement("span");lang.className="code-language";lang.textContent=match[1]||"CODE";
    const copy=document.createElement("button");copy.type="button";copy.className="code-copy";copy.textContent="نسخ";
    const codeText=match[2].replace(/\n$/,"");
    copy.addEventListener("click",async()=>{
      try{
        if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(codeText);
        else{
          const temp=document.createElement("textarea");temp.value=codeText;
          temp.style.position="fixed";temp.style.opacity="0";document.body.append(temp);temp.select();
          const ok=document.execCommand("copy");temp.remove();if(!ok)throw new Error("Copy failed");
        }
        copy.textContent="تم النسخ ✓";copy.classList.add("copied");
        setTimeout(()=>{copy.textContent="نسخ";copy.classList.remove("copied");},1600);
      }catch(error){copy.textContent="تعذر النسخ";setTimeout(()=>copy.textContent="نسخ",1600);}
    });
    const pre=document.createElement("pre");const code=document.createElement("code");code.textContent=codeText;
    if(match[1])code.dataset.language=match[1];
    pre.append(code);header.append(lang,copy);wrap.append(header,pre);element.append(wrap);
    last=pattern.lastIndex;
  }
  if(last<source.length)element.append(document.createTextNode(source.slice(last)));
}

function appendWebSearchInfo(element,data){
  const sources=Array.isArray(data.sources)?data.sources:[];
  const queries=Array.isArray(data.searchQueries)?data.searchQueries:[];
  if(!sources.length&&!queries.length)return;
  const section=document.createElement("section");section.className="web-results";
  const heading=document.createElement("div");heading.className="web-results-heading";heading.textContent="🌐 مصادر من الويب";section.append(heading);
  if(typeof data.searchEntryPoint==="string"&&data.searchEntryPoint){
    const frame=document.createElement("iframe");
    frame.className="google-search-suggestions";
    frame.title="Google Search suggestions";
    frame.setAttribute("sandbox","allow-scripts");
    frame.referrerPolicy="no-referrer";
    frame.srcdoc=data.searchEntryPoint;
    section.append(frame);
  }
  sources.forEach(source=>{
    if(!source||typeof source.url!=="string"||!/^https:\/\//i.test(source.url))return;
    const link=document.createElement("a");link.href=source.url;link.target="_blank";link.rel="noopener noreferrer";
    link.textContent=String(source.title||source.url).slice(0,150);section.append(link);
  });
  if(queries.length){
    const qtitle=document.createElement("div");qtitle.className="web-query-title";qtitle.textContent="عمليات البحث";section.append(qtitle);
    queries.forEach(query=>{const item=document.createElement("div");item.className="web-query";item.textContent=String(query).slice(0,180);section.append(item);});
  }
  element.append(section);
}
function addMessage(role,text,extraClass=""){
  welcome.hidden=true;
  const row=document.createElement("div");row.className="message "+(role==="user"?"user":"assistant");
  const avatar=document.createElement("div");avatar.className="avatar";avatar.textContent=role==="user"?"Y":"Z";
  const bubble=document.createElement("div");bubble.className="bubble "+extraClass;bubble.dir="auto";if(role==="assistant")renderAssistantContent(bubble,text);else bubble.textContent=text;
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
    item={id:currentId,title:"جاري تحديد الموضوع…",titleGenerated:false,messages:[],updatedAt:Date.now()};
    conversations.unshift(item);
  }
  item.messages=history.slice(-20).map(m=>({role:m.role,content:m.content}));
  if(!item.titleGenerated&&!item.title)item.title="محادثة جديدة";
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
function clearAttachment(){
  currentAttachment=null;fileInput.value="";attachmentPreview.hidden=true;attachmentPreview.replaceChildren();
}
function renderAttachment(){
  attachmentPreview.replaceChildren();attachmentPreview.hidden=!currentAttachment;
  if(!currentAttachment)return;
  const chip=document.createElement("div");chip.className="attachment-chip";
  const icon=document.createElement("strong");icon.textContent=currentAttachment.mimeType==="application/pdf"?"PDF":"IMG";
  const name=document.createElement("span");name.textContent=currentAttachment.name;
  const remove=document.createElement("button");remove.type="button";remove.className="attachment-remove";remove.textContent="×";remove.title="Remove attachment";remove.setAttribute("aria-label","Remove attachment");
  remove.addEventListener("click",clearAttachment);
  chip.append(icon,name,remove);attachmentPreview.append(chip);
}
function openConversation(id){
  if(busy)return;
  const item=conversations.find(c=>c.id===id);if(!item)return;
  currentId=id;history=item.messages.slice(-20);clearAttachment();renderMessages();renderConversationList();sidebar.classList.remove("open");input.focus();
}
function startNewChat(){
  if(busy)return;
  currentId=null;history=[];clearAttachment();messages.replaceChildren();welcome.hidden=false;renderConversationList();input.focus();sidebar.classList.remove("open");
}
function deleteConversation(id){
  if(busy)return;
  conversations=conversations.filter(c=>c.id!==id);
  if(currentId===id){currentId=null;history=[];clearAttachment();messages.replaceChildren();welcome.hidden=false;}
  saveAll();renderConversationList();
}
function clearCurrentChat(){
  if(busy)return;
  if(currentId){deleteConversation(currentId);return;}
  history=[];clearAttachment();messages.replaceChildren();welcome.hidden=false;input.focus();
}
function startListening(){
  if(!voiceModeActive||busy||!recognition)return;
  try{finalTranscript="";input.value="";recognition.start();}
  catch(error){setTimeout(()=>{if(voiceModeActive&&!busy)startListening();},500);}
}
function stopVoiceMode(){
  voiceModeActive=false;voiceShouldSend=false;
  voiceButton.classList.remove("recording");voiceButton.textContent="🎙";voiceButton.title="Start voice conversation";
  if(recognition){try{recognition.stop();}catch(error){}}
  if("speechSynthesis" in window)window.speechSynthesis.cancel();
}
function speakText(text){
  if((!speakReplies&&!voiceModeActive)||!("speechSynthesis" in window)){
    if(voiceModeActive)setTimeout(startListening,250);
    return;
  }
  window.speechSynthesis.cancel();
  const utterance=new SpeechSynthesisUtterance(text);
  utterance.lang=/[\u0600-\u06FF]/.test(text)?"ar-EG":"en-US";
  utterance.rate=1;
  utterance.onend=()=>{if(voiceModeActive)setTimeout(startListening,350);};
  utterance.onerror=()=>{if(voiceModeActive)setTimeout(startListening,500);};
  window.speechSynthesis.speak(utterance);
}
function setupVoice(){
  const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SpeechRecognition){voiceButton.disabled=true;voiceButton.title="Voice input is not supported in this browser";return;}
  recognition=new SpeechRecognition();recognition.lang="ar-EG";recognition.interimResults=true;recognition.continuous=false;
  recognition.onstart=()=>{voiceButton.classList.add("recording");voiceButton.textContent="■";voiceButton.title="Stop voice conversation";};
  recognition.onresult=(event)=>{let interim="";for(let i=event.resultIndex;i<event.results.length;i++){const t=event.results[i][0].transcript;if(event.results[i].isFinal)finalTranscript+=t;else interim+=t;}input.value=(finalTranscript+" "+interim).trim();};
  recognition.onerror=(event)=>{if(event.error!=="no-speech"&&event.error!=="aborted"&&voiceModeActive){voiceButton.title="Microphone issue: "+event.error;}};
  recognition.onend=()=>{
    voiceButton.classList.remove("recording");voiceButton.textContent=voiceModeActive?"■":"🎙";
    if(!voiceModeActive)return;
    if(finalTranscript.trim()&&!busy){input.value=finalTranscript.trim();form.requestSubmit();}
    else if(!busy)setTimeout(startListening,350);
  };
  voiceButton.addEventListener("click",()=>{
    if(!requireLogin("المحادثة الصوتية المستمرة"))return;
    if(voiceModeActive){stopVoiceMode();return;}
    if(busy)return;
    voiceModeActive=true;speakReplies=true;
    speakToggle.classList.add("active");speakToggle.setAttribute("aria-pressed","true");speakToggle.textContent="🔊";
    startListening();
  });
}
imageModeToggle.addEventListener("click",()=>{
  if(!requireLogin("إنشاء الصور"))return;
  imageMode=!imageMode;
  imageModeToggle.classList.toggle("active",imageMode);
  imageModeToggle.setAttribute("aria-pressed",String(imageMode));
  imageModeToggle.textContent=imageMode?"🎨 Images ON":"🎨 Images";
  imageModeToggle.title=imageMode?"Turn off image generation":"Generate an image";
  input.placeholder=imageMode?"Describe the image you want to create...":"Message ZENTRO...";
});
webSearchToggle.addEventListener("click",()=>{
  if(!requireLogin("البحث على الإنترنت"))return;
  webSearchMode=!webSearchMode;
  webSearchToggle.classList.toggle("active",webSearchMode);
  webSearchToggle.setAttribute("aria-pressed",String(webSearchMode));
  webSearchToggle.textContent=webSearchMode?"🌐 Search ON":"🌐 Search";
  webSearchToggle.title=webSearchMode?"Turn off web search":"Enable web search";
});
programmerToggle.addEventListener("click",()=>{
  if(!requireLogin("وضع المبرمج"))return;
  programmerMode=!programmerMode;
  programmerToggle.classList.toggle("active",programmerMode);
  programmerToggle.setAttribute("aria-pressed",String(programmerMode));
  programmerToggle.title=programmerMode?"Turn off programmer mode":"Enable programmer mode";
  programmerToggle.textContent=programmerMode?"</> Programmer ON":"</> Programmer";
  let banner=document.getElementById("programmerBanner");
  if(!banner){banner=document.createElement("div");banner.id="programmerBanner";banner.className="programmer-banner";document.getElementById("chatArea").prepend(banner);}
  banner.hidden=!programmerMode;
  banner.textContent=programmerMode?"PROGRAMMER MODE ACTIVE · Code, debugging, explanations and reviews":" ";
});
speakToggle.addEventListener("click",()=>{
  speakReplies=!speakReplies;speakToggle.classList.toggle("active",speakReplies);
  speakToggle.setAttribute("aria-pressed",String(speakReplies));speakToggle.textContent=speakReplies?"🔊":"🔈";
  if(!speakReplies&&"speechSynthesis" in window)window.speechSynthesis.cancel();
});
function readFile(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");
    reader.onerror=()=>reject(new Error("Couldn't read this file. Please try another one."));
    reader.readAsDataURL(file);
  });
}
attachButton.addEventListener("click",()=>{if(!busy&&requireLogin("رفع الملفات والصور"))fileInput.click();});
fileInput.addEventListener("change",async()=>{
  const file=fileInput.files?.[0];if(!file)return;
  if(!ALLOWED_TYPES.includes(file.type)){alert("Supported files: JPG, PNG, WEBP, and PDF.");fileInput.value="";return;}
  if(file.size>MAX_FILE_SIZE){alert("File is too large. Maximum size is 3 MB.");fileInput.value="";return;}
  try{
    const data=await readFile(file);
    currentAttachment={name:file.name,mimeType:file.type,data};
    renderAttachment();
  }catch(error){alert(error.message);fileInput.value="";}
});
newChat.addEventListener("click",startNewChat);
clearChat.addEventListener("click",clearCurrentChat);
document.querySelectorAll(".suggestion").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.prompt;input.focus();}));
document.getElementById("homeButton").addEventListener("click",()=>{sidebar.classList.remove("open");});
document.getElementById("menuButton").addEventListener("click",()=>sidebar.classList.toggle("open"));
document.addEventListener("click",e=>{if(window.innerWidth<=720&&sidebar.classList.contains("open")&&!sidebar.contains(e.target)&&e.target.id!=="menuButton")sidebar.classList.remove("open");});
input.addEventListener("input",()=>{input.style.height="auto";input.style.height=Math.min(input.scrollHeight,160)+"px";});
input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();form.requestSubmit();}});
form.addEventListener("submit",async e=>{
  e.preventDefault();
  if(voiceModeActive&&"speechSynthesis" in window)window.speechSynthesis.cancel();
  const message=input.value.trim()||(currentAttachment?"Please analyze the attached file and explain its contents.":"");
  if(!message||busy)return;
  if((imageMode||webSearchMode||programmerMode||currentAttachment)&&!requireLogin(imageMode?"إنشاء الصور":webSearchMode?"البحث على الإنترنت":programmerMode?"وضع المبرمج":"رفع الملفات والصور"))return;
  busy=true;sendButton.disabled=true;attachButton.disabled=true;input.value="";input.style.height="auto";
  const attachmentToSend=currentAttachment;
  history.push({role:"user",content:message});addMessage("user",message);
  if(attachmentToSend){
    const note=addMessage("user","");
    note.classList.add("message-attachment");
    if(attachmentToSend.mimeType.startsWith("image/")){
      const preview=document.createElement("img");
      preview.src="data:"+attachmentToSend.mimeType+";base64,"+attachmentToSend.data;
      preview.alt=attachmentToSend.name;
      note.append(preview);
    }else{
      const fileLabel=document.createElement("span");fileLabel.textContent="📄 "+attachmentToSend.name+" (PDF)";note.append(fileLabel);
    }
  }
  const pending=addMessage("assistant","ZENTRO is thinking…","typing");
  try{
    const response=imageMode
      ? await fetch("/api/image",{method:"POST",headers:await getAuthHeaders(),body:JSON.stringify({prompt:message})})
      : await fetch("/api/chat",{method:"POST",headers:currentUser?await getAuthHeaders():{"Content-Type":"application/json"},body:JSON.stringify({profileName:currentUser?getAccountDisplayName(currentUser):"",preferredName:rememberPreferredName(message),messages:history.slice(-20),relatedContext:getRelatedConversationContext(message),generateTitle:history.filter(m=>m.role==="user").length===1,attachment:attachmentToSend,mode:programmerMode?"programmer":"chat",webSearch:webSearchMode})});
    const data=await readJsonResponse(response,imageMode?"إنشاء الصور":"المحادثة");
    if(!response.ok)throw new Error(data.error||"Something went wrong. Please try again.");
    pending.classList.remove("typing");
    if(imageMode){
      pending.classList.add("generated-image-bubble");
      const image=document.createElement("img");image.className="generated-image";image.alt="Image generated by ZENTRO AI";image.src=data.imageDataUri;
      const actions=document.createElement("div");actions.className="generated-image-actions";
      const download=document.createElement("a");download.className="image-download";download.href=data.imageDataUri;download.download="zentro-image.png";download.textContent="⬇ Save image";
      actions.append(download);pending.replaceChildren(image,actions);
      const savedText="Generated an image for: "+message+" (The image itself is not stored in chat history.)";
      history.push({role:"assistant",content:savedText});history=history.slice(-20);saveCurrent();
    }else{
      renderAssistantContent(pending,data.reply||"I couldn't generate a response. Please try again.");
      if(data.title&&typeof data.title==="string"){
        const active=conversations.find(item=>item.id===currentId);
        if(active){active.title=data.title.slice(0,60);active.titleGenerated=true;saveAll();renderConversationList();}
      }else{
        const active=conversations.find(item=>item.id===currentId);
        if(active&&!active.titleGenerated){active.title=makeTitle(history.find(m=>m.role==="user")?.content);saveAll();renderConversationList();}
      }
      if(webSearchMode)appendWebSearchInfo(pending,data);
      speakText(data.reply||"Please try again.");
      history.push({role:"assistant",content:data.reply || "Response unavailable."});history=history.slice(-20);saveCurrent();
    }
    if(attachmentToSend)clearAttachment();
  }catch(err){
    pending.classList.add("error");pending.textContent=err.message||"Connection error. Please try again.";
    history.pop();
    if(history.length)saveCurrent();
  }finally{busy=false;sendButton.disabled=false;attachButton.disabled=false;if(!voiceModeActive)input.focus();else if(!speakReplies)setTimeout(startListening,250);}
});
setupVoice();initializeAuth();
