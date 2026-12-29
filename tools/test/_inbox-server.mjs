// A local web server that answers like an Apps Script web app: the POST gets a 302,
// the answer waits at a second address, and an extra CORS check (OPTIONS) is refused.
import http from 'node:http'

export async function startInbox(answer, { fault = () => null } = {}) {
  const log = []
  const waiting = new Map()
  let n = 0
  const cors = { 'Access-Control-Allow-Origin': '*' }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (req.method === 'OPTIONS') {
      log.push({ options: true })
      return res.writeHead(405).end()
    }
    if (url.pathname === '/echo') {
      const out = waiting.get(url.searchParams.get('k'))
      log.push({ echo: true, method: req.method })
      return res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(out)
    }
    if (url.pathname === '/gone') return res.writeHead(404, { 'Content-Type': 'text/html' }).end('<h1>Not found</h1>')
    if (req.method === 'GET') return res.writeHead(200, cors).end('{"ok":true}')
    const parts = []
    req.on('data', (c) => parts.push(c))
    req.on('end', () => {
      const body = Buffer.concat(parts).toString('utf8')
      const data = JSON.parse(body)
      const i = log.filter((l) => l.post).length
      log.push({ post: true, data, body, headers: req.headers })
      const f = fault(data, i)
      if (f === 'drop') return req.socket.destroy()
      if (f === 'hang') return
      if (f === '500') return res.writeHead(500, cors).end('oops')
      if (f === 'html') return res.writeHead(200, { ...cors, 'Content-Type': 'text/html' }).end('<html>Sorry, unable to open the file</html>')
      const out = JSON.stringify(answer(data, body))
      if (f === 'lost-answer') return req.socket.destroy() // the work was done, the phone never hears
      const k = String(++n)
      waiting.set(k, out)
      res.writeHead(302, { ...cors, Location: `/echo?k=${k}`, 'Content-Type': 'text/html' }).end('<a>Moved</a>')
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  return {
    url: base + '/exec',
    base,
    log,
    posts: () => log.filter((l) => l.post).map((l) => l.data),
    close: () => {
      server.closeAllConnections()
      return new Promise((r) => server.close(r))
    },
  }
}
