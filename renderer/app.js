"use strict";
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const reduceMQ=matchMedia("(prefers-reduced-motion: reduce)");
const reduced=()=>reduceMQ.matches;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const fmt=n=>n.toLocaleString("en-US");
function announce(msg){const l=$("#live");l.textContent="";requestAnimationFrame(()=>l.textContent=msg)}

/* ---------- springs as CSS linear() ---------- */
function springLinear(zeta,omega,n=44){
  const pts=[];
  for(let i=0;i<=n;i++){
    const t=i/n; let x;
    if(zeta>=1) x=1-Math.exp(-omega*t)*(1+omega*t);
    else{const wd=omega*Math.sqrt(1-zeta*zeta);x=1-Math.exp(-zeta*omega*t)*(Math.cos(wd*t)+(zeta*omega/wd)*Math.sin(wd*t))}
    pts.push(+x.toFixed(4));
  }
  pts[n]=1;return `linear(${pts.join(",")})`;
}
document.documentElement.style.setProperty("--spring",springLinear(1,10.5));   // critically damped, no overshoot
document.documentElement.style.setProperty("--spring-b",springLinear(.62,13)); // a little bounce, used where the user's action carried momentum

/* ---------- procedural placeholder photos ---------- */
function mulberry(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const hsl=(h,s,l)=>`hsl(${h} ${s}% ${l}%)`;
function art(scene,seed,px=72){
  const r=mulberry(seed),c=document.createElement("canvas");c.width=c.height=px;const g=c.getContext("2d"),S=px;
  const lin=(a,b)=>{const q=g.createLinearGradient(0,0,0,S);q.addColorStop(0,a);q.addColorStop(1,b);return q};
  const h=r()*40;
  if(scene==="Mountains"){
    g.fillStyle=lin(hsl(205+h/2,60,62),hsl(30+h,80,80));g.fillRect(0,0,S,S);
    g.fillStyle="rgba(255,244,214,.9)";g.beginPath();g.arc(S*(.2+r()*.6),S*.3,S*.07,0,7);g.fill();
    [[.52,.5],[.64,.38],[.78,.26]].forEach(([y,d],k)=>{g.fillStyle=hsl(210+k*6,28-k*4,52-k*14);g.beginPath();g.moveTo(0,S);
      let x=-S*.1;g.lineTo(x,S*(y+.2));while(x<S*1.1){x+=S*(.2+r()*.18);g.lineTo(x-S*.08,S*(y-r()*.2));g.lineTo(x,S*(y+.1+r()*.08))}g.lineTo(S,S);g.fill()});
  }else if(scene==="Beaches"){
    g.fillStyle=lin(hsl(195,70,70),hsl(40,90,88));g.fillRect(0,0,S,S*.5);
    g.fillStyle=lin(hsl(185,70,45),hsl(190,70,32));g.fillRect(0,S*.46,S,S*.26);
    g.fillStyle="rgba(255,255,255,.35)";for(let i=0;i<5;i++)g.fillRect(S*r(),S*(.5+r()*.2),S*(.1+r()*.2),1.5);
    g.fillStyle=hsl(38,55,76);g.beginPath();g.moveTo(0,S*.74);g.quadraticCurveTo(S*.5,S*.64,S,S*.76);g.lineTo(S,S);g.lineTo(0,S);g.fill();
    g.fillStyle="rgba(255,250,225,.95)";g.beginPath();g.arc(S*(.25+r()*.5),S*.24,S*.08,0,7);g.fill();
  }else if(scene==="Food"){
    g.fillStyle=lin(hsl(28,38,32),hsl(22,40,20));g.fillRect(0,0,S,S);
    g.fillStyle="rgba(255,255,255,.05)";for(let i=0;i<5;i++)g.fillRect(0,S*i*.22,S,2);
    g.fillStyle="#f4efe6";g.beginPath();g.arc(S/2,S/2,S*.38,0,7);g.fill();
    g.strokeStyle="rgba(0,0,0,.1)";g.lineWidth=2;g.beginPath();g.arc(S/2,S/2,S*.28,0,7);g.stroke();
    for(let i=0;i<7;i++){g.fillStyle=hsl(r()*360|0,60,55);g.beginPath();g.arc(S*(.35+r()*.3),S*(.35+r()*.3),S*(.04+r()*.07),0,7);g.fill()}
  }else if(scene==="City"){
    g.fillStyle=lin(hsl(250+h,40,28),hsl(18+h/2,85,66));g.fillRect(0,0,S,S);
    let x=0;while(x<S){const w=S*(.1+r()*.12),hh=S*(.25+r()*.45);g.fillStyle=hsl(235,22,12+r()*8);g.fillRect(x,S-hh,w,hh);
      g.fillStyle="rgba(255,205,110,.85)";for(let yy=S-hh+4;yy<S-4;yy+=6)for(let xx=x+3;xx<x+w-3;xx+=6)if(r()<.35)g.fillRect(xx,yy,2.5,3);x+=w+1}
  }else if(scene==="Pets"){
    g.fillStyle=lin(hsl(90+h,30,70),hsl(80+h,30,52));g.fillRect(0,0,S,S);
    const fur=hsl(24+r()*20,50,55-r()*20);g.fillStyle=fur;
    g.beginPath();g.moveTo(S*.26,S*.4);g.lineTo(S*.3,S*.1);g.lineTo(S*.45,S*.3);g.fill();g.beginPath();g.moveTo(S*.74,S*.4);g.lineTo(S*.7,S*.1);g.lineTo(S*.55,S*.3);g.fill();
    g.beginPath();g.ellipse(S/2,S*.56,S*.3,S*.28,0,0,7);g.fill();
    g.fillStyle="#1b1410";g.beginPath();g.arc(S*.4,S*.5,S*.032,0,7);g.arc(S*.6,S*.5,S*.032,0,7);g.fill();
    g.beginPath();g.ellipse(S/2,S*.62,S*.045,S*.03,0,0,7);g.fill();
  }else{ // Night
    g.fillStyle=lin(hsl(228,55,10),hsl(250,45,26));g.fillRect(0,0,S,S);
    g.fillStyle="#fff";for(let i=0;i<26;i++){g.globalAlpha=.3+r()*.7;g.fillRect(S*r(),S*r()*.7,1.4,1.4)}g.globalAlpha=1;
    g.fillStyle="#f6efd8";g.beginPath();g.arc(S*(.3+r()*.4),S*.28,S*.1,0,7);g.fill();
    g.fillStyle=hsl(230,35,8);g.beginPath();g.moveTo(0,S);g.lineTo(0,S*.78);g.quadraticCurveTo(S*.3,S*.62,S*.55,S*.78);g.quadraticCurveTo(S*.8,S*.66,S,S*.8);g.lineTo(S,S);g.fill();
  }
  return c.toDataURL("image/jpeg",.78);
}

/* ---------- data ---------- */
const api=window.sorter;
const DEMO_SCENES=["Mountains","Beaches","Food","City","Pets","Night"]; // only used to draw the idle sphere
const MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const PALETTE=["#ff9d5c","#5cc8b0","#f2c94c","#7aa7ff","#ef6f8e","#9bd96b","#c79bff","#8bd3f0"];
function demoItems(n){const r=mulberry(3),out=[];for(let i=0;i<n;i++)out.push({url:art(DEMO_SCENES[(r()*6)|0],100+i)});return out}
const placeName=it=>it.city?(it.city===it.country?it.country:`${it.city}, ${it.country}`):"No location";
const groupKey=(it,mode)=>mode==="scene"?(it.scene||"Other"):mode==="people"?(it.person||"Not analysed"):mode==="place"?placeName(it):String(it.year);
const NOAN=m=>m==="year"||m==="place";
const photoURL=p=>"app://local/photo?p="+encodeURIComponent(p);
let ENV={platform:"linux",pictures:"",home:""};
const sepc=()=>ENV.platform==="win32"?"\\":"/";
const joinP=(a,b)=>a.replace(/[\\/]+$/,"")+sepc()+b;
const baseName=p=>p.replace(/[\\/]+$/,"").split(/[\\/]/).pop()||p;
const fmtBytes=b=>b>=1e9?(b/1e9).toFixed(1)+" GB":b>=1e6?Math.round(b/1e6)+" MB":Math.max(1,Math.round(b/1e3))+" KB";
async function pool(list,n,fn){let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<list.length){const k=i++;await fn(list[k],k)}}))}
function setBar(bar,p){bar.style.width=Math.max(0,Math.min(100,p*100))+"%"}

