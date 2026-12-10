import { expect, test } from "@playwright/test";
const grantId="00000000-0000-4000-8000-000000000001";
test("suspended sharing preserves status and exact-grant withdrawal without grant control", async ({page}) => {
 let revoked=false;
 await page.route("**/api/chatbot/consent**", async route => {
  if(route.request().method()==="POST") { expect(route.request().postDataJSON()).toMatchObject({operation:"REVOKE",expectedGrantId:grantId}); revoked=true; }
  await route.fulfill({json:{success:true,data:{grantId,status:revoked?"REVOKED":"ACTIVE",expiresAt:"2030-01-01T00:00:00Z"}}});
 });
 await page.goto("/?view=chatbot-consent");
 await expect(page.getByRole("status")).toContainText("Aktif");
 await expect(page.getByRole("button",{name:"Berikan izin"})).toHaveCount(0);
 await page.getByRole("button",{name:"Cabut izin"}).click();
 await expect(page.getByRole("status")).toContainText("Dicabut");
 expect(revoked).toBe(true);
});
for(const mode of ["missing","unavailable","malformed","none"]) test(`suspended ${mode} status never enables sharing or fabricates consent`,async({page})=>{
 await page.route("**/api/chatbot/consent**",route=>mode==="missing"?route.fulfill({status:503,json:{success:false}}):route.fulfill({json:{success:true,data:{status:mode==="none"?"NONE":mode==="malformed"?"ACTIVE":"UNAVAILABLE",grantId:null,expiresAt:null}}}));
 await page.goto("/?view=chatbot-consent");
 await expect(page.getByRole("status")).toContainText(mode==="none"?"Belum diberikan":"Tidak tersedia");
 await expect(page.getByRole("button",{name:"Berikan izin"})).toHaveCount(0);
 await expect(page.getByRole("button",{name:"Cabut izin"})).toHaveCount(0);
});

test("explicit selected reference contains no scores and revoked status prevents copying",async({page})=>{
 await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async(text:string)=>{(window as unknown as {copiedReference:string}).copiedReference=text;}}});});
 let revoked=false;
 await page.route("**/api/chatbot/consent**",route=>route.fulfill({json:{success:true,data:{status:revoked?"REVOKED":"ACTIVE",grantId,expiresAt:"2030-01-01T00:00:00Z"}}}));
 await page.goto("/?view=chatbot-consent&state=approved-synthetic");
 await page.getByRole("button",{name:"Salin referensi asesmen ini untuk chatbot"}).click();
 await expect(page.getByText(/Referensi asesmen ini disalin/)).toBeVisible();
 const copied=await page.evaluate(()=>(window as unknown as {copiedReference:string}).copiedReference);
 expect(copied).toMatch(/^WB1:[a-f0-9-]{36}:[a-f0-9-]{36}$/);
 expect(copied).not.toContain('score');
 revoked=true;
 await page.getByRole("button",{name:"Salin referensi asesmen ini untuk chatbot"}).click();
 await expect(page.getByText(/Referensi tidak dapat disalin/)).toBeVisible();
 await expect(page.getByRole("button",{name:"Salin referensi asesmen ini untuk chatbot"})).toHaveCount(0);
 expect(await page.evaluate(()=>(window as unknown as {copiedReference:string}).copiedReference)).toBe(copied);
});
