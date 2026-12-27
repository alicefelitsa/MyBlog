const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({
      viewport: { width: 1320, height: 900 },
      deviceScaleFactor: 0.75,
    });
    const errors = [];
    p.on("pageerror", (e) => {
      console.error(e.message);
      errors.push(e.message);
    });
    p.setDefaultTimeout(4000);
    const url = process.env.BLOG_URL;
    const click = (s) => p.getByText(s, { exact: true }).last().click();
    // Semi 忽略 100ms 内的重复确认。让每次点击都进入表单校验。
    async function submitModal(label) {
      await p.waitForTimeout(120);
      await click(label);
    }
    async function checkSystemFont(tab, selector) {
      await tab.evaluate(() => document.fonts.ready);
      const session = await tab.context().newCDPSession(tab);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      await session.detach();
      assert.ok(fonts.some(f => f.glyphCount > 0) && fonts.every(f => !f.isCustomFont),
        JSON.stringify(fonts));
    }
    async function checkCardPadding() {
      const sections = p.locator(".workspace .semi-card > :is(.semi-card-header, .semi-card-body)");
      await sections.first().waitFor();
      const paddings = await sections.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).padding));
      assert.deepEqual([...new Set(paddings)], ["12px"]);
    }
    async function checkBorder(selector) {
      const field = p.locator(selector).first();
      const color = () =>
        field.evaluate((el) => getComputedStyle(el).borderTopColor);
      await p.mouse.move(0, 0);
      const initial = await color();
      assert.notEqual(initial, "rgba(0, 0, 0, 0)");
      await field.hover();
      const hovered = await color();
      assert.notEqual(hovered, initial);
      await field.locator("input,textarea").first().focus();
      assert.notEqual(await color(), hovered);
      await p.keyboard.press("Tab");
      await p.mouse.move(0, 0);
    }
    async function checkInputs(scope) {
      const inputs = p.locator(scope + " .semi-input-wrapper:not(.table-pages *)");
      await inputs.first().waitFor();
      assert.ok(
        await inputs.evaluateAll((nodes) =>
          nodes.every(
            (node) =>
              node.classList.contains("semi-input-wrapper-large") &&
              getComputedStyle(node).height === "40px" &&
              getComputedStyle(node.querySelector("input")).fontSize === "16px",
          ),
        ),
      );
    }
    await p.goto(url + "/admin");
    await checkInputs(".login");
    await checkSystemFont(p, ".login h1");
    const panel = await p.locator(".login-panel").boundingBox();
    const viewport = p.viewportSize();
    assert.ok(Math.abs(panel.x + panel.width / 2 - viewport.width / 2) < 1);
    assert.ok(Math.abs(panel.y - (32 + (viewport.height - 64 - panel.height) * 0.4)) < 1);
    await click("登录");
    await p.locator(".semi-toast-error").first().waitFor();
    await p.locator("input").last().fill(process.env.BLOG_PASS);
    await click("登录");
    await p.locator("tbody tr[data-row-key]").first().waitFor();
    assert.equal(await p.locator(".workspace .semi-input-wrapper").first().evaluate(el => el.offsetHeight), 32);
    await checkBorder(".workspace .semi-input-wrapper");
    await checkSystemFont(p, ".workspace tbody .semi-button-content");
    assert.ok(await p.locator(".workspace thead th").evaluateAll(cells =>
      cells.length > 0 && cells.every(cell => getComputedStyle(cell).fontFamily.startsWith("system-ui"))));
    await p.screenshot({ path: "admin.png" });
    const center = async (selector) => {
      const box = await p.locator(selector).first().boundingBox();
      return box.y + box.height / 2;
    };
    async function checkAdminScroll(tab, selector, horizontal = false) {
      const area = tab.locator(selector);
      await area.waitFor();
      await tab.waitForFunction(selector => {
        const el = document.querySelector(selector);
        return el && el.scrollHeight > el.clientHeight && el.clientHeight > 0;
      }, selector);
      await tab.evaluate(() => document.fonts.ready);
      const position = await area.evaluate((el, horizontal) => {
        el.scrollTo(horizontal ? 105 : 0, 95);
        return [el.scrollLeft, el.scrollTop];
      }, horizontal);
      assert.ok(position[1] > 0 && (!horizontal || position[0] > 0), tab.url() + " " + selector + " " + position);
      await tab.reload();
      await tab.waitForLoadState("networkidle");
      assert.deepEqual(await area.evaluate(el => [el.scrollLeft, el.scrollTop]), position, selector);
    }
    const home = await p.locator(".home-label").boundingBox();
    const slash = await p.locator(".crumbs .semi-breadcrumb-separator").first().boundingBox();
    const current = await p.locator(".crumbs .semi-typography").boundingBox();
    assert.deepEqual([slash.x-home.x-home.width,current.x-slash.x-slash.width].map(Math.round),[8,8]);
    const logoY = await center(".semi-navigation-header-logo svg");
    assert.ok(Math.abs(logoY - await center(".semi-navigation-header-text")) <= 1);
    assert.ok(Math.abs(logoY - await center("header.flex")) <= 1);
    const tool = (label) =>
      p.getByRole("button", { name: label, exact: true }).click();
    await tool("切换深色模式");
    await p.reload();
    await p
      .locator('body[theme-mode="dark"] tbody tr[data-row-key]')
      .first()
      .waitFor();
    await checkBorder(".workspace .semi-input-wrapper");
    await p.screenshot({ path: "admin-dark.png" });
    await tool("切换浅色模式");
    await tool("进入全屏");
    await tool("退出全屏");
    await p.waitForFunction(() => !document.fullscreenElement);
    await tool("后台首页");
    await p.locator(".traffic-chart canvas").waitFor();
    await click("文章管理");
    await p.locator("tbody tr[data-row-key]").first().waitFor();
    assert.equal(
      await p.locator(".crumbs .semi-typography").innerText(),
      "文章管理",
    );
    assert.equal(await p.locator("header .post-summary .semi-tag").count(), 3);
    assert.equal(await p.locator(".workspace .post-summary").count(), 0);
    for (const width of [1320, 390]) {
      await p.setViewportSize({ width, height: 560 });
      if (width <= 760) await p.getByRole("button", { name: "打开菜单" }).waitFor();
      assert.equal(await p.locator("header .post-summary .semi-tag").first().evaluate(el => getComputedStyle(el).fontSize), "16px");
      const panel = p.locator(".workspace");
      const edges = await panel.evaluate((el) => {
        const style = getComputedStyle(el);
        return ["Top", "Right", "Bottom", "Left"].map(
          (side) => style["padding" + side],
        );
      });
      assert.deepEqual(edges, Array(4).fill("10px"));
      await checkCardPadding();
      const padding = await p.locator("header").evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.paddingLeft, style.paddingRight];
      });
      assert.deepEqual(padding, [edges[3], edges[1]]);
      const top = await p.locator("header").boundingBox();
      assert.equal(top.height, width > 1140 ? 57 : 93);
      const position = width > 760 ? await p.locator("aside").boundingBox() : null;
      const scroll = p.locator(".table-scroll");
      await checkAdminScroll(p, ".table-scroll", width === 390);
      await scroll.evaluate(el => el.scrollTo(0, 0));
      const head = await scroll.locator("thead").boundingBox();
      assert.equal(head.y, (await scroll.boundingBox()).y, "表头必须紧贴滚动区域顶部");
      await scroll.hover();
      await p.mouse.wheel(0, 700);
      await p.waitForFunction(
        () => document.querySelector(".table-scroll").scrollTop > 0,
      );
      assert.deepEqual(await scroll.locator("thead").boundingBox(), head);
      assert.ok(await scroll.evaluate(el => {
        const { left, top } = el.getBoundingClientRect();
        return [24, el.clientWidth - 24].every(x =>
          document.elementFromPoint(left + x, top + 0.5)?.closest("thead")
        );
      }), "滚动后表头两端的顶边都必须遮住数据行");
      assert.equal(await p.evaluate(() => window.scrollY), 0);

      assert.deepEqual(await p.locator("header").boundingBox(), top);
      if (width <= 760) {
        assert.equal(await p.locator("aside").isVisible(), false);
        await p.getByRole("button", { name: "打开菜单" }).click();
        await p.locator(".route-posts").waitFor();
        await p.keyboard.press("Escape");
        await p.locator(".route-posts").waitFor({ state: "hidden" });
        await panel.evaluate((el) => (el.scrollTop = 0));
        continue;
      }
      assert.deepEqual(await p.locator("aside").boundingBox(), position);
      await p.getByRole("button", { name: "折叠菜单" }).click();
      await p
        .locator("aside")
        .evaluate((el) =>
          Promise.all(
            el
              .getAnimations({ subtree: true })
              .map((a) => a.finished.catch(() => {})),
          ),
        );
      if (width > 760) {
        assert.ok(
          (await p.locator("aside").boundingBox()).width < position.width,
        );
        await p.locator(".route-stats").click();
        await p.locator(".traffic-chart canvas").waitFor();
        assert.equal(await panel.evaluate((el) => el.scrollTop), 0);
        await checkAdminScroll(p, ".workspace");
        await p.locator(".traffic-chart canvas").waitFor();
        assert.equal(
          await p.locator(".crumbs .semi-typography").innerText(),
          "访问统计",
        );
        await p.goBack();
        await p.locator("tbody tr[data-row-key]").first().waitFor();
      }
      await p.getByRole("button", { name: "展开菜单" }).click();
      await p
        .locator("aside")
        .evaluate((el) =>
          Promise.all(
            el
              .getAnimations({ subtree: true })
              .map((a) => a.finished.catch(() => {})),
          ),
        );
      assert.equal(
        (await p.locator("aside").boundingBox()).width,
        position.width,
      );
      await panel.evaluate((el) => (el.scrollTop = 0));
    }
    await p.setViewportSize({ width: 1320, height: 900 });
    async function checkButton(name, height = 32) {
      const button = p.locator("button").filter({ hasText: name }).first();
      assert.equal(await button.evaluate((el) => el.offsetHeight), height);
    }
    await checkButton("新建文章");
    await checkButton("批量删除");
    const batch = p.getByRole("button", { name: "批量删除", exact: true });
    assert.ok(await batch.isDisabled());
    const layout = await batch.evaluate(el => Array.from(el.parentElement.children, child => {
      const {x, y, right} = child.getBoundingClientRect();
      return {x, y, right, text:child.textContent};
    }));
    assert.deepEqual(layout.map(item => item.text), ["新建文章", "批量删除", "批量发布", "批量转为草稿", ""]);
    for (let i = 1; i < layout.length; i++) {
      assert.equal(layout[i].y, layout[0].y);
      assert.equal(layout[i].x - layout[i-1].right, 10);
    }
    const publish = p.getByRole("button", {name: "批量发布", exact: true});
    const draft = p.getByRole("button", {name: "批量转为草稿", exact: true});
    assert.ok(await publish.isDisabled() && await draft.isDisabled());
    await click("分类管理");
    await checkButton("添加分类");
    assert.equal(await p.getByPlaceholder("分类名称").count(), 0);
    await click("添加分类");
    const category = p.getByPlaceholder("分类名称");
    await category.fill("全部");
    await click("确认添加");
    await p.getByText("分类名称不能为“全部”").waitFor();
    await category.fill("临时分类");
    await checkModalPosition();
    assert.equal(await category.inputValue(), "临时分类");
    await submitModal("确认添加");
    await p.locator("tr").filter({hasText:"临时分类"}).getByText("改名").click();
    assert.equal(await category.inputValue(), "临时分类");
    await category.fill("新分类");
    await category.press("Enter");
    await p.getByText("新分类", { exact: true }).waitFor();
    await click("标签管理");
    await click("添加标签");
    await p.getByPlaceholder("标签名称").fill("测试标签");
    await click("确认添加");
    await p.getByText("测试标签", { exact: true }).waitFor();
    const extraTag = "多选标签自动换行测试示例标签";
    await click("添加标签");
    await p.getByPlaceholder("标签名称").fill(extraTag);
    await click("确认添加");
    await p.getByText(extraTag, { exact: true }).waitFor();
    async function checkSelects(count, size = [40, "16px"]) {
      const sizes = await p
        .locator(".semi-select:not(.table-pages *)")
        .evaluateAll((nodes) =>
          nodes.map((node) => [
            node.offsetHeight,
            getComputedStyle(node.querySelector(".semi-select-selection"))
              .fontSize,
          ]),
        );
      assert.deepEqual(sizes, Array(count).fill(size));
    }
    async function checkArea(label, rows) {
      const actual = await p
        .getByPlaceholder(label, { exact: true })
        .evaluate((el) => {
          const style = getComputedStyle(el);
          return [el.rows, style.fontSize, style.lineHeight];
        });
      assert.deepEqual(actual, [rows, "16px", "24px"]);
    }
    async function checkSettingsSpacing() {
      await p.locator(".site-tabs").waitFor();
      await checkCardPadding();
      const spacing = await p.locator(".site-tabs").evaluate(tabs => {
        const card = tabs.closest(".semi-card-body");
        const tab = tabs.querySelector(".semi-tabs-tab");
        const top = tab.getBoundingClientRect().top - card.getBoundingClientRect().top;
        return {
          inset: top,
          side: parseFloat(getComputedStyle(card).paddingLeft),
          height: tab.getBoundingClientRect().height,
        };
      });
      assert.equal(spacing.inset, spacing.side);
      assert.ok(spacing.height >= 44);
    }
    async function checkFixedActions(lastField, buttons) {
      const original = p.viewportSize();
      for (const width of [1320, 390]) {
        await p.setViewportSize({ width, height: 560 });
        const result = await p.locator(".settings-card").evaluate((card, placeholder) => {
          const area = card.querySelector(".settings-scroll");
          const footer = card.querySelector(".settings-actions");
          const workspace = card.closest(".workspace");
          const last = area.querySelector('[placeholder="' + placeholder + '"]');
          area.scrollTop = 0;
          const top = footer.getBoundingClientRect().top;
          area.scrollTop = area.scrollHeight;
          const atBottom = area.scrollTop > 0 && last.getBoundingClientRect().bottom <= top;
          const fixed = top === footer.getBoundingClientRect().top &&
            footer.getBoundingClientRect().bottom <= workspace.getBoundingClientRect().bottom;
          area.scrollTop = 0;
          return {
            atBottom, fixed,
            outer: workspace.scrollHeight <= workspace.clientHeight + 1,
            buttons: Array.from(footer.querySelectorAll("button"), b => b.offsetHeight),
          };
        }, lastField);
        assert.deepEqual(result, { atBottom: true, fixed: true, outer: true, buttons: Array(buttons).fill(32) });
      }
      await p.setViewportSize(original);
    }
    async function checkTabScroll(width, height) {
      await p.setViewportSize({ width, height });
      const result = await p.locator(".site-tabs").evaluate(tabs => {
        const area = tabs.querySelector(".semi-tabs-content");
        const bar = tabs.querySelector(".semi-tabs-bar");
        const top = bar.getBoundingClientRect().top;
        const footer = tabs.parentElement.querySelector(".settings-actions");
        const bottomBar = footer.getBoundingClientRect().top;
        area.scrollTop = area.scrollHeight;
        const last = area.querySelector('input[placeholder="ICP备案号"]');
        const workspace = tabs.closest(".workspace");
        return {
          scrolled: area.scrollTop > 0,
          fixed: top === bar.getBoundingClientRect().top && bottomBar === footer.getBoundingClientRect().top,
          reachable: last.getBoundingClientRect().bottom <= bottomBar &&
            footer.getBoundingClientRect().bottom <= workspace.getBoundingClientRect().bottom &&
            footer.querySelectorAll("button").length === 2 &&
            [...footer.querySelectorAll("button")].every(b => b.offsetHeight === 32),
          outer: workspace.scrollHeight <= workspace.clientHeight + 1,
        };
      });
      assert.deepEqual(result, { scrolled: true, fixed: true, reachable: true, outer: true });
    }
    await click("站点设置");
    await checkSettingsSpacing();
    await p.setViewportSize({ width: 1320, height: 650 });
    await checkAdminScroll(p, ".site-tabs .semi-tabs-content");
    await p.getByPlaceholder("站点名称").fill("切换时保留");
    await checkTabScroll(1320, 650);
    await click("备份与恢复");
    assert.equal(await p.locator(".settings-actions").count(), 0);
    await checkButton("一键备份");
    await checkButton("一键恢复");
    const backupDownload = p.waitForEvent("download");
    await click("一键备份");
    const backupFile = await backupDownload;
    assert.match(backupFile.suggestedFilename(), /^blog-backup-\d{8}-\d{6}\.zip$/);
    assert.equal(await backupFile.failure(), null);
    await p.locator(".semi-toast-success").filter({hasText:"备份已生成"}).waitFor();
    await click("基本设置");
    assert.equal(await p.getByPlaceholder("站点名称").inputValue(), "切换时保留");
    // Earlier tag-save notifications can cover the tabs when the viewport narrows.
    await p.locator(".semi-toast-wrapper .semi-toast").first().waitFor({ state: "detached", timeout: 10000 });
    await checkTabScroll(390, 760);
    await click("备份与恢复");
    await p.getByText("一键恢复", { exact: true }).waitFor();
    await checkButton("一键备份");
    await checkButton("一键恢复");
    await checkSettingsSpacing();
    assert.ok(await p.locator(".site-tabs").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await p.setViewportSize({ width: 1320, height: 900 });
    const chooseBackup = p.waitForEvent("filechooser");
    await click("一键恢复");
    await (await chooseBackup).setFiles(await backupFile.path());
    await checkModalPosition();
    await click("确认恢复");
    await p.locator(".semi-toast-success").filter({hasText:"恢复成功"}).waitFor();
    await Promise.all([p.waitForEvent("load"), click("刷新后台")]);
    await p.getByText("一键恢复", { exact: true }).waitFor();
    await click("基本设置");
    await p.getByPlaceholder("站点名称").waitFor();
    await checkArea("站点描述", 5);
    await checkBorder(".settings .semi-input-textarea-wrapper");
    await checkInputs(".settings");
    await p.getByPlaceholder("站点名称").fill("测试站点");
    await p.getByLabel("站点域名").fill("https://example.org/path");
    await click("保存设置");
    await p.locator(".semi-toast-error").filter({hasText:"站点域名"}).waitFor();
    await p.getByLabel("站点域名").fill(" Blog.Example.com/ ");
    const homeSize = p.getByPlaceholder("1 至 100 篇，默认 12 篇");
    assert.equal(await homeSize.inputValue(), "12");
    await homeSize.fill("3");
    const archiveSize = p.getByPlaceholder("1 至 100 篇，默认 30 篇");
    assert.equal(await archiveSize.inputValue(), "30");
    await archiveSize.fill("2");
    await p.getByPlaceholder("ICP备案号").fill("  测试ICP备00000000号-1  ");
    await click("保存设置");
    const savedToast = p.locator(".semi-toast-success").filter({hasText:"已保存，刷新前台即可查看"});
    await savedToast.waitFor();
    await Promise.all([
      p.waitForResponse(r => r.url().endsWith("/api/admin/site") && r.request().method() === "PUT"),
      click("保存设置"),
    ]);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await savedToast.count(), 1);
    assert.equal(await p.getByLabel("站点域名").inputValue(), "https://blog.example.com");
    assert.equal((await (await p.request.get(url + "/api/site")).json()).domain, "https://blog.example.com");
    await click("个人资料");
    const aboutEditor = p.locator('.md-content[aria-label="关于我"]');
    await aboutEditor.waitFor();
    await checkFixedActions("GitHub 主页", 2);
    const initialAbout = await aboutEditor.innerText();
    await aboutEditor.fill("测试简介");
    await click("撤销更改");
    assert.equal(await aboutEditor.innerText(), initialAbout);
    await aboutEditor.fill("我的简介");
    await aboutEditor.press("Control+a");
    await p.getByRole("button", { name: "加粗", exact: true }).click();
    await p.getByPlaceholder("昵称").fill("星星");
    assert.equal(await p.locator(".settings input[type=file]").count(), 0);
    await click("选择图片");
    const chooser = p.waitForEvent("filechooser");
    await click("上传图片");
    await (await chooser).setFiles({
      name: "phone.png",
      mimeType: "image/png",
      buffer: await p.screenshot({ clip: { x: 0, y: 0, width: 390, height: 640 } }),
    });
    await p.locator('.semi-modal .picker button[aria-pressed="true"]').waitFor();
    assert.equal(await p.locator(".avatar").count(), 0);
    await click("确认选择");
    await p.locator(".avatar").waitFor();
    const src = await p.locator(".avatar").getAttribute("src");
    async function preview(label) {
      const count = p.context().pages().length;
      const pageURL = p.url();
      await tool(label);
      const photo = p.locator(".semi-image-preview img").first();
      await photo.waitFor();
      await checkOutsideClick(photo);
      assert.equal(await photo.getAttribute("src"), src);
      assert.equal(p.context().pages().length, count);
      assert.equal(p.url(), pageURL);
      await p.keyboard.press("Escape");
      await photo.waitFor({ state: "hidden" });
    }
    await preview("预览头像");
    await click("选择图片");
    await p.locator('.semi-modal .picker button[aria-pressed="true"]').waitFor();
    await click("取消");
    assert.equal(await p.locator(".avatar").getAttribute("src"), src);
    const saved = p.waitForResponse((r) => r.url().endsWith("admin/site"));
    await click("保存资料");
    assert.equal((await saved).status(), 200);
    await click("图片库");
    await p.locator(".data-table img").waitFor();
    await p.route("**/api/admin/posts", async route => {
      const response = await route.fetch();
      const posts = await response.json();
      Object.assign(posts[0], { Cover: "beacon", Published: false });
      Object.assign(posts[1], { Cover: "orbit", Published: true });
      posts.push({ ...posts[0], ID: 999999, Cover: "film" });
      await route.fulfill({ response, json: posts });
    }, { times: 1 });
    await p.reload();
    await preview("预览图片 1");
    await click("文章管理");
    await p.setViewportSize({ width: 390, height: 560 });
    await click("新建文章");
    const defaultCover = p.locator('[aria-label="预览封面"] img');
    const initialCover = await defaultCover.getAttribute("src");
    assert.match(initialCover, /\/(forms|metro|cafe|pond|balloon)-/);
    await click("Markdown 源码");
    await checkArea("正文支持 Markdown", 12);
    assert.equal(await defaultCover.getAttribute("src"), initialCover);
    await checkInputs(".article-form");
    await checkSelects(3);
    assert.equal(
      await p
        .locator(".article-form .semi-select")
        .first()
        .evaluate(
          (el) =>
            getComputedStyle(el).borderTopColor ===
            getComputedStyle(
              document.querySelector(".article-form .semi-input-wrapper"),
            ).borderTopColor,
        ),
      true,
    );
    assert.deepEqual(await p.locator(".semi-sidesheet-footer button").evaluateAll(
      buttons => buttons.map(b => b.offsetHeight),
    ), [32, 32, 32]);
    await p.locator(".semi-select-multiple").click();
    await click("测试标签");
    await click(extraTag);
    await p.locator(".article-form textarea").click();
    assert.ok(
      await p
        .locator(".semi-select-multiple")
        .evaluate((el) => el.offsetHeight > 40),
    );
    assert.ok(
      await p
        .locator(".article-form")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await p.locator(".article-form input").first().waitFor();
    const sheet = p.locator(".semi-sidesheet-body");
    const articleDrawer = p.locator(".semi-sidesheet-inner:has(.article-form)");
    assert.equal(await articleDrawer.evaluate(el => el.offsetWidth), 390);
    await sheet.evaluate((el) => (el.scrollTop = el.scrollHeight));
    assert.ok(await sheet.evaluate((el) => el.scrollTop > 0));
    await p.locator(".semi-sidesheet-footer").getByText("取消").click();
    await p.setViewportSize({ width: 1320, height: 900 });
    await click("新建文章");
    await p.locator(".article-form input").first().fill("验证文章");
    await p.locator(".article-form .semi-select").last().click();
    await click("太空猫");
    await p.locator(".semi-select-option").filter({ hasText: "太空猫" }).waitFor({ state: "hidden" });
    await p.locator('[aria-label="预览封面"] img[src*="orbit-"]').waitFor();
    await p.locator('[aria-label="预览封面"] img').evaluate(img => img.decode());
    const rich = p.locator(".md-editor [contenteditable=true]");
    await rich.waitFor();
    assert.equal(await articleDrawer.evaluate(el => el.offsetWidth), Math.round(p.viewportSize().width * 0.7));
    await p.screenshot({ path: "article-drawer.png" });
    await rich.fill("正文");
    await rich.press("End");
    await rich.press("Enter");
    await p.keyboard.insertText("第二段");
    await checkParagraphGap(".article-form .md-editor");
    await click("全屏编辑");
    assert.ok((await rich.boundingBox()).width > 1200);
    await checkParagraphGap(".md-expanded .md-editor");
    await click("退出全屏");
    await rich.press("Control+a");
    await p.keyboard.insertText("正文");
    await rich.press("Control+a");
    await tool("加粗");
    await rich.locator("strong").waitFor();
    await sheet.locator(".md-modes").getByText("Markdown 源码").click();
    assert.equal(await p.locator(".article-form textarea").inputValue(), "**正文**");
    await p.locator(".article-form textarea").fill("## 未保存标题\n\n**正文**");
    await click("全屏编辑");
    await p.locator(".md-live h2").getByText("未保存标题").waitFor();
    await p.locator(".md-live strong").getByText("正文").waitFor();
    const leftPane = await p.locator(".md-split textarea").boundingBox();
    const rightPane = await p.locator(".md-live").boundingBox();
    assert.ok(leftPane.x + leftPane.width <= rightPane.x && leftPane.height > 600);
    const markdown = p.locator(".md-split textarea");
    const originalMarkdown = await markdown.inputValue();
    const pickerButton = await p.locator('.md-modes [title="正文配图"]').boundingBox();
    const sourceButton = await p.locator(".md-modes").getByText("Markdown 源码").boundingBox();
    assert.ok(pickerButton.x > sourceButton.x && Math.abs(pickerButton.y + pickerButton.height / 2 - sourceButton.y - sourceButton.height / 2) < 2);
    await markdown.fill("## 章节\n\n这是一段长文。\n\n第二段。\n\n".repeat(60));
    async function checkParagraphGap(container = ".article-preview") {
      const gap = await p.locator(container + " .md-content > p + p").first().evaluate(el =>
        el.getBoundingClientRect().top - el.previousElementSibling.getBoundingClientRect().bottom);
      assert.ok(Math.abs(gap - 24) < 0.5, `${container} 段落间距为 ${gap}px`);
    }
    await checkParagraphGap(".md-expanded .md-live");
    async function checkSync(selector, progress) {
      await p.locator(selector).evaluate((el, ratio) => {
        el.scrollTop = (el.scrollHeight - el.clientHeight) * ratio;
      }, progress);
      await p.waitForFunction(ratio =>
        [".md-split textarea", ".md-live"].every(selector => {
          const el = document.querySelector(selector);
          return Math.abs(el.scrollTop / (el.scrollHeight - el.clientHeight) - ratio) < 0.002;
        }), progress);
    }
    await checkSync(".md-split textarea", 0.43);
    await checkSync(".md-live", 0.75);
    await p.keyboard.press("Escape");
    await p.locator(".md-expanded").waitFor({state:"detached"});
    await checkParagraphGap(".md-live");
    await checkSync(".md-live", 1);
    await checkSync(".md-split textarea", 0);
    const previewMarkdown = originalMarkdown + "\n\n第二段";
    await markdown.fill(previewMarkdown);
    await p.locator(".semi-sidesheet-footer").getByText("预览").click();
    await p.locator(".article-preview h2").getByText("未保存标题").waitFor();
    await p.locator(".article-preview-cover").evaluate(img => img.decode());
    await checkParagraphGap();
    assert.ok(await p.locator(".article-preview > h1").evaluate(el => {
      const style = getComputedStyle(el);
      return parseFloat(style.lineHeight) > parseFloat(style.fontSize);
    }));
    await click("返回编辑");
    assert.equal(await p.locator(".article-form textarea").inputValue(), previewMarkdown);
    await p.locator(".article-form textarea").fill("正文");
    await p.locator(".article-form .semi-select").first().click();
    await click("新分类");
    await p.locator(".article-form .semi-select").nth(1).click();
    await click("测试标签");
    await p.locator(".article-form textarea").first().click();
    await p.getByText("选择图片", { exact: true }).first().click();
    await p.locator(".picker img").first().click();
    await click("确认选择");
    const coverButton = await p.locator('[title="文章封面"]').boundingBox();
    const coverSelect = await p.locator(".article-form .semi-select").last().boundingBox();
    assert.ok(coverButton.x > coverSelect.x && coverButton.y === coverSelect.y && coverButton.height === coverSelect.height);
    await preview("预览封面");
    await sheet.waitFor();
    const bodyInput = p.getByPlaceholder("正文支持 Markdown");
    const originalBody = await bodyInput.inputValue();
    await p.getByText("选择图片", { exact: true }).last().click();
    await p.locator(".semi-modal .picker img").first().click();
    assert.equal(await bodyInput.inputValue(), originalBody);
    await click("插入图片（1）");
    assert.equal(await bodyInput.inputValue(), originalBody + "\n\n![配图](" + src + ")\n");
    await bodyInput.fill(originalBody);
    await p.locator(".semi-switch").click();
    await click("保存");
    await p.getByText("请选择 2～3 个与正文相关的不同标签", {exact:true}).waitFor();
    await p.locator(".semi-select-multiple").click();
    await click("摄影");
    await bodyInput.click();
    await click("保存");
    await p.getByText("验证文章", { exact: true }).waitFor();
    const edit = p
      .locator("tbody tr[data-row-key]")
      .filter({ hasText: "验证文章" })
      .getByText("编辑");
    const body = sheet.locator("textarea");
    await edit.click();
    await p.getByText("编辑文章", { exact: true }).waitFor();
    assert.equal(await articleDrawer.evaluate(el => el.offsetWidth), Math.round(p.viewportSize().width * 0.7));
    await click("Markdown 源码");
    assert.equal(await body.inputValue(), "正文");
    await body.fill("取消这次修改");
    await p.locator(".semi-sidesheet-footer").getByText("取消").click();
    await edit.click();
    await click("Markdown 源码");
    assert.equal(await body.inputValue(), "正文");
    const savedMarkdown = "已编辑的正文\n\n第二段";
    await body.fill(savedMarkdown);
    await p.locator(".semi-sidesheet-footer").getByText("保存").click();
    await sheet.waitFor({ state: "hidden" });
    await p.reload();
    await p.locator("tbody tr").filter({hasText:"验证文章"}).getByText("预览").click();
    await p.locator(".article-preview").getByText("已编辑的正文").waitFor();
    await checkParagraphGap();
    await checkOutsideClick(p.locator(".article-preview"));
    await click("关闭预览");
    await edit.click();
    await click("Markdown 源码");
    assert.equal(await body.inputValue(), savedMarkdown);
    await p.locator(".semi-sidesheet-footer").getByText("取消").click();
    const token = await p.evaluate(() => sessionStorage.jwt);
    const api = async (path, method = "GET", data, status = 200) => {
      const res = await p.request.fetch(url + "/api/admin/" + path, {
        method,
        data,
        headers: { Authorization: "Bearer " + token },
      });
      assert.equal(res.status(), status);
      return res.json();
    };
    const terms = await api("terms");
    for (const t of terms.filter((t) =>
      ["新分类", "测试标签"].includes(t.Name),
    )) {
      await api("terms/" + t.ID, "DELETE", undefined, 409);
      await api("terms/" + t.ID, "PUT", { Name: t.Name + "改" });
    }
    await api("media/" + src.split("/").pop(), "DELETE", undefined, 409);
    const fontPattern = "**/fredoka-latin-600-normal-*.woff2";
    const pendingFont = new Promise(resolve => {
      p.route(fontPattern, route => { resolve(route); }, { times: 1 });
    });
    const postsReady = p.waitForResponse("**/api/posts");
    await p.goto(url, { waitUntil: "domcontentloaded" });
    await postsReady;
    const fontRoute = await pendingFont;
    await p.locator(".page-loading").waitFor();
    assert.equal(await p.locator(".brand, .hero h1").count(), 0);
    await fontRoute.continue();
    await p.locator(".post-pages").waitFor();
    assert.ok(await p.evaluate(() => [...document.fonts].some(f => f.family === "Fredoka" && f.status === "loaded")));
    await p.evaluate(() => document.fonts.ready);
    const fontURLs = await p.evaluate(() => performance.getEntriesByType("resource")
      .map(entry => entry.name).filter(name => name.endsWith(".woff2")));
    assert.equal(fontURLs.length, 1);
    assert.ok(fontURLs[0].startsWith(new URL(url).origin + "/assets/fredoka-latin-600-normal-"));
    const fallback = await b.newPage({ viewport: { width: 390, height: 844 } });
    fallback.setDefaultTimeout(5000);
    // 字体回退用独立浏览器上下文，不计入下方的访问统计。
    await fallback.route("**/api/visit", route => route.fulfill({ json: {} }));
    await fallback.route(fontPattern, route => route.abort(), { times: 1 });
    await fallback.goto(url);
    await fallback.locator(".hero h1").waitFor();
    await checkSystemFont(fallback, ".hero h1");
    const lateFont = new Promise(resolve => {
      fallback.route(fontPattern, route => { resolve(route); }, { times: 1 });
    });
    await fallback.reload({ waitUntil: "domcontentloaded" });
    await fallback.locator(".hero h1").waitFor();
    const finished = fallback.waitForEvent("requestfinished", req => req.url().endsWith(".woff2"));
    await (await lateFont).continue();
    await finished;
    await checkSystemFont(fallback, ".hero h1");
    await fallback.close();
    assert.equal(await p.locator("header nav").evaluate(el => getComputedStyle(el).fontWeight), "600");
    for (const selector of [".brand", ".hero h1"]) {
      assert.ok(await p.locator(selector).evaluate(el => {
        const style = getComputedStyle(el);
        return style.fontFamily.startsWith("Fredoka") && style.fontWeight === "600" &&
          document.fonts.check("600 34px Fredoka");
      }));
    }
    assert.ok(await p.locator("header nav").evaluate(el => getComputedStyle(el).fontFamily.startsWith("system-ui")));
    assert.equal(await p.locator(".card").count(), 3);
    const edges = p.locator(".post-pages .page-edge");
    const brandMask = () => p.locator(".brand").evaluate(el => getComputedStyle(el).maskImage);
    assert.equal(await brandMask(), "none");
    assert.equal(await edges.first().isDisabled(), true);
    await edges.last().click();
    assert.equal(await edges.last().isDisabled(), true);
    await p.setViewportSize({width:390,height:844});
    await edges.first().waitFor({state:"detached"});
    assert.equal(await brandMask(), "none");
    await p.setViewportSize({width:1320,height:900});
    await edges.first().click();
    assert.equal(await edges.first().isDisabled(), true);
    await p.getByRole("button", {name:"下一页"}).click();
    assert.equal(await p.locator(".card").count(), 3);
    await p.locator(".tag-filters button").filter({ hasText: "测试标签改" }).click();
    assert.equal(await p.locator(".card").count(), 1);
    const filteredURL = p.url();
    await p.getByRole("button", {name:"全部标签"}).click();
    await p.locator(".card .taglist button").filter({ hasText: "测试标签改" }).click();
    assert.equal(p.url(), filteredURL);
    assert.equal(await p.locator(".card").count(), 1);
    assert.equal(await p.locator(".photo").getAttribute("src"), src);
    const categoryButton = p.locator(".cover button");
    assert.equal(await categoryButton.innerText(), "新分类改");
    await categoryButton.click();
    const categoryURL = new URL(p.url());
    assert.equal(categoryURL.pathname, "/");
    assert.match(categoryURL.searchParams.get("category"), /^\d+$/);
    assert.equal(categoryURL.searchParams.get("tag"), new URL(filteredURL).searchParams.get("tag"));
    await p.goBack();
    await p.waitForURL(filteredURL);
    assert.equal(await p.locator(".brand").innerText(), "测试站点");
    assert.equal(await p.locator('.footer-info a[href="https://beian.miit.gov.cn/"]').innerText(), "测试ICP备00000000号-1");
    await p.locator(".card").click();
    await p.locator("article .photo").waitFor();
    await p.locator(".love").click();
    await p.locator(".love[aria-pressed=true]").waitFor();
    await p.reload();
    await p.locator(".love[aria-pressed=true]").waitFor();
    await p.locator(".love").click();
    await p.locator(".love[aria-pressed=false]").waitFor();
    await p.locator(".love").click();
    await p.locator(".love[aria-pressed=true]").waitFor();
    await p.getByPlaceholder("你的昵称").fill("小星");
    await p.locator("textarea").fill("这篇文章很有意思！");
    await click("提交评论");
    await p.getByText(/评论已提交/).waitFor();
    const postURL = p.url();
    async function checkArticleText(tab, size) {
      await tab.locator(".story .body > p").first().waitFor();
      await tab.evaluate(() => document.fonts.ready);
      const font = await tab.evaluate(() => {
        const title = getComputedStyle(document.querySelector(".story-lead h1"));
        const body = getComputedStyle(document.querySelector(".story .body > p"));
        return [title.fontWeight, body.fontWeight, title.fontFamily, body.fontFamily];
      });
      assert.deepEqual(font.slice(0, 2), ["700", "400"]);
      assert.ok(font.slice(2).every(name => name.startsWith("system-ui")));
      await checkSystemFont(tab, ".story .body > p");
      const text = await tab.locator(".story .body > p").first().evaluate(el => {
        const css = getComputedStyle(el);
        return [css.fontSize, parseFloat(css.lineHeight), css.marginBottom,
          getComputedStyle(el.closest(".inner")).maxWidth];
      });
      assert.deepEqual(text, [size + "px", size * 1.8, "16px", "760px"]);
      const gap = await tab.locator(".story .body > p").first().evaluate(el => {
        const next = el.cloneNode(false);
        next.textContent = "第二段";
        el.after(next);
        const distance = next.getBoundingClientRect().top - el.getBoundingClientRect().bottom;
        next.remove();
        return distance;
      });
      assert.ok(Math.abs(gap - 24) < 0.5, `段落间距为 ${gap}px`);
    }
    await checkArticleText(p, 17);
    async function checkTitleWidth(tab, title) {
      const widths = await tab.locator(".story-lead h1").evaluate((el, text) => {
        const probe = el.cloneNode(false);
        probe.textContent = text;
        el.after(probe);
        const range = document.createRange();
        range.selectNodeContents(probe);
        const lines = Array.from(range.getClientRects(), rect => rect.width / probe.clientWidth);
        probe.remove();
        return lines;
      }, title);
      assert.equal(widths.length, 2);
      assert.ok(widths[0] > 0.8 && widths.every(width => width <= 1));
    }
    await checkTitleWidth(p, "给一百张小画办一场桌面展览，怎样安排观展路线？");
    await p.reload();
    await p.locator(".love").waitFor();
    assert.equal(await p.locator(".reply").count(), 0);
    const stats = await api("stats?days=7");
    assert.equal(stats.Trend.length, 7);
    assert.deepEqual((await api("stats")).Trend, stats.Trend.slice(-1));
    assert.equal(stats.UV, 1);
    assert.equal(stats.PV, 4);
    assert.equal(stats.Reads, 3);
    assert.equal(stats.Pending, 1);
    assert.equal(stats.Likes, 1);
    await p.goto(url + "/archive");
    await p.locator(".post-pages").waitFor();
    assert.equal(await p.locator(".archive .item").count(), 2);
    const archiveCategories = p.locator(".archive-category");
    const categoryName = await archiveCategories.first().innerText();
    await archiveCategories.first().click();
    assert.match(p.url(), /\/archive\?category=\d+$/);
    await p.reload();
    assert.equal(await p.locator(".archive .filters .selected").innerText(), categoryName);
    assert.ok((await archiveCategories.allInnerTexts()).every(name => name === categoryName));
    await p.locator(".archive .filters button").first().click();
    assert.equal(p.url(), url + "/archive");
    const archiveTag = p.locator(".archive .tag-filters button").filter({ hasText: "测试标签改" });
    await archiveTag.click();
    assert.match(p.url(), /\/archive\?tag=\d+$/);
    assert.equal(await archiveCategories.count(), 1);
    await archiveCategories.first().click();
    await p.reload();
    assert.equal(await archiveTag.getAttribute("aria-pressed"), "true");
    assert.equal(await p.locator(".archive .filters .selected").innerText(), "新分类改");
    await archiveTag.click();
    assert.match(p.url(), /\/archive\?category=\d+$/);
    const roundTrip = async (tab, selector, back) => {
      const header = await tab.locator("header").elementHandle();
      const link = tab.locator(selector).first();
      await link.scrollIntoViewIfNeeded();
      const start = tab.url();
      const top = await tab.evaluate(() => scrollY);
      await link.click();
      await tab.locator(".story h1").waitFor();
      assert.ok(await header.evaluate(el => el.isConnected));
      assert.equal(await tab.evaluate(() => scrollY), 0);
      if (back) await tab.getByText(back, {exact:true}).click();
      else await tab.goBack();
      await tab.waitForURL(start);
      await link.waitFor();
      await tab.waitForFunction(y => Math.abs(scrollY - y) <= 1, top);
      assert.ok(await header.evaluate(el => el.isConnected));
    };
    await roundTrip(p, ".archive-title a", "返回全部文章");
    await p.setViewportSize({ width: 360, height: 640 });
    await p.goto(url + "/archive");
    const toggle = p.locator(".tag-toggle");
    await toggle.click();
    await p.locator(".tag-filters button").nth(1).click();
    await toggle.click();
    await p.goBack();
    await p.locator('.tag-toggle[aria-expanded="true"]').waitFor();
    const checkReload = async (tab, offset = 470) => {
      const top = await tab.evaluate(y => {
        window.scrollTo({ top: y, behavior: "instant" });
        return scrollY;
      }, offset);
      assert.ok(top > 0);
      await tab.reload();
      await tab.locator("main").waitFor();
      await tab.waitForLoadState("networkidle");
      assert.ok(Math.abs(await tab.evaluate(() => scrollY) - top) <= 1);
    };
    await checkReload(p);
    await roundTrip(p, ".archive-title a", null);
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    await p.setViewportSize({ width: 1320, height: 900 });
    await p.goto(url + "/?page=2");
    await p.locator(".card-link").first().waitFor();
    await checkReload(p);
    await roundTrip(p, ".card-link", null);
    const pageTwo = p.url();
    const firstCard = p.locator(".card-link").first();
    await firstCard.scrollIntoViewIfNeeded();
    const listTop = await p.evaluate(() => scrollY);
    await firstCard.click();
    const neighbors = p.locator(".story-neighbors");
    await neighbors.waitFor();
    const nextStory = neighbors.locator('[rel="next"]');
    const nextURL = await nextStory.getAttribute("href");
    const firstURL = p.url();
    await checkReload(p);
    const chronological = (await (await p.request.get(url + "/api/posts")).json())
      .sort((a, b) => a.Date.localeCompare(b.Date) || a.ID - b.ID);
    const position = chronological.findIndex(item => "/post/" + item.ID === new URL(firstURL).pathname);
    assert.ok(position > 0 && position < chronological.length - 1);
    assert.equal(await neighbors.locator('[rel="prev"]').getAttribute("href"), "/post/" + chronological[position - 1].ID);
    assert.equal(nextURL, "/post/" + chronological[position + 1].ID);
    const neighborTitles = neighbors.locator("b");
    assert.deepEqual(await neighborTitles.evaluateAll(nodes => nodes.map(node => node.title)),
      [chronological[position - 1].Title, chronological[position + 1].Title]);
    assert.ok(await neighborTitles.evaluateAll(nodes => nodes.every(node => {
      const probe = node.cloneNode(false);
      probe.textContent = "超长文章标题".repeat(20);
      node.after(probe);
      const css = getComputedStyle(probe);
      const valid = probe.scrollWidth > probe.clientWidth && css.textOverflow === "ellipsis" &&
        css.overflowX === "hidden" && Math.abs(probe.clientHeight - parseFloat(css.lineHeight)) < 1;
      probe.remove();
      return valid;
    })));
    await nextStory.click();
    await p.waitForURL(url + nextURL);
    assert.equal(await p.evaluate(() => scrollY), 0);
    assert.equal(await neighbors.locator('[rel="prev"]').getAttribute("href"), new URL(firstURL).pathname);
    await p.locator(".story .back").click();
    await p.waitForURL(pageTwo);
    await p.waitForFunction(y => Math.abs(scrollY - y) <= 1, listTop);
    await p.goto(url + "/search?q=验证文章");
    await p.locator(".hits a").first().waitFor();
    let resume;
    const blocked = new Promise(resolve => { resume = resolve; });
    const pendingPosts = p.waitForRequest("**/api/posts");
    await p.route("**/api/posts", async route => {
      await blocked;
      await route.continue();
    }, { times: 1 });
    const trip = roundTrip(p, ".hits a", "返回搜索结果");
    await pendingPosts;
    assert.ok(await p.locator(".hits").isVisible());
    resume();
    await trip;
    await p.goto(url + "/admin");
    await click("访问统计");
    const todayChart = p.locator('.traffic-chart[aria-label="浏览量 · 今日"] canvas');
    await todayChart.waitFor();
    await checkCardPadding();
    await p.getByRole("button", { name: "今日", exact: true, pressed: true }).waitFor();
    const popular = p.locator(".semi-card").filter({ hasText: "热门文章" });
    const titleBox = await popular.locator(".semi-card-header").boundingBox();
    const tableBox = await popular.locator("thead").boundingBox();
    assert.equal(Math.round(tableBox.y - titleBox.y - titleBox.height), 12, "热门文章标题与表头间距应为 12px");
    for (const selector of [".workspace > .stack", ".workspace .totals"]) {
      assert.equal(await p.locator(selector).evaluate(el => getComputedStyle(el).gap), "10px");
    }
    await popular.screenshot({ path: "popular-articles.png" });
    await p.screenshot({ path: "dashboard.png", fullPage: true });
    await click("近 7 天");
    await p.locator('.traffic-chart[aria-label="浏览量 · 近 7 天"] canvas').waitFor();
    for (const [label, offset] of [["今日", 0], ["昨日", 1]]) {
      const result = p.waitForResponse(r => r.url().endsWith("admin/stats?days=1&offset=" + offset));
      await click(label);
      const day = await (await result).json();
      assert.equal(day.Trend.length, 1);
      assert.equal(day.Trend[0].Day, stats.Trend.at(-1 - offset).Day);
      await p.locator(`.traffic-chart[aria-label="浏览量 · ${label}"] canvas`).waitFor();
      await p.getByText(day.Trend[0].Day + " · 北京时间", { exact: true }).waitFor();
    }
    for (const [label, days, offset, metric] of [
      ["昨日", 1, 1, "独立访客"],
      ["近 7 天", 7, 0, "文章阅读"],
      ["近 30 天", 30, 0, "独立访客"],
      ["今日", 1, 0, "浏览量"],
    ]) {
      await p.getByRole("button", { name: metric, exact: true }).click();
      const chart = p.locator(`.traffic-chart[aria-label="${metric} · ${label}"] canvas`);
      if (label !== "昨日") await click(label);
      await chart.waitFor();
      for (const reload of [() => click("刷新"), () => p.reload()]) {
        const [response] = await Promise.all([
          p.waitForResponse(r => r.url().includes("/api/admin/stats?")),
          reload(),
        ]);
        assert.ok(response.url().endsWith(`stats?days=${days}&offset=${offset}`));
        await p.getByRole("button", { name: label, exact: true, pressed: true }).waitFor();
        await p.getByRole("button", { name: metric, exact: true, pressed: true }).waitFor();
        await chart.waitFor();
      }
    }
    await click("近 30 天");
    await p.locator('.traffic-chart[aria-label="浏览量 · 近 30 天"] canvas').waitFor();
    await p.getByRole("button", {name:"独立访客",exact:true}).click();
    await p.locator('.traffic-chart[aria-label="独立访客 · 近 30 天"] canvas').waitFor();
    await tool("切换深色模式");
    await p.getByRole("button", {name:"文章阅读",exact:true}).click();
    await p.locator('.traffic-chart[aria-label="文章阅读 · 近 30 天"] canvas').waitFor();
    await p.screenshot({path:"dashboard-dark.png"});
    await tool("切换浅色模式");
    await click("去审核 →");
    await p.locator("tbody tr[data-row-key]").filter({ hasText: "这篇文章很有意思！" }).waitFor();
    await checkSelects(2, [32, "14px"]);
    await checkButton("刷新");
    const refresh = p.getByRole("button", { name: "刷新", exact: true });
    for (const theme of ["切换深色模式", "切换浅色模式"]) {
      await p.mouse.move(0, 0);
      const border = await p
        .locator(".workspace .semi-input-wrapper")
        .first()
        .evaluate((el) => getComputedStyle(el).borderTop);
      assert.equal(
        await refresh.evaluate((el) => getComputedStyle(el).borderTop),
        border,
      );
      await refresh.hover();
      assert.equal(
        await refresh.evaluate((el) => getComputedStyle(el).borderTopWidth),
        "1px",
      );
      await tool(theme);
    }
    async function checkRowActions(route) {
      for (const width of [390, 1320]) {
        await p.setViewportSize({ width, height: 900 });
        const cells = p.locator(".data-table tbody tr[data-row-key] td:last-child");
        await cells.first().waitFor();
          await cells.first().evaluate((cell, narrow) => {
            const scroller = cell.closest(".table-scroll");
            const header = scroller.querySelector("thead th:last-child");
            if (cell.closest(".semi-table-bordered") ||
                getComputedStyle(cell).borderRightWidth !== "0px" ||
                getComputedStyle(scroller.querySelector(".semi-table-container")).borderLeftWidth !== "0px") {
              throw Error("表格不应显示外边框与列边框");
            }
            if (getComputedStyle(header.previousElementSibling).borderRightWidth !== "0px" ||
                getComputedStyle(header).boxShadow !== "none" ||
                getComputedStyle(cell).boxShadow === "none") {
              throw Error("操作列竖线应仅显示在数据行");
            }
            const button = cell.querySelector("button");
            const max = scroller.scrollWidth - scroller.clientWidth;
            if (narrow && !max) throw Error("窄屏表格未产生横向滚动");
            const edge = scroller.getBoundingClientRect().left + scroller.clientWidth;
            scroller.scrollLeft = 0;
            const start = button.getBoundingClientRect().left;
            const first = cell.parentElement.firstElementChild;
            const left = first.getBoundingClientRect().left;
            for (const x of [max / 2, max, 0]) {
              scroller.scrollLeft = x;
              if (Math.abs(first.getBoundingClientRect().left - left + x) > 1 ||
                  Math.abs(header.getBoundingClientRect().right - edge) > 1 ||
                  Math.abs(cell.getBoundingClientRect().right - edge) > 1 ||
                  Math.abs(button.getBoundingClientRect().left - start) > 1) {
                throw Error("横向滚动时操作列未固定在右侧");
              }
            }
          }, width === 390);
        assert.ok(await cells.evaluateAll(items => items.every(cell => {
          const buttons = [...cell.querySelectorAll("button")];
          return buttons.length && buttons.every(button => {
            const rect = button.getBoundingClientRect();
            return /^\p{Script=Han}{2}$/u.test(button.innerText.trim()) &&
              rect.top === buttons[0].getBoundingClientRect().top &&
              rect.right <= cell.getBoundingClientRect().right + 1 &&
              getComputedStyle(button).whiteSpace === "nowrap";
          });
        })), route + " " + width);
      }
    }
    const commentStatus = p.locator(".semi-select:not(.table-pages *)").last();
    await commentStatus.getByText("全部 · 1", { exact: true }).waitFor();
    const moderationActions = p.locator("tbody tr[data-row-key] td:last-child button");
    assert.deepEqual(await moderationActions.allTextContents(), ["通过", "拒绝"]);
    await checkRowActions("comments");
    await click("拒绝");
    await p.locator("tbody").getByText("已拒绝", { exact: true }).waitFor();
    assert.deepEqual(await moderationActions.allTextContents(), ["通过", "撤回"]);
    await checkRowActions("comments");
    await click("通过");
    await p.locator("tbody").getByText("已通过", { exact: true }).waitFor();
    assert.deepEqual(await moderationActions.allTextContents(), ["回复", "拒绝", "撤回"]);
    await checkRowActions("comments");
    assert.equal(await moderationActions.evaluateAll(buttons =>
      new Set(buttons.map(button => button.getBoundingClientRect().top)).size
    ), 1);
    await commentStatus.click();
    await p.getByText("待审核 · 0", { exact: true }).click();
    await p.locator("tbody tr[data-row-key]").waitFor({ state: "hidden" });
    await p.goto(postURL);
    await p.locator(".reply").waitFor();
    const [comment] = await api("comments");
    const reader = await b.newPage({ viewport: { width: 390, height: 844 } });
    reader.setDefaultTimeout(4000);
    await reader.goto(postURL);
    await checkArticleText(reader, 16);
    await checkTitleWidth(reader, "给一百张小画办一场桌面展览");
    await reader.locator(".respond").click();
    await reader.getByPlaceholder("你的昵称").fill("另一位访客");
    await reader.locator("textarea").fill("这是一条回复");
    await reader.getByText("提交回复", { exact: true }).click();
    await reader.getByText(/评论已提交/).waitFor();
    const [child] = await api("comments");
    assert.equal(child.Parent, comment.ID);
    await api("comments/" + child.ID, "PUT", { Status: "approved" });
    await reader.reload();
    await reader.locator(".nested").waitFor();
    await reader.goto(url + "/post/" + child.Post + "#comment-" + child.ID);
    await reader.reload();
    await reader.locator(".nested.highlighted").waitFor();
    await api("comments/" + comment.ID, "PUT", { Status: "rejected" });
    await p.reload();
    await p.locator(".love").waitFor();
    assert.equal(await p.locator(".reply").count(), 0);
    await api("comments/" + comment.ID, "DELETE");
    assert.equal((await api("comments")).length, 0);
    await p.goto(url + "/admin");
    await click("友情链接");
    async function checkModalPosition() {
      const modal = p.locator(".semi-modal:visible").last();
      await modal.waitFor();
      await modal.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
      const box = await modal.boundingBox();
      const height = p.viewportSize().height;
      assert.ok(Math.abs(box.y - (12 + (height - 24 - box.height) / 3)) <= 1);
      assert.ok(box.y >= 11 && box.y + box.height <= height - 11);
      await checkOutsideClick(modal);
    }
    async function checkOutsideClick(content, x = 4) {
      await content.waitFor();
      await p.mouse.click(x, 4);
      // 等待关闭动画结束，避免误把正在消失的弹窗判为可见。
      await p.waitForTimeout(350);
      assert.ok(await content.isVisible());
    }
    async function checkModalButtons() {
      await checkModalPosition();
      const buttons = p.locator(".semi-modal-footer button");
      await buttons.first().waitFor();
      assert.deepEqual(await buttons.evaluateAll(items => items.map(b => b.offsetHeight)), [32, 32]);
    }
    await click("新增友链");
    await checkInputs(".semi-modal");
    await checkModalButtons();
    const linkViewport = p.viewportSize();
    await p.setViewportSize({width:393, height:852});
    await checkSystemFont(p, ".semi-modal-title");
    assert.ok(await p.locator(".semi-modal input").first().evaluate(el =>
      getComputedStyle(el).fontFamily.startsWith("system-ui")));
    let linkRequests = 0;
    const countLink = req => {
      if (req.method() === "POST" && req.url().endsWith("/api/admin/links")) linkRequests++;
    };
    p.on("request", countLink);
    const linkErrors = p.locator(".semi-toast-error .semi-toast-content-text");
    for (let i = 0; i < 4; i++) await submitModal("保存友链");
    assert.deepEqual(await linkErrors.allTextContents(), ["请填写站点名称"]);
    await p.getByPlaceholder("站点名称").fill("测试朋友");
    const linkIntro = "分享摄影、阅读和日常生活的个人博客。".repeat(6);
    await p.getByPlaceholder("一句话介绍").fill(linkIntro);
    await p.getByPlaceholder("网站地址").fill("example.org");
    const logoInput = p.getByPlaceholder("图标地址（可选 HTTPS）");
    await logoInput.fill("http://example.org/logo.png");
    await submitModal("保存友链");
    await linkErrors.filter({hasText:"请填写以 http:// 或 https:// 开头的完整网址"}).waitFor();
    await p.getByPlaceholder("网站地址").fill("https://example.org/");
    await submitModal("保存友链");
    await linkErrors.filter({hasText:"图标地址须使用完整的 HTTPS 链接"}).waitFor();
    assert.equal(await linkErrors.count(), 1);
    assert.equal(linkRequests, 0);
    await logoInput.fill("");
    await p.setViewportSize(linkViewport);
    await submitModal("保存友链");
    await p.getByText("测试朋友 ↗").waitFor();
    const linkColumnWidth = async name => (await p.locator("th").filter({hasText:name}).boundingBox()).width;
    assert.ok(Math.abs(await linkColumnWidth("网站地址") - 240) < 1);
    assert.ok(await linkColumnWidth("简介") >= 359);
    for (const width of [1220, 390]) {
      await p.setViewportSize({width, height: linkViewport.height});
      assert.ok(Math.abs(await linkColumnWidth("简介") - 360) < 1);
      assert.ok(await p.locator(".table-scroll").evaluate(el => el.scrollWidth > el.clientWidth));
    }
    await p.setViewportSize(linkViewport);
    const introCell = p.locator(".table-text").filter({hasText:linkIntro});
    assert.equal(await introCell.getAttribute("title"), null);
    await introCell.hover();
    const fullIntro = p.locator(".table-text-full");
    await fullIntro.waitFor();
    assert.equal(await fullIntro.textContent(), linkIntro);
    for (const [width, lines] of [[2000, 2], [2800, 1]]) {
      await p.setViewportSize({width, height: linkViewport.height});
      await fullIntro.waitFor({state:"hidden"});
      await p.mouse.move(0, 0);
      await introCell.hover();
      assert.ok(await introCell.evaluate((el, count) =>
        el.scrollHeight === el.clientHeight &&
        Math.abs(el.clientHeight - count * parseFloat(getComputedStyle(el).lineHeight)) < 1, lines));
      await p.waitForTimeout(250);
      assert.equal(await fullIntro.isVisible(), false);
    }
    await p.mouse.move(0, 0);
    await p.setViewportSize(linkViewport);
    await introCell.hover();
    await fullIntro.waitFor();
    await p.mouse.move(0, 0);
    await fullIntro.waitFor({state:"hidden"});
    assert.ok(await introCell.evaluate(el => {
      const line = parseFloat(getComputedStyle(el).lineHeight);
      return Math.abs(el.clientHeight - 2 * line) < 1 && el.scrollHeight > el.clientHeight;
    }));
    await linkErrors.waitFor({state:"hidden"});
    assert.equal(linkRequests, 1);
    p.off("request", countLink);
    await reader.goto(url + "/links");
    await reader.locator(".friends a").waitFor();
    const checkBodySize = async (tab, selector) => {
      assert.equal(await tab.locator(selector).first().evaluate(el => getComputedStyle(el).fontSize), "17px");
    };
    await checkBodySize(reader, ".social-page > p");
    await checkBodySize(reader, ".friends small");
    assert.equal(
      await reader.locator(".friends a").getAttribute("href"),
      "https://example.org/",
    );
    const visitor = await b.newPage();
    visitor.setDefaultTimeout(4000);
    await visitor.goto(url + "/");
    const nav = visitor.locator("header nav");
    await visitor.locator(".hero").waitFor();
    const header = await visitor.locator("header").elementHandle();
    const labels = await nav.locator("a").allTextContents();
    assert.deepEqual(labels, ["首页", "全部文章", "友链", "留言板", "关于我"]);
    const checkHeader = async () => {
      assert.ok(await header.evaluate(el => el === document.querySelector("header")));
      assert.deepEqual(await nav.locator("a").allTextContents(), labels);
      assert.ok(await visitor.locator(".brand").innerText());
    };
    await visitor.getByRole("button", { name: "搜索", exact: true }).click();
    await visitor.route("**/api/search?*quick=1", route => route.fulfill({ json: {
      Total: 36, Items: Array.from({ length: 8 }, (_, i) => ({ ID: i + 1, Title: "Go 示例 " + i })),
    } }), { times: 1 });
    await visitor.locator("dialog input").fill("Go");
    const quickHits = visitor.locator("dialog .hits");
    await quickHits.locator("a").nth(7).waitFor();
    assert.ok(await quickHits.evaluate(el => el.scrollHeight === el.clientHeight));
    const desktopSize = visitor.viewportSize();
    const quickDialog = visitor.getByRole("dialog", { name: "快捷搜索" });
    assert.equal((await quickDialog.boundingBox()).width, 680);
    await visitor.setViewportSize({ width: 919, height: 720 });
    assert.equal((await quickDialog.boundingBox()).width, 600);
    await visitor.setViewportSize({ width: 390, height: 560 });
    const mobileWidth = await quickDialog.evaluate(el => {
      const width = el.offsetWidth;
      el.classList.remove("quick-search");
      const original = el.offsetWidth;
      el.classList.add("quick-search");
      return { width, original };
    });
    assert.equal(mobileWidth.width, mobileWidth.original);
    assert.ok(await quickHits.evaluate(el => el.scrollHeight > el.clientHeight));
    await quickHits.locator("a").last().scrollIntoViewIfNeeded();
    assert.ok(await quickHits.evaluate(el => el.scrollTop > 0 && el.closest("dialog").scrollTop === 0));
    await visitor.setViewportSize(desktopSize);
    await visitor.locator("dialog input").fill("验证文章");
    await quickHits.getByText("验证文章", { exact: true }).first().click();
    await visitor.locator(".story h1").waitFor();
    await visitor.locator("dialog").waitFor({ state: "hidden" });
    await visitor.evaluate(() => location.hash = "section-1");
    await visitor.locator(".back").click();
    await visitor.locator(".hero").waitFor();
    await checkHeader();
    await nav.getByText("全部文章").click();
    await visitor.locator(".archive .item").first().waitFor();
    await checkHeader();
    const pending = new Promise(resolve =>
      visitor.route("**/api/links", route => { resolve(route); }, { times: 1 }));
    await nav.getByText("友链").click();
    const request = await pending;
    await checkHeader();
    assert.ok(await visitor.locator(".archive").isVisible());
    await request.continue();
    await visitor.locator(".friends a").waitFor();
    await visitor.goBack();
    await visitor.locator(".archive").waitFor();
    await visitor.goForward();
    await visitor.locator(".friends a").waitFor();
    await checkHeader();
    await visitor.setViewportSize({width:390,height:844});
    await visitor.getByRole("button", {name:"菜单"}).click();
    await nav.getByText("关于我").click();
    await visitor.locator(".profile").waitFor();
    await checkHeader();
    assert.ok(await nav.isHidden());
    await visitor.setViewportSize({width:1280,height:720});
    let resumePosts;
    const postsPaused = new Promise(resolve => { resumePosts = resolve; });
    await visitor.route("**/api/posts", async route => {
      await postsPaused;
      const posts = await (await route.fetch()).json();
      const extra = Array.from({ length: 40 }, (_, i) => ({
        ...posts[0], ID: 10000 + i, Title: "滚动测试 " + i,
      }));
      await route.fulfill({ json: posts.concat(extra) });
    }, { times: 1 });
    await visitor.goto(url + "/guestbook");
    const loading = visitor.getByRole("status", { name: "正在加载" });
    const flower = await loading.locator('use[href="#logo"]').boundingBox();
    assert.ok(Math.abs(flower.x + flower.width / 2 - 640) < 15);
    assert.ok(Math.abs(flower.y + flower.height / 2 - 360) < 15);
    assert.equal(await loading.innerText(), "");
    const spinner = loading.locator("svg");
    const quarterTurn = await spinner.evaluate(svg => {
      const [spin] = svg.getAnimations();
      spin.pause();
      spin.currentTime = spin.effect.getTiming().duration / 4;
      return new DOMMatrix(getComputedStyle(svg).transform).b;
    });
    assert.ok(Math.abs(quarterTurn - 1) < 0.001);
    await visitor.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await spinner.evaluate(svg => getComputedStyle(svg).animationName), "none");
    await visitor.emulateMedia({ reducedMotion: "no-preference" });
    resumePosts();
    await visitor.getByPlaceholder("你的昵称").fill("新朋友");
    await checkBodySize(visitor, ".social-page > p");
    assert.equal(await loading.count(), 0);
    const guestDraft = visitor.locator("textarea");
    await guestDraft.fill("欢迎常来！");
    await guestDraft.press("ArrowLeft");
    await visitor.getByRole("button", { name: "选择文章" }).click();
    const titleSearch = visitor.getByPlaceholder("搜索文章标题");
    const options = visitor.locator(".post-options");
    const searchTop = (await titleSearch.boundingBox()).y;
    await options.hover();
    await visitor.mouse.wheel(0, 500);
    await visitor.waitForFunction(() => document.querySelector(".post-options").scrollTop > 0);
    assert.equal((await titleSearch.boundingBox()).y, searchTop);
    await titleSearch.fill("滚动测试");
    await visitor.waitForFunction(() => document.querySelector(".post-options").scrollTop === 0);
    await titleSearch.fill("不存在的标题");
    await visitor.getByText("没有找到匹配的文章").waitFor();
    await titleSearch.fill("验证文");
    await visitor.locator(".post-options button").click();
    assert.equal(await guestDraft.inputValue(), "欢迎常来[《验证文章》](/post/" + comment.Post + ")！");
    await guestDraft.press("Delete");
    await visitor.getByText("提交留言").click();
    await visitor.getByText(/留言已提交/).waitFor();
    await click("留言管理");
    const boardStatus = p.locator(".semi-select:not(.table-pages *)");
    await boardStatus.getByText("全部 · 1", { exact: true }).waitFor();
    await boardStatus.click();
    await p.getByText(/待审核 · 1/).click();
    await click("通过");
    await p.locator("tbody tr[data-row-key]").waitFor({ state: "hidden" });
    await p.locator(".semi-select:not(.table-pages *)").click();
    await p.getByText(/已通过 · 1/).click();
    const opened = p.waitForEvent("popup");
    await p.locator("a.discussion-link", {hasText:"欢迎常来"}).click();
    const located = await opened;
    await located.locator(".reply.highlighted").waitFor({timeout:4000});
    assert.match(located.url(), /guestbook#comment-[0-9]+$/);
    assert.equal(await located.locator(".reply.highlighted p").innerText(), "欢迎常来《验证文章》");
    const articleHref = await located.locator(".reply.highlighted p a").getAttribute("href");
    assert.equal(articleHref, "/post/" + comment.Post);
    await roundTrip(located, ".reply.highlighted p a", "返回留言板");
    await located.route("**/api/visit", async route => {
      const response = await route.fetch();
      const data = await response.json();
      if (route.request().postDataJSON().path === "/guestbook") {
        data.Comments = Array.from({ length: 20 }, (_, i) => ({
          ...data.Comments[0], ID: 10000 + i,
        }));
      }
      await route.fulfill({ response, json: data });
    });
    await located.setViewportSize({ width: 390, height: 500 });
    await located.goto(url + "/guestbook?page=2");
    const lastReply = "#comment-10019 p a";
    await located.locator(lastReply).scrollIntoViewIfNeeded();
    const boardTop = await located.evaluate(() => scrollY);
    await checkReload(located, boardTop);
    await roundTrip(located, lastReply, "返回留言板");
    await located.waitForLoadState("networkidle");
    assert.ok(Math.abs(await located.evaluate(() => scrollY) - boardTop) <= 1);
    assert.equal(await p.locator(".message a", {hasText:"《验证文章》"}).getAttribute("href"), articleHref);
    await located.close();
    await click("回复");
    await checkArea("以博主身份回复", 5);
    await checkModalButtons();
    await p.getByPlaceholder("以博主身份回复").fill("谢谢来访！");
    await click("发布回复");
    await p.locator("tbody tr[data-row-key]").nth(1).waitFor();
    await checkRowActions("guestbook");
    await visitor.reload();
    await visitor.locator(".nested em").waitFor();
    await visitor.screenshot({ path: "guestbook.png", fullPage: true });
    await click("互动设置");
    await checkArea("留言板介绍", 3);
    await checkArea("友链页介绍", 3);
    await checkFixedActions("友链页介绍", 2);
    await p.setViewportSize({ width: 390, height: 560 });
    await checkAdminScroll(p, ".settings-scroll");
    await p.setViewportSize({ width: 1320, height: 900 });
    const boardIntro = p.getByPlaceholder("留言板介绍");
    const linksIntro = p.getByPlaceholder("友链页介绍");
    const boardSwitch = p.locator(".settings .semi-switch").nth(2);
    const initialBoard = await boardIntro.inputValue();
    const initialLinks = await linksIntro.inputValue();
    await boardIntro.fill("临时留言板介绍");
    await linksIntro.fill("临时友链介绍");
    await boardSwitch.click();
    await click("撤销更改");
    assert.equal(await boardIntro.inputValue(), initialBoard);
    assert.equal(await linksIntro.inputValue(), initialLinks);
    assert.equal(await boardSwitch.locator("input").isChecked(), true);
    await boardIntro.fill("新的介绍");
    await boardSwitch.click();
    const changed = p.waitForResponse((r) => r.url().endsWith("admin/social"));
    await click("保存互动设置");
    assert.equal((await changed).status(), 200);
    await p.getByText("互动设置已保存", { exact: true }).waitFor();
    await boardIntro.fill("未保存的修改");
    await boardSwitch.click();
    await click("撤销更改");
    assert.equal(await boardIntro.inputValue(), "新的介绍");
    assert.equal(await boardSwitch.locator("input").isChecked(), false);
    await visitor.reload();
    await visitor.getByText("此页面暂未开放。").waitFor();
    assert.equal(
      (
        await p.request.post(url + "/api/guestbook", {
          data: { Name: "x", Body: "x" },
        })
      ).status(),
      403,
    );
    const [link] = await api("links");
    await api("links/" + link.ID, "PUT", { ...link, Enabled: false });
    assert.deepEqual(
      await (await p.request.get(url + "/api/links")).json(),
      [],
    );
    await p.goto(url + "/about");
    await p.locator(".profile img").waitFor();
    assert.equal(await p.locator(".about-content strong").innerText(), "我的简介");
    await checkBodySize(p, ".about-content strong");
    assert.equal(await p.locator(".profile").innerText(), "星星");
    const [post] = (await api("posts")).filter((p) => p.Title === "验证文章");
    await api("posts/" + post.ID, "DELETE");
    for (const t of terms.filter((t) =>
      ["新分类", "测试标签"].includes(t.Name),
    ))
      await api("terms/" + t.ID, "DELETE");
    await api("media/" + src.split("/").pop(), "DELETE", undefined, 409);
    const site = await (await p.request.get(url + "/api/site")).json();
    await api("site", "PUT", { ...site, avatar: "", icp: "", domain: "" });
    await api("media/" + src.split("/").pop(), "DELETE");
    assert.equal((await p.request.get(url + src)).status(), 404);
    assert.equal(
      (
        await p.request.post(url + "/api/admin/media", {
          headers: { Authorization: "Bearer " + token },
          multipart: {
            file: {
              name: "invalid.png",
              mimeType: "image/png",
              buffer: Buffer.from("invalid"),
            },
          },
        })
      ).status(),
      400,
    );
    await p.goto(url + "/admin#profile");
    await click("选择图片");
    const batchChooser = p.waitForEvent("filechooser");
    await click("上传图片");
    const files = await batchChooser;
    assert.ok(files.isMultiple());
    const samples = [];
    for (let i = 0; i < 13; i++) {
      samples.push({
        name: i + ".png", mimeType: "image/png",
        buffer: await p.screenshot({clip:{x:0,y:0,width:200+i*4,height:110}}),
      });
    }
    const uploads = [];
    p.on("response", r => {
      if (r.url().endsWith("/admin/media") && r.request().method() === "POST") uploads.push(r.status());
    });
    await files.setFiles(samples);
    const gallery = p.locator(".picker-library");
    await gallery.getByText("共 13 张").waitFor({timeout:10000});
    assert.deepEqual(uploads, Array(13).fill(200));
    assert.equal(await gallery.locator(".picker-thumb").count(), 12);
    await p.screenshot({path:"picker-desktop.png"});
    await p.setViewportSize({width:390,height:844});
    await p.screenshot({path:"picker-mobile.png"});
    assert.ok(await gallery.evaluate(el => el.scrollWidth <= el.clientWidth));
    await p.setViewportSize({width:1320,height:900});
    await gallery.getByText("2", {exact:true}).click();
    await tool("图片 13");
    const chosen = await gallery.locator("img").getAttribute("src");
    await tool("预览图片 13");
    const enlarged = p.locator(".semi-image-preview img").first();
    await enlarged.waitFor();
    assert.equal(await enlarged.getAttribute("src"), chosen);
    await p.keyboard.press("Escape");
    await enlarged.waitFor({state:"hidden"});
    await gallery.getByText("1", {exact:true}).click();
    await gallery.getByText("2", {exact:true}).click();
    assert.equal(await gallery.locator(".picker-thumb").getAttribute("aria-pressed"), "true");
    await click("确认选择");
    await p.locator(".avatar").waitFor();
    assert.equal(await p.locator(".avatar").getAttribute("src"), chosen);
    await click("文章管理");
    await click("新建文章");
    const pickers = p.locator(".article-form").getByText("选择图片", {exact:true});
    await pickers.first().click();
    await tool("图片 1");
    await tool("图片 2");
    assert.equal(await gallery.locator('[aria-pressed="true"]').count(), 1);
    await p.locator(".semi-modal").getByText("取消", {exact:true}).click();
    await pickers.last().click();
    await tool("图片 2");
    await tool("图片 1");
    await tool("图片 1");
    const second = await gallery.locator("img").nth(1).getAttribute("src");
    await gallery.getByText("2", {exact:true}).last().click();
    await tool("图片 13");
    assert.equal(await gallery.locator(".picker-order").innerText(), "2");
    await click("插入图片（2）");
    assert.equal(await rich.locator("img").count(), 2);
    await click("Markdown 源码");
    assert.equal((await bodyInput.inputValue()).trim(), `![配图](${second})\n\n![配图](${chosen})`);
    await p.goto(url + "/admin");
    const layouts = {
      posts: ["ID", "文章标题", "分类", "标签", "文章日期", "浏览量", "点赞数", "评论数", "状态", "操作"],
      categories: ["ID", "分类名称", "文章数量", "操作"],
      tags: ["ID", "标签名称", "文章数量", "操作"],
      media: [],
      comments: ["ID", "昵称", "评论内容", "来源", "提交时间", "审核状态", "操作"],
      guestbook: ["ID", "昵称", "留言内容", "提交时间", "审核状态", "操作"],
      links: ["ID", "排序", "站点名称", "网站地址", "简介", "展示状态", "操作"],
      social: ["设置项", "说明", "启用"],
      stats: ["排名", "文章标题", "阅读量"],
    };
    for (const [route, expected] of Object.entries(layouts)) {
      await p.locator(".route-" + route).click();
      if (["categories", "tags", "media", "comments", "guestbook", "links"].includes(route)) {
        await p.setViewportSize({ width: 1440, height: 900 });
        const hint = p.locator(".toolbar-hint > span");
        await hint.waitFor();
        assert.ok(await hint.evaluate(el => {
          const box = el.getBoundingClientRect();
          const toolbar = el.parentElement.parentElement;
          const first = toolbar.firstElementChild.getBoundingClientRect();
          return box.top >= first.top && box.bottom <= first.bottom &&
            Math.abs(box.right - toolbar.getBoundingClientRect().right) <= 1;
        }), route);
        if (route === "guestbook") {
          await p.setViewportSize({ width: 390, height: 844 });
          const info = p.getByRole("button", { name: "操作提示" });
          assert.ok(await info.evaluate(el => {
            const box = el.getBoundingClientRect();
            const toolbar = el.parentElement.parentElement;
            const search = toolbar.querySelector("input").getBoundingClientRect();
            return Math.abs(box.right - toolbar.getBoundingClientRect().right) <= 1 &&
              search.top >= box.top && search.bottom <= box.bottom;
          }));
          await info.click();
          await p.locator(".semi-modal").getByText(/撤回或拒绝/).waitFor();
          await checkModalPosition();
          await p.keyboard.press("Escape");
          await p.locator(".semi-modal").waitFor({ state: "hidden" });
        }
        await p.setViewportSize({ width: 1320, height: 900 });
      }
      if (route === "media") {
        await p.locator(".media-card").nth(12).waitFor();
        await checkCardPadding();
        await p.locator(".media-check").first().click();
        await p.getByText("批量删除（1）").waitFor();
        await click("全选本页");
        await p.getByText("批量删除（13）").waitFor();
        assert.ok(await p.locator(".toolbar-hint > span").evaluate(el =>
          Math.abs(el.getBoundingClientRect().right - el.parentElement.parentElement.getBoundingClientRect().right) <= 1));
        await click("全选本页");
        assert.ok(await batch.isDisabled());
        assert.equal(await p.getByText("复制链接", {exact:true}).count(), 13);
      }
      await p.waitForFunction(
        (columns) =>
          JSON.stringify(
            Array.from(
              document.querySelectorAll(".data-table thead th:not(:has(.semi-checkbox))"),
              (th) => th.innerText.trim(),
            ),
          ) === JSON.stringify(columns),
        expected,
      );
      assert.equal(await p.locator("tbody").getByText("删除", { exact: true }).count(), 0);
      if (["posts", "categories", "tags", "links"].includes(route)) {
        await checkRowActions(route);
      }
      if (!["social", "stats"].includes(route)) {
        await batch.waitFor();
        const ids = await p.locator("tbody tr[data-row-key]").evaluateAll(rows => rows.map(r => Number(r.dataset.rowKey)));
        assert.deepEqual(ids, [...ids].sort((a,b) => b-a));
      }
    }
    // 独立标签页使用多页数据，避免改变后续管理操作的记录和筛选。
    const lists = await b.newPage();
    lists.setDefaultTimeout(5000);
    await lists.goto(url + "/admin");
    await lists.evaluate(jwt => sessionStorage.jwt = jwt, token);
    const listSamples = Array.from({ length: 13 }, (_, i) => ({ ID: i + 1, Name: "示例" + i }));
    await lists.route("**/api/admin/terms", route => route.fulfill({ json:
      listSamples.flatMap(row => [ { ...row, Kind: "category" }, { ...row, ID: row.ID + 20, Kind: "tag" } ])
    }));
    await lists.route("**/api/admin/links", route => route.fulfill({ json:
      listSamples.map(row => ({ ...link, ...row }))
    }));
    await lists.route("**/api/admin/comments", route => route.fulfill({ json:
      listSamples.flatMap(row => [
        { ...comment, ...row, Visible: true, Status: "approved", Body: "文章测试".repeat(30) },
        { ...comment, ...row, ID: row.ID + 20, Post: -3, Status: "pending", Body: "留言测试".repeat(30) },
      ])
    }));
    const listPages = lists.locator(".table-pages");
    const listSearch = lists.getByPlaceholder("搜索昵称、评论或文章");
    const filters = lists.locator(".workspace .semi-select:not(.table-pages *)");
    for (const route of ["categories", "tags", "links", "media", "comments", "guestbook"]) {
      await lists.goto(url + "/admin#" + route);
      await lists.reload();
      const keyword = { comments: "文章测试", guestbook: "留言测试" }[route];
      const status = route === "comments" ? "已通过 · 13" : "待审核 · 13";
      if (keyword) {
        assert.equal(await listSearch.inputValue(), "");
        if (route === "comments") {
          await filters.first().click();
          await lists.getByText("文章评论", { exact: true }).click();
          await filters.first().getByText("文章评论", { exact: true }).waitFor();
        }
        await filters.last().click();
        await lists.getByText(status, { exact: true }).click();
        await filters.last().getByText(status, { exact: true }).waitFor();
        await listSearch.fill(keyword);
        const body = lists.locator(".table-text").filter({hasText:keyword.repeat(30)}).first();
        await body.hover();
        const popup = lists.locator(".table-text-full");
        await popup.waitFor();
        assert.equal(await popup.locator("a").count(), 0);
        assert.ok((await popup.textContent()).includes(keyword.repeat(30)));
        assert.ok(await body.evaluate(el => el.scrollHeight > el.clientHeight && el.clientHeight <= 42));
        await lists.mouse.move(0, 0);
        await popup.waitFor({state:"hidden"});
      }
      await listPages.getByText("共 13 条", { exact: true }).waitFor();
      await lists.setViewportSize({ width: 920, height: 480 });
      await lists.locator(".media-card, tbody tr[data-row-key]").nth(12).waitFor();
      await checkAdminScroll(lists, ".table-scroll");
      await listPages.locator(".semi-select").click();
      await lists.locator(".semi-page-select-dropdown .semi-select-option").filter({hasText:/10$/}).first().click();
      await listPages.getByText("2", { exact: true }).click();
      await lists.reload();
      await listPages.getByText("共 13 条").waitFor();
      assert.equal(await listPages.locator(".semi-page-item-active").innerText(), "2", route);
      assert.equal(await lists.locator(".media-card, tbody tr[data-row-key]").count(), 3, route);
      if (keyword) {
        assert.equal(await listSearch.inputValue(), keyword);
        await filters.last().getByText(status, { exact: true }).waitFor();
        if (route === "comments") await filters.first().getByText("文章评论").waitFor();
        await Promise.all([
          lists.waitForResponse("**/api/admin/comments"),
          lists.getByRole("button", { name: "刷新", exact: true }).click(),
        ]);
        assert.equal(await listPages.locator(".semi-page-item-active").innerText(), "2");
        assert.equal(await listSearch.inputValue(), keyword);
        await listSearch.fill("示例1");
        await listPages.getByText("共 4 条").waitFor();
        assert.equal(await listPages.locator(".semi-page-item-active").innerText(), "1");
      }
    }
    await lists.close();
    const phone = await b.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
    phone.setDefaultTimeout(5000);
    await phone.goto(url + "/admin");
    await phone.evaluate(jwt => sessionStorage.jwt = jwt, token);
    const longMessage = "轻点查看完整留言".repeat(18);
    await phone.route("**/api/admin/comments", route => route.fulfill({ json:
      [longMessage, "短留言"].map((Body, i) => ({
        ...comment, ID: i + 1, Post: -3, Visible: true, Status: "approved", Body,
      }))
    }));
    await phone.goto(url + "/admin#guestbook");
    await phone.reload();
    const longCell = phone.locator(".table-text").filter({hasText:longMessage});
    await longCell.evaluate(el => el.scrollIntoView({inline:"center", block:"center"}));
    const popup = phone.locator(".table-text-full");
    await longCell.locator("a").tap({position:{x:10, y:8}});
    await popup.waitFor();
    assert.equal(await popup.textContent(), longMessage);
    assert.equal(await popup.locator("a").count(), 0);
    assert.equal(phone.context().pages().length, 1);
    await phone.touchscreen.tap(5, 600);
    await popup.waitFor({state:"hidden"});
    const shortCell = phone.locator(".table-text").filter({hasText:"短留言"});
    assert.ok(await shortCell.locator("a").getAttribute("href"));
    const [linkedPage] = await Promise.all([
      phone.waitForEvent("popup"),
      shortCell.locator("a").tap({position:{x:10, y:8}}),
    ]);
    await linkedPage.close();
    assert.equal(await popup.isVisible(), false);
    await phone.close();
    await api("links/" + link.ID, "DELETE");
    for (let i = 0; i < 27; i++)
      await api("posts", "POST", {
        Title: "分页 " + i,
        Body: "test",
        Category: "技术",
        Tags: i === 26 ? [] : ["前端开发", "JavaScript"],
        Cover: "code",
        Date: "2026-10-01",
        Published: false,
      });
    await p.locator(".route-posts").click();
    await p.reload();
    const rows = p.locator("tbody tr[data-row-key]");
    await p.getByText("共 33 条", { exact: true }).waitFor();
    assert.equal(await rows.count(), 15);
    assert.equal(await rows.first().locator("td").nth(2).innerText(), "分页 26");
    await p.locator("thead .semi-checkbox").click();
    await publish.click();
    await p.getByText("《分页 26》请选择 2～3 个与正文相关的不同标签", { exact: true }).waitFor();
    await p.locator("thead .semi-checkbox").click();
    assert.deepEqual((await rows.first().locator("td").allInnerTexts()).slice(6, 9), ["0", "0", "0"]);
    assert.equal(await rows.first().locator("td").nth(1).innerText(), await rows.first().getAttribute("data-row-key"));
    const pages = p.locator(".table-pages");
    assert.deepEqual(await pages.evaluate((el) => {
      const bar = el.getBoundingClientRect();
      const table = el.previousElementSibling.getBoundingClientRect();
      const card = el.closest(".semi-card-body").getBoundingClientRect();
      return [bar.top - table.bottom, card.bottom - bar.bottom];
    }), [10, 12]);
    await pages.getByText("3", { exact: true }).click();
    assert.equal(await rows.count(), 3);
    await p.reload();
    await pages.waitFor();
    await p.waitForFunction(
      () => document.querySelectorAll("tbody tr[data-row-key]").length === 3,
    );
    await p.locator(".workspace input").first().fill("分页");
    await p.waitForFunction(
      () => document.querySelectorAll("tbody tr[data-row-key]").length === 15,
    );
    await p.locator(".workspace input").first().fill("分页 11");
    await p.getByText("分页 11", { exact: true }).waitFor();
    assert.equal(await rows.count(), 1);
    await p.locator(".workspace input").first().fill("分页");
    await pages.locator(".semi-select").click();
    await p.locator(".semi-page-select-dropdown .semi-select-option").filter({hasText:/10$/}).first().click();
    await rows.nth(10).waitFor({ state: "detached" });
    assert.equal(await rows.count(), 10);
    await p.reload();
    await pages.getByText("共 27 条").waitFor();
    assert.equal(await rows.count(), 10);
    const jump = pages.locator("input").first();
    await jump.fill("3");
    await jump.press("Enter");
    assert.equal(await rows.count(), 7);
    await p.reload();
    await pages.getByText("共 27 条").waitFor();
    assert.equal(await p.getByPlaceholder("搜索文章、分类或标签").inputValue(), "分页");
    assert.equal(await pages.locator(".semi-page-item-active").innerText(), "3");
    assert.equal(await rows.count(), 7);
    await p.locator("thead .semi-checkbox").click();
    assert.ok(await draft.isDisabled());
    const counts = () => p.locator(".post-summary .semi-tag").allTextContents();
    const original = await counts();
    await publish.click();
    await checkModalPosition();
    await click("确认发布");
    await rows.getByText("已发布", {exact:true}).nth(6).waitFor();
    assert.equal(Number((await counts())[1]), Number(original[1]) + 7);
    await p.locator("thead .semi-checkbox").click();
    assert.ok(await publish.isDisabled());
    await draft.click();
    await checkModalPosition();
    await click("确认转为草稿");
    await rows.getByText("草稿", {exact:true}).nth(6).waitFor();
    assert.deepEqual(await counts(), original);
    await p.locator("thead .semi-checkbox").click();
    assert.equal(await p.getByText("取消选择").count(), 0);
    await click("批量删除（7）");
    await checkModalPosition();
    await click("取消");
    assert.equal(await rows.count(), 7);
    await click("批量删除（7）");
    await click("确认删除");
    await pages.getByText("共 20 条").waitFor();
    assert.equal(await rows.count(), 10);
    assert.equal(await pages.locator(".semi-page-item-active").innerText(), "2");
    await p.setViewportSize({ width: 390, height: 844 });
    const hamburger = p.getByRole("button", { name: "打开菜单" });
    await hamburger.waitFor();
    await p.screenshot({ path: "admin-mobile.png" });
    assert.ok(
      await p
        .locator(".workspace")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    assert.ok(
      await p
        .locator(".table-scroll")
        .evaluate((el) => el.scrollWidth > el.clientWidth),
    );
    await hamburger.click();
    await checkOutsideClick(p.locator(".route-social"), p.viewportSize().width - 4);
    await p.locator(".route-social").click();
    await p.locator(".route-social").waitFor({ state: "hidden" });
    await p.getByPlaceholder("留言板介绍").waitFor();
    await p.setViewportSize({ width: 1320, height: 900 });
    const adminUrl = p.url();
    const [blogTab] = await Promise.all([p.waitForEvent("popup"), tool("查看博客")]);
    await blogTab.waitForURL(new URL("/", url).href);
    await blogTab.locator("main").waitFor();
    assert.equal(await blogTab.locator('footer a[href="https://beian.miit.gov.cn/"]').count(), 0);
    await blogTab.close();
    assert.equal(p.url(), adminUrl);
    await tool("管理员菜单");
    await click("修改密码");
    await checkInputs(".semi-modal");
    await checkModalButtons();
    const next = process.env.BLOG_PASS + "x";
    await p.getByPlaceholder("当前密码").fill("wrong");
    await p.getByPlaceholder("新密码", { exact: true }).fill(next);
    await p.getByPlaceholder("确认新密码").fill(next);
    await click("确认修改");
    await p.locator(".semi-toast-error").filter({hasText:"当前密码不正确"}).waitFor();
    await p.getByPlaceholder("当前密码").fill(process.env.BLOG_PASS);
    await submitModal("确认修改");
    await p.locator(".login").waitFor();
    assert.deepEqual(await p.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith("admin.list."))), []);
    assert.equal(
      (
        await p.request.get(url + "/api/admin/account", {
          headers: { Authorization: "Bearer " + token },
        })
      ).status(),
      401,
    );
    await p.locator("input").last().fill(next);
    await click("登录");
    await p.locator("tbody tr[data-row-key]").first().waitFor();
    await tool("管理员菜单");
    await click("退出登录");
    await p.getByText("确认退出登录？", {exact:true}).waitFor();
    await checkModalPosition();
    await p.setViewportSize({width:393, height:852});
    await checkModalPosition();
    await p.setViewportSize({width:1320, height:900});
    await click("取消");
    await p.locator(".semi-modal").waitFor({state:"hidden"});
    await p.locator("tbody tr[data-row-key]").first().waitFor();
    await tool("管理员菜单");
    await click("退出登录");
    await click("确认退出");
    await p.locator(".login").waitFor();
    await p.locator(".semi-toast-success").filter({hasText:"已退出登录"}).waitFor();
    assert.deepEqual(errors, []);
    console.log("Blog management passed");
  } finally {
    await b.close();
  }
})();
