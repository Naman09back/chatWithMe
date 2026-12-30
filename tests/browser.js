import { chromium } from "playwright";
import { MongoMemoryServer } from "mongodb-memory-server";
import { start } from "../server/app.js";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
});
const mongo = await MongoMemoryServer.create();
const app = await start({ uri: mongo.getUri("browser"), port: 0, demo: true });
const errors = [];
try {
  const owner = await browser.newPage({
    viewport: { width: 1320, height: 900 },
  });
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  for (const page of [owner, mobile]) {
    page.setDefaultTimeout(6000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(app.origin);
  }
  await owner.locator(".demo").click();
  await owner.locator(".poster").waitFor();
  await owner.mouse.move(0, 0);
  await owner.evaluate(() => document.fonts.ready);
  if (process.env.CAPTURE)
    await owner.screenshot({ path: "docs/workspace.png" });
  await owner.locator(".invite").click();
  await owner.getByText("Generate code").click();
  const code = await owner.locator("dialog input").inputValue();
  await owner.keyboard.press("Escape");
  await mobile.getByText("Create an account").click();
  await mobile.getByPlaceholder("Full name").fill("Tester");
  await mobile.getByPlaceholder("Email address").fill("test@example.org");
  await mobile.getByPlaceholder(/Password/).fill("test password here");
  await mobile.locator(".primary").click();
  await mobile.getByText("Join with code").click();
  await mobile.getByPlaceholder("Invite code").fill(code);
  await mobile.locator(".primary").click();
  await mobile.locator("textarea").fill("Testing from mobile");
  await mobile.locator(".send").click();
  const message = owner
    .locator("article")
    .filter({ hasText: "Testing from mobile" });
  await message.hover();
  await message.getByTitle("Reply").click();
  await owner.locator("textarea").fill("Thanks!");
  await owner.locator("textarea").press("Enter");
  await mobile.locator("blockquote").waitFor();
  assert.equal(await mobile.evaluate(() => document.body.scrollWidth), 390);
  await owner
    .locator("input[type=file]")
    .setInputFiles({
      name: "report.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hello"),
    });
  await owner.locator(".send").click();
  await mobile.locator("a").waitFor();
  await owner.getByTitle("Create channel").click();
  await owner.locator("dialog input").fill("launch");
  await owner.locator("dialog .primary").click();
  await owner.locator("nav").getByText("launch").click();
  await owner.getByText("Start the conversation").waitFor();
  await owner.locator("nav").getByText("Tester").click();
  await owner.locator("textarea").fill("Private hello");
  await owner.locator(".send").click();
  await mobile.getByTitle("Open navigation").click();
  await mobile.locator("nav").getByText("Alex Morgan").click();
  await mobile.getByText("Private hello").waitFor();
  assert.deepEqual(errors, []);
  console.log("Desktop and mobile collaboration passed");
} finally {
  await browser.close();
  await app.close();
  await mongo.stop();
}
