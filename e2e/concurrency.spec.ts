import { test, expect, caption, saved, options, auth } from "./fixtures";

test("two stale editors merge separate days, with both values persisted", async ({page,context,calendar}) => {
  const second = await context.newPage();
  await second.goto(calendar);
  await expect(options(second)).toBeVisible();
  await caption(page,"Description","Morning train");
  await saved(page);
  await second.getByText("Description",{exact:true}).nth(1).click();
  const input = second.getByRole("heading").getByRole("textbox");
  await input.fill("Afternoon ferry");
  await input.press("Enter");
  await saved(second);
  await second.reload();
  await expect(second.getByText("Morning train")).toBeVisible();
  await expect(second.getByText("Afternoon ferry")).toBeVisible();
});

test("same-day agent edits merge with a pending caption and stale writes stay conditional", async ({page,calendar,request}) => {
  const {api,headers} = auth(calendar);
  const state = await (await request.get(api,{headers})).json();
  const change = (colour:string) => request.post(api+"?op=day&date=2026-12-14", {
    headers, data:{expected:{colour:"blue"},changes:{colour}},
  });
  expect((await change("teal")).status()).toBe(200);
  expect(await (await change("orange")).json()).toMatchObject({code:"field_conflict"});
  const stale = await request.post(api+"?op=save", {
    headers:{...headers,"If-Match":state.revision}, data:state.plan,
  });
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toMatchObject({code:"revision_changed"});
  await caption(page,"Description","Museum");
  await saved(page);
  const latest = await (await request.get(api,{headers})).json();
  expect(latest.plan.events[0]).toMatchObject({colour:"teal",description:"Museum"});
});

for (const choice of ["Keep mine","Use latest"]) {
  test("competing captions prompt for a choice - "+choice, async ({page,calendar,request}) => {
    const {api,headers} = auth(calendar);
    const update = await request.post(api+"?op=day&date=2026-12-14",{
      headers, data:{expected:{description:""},changes:{description:"Swimming"}},
    });
    expect(update.ok()).toBeTruthy();
    await caption(page,"Description","Hiking");
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("2026-12-14 · description");
    await expect(alert).toContainText("Swimming");
    await expect(alert).toContainText("Hiking");
    await alert.getByRole("button",{name:new RegExp(choice)}).click();
    if (choice==="Keep mine") await saved(page);
    else await expect(page.getByText("Up to date.")).toBeVisible();
    await page.reload();
    await expect(page.getByText(choice==="Keep mine"?"Hiking":"Swimming",{exact:true})).toBeVisible();
  });
}

test("a failed save leaves the draft and retry visible outside controls", async ({page,calendar}) => {
  await page.route("**/api/calendar/*?op=save", route=>route.fulfill({
    status:503,json:{error:"Storage unavailable"},
  }),{times:1});
  await caption(page,"Description","Picnic");
  await expect(page.getByText("Storage unavailable")).toBeVisible();
  await expect(page.getByText("Picnic")).toBeVisible();
  await page.getByRole("button",{name:"Retry save"}).click();
  await saved(page);
  await page.reload();
  await expect(page.getByText("Picnic")).toBeVisible();
});

test("typing during a slow save never rolls back to the earlier caption", async ({page,calendar}) => {
  let release!: () => void;
  const hold = new Promise<void>(resolve=>{release=resolve;});
  await page.route("**/api/calendar/*?op=save",async route=>{
    await hold;
    await route.continue();
  },{times:1});
  const started = page.waitForRequest(r=>r.url().includes("?op=save"));
  await caption(page,"Description","Bus");
  await started;
  try { await caption(page,"Bus","Bus and train"); }
  finally { release(); }
  await saved(page);
  await page.reload();
  await expect(page.getByText("Bus and train")).toBeVisible();
});