/* ---------- state ---------- */
const S={step:1,srcPath:null,destPath:"",items:[],analyzed:{scene:false,people:false},lastLog:null,lastResult:null,scanInfo:null,totalBytes:0,free:null,mode:"scene",lowq:false,similar:false,folders:[],over:new Map(),sub:"none",copy:true,dupes:true,rename:false,sel:new Set(),open:new Set(),
  folderSeq:0,tiles:[],sorted:false,running:false};
const UNS={id:"unsorted",name:"Unsorted",color:"#9aa0aa",sys:true}, DUP={id:"dupes",name:"_Review/Duplicates",color:"#d4d7de",sys:true}, LOWQ={id:"lowq",name:"_Review/Low quality",color:"#c9b8a6",sys:true}, SIM={id:"similar",name:"_Review/Similar shots",color:"#b6c4d8",sys:true};
const SYS={dupes:DUP,lowq:LOWQ,similar:SIM},reviewOn=id=>id==="dupes"?S.dupes:id==="lowq"?S.lowq:S.similar;
const rank=k=>({"Other faces":1,"Not sure who":2,"No faces":3,"No location":4})[k]||0;
function buildFolders(){
  const m=new Map();S.items.forEach(it=>{const k=groupKey(it,S.mode);m.set(k,(m.get(k)||0)+1)});
  let keys=[...m.keys()];
  if(S.mode==="year")keys.sort();else keys.sort((a,b)=>rank(a)-rank(b)||m.get(b)-m.get(a));
  S.folders=keys.map((k,i)=>({id:"f"+(S.folderSeq++),key:k,name:k,color:PALETTE[i%PALETTE.length],custom:false}));
  if(S.mode==="people"){const m=new Map();S.items.forEach(it=>{if(it.personId)m.set(it.person,it.personId)});S.folders.forEach(f=>{f.personId=m.get(f.key)||null})}
  S.over.clear();S.sel.clear();S.open.clear();
}
const allFolders=()=>S.folders;
const findFolder=id=>S.folders.find(f=>f.id===id)||(id==="unsorted"?UNS:SYS[id]||null);
function folderOf(it){
  if(S.dupes&&it.dupe)return"dupes";
  if(S.lowq&&it.lowq)return"lowq";
  if(S.similar&&it.similarOf)return"similar";
  const o=S.over.get(it.id);if(o&&(o==="unsorted"||S.folders.some(f=>f.id===o)))return o;
  const f=S.folders.find(f=>!f.custom&&f.key===groupKey(it,S.mode));return f?f.id:"unsorted";
}
function tally(){const c=new Map();S.items.forEach(it=>{const f=folderOf(it);c.set(f,(c.get(f)||0)+1)});return c}
const subKey=it=>S.sub==="year"?String(it.year):S.sub==="month"?`${it.year}-${String(it.month+1).padStart(2,"0")}`:null;

/* ---------- sphere ---------- */
const stage=$("#stage"),tilesEl=$("#tiles");
const sph={rx:-.28,ry:0,vx:0,vy:0,auto:.16,paused:false,drag:false,last:0,pid:null,lx:0,ly:0,lt:0};
function buildTiles(items,animate=true){
  tilesEl.replaceChildren();S.tiles=[];
  const N=Math.min(90,items.length),r=mulberry(7),idx=items.map((_,i)=>i).sort(()=>r()-.5).slice(0,N);
  idx.forEach((ii,i)=>{
    const y=1-(i+.5)/N*2,rad=Math.sqrt(1-y*y),th=i*2.399963229728653;
    const el=document.createElement("div");el.className="tile";const inn=document.createElement("div");inn.className="inner";
    const im=new Image();im.alt="";im.src=items[ii].url;inn.append(im);el.append(inn);tilesEl.append(el);
    if(animate&&!reduced())inn.animate([{transform:"scale(.3)",opacity:0},{transform:"scale(1)",opacity:1}],{duration:650,delay:i*14,easing:getComputedStyle(document.documentElement).getPropertyValue("--spring-b")||"ease-out",fill:"backwards"});
    S.tiles.push({el,inn,item:items[ii],x:Math.cos(th)*rad,y,z:Math.sin(th)*rad,alive:true});
  });
  paintRings();
}
function paintRings(){
  const on=S.step>=2&&S.items.length;
  S.tiles.forEach(t=>{
    if(!on){t.inn.style.removeProperty("--ring");return}
    const f=findFolder(folderOf(t.item));t.inn.style.setProperty("--ring",f?f.color:"rgba(255,255,255,.3)");
  });
}
function project(){
  const R=206;
  const cy=Math.cos(sph.ry),sy=Math.sin(sph.ry),cx=Math.cos(sph.rx),sx=Math.sin(sph.rx);
  for(const t of S.tiles){
    if(!t.alive)continue;
    const x1=t.x*cy+t.z*sy,z1=-t.x*sy+t.z*cy,y1=t.y*cx-z1*sx,z2=t.y*sx+z1*cx;
    const k=1/(1-z2*.24),d=(z2+1)/2;
    t.el.style.transform=`translate3d(${(x1*R*k).toFixed(1)}px,${(y1*R*k).toFixed(1)}px,0) scale(${(k*(.8+d*.22)).toFixed(3)})`;
    t.el.style.opacity=(.3+.7*Math.pow(d,1.1)).toFixed(2);
    t.el.style.zIndex=Math.round(d*100);
  }
}
function tick(t){
  const dt=Math.min(.05,(t-sph.last)/1000||0);sph.last=t;
  if(!sph.drag){
    const target=(sph.paused||reduced())?0:sph.auto;
    sph.vy+=(target-sph.vy)*(1-Math.exp(-dt*1.3));          // momentum eases back to the idle spin
    sph.vx*=Math.exp(-dt*2.6);
    sph.ry+=sph.vy*dt;sph.rx+=sph.vx*dt;
    sph.rx+=(-.28-sph.rx)*(1-Math.exp(-dt*.6));
  }
  sph.rx=Math.max(-1.2,Math.min(1.2,sph.rx));
  project();requestAnimationFrame(tick);
}
stage.addEventListener("pointerdown",e=>{
  if(e.target.closest("#pauseBtn"))return;
  sph.drag=true;sph.pid=e.pointerId;stage.setPointerCapture(e.pointerId);stage.classList.add("dragging");
  sph.lx=e.clientX;sph.ly=e.clientY;sph.lt=e.timeStamp;
});
stage.addEventListener("pointermove",e=>{
  if(!sph.drag||e.pointerId!==sph.pid)return;
  const s=1/(stageScale||1),dx=(e.clientX-sph.lx)*s,dy=(e.clientY-sph.ly)*s,dt=Math.max(.008,(e.timeStamp-sph.lt)/1000);
  sph.ry+=dx*.0075;sph.rx+=dy*.0075;                             // 1:1 with the pointer
  sph.vy+=((dx*.0075/dt)-sph.vy)*.5;sph.vx+=((dy*.0075/dt)-sph.vx)*.5; // keep the release velocity
  sph.lx=e.clientX;sph.ly=e.clientY;sph.lt=e.timeStamp;
});
const endDrag=e=>{if(e.pointerId!==sph.pid)return;sph.drag=false;stage.classList.remove("dragging");
  if(e.timeStamp-sph.lt>90){sph.vy*=.2;sph.vx*=.2}};
stage.addEventListener("pointerup",endDrag);stage.addEventListener("pointercancel",endDrag);
stage.addEventListener("keydown",e=>{
  const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!k)return;
  e.preventDefault();sph.vy+=k[0]*1.1;sph.vx+=k[1]*.8;
});
$("#pauseBtn").addEventListener("click",()=>{
  sph.paused=!sph.paused;const b=$("#pauseBtn");b.setAttribute("aria-pressed",sph.paused);
  b.querySelector("span").textContent=sph.paused?"Resume spin":"Pause spin";
  b.querySelector("use").setAttribute("href",sph.paused?"#i-play":"#i-pause");
});

