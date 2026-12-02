/* 补测：练习模式自评保存答案 + 交卷回顾只读 */
const { spawn } = require("child_process");
const os = require("os");
const path = require("path");
const fs = require("fs");

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PAGE = "file:///D:/DsWork/诊断学_习题练习/复旦版习题集网页练习.html";
const PORT = 9334;
const profile = path.join(os.tmpdir(), "dsx-e2e2-" + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let chrome, ws, seq = 0;
const pending = new Map();
const errors = [];

async function main() {
  chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run",
    "--allow-file-access-from-files", "--remote-debugging-port=" + PORT,
    "--user-data-dir=" + profile, PAGE], { stdio: "ignore" });
  const page = await waitPage();
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.text);
  };
  await send("Runtime.enable");
  const ev = async (x) => {
    const r = await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await sleep(1300);

  await ev(`document.querySelectorAll('#type-list input').forEach(function(i){
    var want=i.value==='term'; if(i.checked!==want){i.checked=want;i.dispatchEvent(new Event('change',{bubbles:true}));}}) `);

  /* ---- A. 练习模式 ---- */
  await ev(`document.querySelector('[data-view=practice]').click()`);
  await sleep(250);
  await ev(`(function(){var s=document.querySelector('#set-count'); if(s)s.value='10'; return !!document.querySelector('#btn-start');})()`);
  await ev(`document.querySelector('#btn-start').click()`);
  await sleep(400);
  const pid = await ev(`(document.querySelector('.qid')||{}).textContent`);
  const TXT = "练习模式输入的内容：周期性发热伴寒战。";
  console.log("A1 练习首题:", await ev(`(function(){var t=document.querySelector('#q-text'); return {qid:(document.querySelector('.qid')||{}).textContent, has:!!t, readonly:t&&t.readOnly};})()`));
  await ev(`(function(){var t=document.querySelector('#q-text'); t.value=${JSON.stringify(TXT)}; t.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(200);
  await ev(`document.querySelector('#btn-show-text').click()`);
  await sleep(250);
  console.log("A2 显示答案后:", await ev(`(function(){
    var a=document.querySelector('#text-answer');
    return {visible: a && a.style.display!=='none', selfBtns: document.querySelectorAll('[data-self]').length,
            taStill: !!document.querySelector('#q-text'), readonly: (document.querySelector('#q-text')||{}).readOnly};
  })()`));
  await ev(`document.querySelector('[data-self="1"]').click()`);
  await sleep(500);
  console.log("A3 自评后 localStorage:", await ev(`(function(){
    var s=JSON.parse(localStorage.getItem('dsx_state_v1')||'{}');
    var a=s.ans[${JSON.stringify(pid)}]||{};
    return {qid:${JSON.stringify(pid)}, r:a.r, hasText:!!a.text, text:(a.text||'').slice(0,12), nextQid:(document.querySelector('.qid')||{}).textContent};
  })()`));

  /* ---- B. 自测交卷后回顾 ---- */
  await ev(`document.querySelector('[data-view=exam]').click()`);
  await sleep(250);
  await ev(`(function(){var c=document.querySelector('#exam-count'); if(c)c.value=5; var m=document.querySelector('#exam-min'); if(m)m.value=0;})()`);
  await ev(`document.querySelector('#btn-start').click()`);
  await sleep(400);
  const eid = await ev(`(document.querySelector('.qid')||{}).textContent`);
  await ev(`(function(){var t=document.querySelector('#q-text'); t.value='自测里写的答案内容'; t.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(500);
  await ev(`window.confirm=function(){return true}; 1`);
  await ev(`document.querySelector('#btn-finish2').click()`);
  await sleep(400);
  await ev(`document.querySelector('#btn-review').click()`);
  await sleep(400);
  console.log("B1 回顾模式首题:", await ev(`(function(){
    var t=document.querySelector('#q-text');
    return {qid:(document.querySelector('.qid')||{}).textContent, qidBefore:${JSON.stringify(eid)},
      hasTa:!!t, readonly:t&&t.readOnly, val:(t&&t.value||'').slice(0,14),
      answerVisible: (function(){var a=document.querySelector('#text-answer'); return a && a.style.display!=='none';})(),
      selfBtns: document.querySelectorAll('[data-self]').length};
  })()`));
  console.log("B2 已答标记:", await ev(`document.querySelectorAll('#exam-nav .done').length`));
  console.log("B3 页面错误:", errors.length ? errors : "无");

  ws.close(); chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
}

function send(method, params) {
  return new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params: params || {} })); });
}
async function waitPage() {
  for (let i = 0; i < 60; i++) {
    try {
      const arr = await (await fetch("http://127.0.0.1:" + PORT + "/json/list")).json();
      const p = arr.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (p) return p;
    } catch (e) {}
    await sleep(200);
  }
  throw new Error("Chrome 未就绪");
}
main().catch((e) => { console.error("失败:", e.message); if (chrome) chrome.kill(); process.exit(1); });
