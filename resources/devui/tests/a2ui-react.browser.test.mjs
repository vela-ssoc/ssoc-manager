import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import test from "node:test"
import { createServer } from "vite"

const browser = process.env.DEVUI_BROWSER

test("A2UI React renders both catalogs, forwards actions, and updates in place", { skip: !browser }, async () => {
  const html = `<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module">
import React from 'react';
import { createRoot } from 'react-dom/client';
import { A2uiMessages } from '/src/features/ai-chat/a2ui-renderer.tsx';
const create = {version:'v1.0',createSurface:{surfaceId:'devices',catalogId:'https://copilotkit.ai/a2ui/catalogs/playground/v1'}};
const update = online => ({version:'v1.0',updateComponents:{surfaceId:'devices',components:[{id:'root',component:'DeviceStatusOverview',scope:'测试机房',online,offline:4,actions:['showOffline']}]}});
const root = createRoot(document.querySelector('#root'));
const actions = [];
const view = () => [...document.querySelectorAll('section')].find(node => text(node).includes('设备连接概览'));
const render = messages => {
  const surfaces = [React.createElement(A2uiMessages,{key:'devices',messages,onAction:a=>actions.push(a)})];
  for(let index=0;index<5;index++) {
    const id='history_'+index;
    const operations = index === 0 ? [
      {version:'v1.0',createSurface:{surfaceId:id}},
      {version:'v1.0',updateComponents:{surfaceId:id,components:[{id:'root',component:'Button',child:'label',action:{event:{name:'test_basic',context:{scope:'base'}}}},{id:'label',component:'Text',text:'只看离线设备'}]}},
    ] : [
      {version:'v1.0',createSurface:{surfaceId:id,catalogId:'https://copilotkit.ai/a2ui/catalogs/playground/v1'}},
      {version:'v1.0',updateComponents:{surfaceId:id,components:[{id:'root',component:'ResourceUsageCard',title:'历史容量 '+index,state:'ready',used:75,available:25,unit:'GiB'}]}},
    ];
    surfaces.push(React.createElement(A2uiMessages,{key:id,messages:operations,onAction:a=>actions.push(a)}));
  }
  root.render(React.createElement(React.Fragment,null,...surfaces));
};
const text = node => !node ? '' : node.nodeType === 3 ? node.textContent : [...node.childNodes].map(text).join('');
function until(predicate,label) { return new Promise((resolve,reject)=>{ const deadline=Date.now()+7000; const check=()=>{ const hit=predicate(); if(hit) resolve(hit); else if(Date.now()>deadline) reject(new Error(label+' | '+text(document.body))); else setTimeout(check,30); }; check(); }); }
window.addEventListener('error',e=>document.body.dataset.windowError=String(e.detail?.error?.stack??e.detail?.error?.message??e.detail?.error??e.error??e.message));
window.addEventListener('unhandledrejection',e=>document.body.dataset.rejection=String(e.reason));
try {
  const initial=[create,update(36)]; render(initial);
  const original=await until(()=>text(view()).includes('36台')&&view(),'React A2UI did not render');
  await until(()=>text(document.body).includes('历史容量 4'),'historical React A2UI surfaces did not render');
  const target=[...original.querySelectorAll('button')].find(node=>node.textContent.includes('只看离线设备'));
  if(!target) throw new Error('button missing');
  target.click();
  await until(()=>actions.length,'Playground action did not arrive');
  if(actions[0].surfaceId!=='devices'||actions[0].context['查看范围']!=='测试机房')throw new Error(JSON.stringify(actions[0]));
  [...document.querySelectorAll('.a2ui-surface')][1]?.querySelector('button')?.click();
  await until(()=>actions.length===2,'Basic action did not arrive');
  if(actions[1].name!=='test_basic'||actions[1].context.scope!=='base')throw new Error(JSON.stringify(actions[1]));
  render([...initial,update(39)]);
  await until(()=>text(view()).includes('39台'),'delta missing');
  if (view()!==original) throw new Error('surface remounted');
  document.body.dataset.result='passed';
} catch(error){document.body.dataset.result=String(error);}
</script>`
  const server = await createServer({
    configFile: false,
    base: "/devui/",
    resolve: { alias: { "@": resolve("src") } },
    server: { host: "127.0.0.1", port: 0, hmr: false },
    plugins: [{
      name: "a2ui-react-smoke-test",
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (req.url !== "/devui/__a2ui_test") return next()
          res.setHeader("Content-Type", "text/html; charset=utf-8")
          res.end(await vite.transformIndexHtml("/devui/__a2ui_test", html))
        })
      },
    }],
  })
  try {
    await server.listen()
    const { port } = server.httpServer.address()
    const profile = mkdtempSync(join(process.env.DEVUI_BROWSER_TEMP ?? tmpdir(), "a2ui-react-"))
    const result = await browserResult(browser, profile, `http://127.0.0.1:${port}/devui/__a2ui_test`)
    assert.equal(result.result, "passed", JSON.stringify(result))
  } finally {
    await server.close()
  }
})

async function browserResult(executable, profile, url) {
  const process = spawn(executable, [
    "--headless", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] })
  let socket
  try {
    const debuggerURL = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Chromium startup timed out")), 10000)
      process.once("error", (error) => { clearTimeout(timeout); reject(error) })
      process.stderr.on("data", (chunk) => {
        const match = String(chunk).match(/DevTools listening on (ws:\/\/\S+)/)
        if (match) { clearTimeout(timeout); resolve(new URL(match[1])) }
      })
    })
    const targets = await fetch(`http://${debuggerURL.host}/json/list`).then((response) => response.json())
    socket = new WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true })
      socket.addEventListener("error", reject, { once: true })
    })
    let nextID = 0
    const pending = new Map()
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data)
      const next = pending.get(message.id)
      if (next) {
        pending.delete(message.id)
        if (message.error) next.reject(new Error(message.error.message))
        else next.resolve(message.result)
      }
    })
    const send = (method, params) => new Promise((resolve, reject) => {
      const id = ++nextID
      pending.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params }))
    })
    await send("Page.enable", {})
    const loaded = new Promise((resolve) => {
      const listener = ({ data }) => {
        if (JSON.parse(data).method === "Page.loadEventFired") {
          socket.removeEventListener("message", listener)
          resolve()
        }
      }
      socket.addEventListener("message", listener)
    })
    await send("Page.navigate", { url })
    await loaded
    const reply = await send("Runtime.evaluate", {
      expression: `new Promise(resolve => {
        const done = () => { observer.disconnect(); clearTimeout(timer); resolve({ ...document.body.dataset }); };
        const observer = new MutationObserver(() => { if (document.body.dataset.result) done(); });
        const timer = setTimeout(done, 15000);
        observer.observe(document.body, { attributes: true });
        if (document.body.dataset.result) done();
      })`,
      awaitPromise: true,
      returnByValue: true,
    })
    return reply.result.value
  } finally {
    socket?.close()
    process.kill()
  }
}