/* ---------- stage placement per step ---------- */
let stageScale=1;
function layoutStage(first){
  const w=innerWidth,h=innerHeight,top=64,L=520;let cx,cy,s;
  if(S.step===4){
    const sh=Math.max(190,Math.min(h*.34,340));$("#spacer").style.height=sh+"px";
    cx=w/2;cy=top+12+sh/2;s=sh/(L*.98);
  }else if(w<=900){cx=w/2;cy=top+112;s=.4}
  else{
    const pw=S.step===3?640:560,start=32+pw+24;
    cx=(start+w)/2;cy=top+(h-top)/2-10;s=Math.min((w-start-24)/L,(h-top-70)/L,1.12)*(S.step===3?.92:1);
  }
  stageScale=s;
  if(first)stage.classList.add("no-ease");
  stage.style.transform=`translate(${cx-L/2}px,${cy-L/2}px) scale(${s})`;
  if(first){stage.offsetWidth;stage.classList.remove("no-ease")}
}
addEventListener("resize",()=>{stage.classList.add("no-ease");layoutStage();requestAnimationFrame(()=>stage.classList.remove("no-ease"));movePill(true)});

/* ---------- ambient glow follows the photos on screen ---------- */
function paintAmbient(){
  const cols=$$("#ambient i");const base=S.step>=2?S.folders.map(f=>f.color):PALETTE;
  cols.forEach((el,i)=>{el.style.background=base[(i*2)%base.length]||PALETTE[i]});
}

/* ---------- step navigation ---------- */
const stepEls=[null,$("#s1"),$("#s2"),$("#s3"),$("#s4")];
const stepLis=$$("#steps li");
function movePill(instant){
  const li=stepLis[S.step-1],p=$("#pill");
  if(instant){p.style.transition="none"}
  p.style.width=li.offsetWidth+"px";p.style.transform=`translateX(${li.offsetLeft}px)`;
  if(instant){p.offsetWidth;p.style.transition=""}
  stepLis.forEach((l,i)=>{l.classList.toggle("done",i<S.step-1);i===S.step-1?l.setAttribute("aria-current","step"):l.removeAttribute("aria-current")});
}
function go(n,{focus=true}={}){
  if(n===S.step)return;
  const from=stepEls[S.step],to=stepEls[n];
  from.classList.remove("is-active");from.inert=true;
  S.step=n;document.body.dataset.step=n;to.inert=false;to.classList.add("is-active");to.scrollTop=0;
  movePill();layoutStage();paintRings();paintAmbient();
  if(n===3){renderTree(true);refreshFree()}
  if(n===2)renderPreviews();
  if(n===4)buildCards();
  if(focus)setTimeout(()=>$("h1",to).focus({preventScroll:true}),60);
  announce($("h1",to).textContent);
}
$$("[data-to]").forEach(b=>b.addEventListener("click",()=>go(+b.dataset.to)));

/* ---------- step 1: source, destination, scan ---------- */
const sources=[]; // {path,label,sub,usb}
let scanAbort=false;
function renderSources(newPath){
  const box=$("#srcList");box.replaceChildren();
  sources.forEach(s=>{
    const l=document.createElement("label");l.className="src";if(s.path===newPath&&!reduced())l.style.animation="rowIn .55s var(--spring-b) both";
    const inp=document.createElement("input");inp.type="radio";inp.name="src";inp.value=s.path;inp.checked=s.path===S.srcPath;
    inp.addEventListener("change",()=>{S.srcPath=s.path;$("#go1").disabled=false});
    const ico=document.createElement("span");ico.className="ico";ico.innerHTML=`<svg class="i"><use href="#i-${s.usb?"usb":"folder"}"/></svg>`;
    const t=document.createElement("span");t.className="t";const b=document.createElement("b");b.textContent=s.label;
    if(s.usb){const g=document.createElement("span");g.className="tag";g.textContent="USB";b.append(" ",g)}
    const sm=document.createElement("small");sm.textContent=s.sub||s.path;sm.title=s.path;t.append(b,sm);
    const rd=document.createElement("span");rd.className="radio";
    l.append(inp,ico,t,rd);box.append(l);
  });
}
function addSource(s,select){
  const ex=sources.find(x=>x.path===s.path);
  if(!ex)sources.push(s);
  if(select){S.srcPath=s.path;$("#go1").disabled=false}
  renderSources(ex?null:s.path);
}
async function refreshDrives(){
  if(S.step!==1||$("#scan").classList.contains("on"))return;
  let d=[];try{d=await api.drives()}catch{}
  const keep=sources.filter(s=>!s.usb),usb=d.map(x=>({path:x.path,label:x.label,sub:x.path+(x.size?"  ·  "+fmtBytes(x.size):""),usb:true}));
  const before=sources.filter(s=>s.usb).map(s=>s.path).join("|");
  if(before===usb.map(s=>s.path).join("|"))return;
  const added=usb.find(u=>!before.includes(u.path));
  sources.length=0;sources.push(...usb,...keep);
  if(S.srcPath&&!sources.some(s=>s.path===S.srcPath)){S.srcPath=null;$("#go1").disabled=true}
  renderSources(added&&added.path);
  if(added)announce(`${added.label} connected`);
}
$("#pickSrc").addEventListener("click",async()=>{
  const p=await api.pickFolder({title:"Choose the folder with your photos",defaultPath:ENV.pictures});
  if(p)addSource({path:p,label:baseName(p),sub:p},true);
});
$("#destBtn").addEventListener("click",async()=>{
  const p=await api.pickFolder({title:"Where should the sorted copies go?",defaultPath:S.destPath||ENV.pictures});
  if(p){setDest(p);announce("Destination "+p)}
});
function setDest(p){S.destPath=p;if(S.step===3)refreshFree();$("#destPath").textContent=p;$("#destPath").title=p;$("#rootPath").textContent=p+sepc()}

function setScanUI(on){$("#scan").classList.toggle("on",on);$("#a1").style.display=on?"none":"";$("#scanMsg").textContent=""}
function scanText(label,num,p){$("#scanLabel").textContent=label;$("#scanNum").textContent=num;if(p!=null)setBar($("#scanBar"),p)}

/** Sharpness, brightness and a 64-bit "look" hash, all from the small copy we already decoded */
function measure(it,bmp){
  const k=256/Math.max(bmp.width,bmp.height,1),w=Math.max(8,Math.round(bmp.width*Math.min(1,k))),h=Math.max(8,Math.round(bmp.height*Math.min(1,k)));
  const c=new OffscreenCanvas(w,h),g=c.getContext("2d",{willReadFrequently:true});g.drawImage(bmp,0,0,w,h);
  const d=g.getImageData(0,0,w,h).data,y=new Float32Array(w*h);let sum=0;
  for(let i=0;i<w*h;i++){y[i]=.299*d[i*4]+.587*d[i*4+1]+.114*d[i*4+2];sum+=y[i]}
  let s1=0,s2=0,n=0;
  for(let r=1;r<h-1;r++)for(let q=1;q<w-1;q++){const l=y[(r-1)*w+q]+y[(r+1)*w+q]+y[r*w+q-1]+y[r*w+q+1]-4*y[r*w+q];s1+=l;s2+=l*l;n++}
  const m=s1/n;it.sharp=Math.round(s2/n-m*m);it.luma=Math.round(sum/(w*h));
  const c2=new OffscreenCanvas(9,8),g2=c2.getContext("2d",{willReadFrequently:true});g2.drawImage(bmp,0,0,9,8);
  const e=g2.getImageData(0,0,9,8).data,gr=i=>.299*e[i*4]+.587*e[i*4+1]+.114*e[i*4+2];let hi=0,lo=0;
  for(let r=0;r<8;r++)for(let q=0;q<8;q++){const bit=gr(r*9+q)>gr(r*9+q+1)?1:0,idx=r*8+q;if(idx<32)hi=(hi<<1|bit)>>>0;else lo=(lo<<1|bit)>>>0}
  it.hash=[hi,lo];
}
const pop=x=>{x=x-((x>>>1)&0x55555555);x=(x&0x33333333)+((x>>>2)&0x33333333);return(((x+(x>>>4))&0x0F0F0F0F)*0x01010101)>>>24};
const hamming=(a,b)=>pop((a[0]^b[0])>>>0)+pop((a[1]^b[1])>>>0);
const BLUR_BELOW=40,DARK_BELOW=26,SIM_BITS=6,SIM_WINDOW=10*60*1000;
/** Marks soft or very dark photos, and groups near-identical shots (bursts, retakes), keeping the best of each group */
function judgeQuality(items){
  items.forEach(it=>{it.lowq=!it.placeholder&&it.sharp!=null&&(it.sharp<BLUR_BELOW||it.luma<DARK_BELOW);it.similarOf=null});
  const cand=items.filter(i=>i.hash&&!i.dupe).sort((a,b)=>a.date-b.date),par=new Map(cand.map((i,k)=>[k,k]));
  const find=x=>{while(par.get(x)!==x){par.set(x,par.get(par.get(x)));x=par.get(x)}return x};
  for(let i=0;i<cand.length;i++)for(let j=i-1;j>=Math.max(0,i-8)&&cand[i].date-cand[j].date<=SIM_WINDOW;j--)
    if(hamming(cand[i].hash,cand[j].hash)<=SIM_BITS)par.set(find(i),find(j));
  const groups=new Map();cand.forEach((it,k)=>{const r=find(k);(groups.get(r)||groups.set(r,[]).get(r)).push(it)});
  const qual=it=>Math.log(1+(it.sharp||0))*2+(it.luma<DARK_BELOW||it.luma>235?-3:0)+Math.log(1+(it.size||0))*.05;
  for(const g of groups.values()){if(g.length<2)continue;g.sort((a,b)=>qual(b)-qual(a));g.slice(1).forEach(it=>{it.similarOf=g[0].path})}
}

