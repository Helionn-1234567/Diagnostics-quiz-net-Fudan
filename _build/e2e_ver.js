const { spawn } = require("child_process");
const os=require("os"), path=require("path"), fs=require("fs");
const CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe";
const PAGE="file:///D:/DsWork/诊断学_习题练习/复旦版习题集网页练习.html";
const PORT=9337, profile=path.join(os.tmpdir(),"dsx-ver-"+Date.now());
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let chrome,ws,seq=0; const pend=new Map(); const errs=[];
async function main(){
  chrome=spawn(CHROME,["--headless=new","--disable-gpu","--no-first-run","--remote-debugging-port="+PORT,"--user-data-dir="+profile,PAGE],{stdio:"ignore"});
  const p=await waitPage(); ws=new WebSocket(p.webSocketDebuggerUrl);
  await new Promise(r=>ws.onopen=r);
  ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return;} if(m.method==="Runtime.exceptionThrown")errs.push(m.params.exceptionDetails.text);};
  await send("Runtime.enable"); await sleep(1200);
  const ev=async x=>{const r=await send("Runtime.evaluate",{expression:x,returnByValue:true});return r.result&&r.result.result?r.result.result.value:undefined;};
  await ev(`document.querySelector('#btn-help').click()`); await sleep(200);
  console.log("弹窗版本行:", await ev(`(function(){var ps=document.querySelectorAll('#modal-box p');for(var i=0;i<ps.length;i++){if(ps[i].textContent.indexOf('版本')>=0)return ps[i].textContent;}return '未找到';})()`));
  console.log("首题题头:", await ev(`(function(){var q=document.querySelector('.qid');return q?q.textContent:'无';})()`));
  console.log("侧栏/首页含 2016:", await ev(`document.body.innerText.indexOf('2016')>=0`));
  console.log("错误:", errs.length?errs:"无");
  ws.close(); chrome.kill(); try{fs.rmSync(profile,{recursive:true,force:true});}catch(e){}
  process.exit(0);
}
function send(m,p){return new Promise(r=>{const id=++seq;pend.set(id,r);ws.send(JSON.stringify({id,method:m,params:p||{}}));});}
async function waitPage(){for(let i=0;i<60;i++){try{const a=await(await fetch("http://127.0.0.1:"+PORT+"/json/list")).json();const p=a.find(t=>t.type==="page"&&t.webSocketDebuggerUrl);if(p)return p;}catch(e){}await sleep(200);}throw new Error("no page");}
main().catch(e=>{console.error("失败:",e.message);if(chrome)chrome.kill();process.exit(1);});
