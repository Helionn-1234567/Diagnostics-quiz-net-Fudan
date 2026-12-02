/* 端到端验证：自测里主观题能否输入、是否保存、交卷后是否对照显示
   用 Chrome DevTools Protocol 驱动真实浏览器，不改动用户 profile。 */
const { spawn } = require("child_process");
const os = require("os");
const path = require("path");
const fs = require("fs");

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PAGE = "file:///D:/DsWork/诊断学_习题练习/复旦版习题集网页练习.html";
const PORT = 9333;
const profile = path.join(os.tmpdir(), "dsx-e2e-" + Date.now());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let chrome;
let ws;
let seq = 0;
const pending = new Map();
const errors = [];

async function main() {
  chrome = spawn(CHROME, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--allow-file-access-from-files", "--remote-debugging-port=" + PORT,
    "--user-data-dir=" + profile, PAGE
  ], { stdio: "ignore" });

  const page = await waitPage();
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.text + " " + (m.params.exceptionDetails.exception || {}).description);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value || a.description).join(" "));
  };
  await send("Runtime.enable");

  const ev = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + " :: " + expr.slice(0, 80));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await sleep(1400);
  console.log("1) 初始视图:", await ev(`(document.querySelector('.tab.active')||{}).dataset ? document.querySelector('.tab.active').dataset.view : '-'`));

  // 只保留名词解释题型，其余取消
  console.log("2) 题型过滤:", await ev(`(function(){
    var n=0;
    document.querySelectorAll('#type-list input').forEach(function(i){
      var want = i.value === 'term';
      if (i.checked !== want) { i.checked = want; i.dispatchEvent(new Event('change',{bubbles:true})); n++; }
    });
    return {changed:n, checked:[].map.call(document.querySelectorAll('#type-list input:checked'),function(i){return i.value})};
  })()`));

  await ev(`(function(){ var t=document.querySelector('[data-view=exam]'); t.click(); return !!t; })()`);
  await sleep(300);
  console.log("3) 进入自测面板:", await ev(`!!document.querySelector('#btn-start')`));

  await ev(`(function(){ var c=document.querySelector('#exam-count'); if(c) c.value=5; var m=document.querySelector('#exam-min'); if(m) m.value=0; return c&&c.value; })()`);
  await ev(`document.querySelector('#btn-start').click()`);
  await sleep(500);

  const info = await ev(`(function(){
    var ta=document.querySelector('#q-text');
    return {
      qid: (document.querySelector('.qid')||{}).textContent,
      hasTextarea: !!ta,
      rows: ta && ta.rows,
      placeholder: ta && ta.placeholder,
      readonly: ta && ta.readOnly,
      hasAnswerBtn: !!document.querySelector('#btn-show-text'),
      answerHidden: (function(){var a=document.querySelector('#text-answer'); return a && a.style.display==='none';})(),
      answeredCards: document.querySelectorAll('#exam-nav .done').length
    };
  })()`);
  console.log("4) 首题状态:", info);

  const TEXT = "体温骤升至高峰后持续数日，24 小时内波动超过 1℃，但最低体温仍高于正常水平。";
  console.log("5) 输入:", await ev(`(function(){
    var t=document.querySelector('#q-text');
    t.focus(); t.value=${JSON.stringify(TEXT)};
    t.dispatchEvent(new Event('input',{bubbles:true}));
    return {len: t.value.length, counter: (document.querySelector('#q-count')||{}).textContent};
  })()`));

  await sleep(700);
  console.log("6) 已落盘:", await ev(`(function(){
    var s=JSON.parse(localStorage.getItem('dsx_state_v1')||'{}');
    var k=Object.keys((s.sess&&s.sess.text)||{});
    return {textKeys:k, savedLen: k.length? s.sess.text[k[0]].length : 0};
  })()`));

  console.log("7) 答题卡已答格数:", await ev(`document.querySelectorAll('#exam-nav .done').length`));

  // 重新渲染（模拟切题再回来），确认草稿还在
  await ev(`document.querySelector('#btn-next') && document.querySelector('#btn-next').click()`);
  await sleep(300);
  await ev(`document.querySelector('#btn-prev') && document.querySelector('#btn-prev').click()`);
  await sleep(300);
  console.log("8) 切走再回来，草稿:", await ev(`(function(){var t=document.querySelector('#q-text'); return t ? t.value.length : -1;})()`));

  await ev(`window.confirm=function(){return true}; 1`);
  await ev(`document.querySelector('#btn-finish2').click()`);
  await sleep(600);

  const res = await ev(`(function(){
    var txt=document.body.innerText;
    return {
      title: (document.querySelector('#content h2')||{}).textContent,
      hasSubjCard: txt.indexOf('简答题对照')>=0,
      hasMine: txt.indexOf('你的答案')>=0,
      hasMyText: txt.indexOf('体温骤升')>=0,
      hasRef: txt.indexOf('参考答案')>=0,
      statLine: (document.querySelector('#content .sub')||{}).textContent
    };
  })()`);
  console.log("9) 交卷结果:", res);

  console.log("10) 展开第一份对照:", await ev(`(function(){
    var d=document.querySelector('details.subj'); if(!d) return null;
    d.open=true;
    var t=d.innerText;
    return {len:t.length, mineShown:t.indexOf('体温骤升')>=0, refShown:t.indexOf('参考答案')>=0};
  })()`));

  console.log("11) 页面错误:", errors.length ? errors : "无");

  ws.close();
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
}

function send(method, params) {
  return new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}

async function waitPage() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch("http://127.0.0.1:" + PORT + "/json/list");
      const arr = await r.json();
      const p = arr.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (p) return p;
    } catch (e) {}
    await sleep(200);
  }
  throw new Error("Chrome 未就绪");
}

main().catch((e) => {
  console.error("测试失败:", e.message);
  if (chrome) chrome.kill();
  process.exit(1);
});