/** Draws a small tile and a mid-size copy that later analysis reads (so big originals are decoded only once). */
async function makeThumb(it,MID){
  if(it.heic){it.url=art("Night",it.id+1);it.placeholder=true;return}
  const resp=await fetch(photoURL(it.path));if(!resp.ok)throw new Error("read failed");
  const big=Math.max(it.w||0,it.h||0);   // known from EXIF: lets the decoder skip full-size decoding
  const opts=big>MID*1.5?(it.w>=it.h?{resizeWidth:MID,resizeQuality:"medium"}:{resizeHeight:MID,resizeQuality:"medium"}):undefined;
  const bmp=await createImageBitmap(await resp.blob(),opts);
  try{
    const T=96,c=new OffscreenCanvas(T,T),g=c.getContext("2d"),m=Math.min(bmp.width,bmp.height);
    g.drawImage(bmp,(bmp.width-m)/2,(bmp.height-m)/2,m,m,0,0,T,T);
    const tb=await c.convertToBlob({type:"image/jpeg",quality:.8});
    const url=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(tb)});
    const k=Math.min(1,MID/Math.max(bmp.width,bmp.height)),w=Math.max(1,Math.round(bmp.width*k)),h=Math.max(1,Math.round(bmp.height*k));
    const c2=new OffscreenCanvas(w,h);c2.getContext("2d").drawImage(bmp,0,0,w,h);
    it.mid=await c2.convertToBlob({type:"image/jpeg",quality:.72});
    measure(it,bmp);
    it.url=url;
  }finally{bmp.close()}
}
$("#scanCancel").addEventListener("click",()=>{scanAbort=true;api.cancelScan()});
$("#go1").addEventListener("click",async()=>{
  if(!S.srcPath)return;
  scanAbort=false;setScanUI(true);scanText("Finding photos…","",0);
  const off=api.onScan(p=>{
    if(p.phase==="list")scanText("Finding photos…",fmt(p.done),null);
    else if(p.phase==="read")scanText("Reading dates…",`${fmt(p.done)} / ${fmt(p.total)}`,.05+.25*p.done/Math.max(1,p.total));
    else scanText("Checking for exact duplicates…",`${fmt(p.done)} / ${fmt(p.total)}`,.3+.1*p.done/Math.max(1,p.total));
  });
  const res=await api.scan({root:S.srcPath,exclude:S.destPath});off();
  if(!res.ok||!res.items.length){
    setScanUI(false);
    $("#scanMsg").textContent=scanAbort?"Scan cancelled.":res.ok?"No photos found in that folder. Try another one.":"Couldn’t read that folder: "+res.error;
    announce($("#scanMsg").textContent);return;
  }
  const items=res.items;items.forEach(it=>{it.scene=null;it.person=null});
  const MID=items.length>3000?384:480,order=items.map((_,i)=>i),r=mulberry(11);
  order.sort(()=>r()-.5);
  const LANES=Math.max(3,Math.min(8,navigator.hardwareConcurrency||4)),first=order.slice(0,90),rest=order.slice(90);let done=0,tilesBuilt=false;
  const doOne=async i=>{
    if(scanAbort)return;const it=items[i];
    try{await makeThumb(it,MID)}catch{it.bad=true}
    scanText("Making previews…",`${fmt(++done)} / ${fmt(items.length)}`,.4+.6*done/items.length);
  };
  await pool(first,LANES,doOne);
  if(!scanAbort){buildTiles(items.filter(i=>i.url),true);tilesBuilt=true}
  await pool(rest,LANES,doOne);
  if(scanAbort){setScanUI(false);$("#scanMsg").textContent="Scan cancelled.";return}
  const good=items.filter(i=>!i.bad),skipped=items.length-good.length;
  S.items=good;S.analyzed={scene:false,people:false};
  S.scanInfo={videos:res.videos,heic:res.heic,skipped,unreadable:res.unreadable};
  S.totalBytes=good.reduce((a,b)=>a+b.size,0);
  // heic files can't be drawn or analysed here: they sort by date, and go to "Other" for scene
  good.forEach(it=>{if(it.heic){it.scene="Other";it.person="Not analysed"}});
  buildFolders();if(!tilesBuilt)buildTiles(good,true);
  judgeQuality(good);
  const nLow=good.filter(i=>i.lowq).length,nSim=good.filter(i=>i.similarOf).length;
  $("#lowqNote").textContent=nLow?`${fmt(nLow)} look blurry or very dark`:"None found";$("#simNote").textContent=nSim?`${fmt(nSim)} near-copies, best of each kept`:"None found";
  $("#optLowq").checked=S.lowq=false;$("#optSim").checked=S.similar=false;$("#optLowq").disabled=!nLow;$("#optSim").disabled=!nSim;
  const dupes=good.filter(i=>i.dupe).length,bits=[];
  bits.push(`Found ${fmt(good.length)} photos.`);S.places=res.places||{withGps:0,guessed:0};const pl=S.places;if(pl.withGps)bits.push(`${fmt(pl.withGps)} ${pl.withGps===1?"has":"have"} a GPS location${pl.guessed?` and ${fmt(pl.guessed)} more take it from a photo shot nearby in time`:""}.`);if(dupes)bits.push(`${fmt(dupes)} ${dupes===1?"is an exact copy":"are exact copies"} of another.`);
  if(res.heic)bits.push(`${fmt(res.heic)} HEIC ${res.heic===1?"photo":"photos"} will sort by date only.`);
  if(skipped)bits.push(`${skipped} couldn’t be read.`);
  if(res.videos)bits.push(`${fmt(res.videos)} ${res.videos===1?"video is":"videos are"} left alone.`);
  $("#found").textContent=bits.join(" ");
  $("#dupNote").textContent=dupes?`${fmt(dupes)} exact copies, kept in _Review`:"No exact copies found";
  $("#optDup").checked=S.dupes=true;$("#optDup").disabled=!dupes;
  await sleep(reduced()?0:250);
  go(2);setScanUI(false);
});

