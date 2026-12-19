const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({
      viewport: { width: 1350, height: 970 },
      deviceScaleFactor: 0.65,
    });
    p.on("pageerror", console.error);
    const url = "http://127.0.0.1:8080";
    await p.goto(url);
    await p.waitForSelector(".card");
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "desk.png" });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({ path: "phone.png" });
    await p.goto(url + "/admin");
    p.setDefaultTimeout(3500);
    await p
      .locator("input")
      .last()
      .fill(process.env.BLOG_PASS || require("../credentials.json").Password);
    await p.getByText("登录", { exact: true }).click();
    await p.setViewportSize({ width: 1280, height: 900 });
    await p.waitForTimeout(900);
    await p.screenshot({ path: "admin.png" });
    await p.getByText("新建文章").click();
    const name = "Smoke-" + Date.now();
    await p.locator(".article-form input").first().fill(name);
    await p.locator("textarea").first().fill("## test");
    const click = async (text) =>
      p.getByText(text, { exact: true }).last().click();
    await click("保存");
    const row = p
      .locator("tbody tr[data-row-key]")
      .filter({ has: p.getByText(name, { exact: true }) })
      .last();
    await row.waitFor();
    const verify = async (expected) => {
      const a = await (await p.request.get(url + "/api/posts")).json();
      if (a.some((x) => x.Title === name) !== expected)
        throw Error("visibility");
    };
    await verify(false);
    await row.getByText("编辑").click();
    await p.locator(".article-form .semi-switch").first().click();
    await click("保存");
    await row.getByText("已发布").waitFor();
    await verify(true);
    await row.getByText("删除").click();
    await p.locator(".semi-modal-footer button").last().click();
    await row.waitFor({ state: "hidden" });
    await verify(false);
    console.log("CRUD passed");
  } finally {
    await b.close();
  }
})();
