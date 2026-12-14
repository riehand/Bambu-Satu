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
 await expect(page.getByRole("button",{name:"Izinkan chatbot membaca hasil asesmen ini"})).toHaveCount(0);
 await page.getByRole("button",{name:"Cabut izin"}).click();
 await expect(page.getByRole("status")).toContainText("Dicabut");
 expect(revoked).toBe(true);
});
for(const mode of ["missing","unavailable","malformed","none"]) test(`suspended ${mode} status never enables sharing or fabricates consent`,async({page})=>{
 await page.route("**/api/chatbot/consent**",route=>mode==="missing"?route.fulfill({status:503,json:{success:false}}):route.fulfill({json:{success:true,data:{status:mode==="none"?"NONE":mode==="malformed"?"ACTIVE":"UNAVAILABLE",grantId:null,expiresAt:null}}}));
 await page.goto("/?view=chatbot-consent");
 await expect(page.getByRole("status")).toContainText(mode==="none"?"Belum diberikan":"Tidak tersedia");
 await expect(page.getByRole("button",{name:"Izinkan chatbot membaca hasil asesmen ini"})).toHaveCount(0);
 await expect(page.getByRole("button",{name:"Cabut izin"})).toHaveCount(0);
});


test("latest consent supports grant and exact revoke without manual reference", async ({page}) => {
  let state = "NONE";

  await page.route("**/api/chatbot/consent**", async route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();

      if (body.operation === "GRANT") {
        expect(body).toMatchObject({
          affirmative: true,
          policyVersion: "chatbot-assessment-sharing-v1"
        });
        expect(body.sessionId).toBeTruthy();
        expect(body.reportId).toBeTruthy();
        state = "ACTIVE";
      } else {
        expect(body).toMatchObject({
          operation: "REVOKE",
          expectedGrantId: grantId
        });
        state = "REVOKED";
      }
    }

    await route.fulfill({
      json: {
        success: true,
        data: {
          status: state,
          grantId: state === "NONE" ? null : grantId,
          expiresAt: state === "NONE"
            ? null
            : "2030-01-01T00:00:00Z"
        }
      }
    });
  });

  await page.goto(
    "/?view=chatbot-consent&state=approved-synthetic"
  );

  await expect(page.getByRole("status"))
    .toContainText("Belum diberikan");

  // Duration is shown as a labelled term: label and value are both checked.
  await expect(page.getByText("Durasi izin baru", { exact: true }))
    .toBeVisible();
  await expect(page.getByText("30 hari sejak pemberian izin.", { exact: true }))
    .toBeVisible();

  await expect(page.getByText(/asesmen terbaru yang masih memiliki izin aktif/))
    .toBeVisible();

  const grant = page.getByRole("button", {
    name: "Izinkan chatbot membaca hasil asesmen ini"
  });

  await expect(grant).toBeDisabled();

  await page.getByRole("checkbox").check();
  await grant.click();

  await expect(page.getByRole("status"))
    .toContainText("Aktif");

  await expect(page.getByRole("button", {
    name: "Salin referensi asesmen ini untuk chatbot"
  })).toHaveCount(0);

  await page.getByRole("button", {
    name: "Cabut izin"
  }).click();

  await expect(page.getByRole("status"))
    .toContainText("Dicabut");
});