/* ---------- step 2: method + on-device analysis ---------- */
function renderPreviews(){
  ["scene","people","year","place"].forEach(mode=>{
    const el=$(`[data-prev=${mode}]`);el.replaceChildren();
    if(!NOAN(mode)&&!S.analyzed[mode]){const c=document.createElement("span");c.className="chip";c.textContent="Analysed on this computer when you continue";el.append(c);return}
    const m=new Map();S.items.forEach(it=>{const k=groupKey(it,mode);m.set(k,(m.get(k)||0)+1)});
    let ks=[...m.keys()];ks=mode==="year"?ks.sort():ks.sort((a,b)=>rank(a)-rank(b)||m.get(b)-m.get(a));
    ks.slice(0,4).forEach((k,i)=>{const c=document.createElement("span");c.className="chip";c.style.setProperty("--c",PALETTE[i]);const d=document.createElement("i");c.append(d,k+" ");const n=document.createElement("span");n.className="num";n.textContent=m.get(k);c.append(n);el.append(c)});
    if(ks.length>4){const c=document.createElement("span");c.className="chip";c.textContent=`+${ks.length-4} more`;el.append(c)}
  });
}
$$("input[name=mode]").forEach(r=>r.addEventListener("change",()=>{
  S.mode=r.value;buildFolders();$("#scan2Msg").textContent="";
  $("#subYear").style.display=S.mode==="year"?"none":"";if(S.mode==="year"&&S.sub==="year"){S.sub="none";$("input[name=sub][value=none]").checked=true}
  paintRings();paintAmbient();placeThumbs();
}));
async function runAnalysis(mode){
  $("#a2").style.display="none";$("#scan2").classList.add("on");$("#scan2Msg").textContent="";
  const lab=$("#scan2Label"),num=$("#scan2Num"),bar=$("#scan2Bar");setBar(bar,0);num.textContent="";
  const todo=S.items.filter(i=>!i.dupe&&!i.heic),t0=performance.now();
  const cb=(p)=>{
    if(p.phase==="model"){lab.textContent=p.text;num.textContent=p.pct!=null?Math.round(p.pct)+"%":"";setBar(bar,(p.pct||0)/100)}
    else{const eta=p.done>20?Math.round((performance.now()-t0)/p.done*(p.total-p.done)/1000):null;
      lab.textContent=mode==="scene"?"Looking at your photos…":(p.cached&&p.done<=p.cached?"Using what it remembers…":"Finding faces…");
      num.textContent=`${fmt(p.done)} / ${fmt(p.total)}`+(p.cached?`  ·  ${fmt(p.cached)} remembered`:"")+(eta&&eta>5?`  ·  about ${eta>90?Math.round(eta/60)+" min":eta+" s"} left`:"");setBar(bar,p.done/p.total)}
  };
  try{
    if(mode==="scene")await Analyzer.scene(todo,cb);else S.peopleSummary=await Analyzer.people(todo,cb);
    const byPath=new Map(S.items.filter(i=>!i.dupe).map(i=>[i.path,i]));
    S.items.forEach(i=>{if(i.dupe){const o=byPath.get(i.dupeOf);if(o){i.scene=o.scene;i.person=o.person;i.personId=o.personId}else{i.scene=i.scene||"Other";i.person=i.person||"No faces"}}});
    S.items.forEach(i=>{if(!i.scene)i.scene="Other";if(!i.person)i.person="No faces"});
    S.analyzed[mode]=true;return true;
  }catch(e){
    console.error(e);$("#scan2Msg").textContent=(e&&e.userMessage)||("Analysis stopped: "+(e&&e.message||e));announce($("#scan2Msg").textContent);return false;
  }finally{$("#scan2").classList.remove("on");$("#a2").style.display=""}
}
$("#to3").addEventListener("click",async()=>{
  if(!NOAN(S.mode)&&!S.analyzed[S.mode]){
    $("#to3").disabled=true;const ok=await runAnalysis(S.mode);$("#to3").disabled=false;if(!ok)return;
    buildFolders();renderPreviews();paintRings();paintAmbient();
  }
  go(3);
  const ps=S.peopleSummary;S.peopleSummary=null;
  if(S.mode==="people"&&ps&&(ps.known||ps.created||ps.unsure))toast(`${ps.known?`Recognised ${fmt(ps.known)} photos of people you’ve already named. `:""}${ps.created?`${ps.created} new ${ps.created===1?"person":"people"} found. `:""}${ps.unsure?`${fmt(ps.unsure)} photos were too unclear to name and are in “Not sure who”.`:""}`,null);
});

