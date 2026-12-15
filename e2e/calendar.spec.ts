import { test, expect, caption, saved, options, auth } from "./fixtures";

test("first save of a large calendar survives reopening @touch", async ({ page, calendar }) => {
  await caption(page, "Description", "Science museum");
  await saved(page);
  await expect(page).toHaveURL(calendar);
  await page.reload();
  await expect(page.getByText("Science museum")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save image" })).toBeHidden();
});

test("invalid or incomplete invites cannot create calendars", async ({ page }) => {
  await page.goto("/invite");
  await expect(page.getByRole("alert")).toContainText("complete invitation");
  await page.goto("/invite#invite.invalid");
  await page.getByRole("button", { name: "Create calendar" }).click();
  await expect(page.getByRole("alert")).toHaveText("Invalid invite.");
});

test("day menu, colour, copying, moving, clearing and deletion", async ({ page, calendar }) => {
  const monday = options(page);
  const tuesday = options(page, "Tue 15 Dec 2026");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.mouse.move(0, 0);
  await expect(monday).toHaveCSS("opacity", "0");
  const date = page.getByText("Mon 14th", {exact:true});
  const original = await date.boundingBox();
  await date.hover();
  await expect(monday).toHaveCSS("opacity","1");
  expect(await date.boundingBox()).toEqual(original);
  expect((await monday.boundingBox())!.y).toBeGreaterThanOrEqual(original!.y + original!.height);
  await monday.click();
  await button("Set colour to teal").click();
  await saved(page);
  await monday.click();
  await expect(button("Set colour to teal")).toHaveAttribute("aria-pressed","true");
  await button("Duplicate day").click();
  await button("Copy day").click();
  await saved(page);
  await tuesday.click();
  await expect(button("Set colour to teal")).toHaveAttribute("aria-pressed","true");
  await button("Move day").click();
  await button("Swap days").click();
  await saved(page);
  await options(page,"Wed 16 Dec 2026").click();
  await expect(button("Set colour to teal")).toHaveAttribute("aria-pressed","true");
  page.once("dialog", dialog => dialog.accept());
  await button("Clear day").click();
  await saved(page);
  await monday.click();
  page.once("dialog", dialog => dialog.dismiss());
  await button("Delete day").click();
  await expect(button("Delete day")).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await button("Delete day").click();
  await saved(page);
  await page.reload();
  await expect(tuesday).toBeVisible();
  await expect(monday).toHaveCount(0);
  await options(page,"Wed 16 Dec 2026").click();
  await expect(button("Set colour to blue")).toHaveAttribute("aria-pressed","true");
});

test("opening the menu, changing the start date and adding a day @touch", async ({ page, calendar }) => {
  if (await page.evaluate(() => matchMedia("(hover:none)").matches)) {
    await expect(options(page)).toHaveCSS("opacity", "1");
    // WebKit sends touchscreen coordinates in the scaled visual viewport.
    const point = await options(page).evaluate(button => {
      const rect = button.getBoundingClientRect();
      const view = window.visualViewport!;
      return {
        x: (rect.left + rect.width / 2 - view.offsetLeft) * view.scale,
        y: (rect.top + rect.height / 2 - view.offsetTop) * view.scale,
      };
    });
    await page.touchscreen.tap(point.x, point.y);
  } else {
    await options(page).focus();
    await page.keyboard.press("Enter");
  }
  await expect(page.getByRole("dialog")).toContainText("Mon 14 Dec 2026");
  await page.keyboard.press("Escape");
  await page.getByRole("button", {name:"+",exact:true}).click();
  await saved(page);
  await page.getByText("Show controls").click();
  await page.getByLabel("Start date").fill("2026-12-15");
  await saved(page);
  await page.reload();
  await expect(options(page,"Tue 15 Dec 2026")).toBeVisible();
  await expect(options(page)).toHaveCount(0);
  await expect(page.getByRole("button",{name:/Day options for/})).toHaveCount(29);
});

test("read-only link, permissions and revoking each link independently", async ({page,calendar,request,context}) => {
  const {api,headers} = auth(calendar);
  const response = await request.get(api,{headers});
  expect(response.headers()["cache-control"]).toContain("no-store");
  const {viewKey,revision,plan} = await response.json();
  const view = calendar.split("#")[0] + "#" + viewKey;
  const viewer = await context.newPage();
  await viewer.goto(view);
  await expect(viewer.getByText("Winter break")).toBeVisible();
  await expect(options(viewer)).toHaveCount(0);
  await expect(viewer.getByRole("button",{name:/Choose photo/})).toHaveCount(0);
  const read = auth(view).headers;
  const result = await (await request.get(api,{headers:read})).json();
  expect(Object.keys(result).sort()).toEqual(["access","plan","revision"]);
  for (const op of ["save","day","photo","rotate-view","rotate-edit"]) {
    const write = await request.post(api+"?op="+op,{headers:{...read,"If-Match":revision},data:plan});
    expect(write.status()).toBe(403);
  }
  await page.getByText("Show controls").click();
  await page.getByText("Sharing links",{exact:true}).click();
  for (const scope of ["view","edit"]) {
    page.once("dialog", dialog => dialog.accept());
    const done = page.waitForResponse(r=>r.url().includes("?op=rotate-"+scope));
    await page.getByRole("button",{name:"Replace "+scope+" link"}).click();
    expect((await done).ok()).toBeTruthy();
    expect((await request.get(api,{headers:scope==="view"?read:headers})).status()).toBe(403);
    if (scope==="view") expect((await request.get(api,{headers})).ok()).toBeTruthy();
  }
  await expect(page).not.toHaveURL(calendar);
  await page.reload();
  await expect(options(page)).toBeVisible();
});

test("saved JSON validates, imports and exports without changing the edit link", async ({page,calendar})=>{
  await page.getByText("Show controls").click();
  await page.locator("summary").filter({hasText:"Calendar JSON"}).click();
  const box = page.getByLabel("Calendar JSON");
  const importPlan = page.getByRole("button",{name:"Import JSON"});
  await box.fill("{");
  await importPlan.click();
  await expect(page.getByText(/Invalid JSON/)).toBeVisible();
  await expect(page.getByText("Winter break")).toBeVisible();
  const plan = {version:1,title:"New year",start:"2027-01-01",
    events:[{date:"2027-01-03",description:"Skating",colour:"pink",name:"Team"}]};
  await box.fill(JSON.stringify(plan));
  await importPlan.click();
  await saved(page);
  await expect(page).toHaveURL(calendar);
  await page.reload();
  await expect(page.getByText("New year")).toBeVisible();
  await expect(page.getByText("Skating")).toBeVisible();
  await expect(options(page,"Sun 3 Jan 2027")).toBeVisible();
  await page.getByText("Show controls").click();
  await page.locator("summary").filter({hasText:"Calendar JSON"}).click();
  await page.getByRole("button",{name:"Copy JSON"}).click();
  expect(JSON.parse(await box.inputValue())).toEqual(plan);
});

test("drag swaps days and saves their new dates", async ({page,calendar,request})=>{
  await caption(page,"Description","Aquarium");
  await saved(page);
  await options(page).hover();
  await page.mouse.down();
  await page.getByText("Tue 15th",{exact:true}).hover();
  await page.mouse.up();
  await saved(page);
  const {api,headers} = auth(calendar);
  const {plan} = await (await request.get(api,{headers})).json();
  expect(plan.events[0].description).toBe("");
  expect(plan.events[1].description).toBe("Aquarium");
});
