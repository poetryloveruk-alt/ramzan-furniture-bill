"use strict";
/* Ramzan Furniture House — online bill app (Supabase + Google login) */
const SB_URL="https://esatrriowiwwpvsyjxam.supabase.co";
const SB_KEY="sb_publishable_tLfDESAkbMOrQrf_3bgF0g_UZ6g6FKN";
const SHOP={name:"رمضان فرنیچر ہاؤس",addr:"نزد ٹی ایچ کیو ہسپتال، پرانا بہاولپور روڈ، کہروڑ پکا",phones:"0305-6365300  |  0300-6700015",names:"ارشد چغتائی   |   استاد امجد چغتائی   |   اسلم چغتائی",tag:"اصل لکڑی کا فرنیچر، آرڈر پر تیار"};
const LKEY="ramzanFurnitureV1",DRAFT="ramzanFurnitureDraft",SESS="rfSession",DIRTY="rfDirty";
let DB=loadLocal(),editingId=null,ledType="in",editingLedId=null,session=null,syncing=false;
const logoImg=new Image();logoImg.src="logo.jpg";logoImg.onload=()=>refresh();

function $(id){return document.getElementById(id);}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function num(v){const n=parseFloat(String(v??"").replace(/,/g,""));return isNaN(n)?0:Math.max(0,n);}
function fmt(n){return Math.round(n).toLocaleString("en-US");}
function today(){const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function fmtDate(s){if(!s)return"—";const p=s.split("-");return p.length===3?p[2]+"-"+p[1]+"-"+p[0]:s;}
function billCode(b){return b.code||String(b.no);}
function newBillCode(){let c;do{c="KHP-"+Math.floor(10000+Math.random()*90000);}
  while(DB.bills.some(b=>b.code===c));return c;}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
function toast(m){const t=$("toast");t.textContent=m;t.style.display="block";clearTimeout(t._h);t._h=setTimeout(()=>t.style.display="none",2800);}
function loadLocal(){try{const d=JSON.parse(localStorage.getItem(LKEY));if(d&&Array.isArray(d.bills))return d;}catch(e){}return{bills:[],ledger:[],nextNo:1};}
function persistLocal(){localStorage.setItem(LKEY,JSON.stringify(DB));}

/* ---------- Supabase REST ---------- */
async function sb(path,opts){
  opts=opts||{};opts.headers=Object.assign({apikey:SB_KEY,"Content-Type":"application/json"},opts.headers||{});
  if(session)opts.headers.Authorization="Bearer "+session.access_token;
  const r=await fetch(SB_URL+path,opts);
  if(r.status===401&&session&&session.refresh_token){if(await refreshSession())return sb(path,opts);}
  return r;
}
async function refreshSession(){
  try{const r=await fetch(SB_URL+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{apikey:SB_KEY,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:session.refresh_token})});
  if(!r.ok)return false;const d=await r.json();session.access_token=d.access_token;session.refresh_token=d.refresh_token;
  localStorage.setItem(SESS,JSON.stringify(session));return true;}catch(e){return false;}
}
async function authPost(path,body){
  const r=await fetch(SB_URL+path,{method:"POST",headers:{apikey:SB_KEY,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));return{r,d};
}
function authCreds(){
  const email=$("authEmail").value.trim(),password=$("authPass").value;
  if(!email||!email.includes("@")){toast("درست ای میل لکھیں");return null;}
  if(password.length<6){toast("پاس ورڈ کم از کم 6 حروف کا رکھیں");return null;}
  return{email,password};
}
async function loginEmail(){
  const c=authCreds();if(!c)return;
  try{const{r,d}=await authPost("/auth/v1/token?grant_type=password",c);
    if(!r.ok||!d.access_token){toast("لاگ ان نہیں ہوا، ای میل یا پاس ورڈ غلط ہے، یا ای میل کی تصدیق باقی ہے");return;}
    session={access_token:d.access_token,refresh_token:d.refresh_token,user:d.user?{id:d.user.id,email:d.user.email}:null};
    localStorage.setItem(SESS,JSON.stringify(session));updateAuthUI();await pullCloud();toast("لاگ ان ہو گیا ✓");
  }catch(e){toast("انٹرنیٹ نہیں، لاگ ان نہیں ہوا");}
}
async function signupEmail(){
  const c=authCreds();if(!c)return;
  try{const{r,d}=await authPost("/auth/v1/signup",Object.assign({},c,{options:{email_redirect_to:location.origin+location.pathname}}));
    if(!r.ok){toast(d.msg&&d.msg.includes("already")?"اس ای میل کا اکاؤنٹ پہلے سے ہے، لاگ ان کریں":"اکاؤنٹ نہیں بنا، دوبارہ کوشش کریں");return;}
    if(d.access_token){session={access_token:d.access_token,refresh_token:d.refresh_token,user:d.user?{id:d.user.id,email:d.user.email}:null};
      localStorage.setItem(SESS,JSON.stringify(session));updateAuthUI();await pullCloud();toast("اکاؤنٹ بن گیا، لاگ ان ہو گیا ✓");}
    else toast("اکاؤنٹ بن گیا، اپنی ای میل پر آیا تصدیقی لنک دبائیں، پھر لاگ ان کریں");
  }catch(e){toast("انٹرنیٹ نہیں، اکاؤنٹ نہیں بنا");}
}
function loginGoogle(){
  const redirect=location.origin+location.pathname;
  location.href=SB_URL+"/auth/v1/authorize?provider=google&redirect_to="+encodeURIComponent(redirect);
}
function jwtUser(tok){try{const p=JSON.parse(atob(tok.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
  return{id:p.sub,email:p.email||""};}catch(e){return null;}}
async function handleAuthReturn(){
  if(location.hash.includes("access_token")){
    const p=new URLSearchParams(location.hash.slice(1));
    session={access_token:p.get("access_token"),refresh_token:p.get("refresh_token")};
    history.replaceState(null,"",location.pathname);
    session.user=jwtUser(session.access_token);
    if(!session.user){const r=await sb("/auth/v1/user").catch(()=>null);
      if(r&&r.ok){const u=await r.json();session.user={id:u.id,email:u.email};}}
    localStorage.setItem(SESS,JSON.stringify(session));
  }else{
    try{session=JSON.parse(localStorage.getItem(SESS));}catch(e){session=null;}
    if(session&&!session.user)session.user=jwtUser(session.access_token);
    if(session&&!session.user){const r=await sb("/auth/v1/user").catch(()=>null);
      if(r&&r.ok){const u=await r.json();session.user={id:u.id,email:u.email};localStorage.setItem(SESS,JSON.stringify(session));}
      else if(r&&r.status===401){session=null;localStorage.removeItem(SESS);}}
  }
  updateAuthUI();
  if(session&&session.user)await pullCloud();
}
function logout(){session=null;localStorage.removeItem(SESS);updateAuthUI();toast("لاگ آؤٹ ہو گیا");}
function updateAuthUI(){
  const logged=!!(session&&session.user);
  $("loginCard").classList.toggle("hidden",logged);
  $("appMain").classList.toggle("hidden",!logged);
  if(logged)$("userEmail").textContent=session.user.email||"";
  setSync(logged?(navigator.onLine?"آن لائن محفوظ":"انٹرنیٹ نہیں، بعد میں محفوظ ہوگا"):"",navigator.onLine);
}
function setSync(msg,ok){const b=$("syncBar");b.textContent=msg;b.className=ok?"":"off";b.id="syncBar";}
async function pullCloud(){
  setSync("حساب لوڈ ہو رہا ہے…",true);
  try{
    const r=await sb("/rest/v1/rf_data?select=data,updated_at&owner=eq."+session.user.id);
    if(!r.ok)throw new Error(r.status);
    const rows=await r.json();
    if(rows.length&&rows[0].data&&Array.isArray(rows[0].data.bills)){
      if(localStorage.getItem(DIRTY)){await pushCloud();}
      else{DB=rows[0].data;persistLocal();}
    }else if(DB.bills.length||DB.ledger.length){await pushCloud();}
    setSync("آن لائن محفوظ ✓",true);
  }catch(e){setSync(navigator.onLine?"آن لائن حساب نہیں ملا، فون والا حساب دکھ رہا ہے":"انٹرنیٹ نہیں، بعد میں محفوظ ہوگا",false);}
  newBill(true);renderBills();renderLedger();
}
async function pushCloud(){
  if(!session||!session.user||syncing)return;
  if(!navigator.onLine){localStorage.setItem(DIRTY,"1");setSync("انٹرنیٹ نہیں، بعد میں محفوظ ہوگا",false);return;}
  syncing=true;setSync("محفوظ ہو رہا ہے…",true);
  try{
    const r=await sb("/rest/v1/rf_data",{method:"POST",headers:{Prefer:"resolution=merge-duplicates"},
      body:JSON.stringify({owner:session.user.id,data:DB,updated_at:new Date().toISOString()})});
    if(!r.ok)throw new Error(r.status);
    localStorage.removeItem(DIRTY);setSync("آن لائن محفوظ ہو گیا ✓",true);
  }catch(e){localStorage.setItem(DIRTY,"1");setSync("محفوظ نہیں ہوا، انٹرنیٹ آنے پر خود ہو جائے گا",false);}
  syncing=false;
}
function persist(){persistLocal();localStorage.setItem(DIRTY,"1");pushCloud();}
window.addEventListener("online",()=>{if(localStorage.getItem(DIRTY))pushCloud();else setSync("آن لائن محفوظ ✓",true);});
window.addEventListener("offline",()=>setSync("انٹرنیٹ نہیں، بعد میں محفوظ ہوگا",false));

/* ---------- tabs / form ---------- */
function showTab(t){["bill","bills","ledger"].forEach(x=>{
  $("sec"+x[0].toUpperCase()+x.slice(1)).classList.toggle("hidden",x!==t);
  $("tab"+x[0].toUpperCase()+x.slice(1)).classList.toggle("on",x===t);});
  if(t==="bills")renderBills();if(t==="ledger")renderLedger();window.scrollTo(0,0);}
function addItem(name,price){
  const d=document.createElement("div");d.className="itemRow";
  d.innerHTML='<input class="itName" placeholder="چیز کا نام"><input class="itPrice" type="number" inputmode="numeric" min="0" placeholder="قیمت"><button type="button">×</button>';
  d.querySelector(".itName").value=name||"";d.querySelector(".itPrice").value=price||"";
  d.querySelector("button").onclick=()=>{d.remove();if(!$("items").children.length)addItem();refresh();};
  d.querySelectorAll("input").forEach(i=>i.addEventListener("input",refresh));
  $("items").appendChild(d);
}
function collect(){
  const items=[...document.querySelectorAll(".itemRow")].map(r=>({name:r.querySelector(".itName").value.trim(),price:num(r.querySelector(".itPrice").value)})).filter(i=>i.name||i.price>0);
  const old=editingId?DB.bills.find(b=>b.id===editingId):null;
  return{id:editingId||"",no:old?old.no:DB.nextNo,code:old?old.code:"",customer:$("custName").value.trim(),mobile:$("custMobile").value.trim(),address:$("custAddress").value.trim(),
    date:$("billDate").value||today(),pickup:$("pickupDate").value,items,discount:0,
    advance:num($("advance").value),polish:(document.querySelector('input[name="polish"]:checked')||{}).value||"",note:$("note").value.trim(),payments:old?(old.payments||[]):[]};
}
function totals(b){const sub=b.items.reduce((s,i)=>s+i.price,0),payable=sub,
  extra=(b.payments||[]).reduce((s,p)=>s+p.amount,0),paid=b.advance+extra;
  return{sub,payable,extra,paid,balance:payable-paid};}
function refresh(){
  const b=collect(),t=totals(b);
  $("summary").innerHTML="<div><span>کل رقم</span><b>"+fmt(t.sub)+" روپے</b></div>"+
   "<div><span>وصول شدہ</span><b>"+fmt(t.paid)+" روپے</b></div>"+
   '<div class="bal"><span>بقایا</span><b>'+fmt(Math.max(0,t.balance))+" روپے</b></div>"+
   (b.items.length>8?'<div style="color:#177245;font-weight:700">8 سے زیادہ چیزیں ہیں، بل کے دو صفحے بنیں گے۔</div>':"");
  const pages=Math.max(1,Math.ceil(b.items.length/8)),box=$("previews");box.innerHTML="";
  for(let i=0;i<pages;i++){const c=document.createElement("canvas");c.width=1240;c.height=1754;c.className="previewCanvas";box.appendChild(c);drawBill(c,b,true,i,pages);}
  if(!editingId)try{localStorage.setItem(DRAFT,JSON.stringify(b));}catch(e){}
}
function fillForm(b){$("custName").value=b.customer||"";$("custMobile").value=b.mobile||"";$("custAddress").value=b.address||"";
  $("billDate").value=b.date||today();$("pickupDate").value=b.pickup||"";
  $("advance").value=b.advance||0;document.querySelectorAll('input[name="polish"]').forEach(r=>r.checked=r.value===(b.polish||""));$("note").value=b.note||"";
  $("items").innerHTML="";(b.items&&b.items.length?b.items:[{}]).forEach(i=>addItem(i.name,i.price));refresh();}
function newBill(keep){editingId=null;$("formTitle").textContent="نیا بل بنائیں";
  if(!keep)localStorage.removeItem(DRAFT);fillForm({date:today(),items:[{}]});}
function restoreDraft(){try{const d=JSON.parse(localStorage.getItem(DRAFT));
  if(d&&(d.customer||(d.items&&d.items.length))){fillForm(d);return;}}catch(e){}newBill(true);}
function saveBill(announce){
  const b=collect();
  if(!b.customer){toast("پہلے گاہک کا نام لکھیں");$("custName").focus();return null;}
  if(!b.items.length||totals(b).sub<=0){toast("کم از کم ایک چیز اور اس کی قیمت لکھیں");return null;}
  if(editingId){const i=DB.bills.findIndex(x=>x.id===editingId);b.id=editingId;
    if(i>=0)DB.bills[i]=b;else DB.bills.unshift(b);}
  else{b.id=uid();b.no=DB.nextNo++;b.code=newBillCode();DB.bills.unshift(b);editingId=b.id;$("formTitle").textContent="بل نمبر "+billCode(b)+" — ترمیم";}
  syncAdvanceLedger(b);persist();localStorage.removeItem(DRAFT);refresh();
  if(announce)toast("بل نمبر "+billCode(b)+" محفوظ ہو گیا");return b;
}
function syncAdvanceLedger(b){const id="adv-"+b.id,i=DB.ledger.findIndex(e=>e.id===id);
  if(b.advance>0){const e={id,type:"in",detail:"بل نمبر "+billCode(b)+" — "+b.customer+" (ایڈوانس)",amount:b.advance,date:b.date,billId:b.id,auto:true};
    if(i>=0)DB.ledger[i]=e;else DB.ledger.unshift(e);}
  else if(i>=0)DB.ledger.splice(i,1);}

/* ---------- old bills ---------- */
function renderBills(){const q=$("billSearch").value.trim().toLowerCase();
  const list=DB.bills.filter(b=>!q||b.customer.toLowerCase().includes(q)||b.mobile.includes(q)||(b.address||"").toLowerCase().includes(q)||String(b.no)===q||(b.code||"").toLowerCase().includes(q));
  $("billList").innerHTML=list.length?list.map(b=>{const t=totals(b);return(
   '<div class="billCard"><b>'+esc(b.customer)+'</b> <span class="meta">بل نمبر '+billCode(b)+"</span>"+
   '<div class="meta">تاریخ: '+fmtDate(b.date)+(b.mobile?' | <span dir="ltr">'+esc(b.mobile)+"</span>":"")+
   (b.pickup?" | مال اٹھانا: "+fmtDate(b.pickup):"")+(b.address?"<br>پتہ: "+esc(b.address):"")+"</div>"+
   "<div>کل رقم: <b>"+fmt(t.payable)+"</b> روپے &nbsp; وصول: <b>"+fmt(t.paid)+"</b> روپے &nbsp; "+
   (t.balance>0?'<span class="due">بقایا: '+fmt(t.balance)+" روپے</span>":'<span class="done">مکمل وصول</span>')+"</div>"+
   ((b.payments||[]).length?'<div class="meta">'+b.payments.map(pm=>"وصولی "+fmtDate(pm.date)+": "+fmt(pm.amount)+" روپے").join(" &nbsp;|&nbsp; ")+"</div>":"")+
   '<div class="mini"><button onclick="openBill(\''+b.id+'\')">کھولیں / ترمیم</button>'+
   (t.balance>0?'<button class="green" onclick="takePayment(\''+b.id+'\')">بقایا وصول کریں</button>':"<button disabled>مکمل</button>")+
   '<button class="red" onclick="deleteBill(\''+b.id+'\',this)">حذف</button></div></div>');}).join("")
   :'<div class="card">کوئی بل نہیں ملا۔</div>';}
function openBill(id){const b=DB.bills.find(x=>x.id===id);if(!b)return;
  editingId=id;$("formTitle").textContent="بل نمبر "+billCode(b)+" — ترمیم";fillForm(b);showTab("bill");}
function takePayment(id){const b=DB.bills.find(x=>x.id===id);if(!b)return;const t=totals(b);
  const v=prompt("بقایا "+fmt(t.balance)+" روپے ہے۔ کتنی رقم وصول ہوئی؟",t.balance);if(v===null)return;
  const amt=num(v);if(amt<=0){toast("درست رقم لکھیں");return;}
  b.payments=b.payments||[];b.payments.push({date:today(),amount:amt});
  DB.ledger.unshift({id:uid(),type:"in",detail:"بل نمبر "+billCode(b)+" — "+b.customer+" (بقایا وصولی)",amount:amt,date:today(),billId:b.id,auto:true});
  persist();renderBills();toast(fmt(amt)+" روپے وصولی درج ہو گئی");}
function deleteBill(id,btn){const b=DB.bills.find(x=>x.id===id);if(!b)return;
  if(btn&&btn.dataset.arm!=="1"){btn.dataset.arm="1";btn.textContent="یقینی حذف کریں؟";
    setTimeout(()=>{if(btn.isConnected){btn.dataset.arm="";btn.textContent="حذف";}},4000);return;}
  DB.bills=DB.bills.filter(x=>x.id!==id);
  DB.ledger=DB.ledger.filter(e=>e.billId!==id);
  if(editingId===id)newBill();
  persist();renderBills();toast("بل نمبر "+billCode(b)+" حذف ہو گیا");}
function setLedType(t){ledType=t;$("tgIn").className=t==="in"?"onIn":"";$("tgOut").className=t==="out"?"onOut":"";}
function saveLedger(){const detail=$("ledDetail").value.trim(),amount=num($("ledAmount").value),date=$("ledDate").value||today();
  if(!detail){toast("تفصیل لکھیں");return;}if(amount<=0){toast("رقم لکھیں");return;}
  if(editingLedId){const e=DB.ledger.find(x=>x.id===editingLedId);
    if(e)Object.assign(e,{type:ledType,detail,amount,date});
    editingLedId=null;$("ledTitle").textContent="آمدن / خرچ شامل کریں";}
  else DB.ledger.unshift({id:uid(),type:ledType,detail,amount,date});
  $("ledDetail").value="";$("ledAmount").value="";$("ledDate").value=today();
  persist();renderLedger();toast("حساب درج ہو گیا");}
function renderLedger(){let ti=0,to=0;DB.ledger.forEach(e=>e.type==="in"?ti+=e.amount:to+=e.amount);
  $("totIn").textContent=fmt(ti);$("totOut").textContent=fmt(to);$("totBal").textContent=fmt(ti-to);
  const q=$("ledSearch").value.trim().toLowerCase();
  const list=[...DB.ledger].sort((a,b)=>b.date.localeCompare(a.date)).filter(e=>!q||e.detail.toLowerCase().includes(q));
  $("ledList").innerHTML=list.length?list.map(e=>(
   '<div class="ledCard"><div class="ledRow"><div><b>'+esc(e.detail)+'</b><div class="meta">'+fmtDate(e.date)+(e.auto?" | بل سے خود درج":"")+'</div></div>'+
   '<div class="'+(e.type==="in"?"amtIn":"amtOut")+'">'+(e.type==="in"?"+":"−")+" "+fmt(e.amount)+"</div></div>"+
   (e.auto?"":'<div class="mini" style="grid-template-columns:1fr 1fr"><button onclick="editLedger(\''+e.id+'\')">ترمیم</button><button class="red" onclick="deleteLedger(\''+e.id+'\')">حذف</button></div>')+"</div>")).join("")
   :'<div class="card">ابھی کوئی حساب درج نہیں۔</div>';}
function editLedger(id){const e=DB.ledger.find(x=>x.id===id);if(!e)return;
  editingLedId=id;setLedType(e.type);$("ledDetail").value=e.detail;$("ledAmount").value=e.amount;$("ledDate").value=e.date;
  $("ledTitle").textContent="حساب میں ترمیم";window.scrollTo(0,0);}
function deleteLedger(id){if(!confirm("یہ حساب حذف کر دیں؟"))return;
  DB.ledger=DB.ledger.filter(e=>e.id!==id);persist();renderLedger();toast("حذف ہو گیا");}

/* ---------- backup ---------- */
function download(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;
  document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},800);}
function exportBackup(){download(new Blob([JSON.stringify(DB,null,2)],{type:"application/json"}),"ramzan-furniture-backup-"+today()+".json");toast("بیک اپ فائل بن گئی");}
function importBackup(input){const f=input.files[0];if(!f)return;
  f.text().then(s=>{try{const d=JSON.parse(s);
    if(!Array.isArray(d.bills)||!Array.isArray(d.ledger))throw 0;
    if(!confirm("بیک اپ واپس لانے سے موجودہ حساب اس سے بدل جائے گا اور آن لائن بھی یہی محفوظ ہوگا۔ جاری رکھیں؟"))return;
    DB=d;DB.nextNo=d.nextNo||(Math.max(0,...d.bills.map(b=>b.no||0))+1);
    persist();newBill();renderBills();renderLedger();toast("بیک اپ واپس آ گیا اور آن لائن محفوظ ہو رہا ہے");
  }catch(e){toast("یہ درست بیک اپ فائل نہیں");}});input.value="";}

/* ---------- bill drawing ---------- */
function drawBill(canvas,b,signed,page,pages){page=page||0;pages=pages||1;
  const W=canvas.width,H=canvas.height,u=W/1240,ctx=canvas.getContext("2d"),t=totals(b);
  ctx.fillStyle="#fff";ctx.fillRect(0,0,W,H);
  const rr=(x,y,w,h,r)=>{ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();};
  function txt(s,x,y,size,color,align,weight,family){ctx.fillStyle=color;ctx.textAlign=align||"right";ctx.textBaseline="middle";
    ctx.font=(weight||700)+" "+(size*u)+"px "+(family||'"Noto Nastaliq Urdu",serif');ctx.fillText(s,x,y);}
  function fit(s,maxW,size,weight,family){let s2=size;
    ctx.font=(weight||700)+" "+(s2*u)+"px "+(family||'"Noto Nastaliq Urdu",serif');
    while(ctx.measureText(s).width>maxW&&s2>15){s2-=2;ctx.font=(weight||700)+" "+(s2*u)+"px "+(family||'"Noto Nastaliq Urdu",serif');}return s2;}
  const g=ctx.createLinearGradient(0,0,W,372*u);g.addColorStop(0,"#4a2a10");g.addColorStop(1,"#241105");
  ctx.fillStyle=g;ctx.fillRect(0,0,W,372*u);
  const cx=W-185*u,cy=186*u,cr=148*u;
  ctx.save();ctx.beginPath();ctx.arc(cx,cy,cr,0,7);ctx.clip();
  if(logoImg.complete&&logoImg.naturalWidth)ctx.drawImage(logoImg,cx-cr,cy-cr,cr*2,cr*2);ctx.restore();
  ctx.strokeStyle="#d4af37";ctx.lineWidth=5*u;ctx.beginPath();ctx.arc(cx,cy,cr,0,7);ctx.stroke();
  const tx=W-370*u;
  txt(SHOP.name,tx,96*u,fit(SHOP.name,tx-60*u,100),"#f3d27a");
  txt(SHOP.addr,tx,202*u,fit(SHOP.addr,tx-60*u,36),"#f7ead2","right",600);
  txt(SHOP.names,tx,266*u,fit(SHOP.names,tx-40*u,37),"#f3d27a","right",600);
  ctx.direction="ltr";txt(SHOP.phones,tx,322*u,36,"#f3d27a","right",700,"Georgia,serif");ctx.direction="rtl";
  ctx.fillStyle="#c9962e";ctx.fillRect(0,338*u,W,54*u);
  txt(SHOP.tag,W/2,368*u,26,"#2b1a0c","center",700);
  ctx.save();ctx.translate(150*u,318*u);ctx.rotate(-0.18);
  ctx.strokeStyle="rgba(190,30,30,.9)";ctx.lineWidth=5*u;
  ctx.beginPath();ctx.arc(0,0,82*u,0,7);ctx.stroke();
  ctx.lineWidth=2.5*u;ctx.beginPath();ctx.arc(0,0,68*u,0,7);ctx.stroke();
  ctx.fillStyle="rgba(190,30,30,.92)";ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.font="700 "+(25*u)+"px Georgia,serif";ctx.fillText("NOT VALID",0,-24*u);
  ctx.font="700 "+(21*u)+"px Georgia,serif";ctx.fillText("FOR COURT",0,8*u);
  ctx.font="700 "+(19*u)+"px Georgia,serif";ctx.fillText("★ ★ ★",0,38*u);
  ctx.restore();
  ctx.fillStyle="#4a2a10";ctx.fillRect(0,388*u,64*u,H-388*u-99*u);
  ctx.fillStyle="#c9962e";ctx.fillRect(64*u,388*u,5*u,H-388*u-99*u);
  ctx.save();ctx.translate(W/2,H/2);ctx.rotate(-0.32);
  ctx.fillStyle="rgba(74,42,16,.07)";ctx.font="700 "+(92*u)+'px "Noto Nastaliq Urdu",serif';
  ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(SHOP.name,0,0);ctx.restore();
  ctx.save();ctx.translate(34*u,H/2);ctx.rotate(-Math.PI/2);
  ctx.fillStyle="#f3d27a";ctx.font="700 "+(30*u)+"px Georgia,serif";ctx.textAlign="center";ctx.textBaseline="middle";
  try{ctx.letterSpacing=(7*u)+"px";}catch(e){}
  ctx.fillText("NOT VALID FOR COURT",0,0);ctx.restore();try{ctx.letterSpacing="0px";}catch(e){}
  const L=88*u,R=W-64*u,CW=R-L;
  function metaBox(x,y,w,label,value,ltr){ctx.fillStyle="#fbf4e3";rr(x,y,w,92*u,14*u);ctx.fill();
    ctx.strokeStyle="#d9c391";ctx.lineWidth=2*u;rr(x,y,w,92*u,14*u);ctx.stroke();
    txt(label,x+w-18*u,y+20*u,22,"#8a5a24");
    if(ltr)ctx.direction="ltr";
    txt(value,x+w-18*u,y+66*u,fit(value,w-36*u,32,ltr?700:700,ltr?"Georgia,serif":undefined),"#2b1a0c","right",700,ltr?"Georgia,serif":undefined);
    ctx.direction="rtl";}
  const mw=(CW-20*u)/3;
  metaBox(R-mw,394*u,mw,"بل نمبر",billCode(b),true);
  metaBox(R-2*mw-10*u,394*u,mw,"تاریخ",fmtDate(b.date),true);
  metaBox(L,394*u,mw,"مال اٹھانے کی تاریخ",b.pickup?fmtDate(b.pickup):"—",true);
  const hw=(CW-12*u)/2;
  metaBox(R-hw,494*u,hw,"گاہک کا نام",b.customer||"—");
  metaBox(L,494*u,hw,"موبائل نمبر",b.mobile||"—",true);
  ctx.fillStyle="#fbf4e3";rr(L,594*u,CW,72*u,14*u);ctx.fill();
  ctx.strokeStyle="#d9c391";ctx.lineWidth=2*u;rr(L,594*u,CW,72*u,14*u);ctx.stroke();
  txt("گاہک کا پتہ:",R-18*u,630*u,25,"#8a5a24");
  txt(b.address||"—",R-190*u,630*u,fit(b.address||"—",CW-230*u,30,600),"#2b1a0c","right",600);
  let y=674*u;const amtW=300*u,serW=150*u,itemW=CW-amtW-serW;
  ctx.fillStyle="#4a2a10";rr(L,y,CW,54*u,10*u);ctx.fill();
  txt("نمبر شمار",R-serW/2,y+28*u,21,"#f3d27a","center");txt("تفصیل سامان",L+amtW+itemW/2,y+28*u,21,"#f3d27a","center");
  txt("قیمت، روپے",L+amtW/2,y+28*u,21,"#f3d27a","center");y+=54*u;
  const pageItems=b.items.slice(page*8,page*8+8);const rows=8;
  const rowH=(1184*u-y)/8;
  const iFont=28, pFont=34;
  for(let i=0;i<rows;i++){
    if(i%2===0){ctx.fillStyle="#fdf8ec";ctx.fillRect(L,y,CW,rowH);}
    ctx.strokeStyle="#e3d3b8";ctx.lineWidth=1.5*u;ctx.strokeRect(L,y,CW,rowH);
    ctx.beginPath();ctx.moveTo(L+amtW,y);ctx.lineTo(L+amtW,y+rowH);
    ctx.moveTo(R-serW,y);ctx.lineTo(R-serW,y+rowH);ctx.stroke();
    const it=pageItems[i];
    if(it){txt(String(page*8+i+1),R-16*u,y+rowH/2,Math.min(28,iFont),"#6b543a","right",600);
      ctx.save();ctx.translate(0,(y+rowH/2)*(1-0.8));ctx.scale(1,0.8);
      txt(it.name,R-serW-18*u,y+rowH/2,fit(it.name,itemW-36*u,iFont+6,600),"#2b1a0c","right",600);ctx.restore();
      ctx.direction="ltr";txt(fmt(it.price),L+amtW-18*u,y+rowH/2,pFont,"#2b1a0c","right",700,"Georgia,serif");ctx.direction="rtl";}
    y+=rowH;}
  if(page<pages-1){txt("جاری ہے، اگلا صفحہ دیکھیں ←",W/2,y+90*u,30,"#a11111","center");
    txt("صفحہ "+(page+1)+" / "+pages,W/2,H-150*u,26,"#6b543a","center",600);
    ctx.fillStyle="#241105";ctx.fillRect(0,H-92*u,W,92*u);
    ctx.fillStyle="#d4af37";ctx.fillRect(0,H-99*u,W,7*u);
    txt(SHOP.addr,W/2,H-46*u,fit(SHOP.addr,W-160*u,29,600),"#f7ead2","center",600);return;}
  y+=26*u;const tw=470*u;
  const lines=[["کل رقم",t.sub],["ایڈوانس وصول",b.advance]];
  if(t.extra>0)lines.push(["مزید وصولی",t.extra]);
  lines.forEach((ln,i)=>{const ly=y+i*54*u;
    if(i===2){ctx.fillStyle="#fbf4e3";rr(L,ly-25*u,tw,50*u,10*u);ctx.fill();}
    txt(ln[0],L+tw-16*u,ly,25,"#4a2a10");
    ctx.direction="ltr";ctx.fillStyle="#2b1a0c";ctx.textAlign="left";ctx.textBaseline="middle";
    ctx.font="700 "+(33*u)+"px Georgia,serif";ctx.fillText(fmt(ln[1]),L+16*u,ly);ctx.direction="rtl";});
  const by=y+lines.length*54*u;
  ctx.fillStyle=t.balance>0?"#a11111":"#177245";rr(L,by-27*u,tw,56*u,12*u);ctx.fill();
  txt(t.balance>0?"بقایا":"بقایا، مکمل وصول",L+tw-16*u,by+2*u,25,"#fff");
  ctx.direction="ltr";ctx.fillStyle="#fff";ctx.textAlign="left";ctx.font="700 "+(37*u)+"px Georgia,serif";
  ctx.fillText(fmt(Math.max(0,t.balance)),L+16*u,by+2*u);ctx.direction="rtl";
  ["لال پالش","پیپسی پالش"].forEach((pl,i)=>{const py=y+i*58*u;
    ctx.strokeStyle="#4a2a10";ctx.lineWidth=2.5*u;ctx.strokeRect(R-38*u,py-19*u,38*u,38*u);
    if(b.polish===pl){ctx.strokeStyle="#a11111";ctx.lineWidth=6*u;ctx.beginPath();
      ctx.moveTo(R-32*u,py);ctx.lineTo(R-20*u,py+13*u);ctx.lineTo(R-4*u,py-15*u);ctx.stroke();}
    txt(pl,R-56*u,py,25,"#2b1a0c","right",600);});
  if(b.note)txt("نوٹ: "+b.note,R,y+128*u,fit("نوٹ: "+b.note,CW-tw-60*u,24,600),"#2b1a0c","right",600);
  (b.payments||[]).slice(-5).forEach((pm,i)=>{
    txt("وصولی: "+fmtDate(pm.date)+" — "+fmt(pm.amount)+" روپے",R,y+(b.note?172:128)*u+i*40*u,21,"#177245","right",600);});
  const sy=H-215*u,sx=L+10*u;
  if(signed){ctx.save();ctx.translate(sx+215*u,sy-62*u);ctx.rotate(-0.07);
    ctx.fillStyle="#182666";ctx.font=(118*u)+'px Allura,"Segoe Script",cursive';
    ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("Amjad",0,0);ctx.restore();
    ctx.strokeStyle="#182666";ctx.lineWidth=3*u;ctx.beginPath();
    ctx.moveTo(sx+45*u,sy-9*u);ctx.quadraticCurveTo(sx+215*u,sy+3*u,sx+390*u,sy-25*u);ctx.stroke();}
  ctx.strokeStyle="#4a2a10";ctx.lineWidth=2.5*u;ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(sx+430*u,sy);ctx.stroke();
  txt("دستخط: امجد بھائی",sx+215*u,sy+40*u,29,"#4a2a10","center");
  txt(SHOP.name,sx+215*u,sy+84*u,25,"#6b543a","center",600);
  ctx.fillStyle="#241105";ctx.fillRect(0,H-92*u,W,92*u);
  ctx.fillStyle="#d4af37";ctx.fillRect(0,H-99*u,W,7*u);
  txt(SHOP.addr,W/2,H-46*u,fit(SHOP.addr,W-160*u,29,600),"#f7ead2","center",600);
  if(pages>1)txt("صفحہ "+(page+1)+" / "+pages,W/2,H-150*u,26,"#6b543a","center",600);
}
function renderHi(signed){const b=saveBill(false);if(!b)return null;
  const pages=Math.max(1,Math.ceil(b.items.length/8)),canvases=[];
  for(let i=0;i<pages;i++){const c=document.createElement("canvas");c.width=3720;c.height=5260;drawBill(c,b,signed,i,pages);canvases.push(c);}
  return{canvas:canvases[0],canvases,bill:b};}
function exportPNG(){const r=renderHi(true);if(!r)return;
  r.canvases.forEach((c,i)=>setTimeout(()=>c.toBlob(bl=>download(bl,"Ramzan-Furniture-Bill-"+billCode(r.bill)+(r.canvases.length>1?"-page"+(i+1):"")+".png"),"image/png"),i*600));
  toast(r.canvases.length>1?"دونوں صفحوں کی سلپ بن گئی":"PNG سلپ بن گئی، دستخط سمیت");}
async function sharePNG(){const r=renderHi(true);if(!r)return;
  const files=[];
  for(let i=0;i<r.canvases.length;i++){const bl=await new Promise(res=>r.canvases[i].toBlob(res,"image/png"));
    files.push(new File([bl],"Ramzan-Furniture-Bill-"+billCode(r.bill)+(r.canvases.length>1?"-page"+(i+1):"")+".png",{type:"image/png"}));}
  if(navigator.canShare&&navigator.canShare({files})){
    try{await navigator.share({files,title:"رمضان فرنیچر ہاؤس — بل نمبر "+billCode(r.bill)});return;}catch(e){if(e.name==="AbortError")return;}}
  files.forEach((f,i)=>setTimeout(()=>download(f,f.name),i*600));toast("سلپ محفوظ ہو گئی، واٹس ایپ سے بھیج دیں");}
function buildPDF(images){
  const enc=new TextEncoder(),parts=[],offsets=[];let len=0;
  const push=x=>{const a=typeof x==="string"?enc.encode(x):x;parts.push(a);len+=a.length;};
  push("%PDF-1.4\n");
  const obj=(n,body)=>{offsets[n]=len;push(n+" 0 obj\n");push(body);push("\nendobj\n");};
  const kids=images.map((_,i)=>(3+i*3)+" 0 R").join(" ");
  obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
  obj(2,"<< /Type /Pages /Kids ["+kids+"] /Count "+images.length+" >>");
  images.forEach((im,i)=>{const pn=3+i*3,imn=pn+1,cn=pn+2;
    obj(pn,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 "+imn+" 0 R >> >> /Contents "+cn+" 0 R >>");
    offsets[imn]=len;
    push(imn+" 0 obj\n<< /Type /XObject /Subtype /Image /Width "+im.w+" /Height "+im.h+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+im.jpeg.length+" >>\nstream\n");
    push(im.jpeg);push("\nendstream\nendobj\n");
    const content="q 595.28 0 0 841.89 0 0 cm /Im0 Do Q";
    obj(cn,"<< /Length "+content.length+" >>\nstream\n"+content+"\nendstream");});
  const total=2+images.length*3,xref=len;
  push("xref\n0 "+(total+1)+"\n0000000000 65535 f \n");
  for(let i=1;i<=total;i++)push(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
  push("trailer\n<< /Size "+(total+1)+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF");
  const out=new Uint8Array(len);let p=0;parts.forEach(a=>{out.set(a,p);p+=a.length;});
  return new Blob([out],{type:"application/pdf"});}
async function exportPDF(){const r=renderHi(false);if(!r)return;
  const images=[];
  for(const c of r.canvases){const bl=await new Promise(res=>c.toBlob(res,"image/jpeg",0.96));
    images.push({jpeg:new Uint8Array(await bl.arrayBuffer()),w:c.width,h:c.height});}
  download(buildPDF(images),"Ramzan-Furniture-Bill-"+billCode(r.bill)+".pdf");
  toast(images.length>1?"دو صفحوں کی PDF بن گئی":"PDF بن گئی، دستخط کی جگہ خالی ہے");}

/* ---------- init ---------- */
["custName","custMobile","custAddress","billDate","pickupDate","advance","note"].forEach(id=>$(id).addEventListener("input",refresh));
$("ledDate").value=today();
handleAuthReturn();
try{restoreDraft();renderBills();renderLedger();}catch(e){}
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{try{refresh();}catch(e){}});
if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});

function voiceInput(id,btn){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){toast("اس براؤزر میں بول کر لکھنا نہیں چلتا، کروم استعمال کریں");return;}
  const r=new SR();r.lang="ur-PK";r.interimResults=false;
  btn.classList.add("listening");toast("بولیں، سن رہا ہوں…");
  r.onresult=e=>{let t=e.results[0][0].transcript.trim();
    if(id==="custMobile"){const map={"۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9"};
      t=t.replace(/[۰-۹]/g,d=>map[d]).replace(/[^0-9]/g,"");}
    const el=$(id);el.value=t;el.dispatchEvent(new Event("input"));toast("لکھ دیا گیا ✓");};
  r.onerror=()=>toast("آواز سمجھ نہیں آئی، دوبارہ بولیں");
  r.onend=()=>btn.classList.remove("listening");
  r.start();
}
