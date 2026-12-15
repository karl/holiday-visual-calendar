import sharp from "sharp";
import { test, expect, auth } from "./fixtures";
import type { Page } from "@playwright/test";

async function choose(page:Page, buffer:Buffer) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button",{name:"Choose photo for Mon 14th"}).click();
  await (await chooser).setFiles({name:"sample.png",mimeType:"image/png",buffer});
}

test("reject oversize and undecodable images without disabling the editor", async ({page,calendar})=>{
  await choose(page,Buffer.alloc(4_000_001));
  await expect(page.getByText(/Choose a photo under 4 MB/)).toBeVisible();
  await choose(page,Buffer.from("invalid"));
  await expect(page.getByText(/Choose a still JPEG/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Choose photo for Mon 14th"})).toBeEnabled();
});

test("upload, replace, view privately and export the new photo in PNG @touch", async ({page,calendar,request})=>{
  const {api,headers}=auth(calendar);
  const image = (background:string) => sharp({create:{width:64,height:64,channels:3,background}})
    .withMetadata().png().toBuffer();
  const upload = async (colour:string) => {
    const result = page.waitForResponse(r=>r.url().includes("?op=photo"));
    await choose(page,await image(colour));
    const response = await result;
    expect(response.ok()).toBeTruthy();
    const {plan,viewKey} = await response.json();
    const asset = plan.events[0].image.slice("photo:".length);
    await expect(page.getByText("Loading photos…")).toBeHidden();
    return {url:api+"?photo="+asset,viewKey};
  };
  const original=await upload("red");
  const replacement=await upload("#00ff00");
  expect(replacement.url).not.toBe(original.url);
  expect((await request.get(original.url,{headers})).status()).toBe(404);
  expect((await request.get(replacement.url)).status()).toBe(403);
  const view=calendar.split("#")[0]+"#"+replacement.viewKey;
  const file=await request.get(replacement.url,{headers:auth(view).headers});
  expect(file.headers()["cache-control"]).toContain("no-store");
  const metadata=await sharp(await file.body()).metadata();
  expect(metadata.format).toBe("jpeg");
  expect(metadata.exif).toBeUndefined();
  await page.goto(view);
  await expect(page.getByText("Winter break")).toBeVisible();
  await expect(page.getByRole("button",{name:/Choose photo/})).toHaveCount(0);
  await page.getByText("Show controls").click();
  const download = page.waitForEvent("download");
  await page.getByRole("button",{name:"Save image"}).click();
  const png = await download;
  expect(png.suggestedFilename()).toBe("Winter break.png");
  const exported = sharp(await png.path());
  expect((await exported.metadata()).format).toBe("png");
  const pixels=await exported.removeAlpha().raw().toBuffer();
  let green=0;
  for(let i=0;i<pixels.length;i+=3)
    if(pixels[i]<30 && pixels[i+1]>235 && pixels[i+2]<30) green++;
  expect(green).toBeGreaterThan(500);
});
