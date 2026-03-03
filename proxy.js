const http = require("http");
const net = require("net");
const { URL } = require("url");

const PORT = 8080;

const ALLOWED_DOMAINS = [
  "anthropic.com",
  "api.anthropic.com",
  "claude.ai",
];

function isAllowed(hostname) {
  return ALLOWED_DOMAINS.some(
    (d) => hostname === d || hostname.endsWith("." + d)
  );
}

const server = http.createServer((req, res) => {
  // HTTP requests
  let hostname;
  try {
    hostname = new URL(req.url).hostname;
  } catch {
    res.writeHead(400);
    res.end("Bad request");
    return;
  }

  if (!isAllowed(hostname)) {
    res.writeHead(403);
    res.end("Blocked by proxy");
    return;
  }

  // Forward the request
  const proxyReq = http.request(req.url, {
    method: req.method,
    headers: req.headers,
  }, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });

  req.pipe(proxyReq);
  proxyReq.on("error", () => {
    res.writeHead(502);
    res.end("Proxy error");
  });
});

// HTTPS tunneling (CONNECT)
server.on("connect", (req, clientSocket) => {
  const [hostname, port] = req.url.split(":");

  if (!isAllowed(hostname)) {
    clientSocket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    clientSocket.end();
    return;
  }

  const serverSocket = net.connect(
    port || 443,
    hostname,
    () => {
      clientSocket.write("HTTP/1.1 200 OK\r\n\r\n");
      serverSocket.pipe(clientSocket);
      clientSocket.pipe(serverSocket);
    }
  );

  serverSocket.on("error", () => {
    clientSocket.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
    clientSocket.end();
  });
});

server.listen(PORT, () => {
  console.log(`Proxy running on port ${PORT}`);
});
