import { test, expect } from "@playwright/test";
for(const width of [360,390,768,1024,1440]) test(`participant journey fits ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.route("**/api/**",r=>r.fulfill({json:{success:true,data:[]}}));
 for(const view of ["dashboard","introduction","questionnaire","results","history"]){
  await page.goto(`/?view=${view}&state=populated`);
  await expect(page.locator("main").first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 if(width<=768){
  await expect(page.getByRole('link',{name:'Ringkasan',exact:true})).not.toBeVisible();
  await page.getByRole('button',{name:'Buka navigasi'}).click();
  await expect(page.getByRole('link',{name:'Ringkasan',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Buka navigasi'})).toBeFocused();
 }
});
