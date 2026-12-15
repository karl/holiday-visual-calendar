import { test, expect } from "./fixtures";

test("legacy snapshot, blank image, validated JSON round-trip and collapsed controls", async ({page}) => {
  const params = new URLSearchParams({title:"Trip", start:"2026-12-14",events:"Museum, blue\nPicnic, green"});
  await page.goto("/?"+params);
  await expect(page.getByText("Museum",{exact:true})).toBeVisible();
  await expect(page.getByText("Picnic",{exact:true})).toBeVisible();
  await expect(page.getByText("Save image")).toBeHidden();
  await page.getByText("Show controls").click();
  await page.locator("summary").filter({hasText:"Calendar JSON"}).click();
  const draft = page.getByLabel("Calendar JSON");
  await page.getByRole("button",{name:"Copy JSON"}).click();
  const plan = JSON.parse(await draft.inputValue());
  expect(plan.events[0]).toEqual({description:"Museum",date:"2026-12-14",colour:"blue"});
  const originalURL = page.url();
  await draft.fill(JSON.stringify({...plan,events:[...plan.events,plan.events[0]]}));
  await page.getByRole("button",{name:"Import JSON"}).click();
  await expect(page.getByRole("status").filter({hasText:"duplicates"})).toContainText("duplicates");
  await expect(page).toHaveURL(originalURL);
  plan.events[0].description = "Train, then bus";
  await draft.fill(JSON.stringify(plan));
  await page.getByRole("button",{name:"Import JSON"}).click();
  await expect(page).toHaveURL(/eventsV1=/);
  await page.reload();
  await expect(page.getByText("Train, then bus",{exact:true})).toBeVisible();
  await expect(page.getByText("Save image")).toBeHidden();
});

test("weekly timetable keeps edits in its link", async ({page}) => {
  const params = new URLSearchParams({title:"Workshop", events:"2026-12-14,09:00,10:00,Robotics,#3b82f6"});
  await page.goto("/week?"+params);
  await expect(page.getByText("Robotics",{exact:true}).first()).toBeVisible();
  await page.getByRole("textbox").fill("2026-12-14,10:00,11:00,Painting,#3b82f6");
  await expect(page).toHaveURL(/Painting/);
  await page.reload();
  await expect(page.getByText("Painting",{exact:true}).first()).toBeVisible();
});