/* ---------- step 3: folder tree ---------- */
const rows=new Map(); // id -> li
const chevSVG='<svg class="i" aria-hidden="true"><use href="#i-chev"/></svg>';
function sanitize(s){return s.replace(/[\\/:*?"<>|]/g,"").replace(/^\.+/,"").trim().slice(0,40)}
function buildRow(f){
  const li=document.createElement("li");li.className="row in";li.dataset.id=f.id;li.style.setProperty("--c",f.color);
  li.innerHTML=`<div class="row-main">
    <button class="chev" type="button" aria-expanded="false">${chevSVG}</button><span class="fico" aria-hidden="true"></span>
    <input class="name" type="text" aria-label="Folder name" maxlength="40" ${f.sys?"readonly tabindex=-1":""}>
    <span class="count num"></span>
    ${f.sys?'<span style="width:44px"></span>':'<button class="icon-btn rm" type="button"><svg class="i" aria-hidden="true"><use href="#i-x"/></svg></button>'}
  </div><div class="detail"><div class="inner"></div></div>`;
  const inp=$(".name",li);inp.value=f.name;
  inp.addEventListener("change",()=>{
    let v=sanitize(inp.value);
    if(!v){v=f.name;announce("Folder name can’t be empty")}
    else if(S.folders.some(o=>o!==f&&o.name.toLowerCase()===v.toLowerCase())){let k=2;while(S.folders.some(o=>o.name.toLowerCase()===`${v} ${k}`.toLowerCase()))k++;v=`${v} ${k}`;announce("That name is taken, so we added a number")}
    else if(v!==inp.value.trim())announce("Removed characters that folders can’t contain");
    f.name=v;inp.value=v;if(S.mode==="people"&&f.personId)Analyzer.People.rename(f.personId,v);$(".rm",li)?.setAttribute("aria-label",`Remove ${v} folder`);$(".chev",li).setAttribute("aria-label",`Show photos in ${v}`);
  });
  inp.addEventListener("keydown",e=>{if(e.key==="Enter")inp.blur()});
  const chev=$(".chev",li);chev.setAttribute("aria-label",`Show photos in ${f.name}`);
  chev.addEventListener("click",()=>{const o=chev.getAttribute("aria-expanded")!=="true";chev.setAttribute("aria-expanded",o);o?S.open.add(f.id):S.open.delete(f.id);renderDetail(f.id)});
  $(".rm",li)?.addEventListener("click",()=>removeFolder(f.id));
  $(".rm",li)?.setAttribute("aria-label",`Remove ${f.name} folder`);
  li.addEventListener("animationend",()=>li.classList.remove("in"));
  return li;
}
function renderDetail(id){
  const li=rows.get(id);if(!li)return;const inner=$(".detail .inner",li),open=S.open.has(id);
  const d=$(".detail",li);inner.replaceChildren();
  const mine=S.items.filter(it=>folderOf(it)===id);
  if(S.sub!=="none"&&mine.length){
    const m=new Map();mine.forEach(it=>{const k=subKey(it);m.set(k,(m.get(k)||0)+1)});
    const ul=document.createElement("ul");ul.className="sub";
    [...m.keys()].sort().forEach(k=>{const l=document.createElement("li");l.innerHTML=`<span>${k}</span><span>${m.get(k)}</span>`;ul.append(l)});
    inner.append(ul);
  }
  if(open){
    const t=document.createElement("div");t.className="thumbs";
    if(!mine.length)t.innerHTML='<span class="hint" style="margin:0">Empty. Select photos in another folder, then move them here.</span>';
    mine.slice(0,40).forEach(it=>{const b=document.createElement("button");b.type="button";b.className="th";b.setAttribute("aria-pressed",S.sel.has(it.id));
      b.setAttribute("aria-label",`${it.name}, ${it.year}`);b.innerHTML=`<img alt="" src="${it.url}">`;
      b.addEventListener("click",()=>{S.sel.has(it.id)?S.sel.delete(it.id):S.sel.add(it.id);b.setAttribute("aria-pressed",S.sel.has(it.id));updateMoveBar()});t.append(b)});
    if(mine.length>40){const m=document.createElement("span");m.className="hint";m.style.alignSelf="center";m.textContent=`+${mine.length-40} more`;t.append(m)}
    inner.append(t);
  }
}
function renderTree(rebuild){
  const list=$("#tree");
  if(rebuild){rows.clear();list.replaceChildren()}
  const c=tally(),want=[...S.folders];
  if(c.get("unsorted"))want.push(UNS);Object.values(SYS).forEach(f=>{if(reviewOn(f.id)&&c.get(f.id))want.push(f)});
  for(const [id,li] of rows)if(!want.some(f=>f.id===id)){rows.delete(id);li.classList.add("out");setTimeout(()=>li.remove(),380)}
  want.forEach((f,i)=>{
    let li=rows.get(f.id);
    if(!li){li=buildRow(f);rows.set(f.id,li);const live=[...list.children].filter(x=>!x.classList.contains("out"));list.insertBefore(li,live[i]||null);}
    const cnt=$(".count",li),v=c.get(f.id)||0;
    if(cnt.textContent!==String(v)){const had=cnt.textContent!=="";cnt.textContent=v;if(had&&!reduced()){cnt.classList.remove("bump");void cnt.offsetWidth;cnt.classList.add("bump")}}
    renderDetail(f.id);
  });
  fillMoveTo();updateFit();
}
function updateFit(){
  const n=S.items.length,c=tally(),fo=S.folders.length+(c.get("unsorted")?1:0)+Object.values(SYS).filter(f=>reviewOn(f.id)&&c.get(f.id)).length;
  const short=S.copy&&S.free!=null&&S.totalBytes>S.free*.98;
  $("#fit").textContent=short?`Needs ${fmtBytes(S.totalBytes)} but only ${fmtBytes(S.free)} is free there.`:
    `${fmt(n)} photos into ${fo} folders`+(S.copy?` · needs ${fmtBytes(S.totalBytes)}`+(S.free!=null?` of ${fmtBytes(S.free)} free`:""):"");
  $("#startBtn").textContent=`Sort ${fmt(n)} photos`;$("#startBtn").disabled=short||!n}
async function refreshFree(){S.free=await api.freeSpace(S.destPath);updateFit()}
function removeFolder(id){
  const f=S.folders.find(x=>x.id===id);if(!f)return;
  const moved=S.items.filter(it=>folderOf(it)===id).map(it=>it.id),idx=S.folders.indexOf(f);
  moved.forEach(i=>S.over.set(i,"unsorted"));S.folders.splice(idx,1);S.open.delete(id);
  moved.forEach(i=>S.sel.delete(i));
  renderTree();updateMoveBar();paintRings();paintAmbient();
  toast(moved.length?`Removed ${f.name}. ${moved.length} photos moved to Unsorted.`:`Removed ${f.name}.`,()=>{
    S.folders.splice(idx,0,f);moved.forEach(i=>S.over.delete(i));renderTree();paintRings();paintAmbient();announce(`${f.name} restored`);
  });
}
$("#addFolder").addEventListener("click",()=>{
  let k=1,name="New folder";while(S.folders.some(f=>f.name===name))name=`New folder ${++k}`;
  const f={id:"f"+(S.folderSeq++),key:null,name,color:PALETTE[S.folders.length%PALETTE.length],custom:true};
  S.folders.push(f);renderTree();paintAmbient();
  const inp=$(".name",rows.get(f.id));rows.get(f.id).scrollIntoView({block:"nearest",behavior:reduced()?"auto":"smooth"});inp.focus();inp.select();
  announce("New folder added. Type a name.");
});
function fillMoveTo(){
  const sel=$("#moveTo"),prev=sel.value;sel.replaceChildren();
  [...S.folders,UNS].forEach(f=>{const o=new Option(f.name,f.id);sel.add(o)});if([...sel.options].some(o=>o.value===prev))sel.value=prev;
}
function updateMoveBar(){
  const n=S.sel.size;$("#moveBar").classList.toggle("on",n>0);$("#moveBar").inert=n===0;
  if(n)$("#selCount").textContent=`${n} selected`;
  $$(".th").forEach(b=>{});
}
$("#moveBtn").addEventListener("click",()=>{
  const to=$("#moveTo").value,n=S.sel.size,prev=[...S.sel].map(id=>[id,S.over.get(id)]);if(!n)return;
  S.sel.forEach(id=>S.over.set(id,to));S.sel.clear();renderTree();updateMoveBar();paintRings();
  toast(`Moved ${n} photo${n>1?"s":""} to ${findFolder(to).name}.`,()=>{prev.forEach(([id,o])=>o===undefined?S.over.delete(id):S.over.set(id,o));renderTree();paintRings()});
});
$("#clearSel").addEventListener("click",()=>{S.sel.clear();$$(".th").forEach(b=>b.setAttribute("aria-pressed","false"));updateMoveBar()});
updateMoveBar();
$$("input[name=sub]").forEach(r=>r.addEventListener("change",()=>{S.sub=r.value;moveThumb($("#subSeg"));renderTree()}));
$$("input[name=how]").forEach(r=>r.addEventListener("change",()=>{S.copy=r.value==="copy";moveThumb($("#howSeg"));
  if(!S.copy)announce("Move leaves nothing behind in the source. You can still undo from history.")}));
$("#optDup").addEventListener("change",e=>{S.dupes=e.target.checked;renderTree()});
$("#optLowq").addEventListener("change",e=>{S.lowq=e.target.checked;renderTree()});
$("#optSim").addEventListener("change",e=>{S.similar=e.target.checked;renderTree()});
$("#optRename").addEventListener("change",e=>{S.rename=e.target.checked});
function moveThumb(seg){
  const inp=$("input:checked",seg),lab=inp.parentElement,th=$(".thumb",seg);
  th.style.width=lab.offsetWidth+"px";th.style.transform=`translateX(${lab.offsetLeft-3}px)`;
}
function placeThumbs(){["#subSeg","#howSeg"].forEach(s=>{const seg=$(s);if(seg.offsetWidth)moveThumb(seg)})}
new ResizeObserver(placeThumbs).observe($("#s3"));

/* ---------- toast ---------- */
let toastT,toastFn;
function toast(msg,undo){
  $("#toastMsg").textContent=msg;toastFn=undo;$("#toastAct").style.display=undo?"":"none";
  $("#toast").classList.add("on");clearTimeout(toastT);toastT=setTimeout(hideToast,6500);
}
function hideToast(){$("#toast").classList.remove("on")}
$("#toastAct").addEventListener("click",()=>{toastFn&&toastFn();hideToast()});

/* ---------- step 4: cards + the sort ---------- */
const cardMap=new Map(); // folder id -> {el,count,badge,stack,small,f}
function buildCards(){
  const box=$("#cards");box.replaceChildren();cardMap.clear();
  const c=tally(),list=[...S.folders];if(c.get("unsorted"))list.push(UNS);Object.values(SYS).forEach(f=>{if(reviewOn(f.id)&&c.get(f.id))list.push(f)});
  list.forEach((f,i)=>{
    const el=document.createElement("div");el.className="card glass thin enter";el.setAttribute("role","listitem");el.style.setProperty("--c",f.color);el.style.setProperty("--i",i);
    el.innerHTML=`<span class="badge num">0</span><div class="fd" aria-hidden="true"><span class="back"></span><span class="stack"></span><span class="front"></span></div><h3></h3><small class="num"></small>`;
    $("h3",el).textContent=f.name;$("h3",el).title=f.name;
    const total=c.get(f.id)||0;$("small",el).textContent=S.sub==="none"?"":"";
    el.addEventListener("animationend",ev=>{if(ev.animationName==="cardIn")el.classList.remove("enter")});
    box.append(el);
    cardMap.set(f.id,{el,f,count:0,total,badge:$(".badge",el),stack:$(".stack",el),front:$(".front",el),small:$("small",el)});
  });
  resetRun();
}
let run=null;
function resetRun(){
  S.tiles.forEach(t=>{t.alive=true;t.el.style.visibility=""});
  $("#fly").replaceChildren();
  $("#doneMark").classList.remove("on");stage.style.opacity="";
  $("#h1-4").textContent="Sorting…";$("#sortSub").textContent="Each photo goes where the plan says.";
  setProg(0,0);$("#stats").classList.remove("on");$("#ctlDone").hidden=true;$("#ctlRun").hidden=false;
  cardMap.forEach(c=>{c.count=0;c.badge.textContent="0";c.badge.classList.remove("on");c.stack.replaceChildren();c.small.textContent=""});
  S.sorted=false;
}
function setProg(done,total){
  const p=total?Math.round(done/total*100):0;
  $("#progFill").style.width=p+"%";$("#progBar").setAttribute("aria-valuenow",p);$("#pct").textContent=p+"%";
}
function plan(){
  // Every tile carries itself plus a share of the photos that aren't on the sphere, so the counts add up exactly.
  const byFolder=new Map();S.items.forEach(it=>{const f=folderOf(it);(byFolder.get(f)||byFolder.set(f,[]).get(f)).push(it)});
  const carry=new Map(S.tiles.map(t=>[t,new Map()]));
  const tileItems=new Set(S.tiles.map(t=>t.item));
  const add=(t,it)=>{const f=folderOf(it),m=carry.get(t);const e=m.get(f)||m.set(f,{fid:f,n:0,url:it.url}).get(f);e.n++};
  S.tiles.forEach(t=>add(t,t.item));
  const cursor=new Map(),r=mulberry(5);
  S.items.forEach(it=>{if(tileItems.has(it))return;const f=folderOf(it);
    const mine=S.tiles.filter(t=>folderOf(t.item)===f);const pool=mine.length?mine:S.tiles;
    const k=(cursor.get(f)||0);cursor.set(f,k+1);add(pool[k%pool.length],it)});
  return carry;
}
function buildPlan(){
  return S.items.map(it=>{
    const fid=folderOf(it);let dest;
    if(SYS[fid])dest=SYS[fid].name;
    else{const f=findFolder(fid);dest=f.name;const k=subKey(it);if(k)dest+="/"+k}
    return{path:it.path,date:it.date,dest};
  });
}
function refreshProg(){
  if(!run)return;const real=run.real?run.real.done:run.landed;
  setProg(Math.min(run.landed,real),run.total);
}
async function startSort(visualOnly){
  if(run)return;S.running=true;resetRun();
  const carry=plan(),order=S.tiles.slice().sort(()=>Math.random()-.5),total=S.items.length;
  run={paused:false,skip:false,landed:0,total,anims:new Set(),carry,order,real:null};
  await sleep(reduced()?100:900); // let the layout settle before anything moves
  if(!visualOnly){
    run.real={done:0,finished:false,result:null};
    const r=run,off=api.onSort(p=>{r.real.done=p.done;refreshProg()});
    api.sort({plan:buildPlan(),destRoot:S.destPath,mode:S.copy?"copy":"move",renameByDate:S.rename})
      .then(res=>{r.real.finished=true;r.real.result=res}).catch(e=>{r.real.finished=true;r.real.result={ok:false,error:String(e)}}).finally(off);
  }
  const gap=reduced()?6:Math.max(26,3200/order.length);
  let i=0;
  while(i<order.length&&run&&!run.skip){launch(order[i++]);await sleep(gap*(.6+Math.random()*.8))}
  while(run&&run.landed<run.total&&!run.skip)await sleep(80);
  if(!run)return;
  const r=run;
  if(r.real)while(!r.real.finished){$("#sortSub").textContent=`Writing files… ${fmt(r.real.done)} of ${fmt(r.total)}`;await sleep(150)}
  finish(r.real?r.real.result:S.lastResult);
}
function launch(t){
  const entries=[...run.carry.get(t).values()];
  const r0=t.el.getBoundingClientRect();
  t.alive=false;t.el.style.visibility="hidden";
  entries.forEach((e,k)=>setTimeout(()=>fly(t,r0,e),k*110));
}
function fly(t,r0,e){
  const c=cardMap.get(e.fid);if(!c||!run)return;
  if(reduced()){land(c,e);return}
  const tr=c.stack.getBoundingClientRect(),sx=r0.left+r0.width/2,sy=r0.top+r0.height/2,tx=tr.left+tr.width/2,ty=tr.top+tr.height/2+10;
  const img=new Image();img.src=e.url;img.className="fly";img.alt="";$("#fly").append(img);
  const sz=46,mx=(sx+tx)/2+(Math.random()-.5)*160,my=Math.min(sy,ty)-70-Math.random()*70,rot=(Math.random()-.5)*50,s0=r0.width/sz;
  const T=(x,y,s,r)=>`translate3d(${x-sz/2}px,${y-sz/2}px,0) scale(${s}) rotate(${r}deg)`;
  const a=img.animate([
    {transform:T(sx,sy,s0,0),offset:0,easing:"cubic-bezier(.2,.75,.3,1)"},
    {transform:T(mx,my,1.25,rot),offset:.42,easing:"cubic-bezier(.55,0,.8,.4)"},
    {transform:T(tx,ty,.7,rot*-.4),opacity:.96,offset:1}
  ],{duration:700+Math.random()*380,fill:"forwards"});
  run.anims.add(a);
  const r=run;
  a.onfinish=()=>{r.anims.delete(a);img.remove();if(run===r)land(c,e)};
  a.oncancel=()=>img.remove();
}
function land(c,e){
  c.count+=e.n;run.landed+=e.n;
  c.badge.textContent=c.count;c.badge.classList.add("on");
  c.badge.classList.remove("pop");void c.badge.offsetWidth;c.badge.classList.add("pop");
  c.el.classList.add("hit");clearTimeout(c.hitT);c.hitT=setTimeout(()=>c.el.classList.remove("hit"),300);
  const im=new Image();im.src=e.url;im.alt="";const rot=(Math.random()-.5)*16;im.style.transform=`rotate(${rot}deg)`;c.stack.append(im);
  if(!reduced())im.animate([{transform:`translateY(24px) rotate(${rot}deg) scale(.7)`,opacity:0},{transform:`rotate(${rot}deg)`,opacity:1}],{duration:380,easing:getComputedStyle(document.documentElement).getPropertyValue("--spring-b")});
  while(c.stack.children.length>3)c.stack.firstChild.remove();
  refreshProg();
  const p=run.landed/run.total,q=Math.floor(p*4);if(q>(run.q||0)&&p<1){run.q=q;announce(`Sorting, ${q*25} percent`)}
}
function skip(){
  if(!run)return;run.skip=true;
  run.anims.forEach(a=>a.cancel());run.anims.clear();$("#fly").replaceChildren();
  run.order.forEach(t=>{t.alive=false;t.el.style.visibility="hidden"});
  cardMap.forEach(c=>{c.count=0;c.stack.replaceChildren()});run.landed=0;
  run.carry.forEach(m=>m.forEach(e=>{const c=cardMap.get(e.fid);if(!c)return;c.count+=e.n;run.landed+=e.n;c.badge.textContent=c.count;c.badge.classList.add("on");
    if(c.stack.children.length<3){const im=new Image();im.src=e.url;im.alt="";im.style.transform=`rotate(${(Math.random()-.5)*16}deg)`;c.stack.append(im)}}));
  refreshProg();
}
function finish(result){
  if(!run)return;const c=tally(),dupN=Object.values(SYS).reduce((a,f)=>a+(reviewOn(f.id)?(c.get(f.id)||0):0),0),folderN=[...cardMap.values()].filter(x=>x.count>0&&!SYS[x.f.id]).length;
  const res=result||{ok:true,done:S.items.length,errors:[]};
  run=null;S.running=false;S.sorted=true;S.lastResult=res;
  const verb=S.copy?"copied":"moved",errs=(res.errors||[]).length;
  if(res.ok===false){
    $("#h1-4").textContent="Couldn’t finish";$("#sortSub").textContent=res.error||"Something went wrong while writing files.";
    setProg(0,1);S.lastLog=null;
  }else{
    S.lastLog=res.logFile;setProg(res.done,Math.max(1,S.items.length));
    $("#h1-4").textContent=res.cancelled?"Stopped":errs?"Sorted, with a few problems":"All sorted";
    $("#sortSub").textContent=res.cancelled?`${fmt(res.done)} photos were ${verb} before you stopped. Undo puts things back.`:`${fmt(res.done)} photos ${verb} into ${folderN} folders.`;
  }
  const st=$("#stats");st.replaceChildren();
  const stat=(b,t)=>{const e=document.createElement("span");e.className="stat";if(b!=null){const x=document.createElement("b");x.textContent=b;e.append(x," ")}e.append(t);st.append(e)};
  if(res.ok!==false){stat(fmt(res.done-dupN>0?res.done-dupN:res.done),"sorted");if(dupN)stat(fmt(dupN),"set aside to review");stat(null,S.copy?"Originals untouched":"Originals moved");
    if(errs){stat(errs,"couldn’t be "+verb);console.warn(res.errors)}}
  st.classList.add("on");
  $("#ctlRun").hidden=true;$("#ctlDone").hidden=false;$("#undo").hidden=!S.lastLog;$("#openOut").hidden=res.ok===false;
  if(res.ok!==false)$("#doneMark").classList.add("on");
  cardMap.forEach((cd,id)=>{cd.el.classList.remove("settle");void cd.el.offsetWidth;cd.el.classList.add("settle");cd.el.style.setProperty("--i",[...cardMap.keys()].indexOf(id));
    cd.small.textContent=S.sub==="none"?"":`by ${S.sub}`});
  announce($("#h1-4").textContent+". "+$("#sortSub").textContent);
  setTimeout(()=>(res.ok===false?$("#again"):$("#openOut")).focus({preventScroll:true}),400);
}
$("#startBtn").addEventListener("click",()=>{go(4);startSort(false)});
$("#runStop").addEventListener("click",()=>{if(!run)return;api.cancelSort();skip()});
$("#runSkip").addEventListener("click",skip);
$("#replay").addEventListener("click",()=>{resetRun();startSort(true)});
$("#undo").addEventListener("click",async()=>{
  if(!S.lastLog)return;const b=$("#undo");b.disabled=true;
  const r=await api.undo(S.lastLog);b.disabled=false;
  if(!r.ok){toast("Couldn’t undo: "+r.error,null);return}
  S.lastLog=null;go(3);resetRun();
  toast(S.copy?`Undone. ${fmt(r.restored)} copies removed.`:`Undone. ${fmt(r.restored)} photos put back${r.missing?`, ${r.missing} couldn’t be`:""}.`,null);
});
$("#openOut").addEventListener("click",()=>api.open(S.destPath));
$("#again").addEventListener("click",()=>{
  S.items.forEach(i=>{i.mid=null});S.items=[];S.tiles=[];tilesEl.replaceChildren();$("#doneMark").classList.remove("on");
  S.analyzed={scene:false,people:false};S.lastLog=null;S.srcPath=null;$("#go1").disabled=true;renderSources();
  go(1);buildTiles(demoItems(90),true);
});

/* ---------- people manager ---------- */
const dlg=$("#peopleDlg"),People=Analyzer.People;
function renderPeople(){
  const ul=$("#peopleList");ul.replaceChildren();const ps=People.list();
  $("#peopleEmpty").hidden=ps.length>0;
  ps.forEach(p=>{
    const li=document.createElement("li");li.className="prow";
    const cb=document.createElement("input");cb.type="checkbox";cb.className="pcb";cb.dataset.id=p.id;cb.setAttribute("aria-label",`Select ${People.label(p)} to merge`);cb.addEventListener("change",updateMerge);
    const th=document.createElement("span");th.className="pthumb";if(p.thumb){const im=new Image();im.alt="";im.src=p.thumb;th.append(im)}else th.textContent=People.label(p)[0].toUpperCase();
    const inp=document.createElement("input");inp.type="text";inp.className="pname";inp.maxLength=40;inp.value=p.name||"";inp.placeholder=`Person ${p.num}`;inp.setAttribute("aria-label",`Name for Person ${p.num}`);
    inp.addEventListener("change",()=>{People.rename(p.id,inp.value.replace(/[\\/:*?"<>|]/g,""));inp.value=p.name||""});
    inp.addEventListener("keydown",e=>{if(e.key==="Enter")inp.blur()});
    const n=document.createElement("span");n.className="pcount num";n.textContent=p.last?`${fmt(p.last)} in last sort`:`${p.exemplars.length} sample ${p.exemplars.length===1?"face":"faces"}`;
    const rm=document.createElement("button");rm.type="button";rm.className="icon-btn";rm.setAttribute("aria-label",`Forget ${People.label(p)}`);rm.innerHTML='<svg class="i" aria-hidden="true"><use href="#i-x"/></svg>';
    let armed=0;rm.addEventListener("click",()=>{
      if(!armed){armed=setTimeout(()=>{armed=0;rm.textContent="";rm.innerHTML='<svg class="i" aria-hidden="true"><use href="#i-x"/></svg>'},3000);rm.textContent="Forget?";rm.style.width="auto";rm.style.padding="0 12px";rm.style.borderRadius="99px";announce("Press again to forget "+People.label(p));return}
      clearTimeout(armed);People.remove(p.id);renderPeople();announce("Forgot "+People.label(p));
    });
    li.append(cb,th,inp,n,rm);ul.append(li);
  });
  updateMerge();
}
function updateMerge(){$("#mergeBtn").disabled=$$(".pcb:checked").length<2}
$("#mergeBtn").addEventListener("click",()=>{
  const ids=$$(".pcb:checked").map(c=>c.dataset.id);const k=People.merge(ids);
  if(k){renderPeople();$("#teachMsg").textContent=`Merged ${ids.length} into ${People.label(k)}.`}
});
$("#teachForm").addEventListener("submit",async e=>{
  e.preventDefault();const msg=$("#teachMsg"),name=$("#teachName").value.replace(/[\\/:*?"<>|]/g,"").trim();
  const paths=await api.pickPhotos({title:name?`Choose photos of ${name}`:"Choose photos of one person"});
  if(!paths.length)return;
  const btn=$("#teachBtn");btn.disabled=true;msg.textContent="Starting the face models…";
  try{
    const r=await Analyzer.People.learn(name,paths,pr=>{msg.textContent=pr.phase==="model"?pr.text:`Learning faces… ${pr.done} / ${pr.total}`});
    msg.textContent=r.merged?`That’s ${People.label(r.person)}, already known. Added ${r.used} more photos to their profile.`:
      `Added ${People.label(r.person)} from ${r.used} photo${r.used===1?"":"s"}${r.dropped?`. ${r.dropped} didn’t show a clear matching face`:""}.${r.few?" Add a few more photos in different light for better accuracy.":""}`;
    $("#teachName").value="";renderPeople();
  }catch(err){msg.textContent=(err&&err.userMessage)||("Couldn’t learn that face: "+(err&&err.message||err))}
  finally{btn.disabled=false}
});
const STRICT_HINT={strict:"Safest. Only files a photo under a name when it is clearly that person. Unclear ones go to “Not sure who”.",balanced:"A middle path. Some look-alikes may slip through.",loose:"Names more photos, but is more likely to mix up similar-looking people."};
function paintStrict(){const v=People.strictness();$$("input[name=strict]").forEach(r=>{r.checked=r.value===v});$("#strictHint").textContent=STRICT_HINT[v];requestAnimationFrame(()=>moveThumb($("#strictSeg")))}
$$("input[name=strict]").forEach(r=>r.addEventListener("change",()=>{People.setStrictness(r.value);S.analyzed.people=false;paintStrict()}));
async function openPeople(){await People.load();renderPeople();$("#teachMsg").textContent="";dlg.showModal();paintStrict()}
$("#peopleBtn").addEventListener("click",openPeople);
$("#peopleDone").addEventListener("click",()=>dlg.close());$("#peopleClose").addEventListener("click",()=>dlg.close());
dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
dlg.addEventListener("close",()=>{$("#peopleBtn").focus({preventScroll:true})});

/* ---------- boot ---------- */
(async()=>{
  try{ENV=await api.env()}catch{}
  setDest(joinP(ENV.pictures||ENV.home||".","Photo Sorter"));
  buildTiles(demoItems(90),true);paintAmbient();
  layoutStage(true);movePill(true);
  $("#subYear").style.display="";
  requestAnimationFrame(t=>{sph.last=t;tick(t)});
  requestAnimationFrame(()=>placeThumbs());
  document.fonts&&document.fonts.ready.then(()=>movePill(true));
  await refreshDrives();setInterval(refreshDrives,4000);
})();

/* Maximize the folder plan */
(()=>{const b=$("#maxPlan"),s3=$("#s3");
  const set=on=>{s3.classList.toggle("max",on);b.setAttribute("aria-pressed",on);b.setAttribute("aria-label",on?"Restore folder plan size":"Maximize folder plan");$("use",b).setAttribute("href",on?"#i-min":"#i-max");s3.scrollTop=0};
  b.addEventListener("click",()=>set(!s3.classList.contains("max")));
  addEventListener("keydown",e=>{if(e.key==="Escape"&&s3.classList.contains("max")&&!document.querySelector("dialog[open]")){set(false);b.focus()}});
})();
