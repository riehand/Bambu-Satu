import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/postcss";
export default defineConfig({
  root:fileURLToPath(new URL(".",import.meta.url)),
  resolve:{alias:{"@":fileURLToPath(new URL("../../src",import.meta.url)),"next/link":fileURLToPath(new URL("./next-link.tsx",import.meta.url)),"next/navigation":fileURLToPath(new URL("./next-navigation.ts",import.meta.url)),"next/image":fileURLToPath(new URL("./next-image.tsx",import.meta.url))}},
  esbuild:{jsx:"automatic"},
  // Phase 9 Sprint 5: serve the app's public/ assets (landing illustrations) like Next.js does.
  publicDir:fileURLToPath(new URL("../../public",import.meta.url)),
  // Phase 9 Sprint 4: Tailwind for the public/auth views (globals.css is imported only by those views).
  css:{postcss:{plugins:[tailwindcss({base:fileURLToPath(new URL("../../src",import.meta.url))})]}},
  plugins:[{name:"local-built-inter-font",configureServer(server){
    server.middlewares.use("/test-inter.woff2",(_request,response)=>{
      const directory=fileURLToPath(new URL("../../.next/static/media",import.meta.url));
      // Build output can be replaced while Next compiles; missing font must not crash Vite.
      const chunks=fileURLToPath(new URL("../../.next/static/chunks",import.meta.url));
      const css=existsSync(chunks)?readdirSync(chunks).filter(name=>name.endsWith(".css")).map(name=>readFileSync(`${chunks}/${name}`,"utf8")).join("\n"):"";
      const face=css.match(/@font-face\{[^}]*font-family:["']?Inter["']?;[^}]*unicode-range:U\+0{0,3}0-FF[^}]*\}/i)?.[0]
        ?? css.match(/@font-face\{[^}]*font-family:["']?Inter["']?;[^}]*unicode-range:U\+0000-00FF[^}]*\}/i)?.[0];
      const file=face?.match(/([a-zA-Z0-9_.-]+\.woff2)/)?.[1];
      if(!file || !existsSync(`${directory}/${file}`)){response.statusCode=404;response.end();return;}
      response.setHeader("Content-Type","font/woff2");response.end(readFileSync(`${directory}/${file}`));
    });
  }}],
  server:{host:"127.0.0.1",port:4173,strictPort:true},
});
