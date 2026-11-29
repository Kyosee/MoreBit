// Local-only WebDAV fixture for browser integration checks; never stores data on disk.
import { createServer } from 'node:http'
let body = null, revision = 0, failStatus = 0
const requests = []
const server = createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5173')
  response.setHeader('Access-Control-Allow-Methods', 'GET, PUT, POST, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Cache-Control, If-Match, If-None-Match')
  response.setHeader('Access-Control-Expose-Headers', 'ETag')
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return }
  const chunks = []; for await (const chunk of request) chunks.push(chunk)
  const content = Buffer.concat(chunks).toString()
  if (request.url === '/__test/state') { response.end(JSON.stringify({ document: body && JSON.parse(body), requests })); return }
  if (request.url === '/__test/failure' && request.method === 'POST') { failStatus = Number(content); response.end(); return }
  if (request.url !== '/dav/morebit-ledger-v1.json') { response.writeHead(404); response.end(); return }
  requests.push({ method: request.method, at: Date.now(), ifMatch: request.headers['if-match'], create: request.headers['if-none-match'] })
  if (failStatus) { response.writeHead(failStatus); response.end(); return }
  if (request.headers.authorization !== 'Basic ' + Buffer.from('review:local-only').toString('base64')) { response.writeHead(401); response.end(); return }
  if (request.method === 'GET') {
    if (!body) response.writeHead(404)
    else { response.setHeader('ETag', '"' + revision + '"'); response.setHeader('Content-Type', 'application/json') }
    response.end(body || ''); return
  }
  if (request.method === 'PUT') {
    const matches = body ? request.headers['if-match'] === '"' + revision + '"' : request.headers['if-none-match'] === '*'
    if (!matches) { response.writeHead(412); response.end(); return }
    body = content; revision++; response.writeHead(201, { ETag: '"' + revision + '"' }); response.end(); return
  }
  response.writeHead(405); response.end()
})
server.listen(18793, '127.0.0.1', () => console.log('Local WebDAV fixture ready on 127.0.0.1:18793'))
