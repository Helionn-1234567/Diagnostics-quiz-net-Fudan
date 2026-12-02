const { spawn } = require("child_process");
const os=require("os"), path=require("path"), fs=require("fs");
const CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe";
const PAGE="file:///D:/DsWork/诊断学_习题练习/复旦版习题集网页练习.html";
const PORT=9335, profile=path.join(os.tmpdir(),"dsx-mcq-"+Date.now());
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let chrome,ws,seq=0; const pend=new Map(); const errs=[];
async function main(){
  chrome=spawn(CHROME,["--headless=new","--disable-gpu","--no-first-run","--allow-file-access-from-files","--remote-debugging-port="+PORT,"--user-data-dir="+profile,PAGE],{stdio:"ignore"});
  const p=await waitPage(); ws=new WebSocket(p.webSocketDebuggerUrl);
  await new Promise(r=>ws.onopen=r);
  ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return;} if(m.method==="Runtime.exceptionThrown")errs.push(m.params.exceptionDetails.text);};
  await send("Runtime.enable");
  const ev=async x=>{const r=await send("Runtime.evaluate",{expression:x,awaitPromise:true,returnByValue:true}); if(r.result&&r.result.exceptionDetails)throw new Error(r.result.exceptionDetails.text); return r.result&&r.result.result?r.result.result.value:undefined;};
  await sleep(1300);
  await ev(`document.querySelectorAll('#type-list input').forEach(function(i){var w=i.value==='single'; if(i.checked!==w){i.checked=w;i.dispatchEvent(new Event('change',{bubbles:true}));}})`);
  await ev(`document.querySelector('[data-view=exam]').click()`); await sleep(250);
  await ev(`(function(){var c=document.querySelector('#exam-count');if(c)c.value=5;var m=document.querySelector('#exam-min');if(m)m.value=0;})()`);
  await ev(`document.querySelector('#btn-start').click()`); await sleep(400);
  console.log("选择题卷首题:", await ev(`(function(){return {qid:(document.querySelector('.qid')||{}).textContent, opts:document.querySelectorAll('#opts .opt').length, hasTa:!!document.querySelector('#q-text')};})()`));
  console.log("点第一个选项:", await ev(`(function(){var o=document.querySelector('#opts .opt'); o.click(); return true;})()`));
  await sleep(300);
  console.log("选择后:", await ev(`(function(){var s=JSON.parse(localStorage.getItem('dsx_state_v1')||'{}');var k=Object.keys(s.sess.picked||{});return {picked:k.length?[k[0],s.sess.picked[k[0]]]:[], doneCells:document.querySelectorAll('#exam-nav .done').length};})()`));
  await ev(`window.confirm=function(){return true};1`);
  await ev(`document.querySelector('#btn-finish2').click()`); await sleep(400);
  console.log("结果页:", await ev(`(function(){var t=document.body.innerText;return {title:(document.querySelector('#content h2')||{}).textContent, hasWrongCard:t.indexOf('错题（')>=0, hasSubjCard:t.indexOf('简答题对照')>=0, stats:[].map.call(document.querySelectorAll('.stat .n'),function(n){return n.textContent})};})()`));
  console.log("错误:", errs.length?errs:"无");
  ws.close(); chrome.kill(); try{fs.rmSync(profile,{recursive:true,force:true});}catch(e){}
  process.exit(0);
}
function send(m,p){return new Promise(r=>{const id=++seq;pend.set(id,r);ws.send(JSON.stringify({id,method:m,params:p||{}}));});}
async function waitPage(){for(let i=0;i<60;i++){try{const a=await(await fetch("http://127.0.0.1:"+PORT+"/json/list")).json();const p=a.find(t=>t.type==="page"&&t.webSocketDebuggerUrl);if(p)return p;}catch(e){}await sleep(200);}throw new Error("no page");}
main().catch(e=>{console.error("失败:",e.message);if(chrome)chrome.kill();process.exit(1);});
