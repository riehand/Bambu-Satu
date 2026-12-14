// Local test mailbox for the disposable Phase 9 E2E stack. Loopback only.
// SMTP sink (127.0.0.1:50325) stores every message under .tmp/phase9-e2e/mailbox;
// HTTP (127.0.0.1:50326) serves the confirmation template documented in
// docs/AUTH-MIGRATION.md, which GoTrue fetches through host.docker.internal.
// It never relays mail anywhere.
import { createServer } from "node:net";
import { createServer as createHttp } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const box = resolve(".tmp/phase9-e2e/mailbox");
mkdirSync(box, { recursive: true });
const template = `<h2>Konfirmasi email Anda</h2>
<p>Klik tautan berikut untuk mengonfirmasi akun WellBeing Hub Anda.</p>
<p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">Konfirmasi email</a></p>`;

const smtp = createServer(socket => {
  let buffer = "", data = false, message = [], to = [];
  const say = line => socket.write(line + "\r\n");
  say("220 wellbeing-e2e-mailbox ESMTP");
  socket.on("data", chunk => {
    buffer += chunk.toString("utf8");
    let index;
    while ((index = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, index); buffer = buffer.slice(index + 2);
      if (data) {
        if (line === ".") {
          data = false;
          const name = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}.eml`;
          writeFileSync(resolve(box, name), message.join("\n"));
          writeFileSync(resolve(box, name.replace(/\.eml$/, ".json")), JSON.stringify({ to, file: name }));
          message = []; to = [];
          say("250 OK stored");
        } else message.push(line.startsWith("..") ? line.slice(1) : line);
        continue;
      }
      const verb = line.slice(0, 4).toUpperCase();
      if (verb === "EHLO" || verb === "HELO") { socket.write("250-wellbeing-e2e-mailbox\r\n250 8BITMIME\r\n"); }
      else if (verb === "RCPT") { to.push(line.replace(/^RCPT TO:\s*/i, "").replace(/[<>]/g, "")); say("250 OK"); }
      else if (verb === "DATA") { data = true; say("354 End data with <CR><LF>.<CR><LF>"); }
      else if (verb === "QUIT") { say("221 Bye"); socket.end(); }
      else say("250 OK");
    }
  });
  socket.on("error", () => {});
});
smtp.listen(50325, "127.0.0.1", () => console.log("SMTP sink 127.0.0.1:50325"));

createHttp((request, response) => {
  if (request.url === "/templates/confirmation.html") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(template);
  } else { response.writeHead(404); response.end(); }
}).listen(50326, "127.0.0.1", () => console.log("Template server 127.0.0.1:50326"));
