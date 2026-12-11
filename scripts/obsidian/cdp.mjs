// Shared helper: connect to Obsidian's main window over the Chrome DevTools Protocol.
// Obsidian must be running with: open -a Obsidian --args --remote-debugging-port=9222
export async function connect(port = 9222) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && t.url.startsWith('app://obsidian.md'));
  if (!page) throw new Error('No Obsidian main window found. Is it running with --remote-debugging-port?');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = {};
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (pending[m.id]) { pending[m.id](m); delete pending[m.id]; }
  };
  const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  return { send, close: () => ws.close() };
}
