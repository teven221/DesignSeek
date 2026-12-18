/**
 * Integration check: runs end-to-end scenarios against a running DesginSeek instance.
 * Usage: start the app (dev or npm start, default BASE=http://localhost:3210), then
 * `node scripts/integration-check.mjs`. Teardown restores an empty database.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import Database from "better-sqlite3";

const BASE = process.env.BASE ?? "http://localhost:3210";
// Data directory (semantics match lib/storage.ts); disk assertions follow the server's DATA_DIR
const dataDir = process.env.WALK_DATA_DIR ?? path.join(process.cwd(), "data");
let fails = 0;
let passes = 0;

function ok(cond, name) {
  if (cond) {
    passes += 1;
    console.log(`PASS ${name}`);
  } else {
    fails += 1;
    console.log(`FAIL ${name}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function poll(fn, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const v = await fn();
    if (v) return v;
    await sleep(400);
  }
  return null;
}

async function api(p, init) {
  const resp = await fetch(`${BASE}${p}`, init);
  let data = null;
  try {
    data = await resp.json();
  } catch {
    // Non-JSON responses are left to the caller
  }
  return { status: resp.status, data };
}

function fileBlob(buf, type) {
  return new Blob([buf], { type });
}

// ---------- Local static server: simulates external pages ----------
const pageImages = new Map();
async function makePng(r, g, b) {
  return sharp({ create: { width: 640, height: 480, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();
}

const staticRoot = fs.mkdtempSync(path.join(process.cwd(), ".it-static-"));
const server = http.createServer((req, res) => {
  const p = req.url.split("?")[0];
  if (p === "/test.html") {
    const html = `<!doctype html><html><head>
<meta property="og:title" content="测试页面标题">
<meta property="og:description" content="测试描述文案">
<meta property="og:image" content="/cyan.png">
</head><body>
<img src="/cyan.png" srcset="/cyan.png 800w, /orange.png 1600w">
</body></html>`;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }
  const buf = pageImages.get(p.slice(1));
  if (buf) {
    res.writeHead(200, { "Content-Type": "image/png" });
    res.end(buf);
  } else {
    res.writeHead(404);
    res.end("nope");
  }
});
const listenPort = await new Promise((resolve) => {
  server.listen(0, "127.0.0.1", () => resolve(server.address().port));
});
const pageBase = `http://127.0.0.1:${listenPort}`;
pageImages.set("cyan.png", await makePng(30, 160, 200));
pageImages.set("orange.png", await makePng(220, 120, 30));

// ---------- Prepare upload samples ----------
const red = await makePng(220, 40, 40);
const blue = await makePng(40, 70, 200);
const yellowJpg = await sharp({
  create: { width: 500, height: 400, channels: 3, background: { r: 230, g: 200, b: 40 } },
})
  .jpeg()
  .toBuffer();
const greenWebp = await sharp({
  create: { width: 500, height: 400, channels: 3, background: { r: 60, g: 170, b: 90 } },
})
  .webp()
  .toBuffer();
const purpleSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#6e56cf"/></svg>`
);

// ---------- Wait for the server to come up ----------
ok(
  await poll(async () => {
    try {
      const r = await fetch(`${BASE}/api/items`);
      return r.ok;
    } catch {
      return false;
    }
  }, 30000),
  "应用可达"
);

// ---------- Upload (with format/size validation) ----------
{
  const fd = new FormData();
  fd.append("files", fileBlob(red, "image/png"), "red.png");
  fd.append("files", fileBlob(blue, "image/png"), "blue.png");
  fd.append("files", fileBlob(yellowJpg, "image/jpeg"), "yellow.jpg");
  fd.append("files", fileBlob(greenWebp, "image/webp"), "green.webp");
  fd.append("files", fileBlob(purpleSvg, "image/svg+xml"), "purple.svg");
  const { data } = await api("/api/items/upload", { method: "POST", body: fd });
  const statuses = Object.fromEntries((data?.results ?? []).map((r) => [r.filename, r.status]));
  ok(statuses["red.png"] === "saved", "上传 png 入库");
  ok(statuses["blue.png"] === "saved", "上传 jpeg 同批入库（blue）");
  ok(statuses["yellow.jpg"] === "saved", "上传 jpeg 入库");
  ok(statuses["green.webp"] === "saved", "上传 webp 入库");
  ok(statuses["purple.svg"] === "saved", "上传 svg 入库");

  const bad = new FormData();
  bad.append("files", fileBlob(Buffer.from("这不是图片"), "text/plain"), "hello.txt");
  const badRes = await api("/api/items/upload", { method: "POST", body: bad });
  ok(
    badRes.data?.results?.[0]?.status === "failed" &&
      String(badRes.data.results[0].error).includes("不支持的格式"),
    "非法格式被拒并提示"
  );

  const big = Buffer.alloc(51 * 1024 * 1024, 7);
  const bigFd = new FormData();
  bigFd.append("files", fileBlob(big, "image/png"), "big.png");
  const bigRes = await api("/api/items/upload", { method: "POST", body: bigFd });
  ok(
    bigRes.data?.results?.[0]?.status === "failed" &&
      String(bigRes.data.results[0].error).includes("50MB"),
    "超过 50MB 被拒并提示"
  );
}

// ---------- Dedup and forced save ----------
let redDupId = 0;
{
  const fd = new FormData();
  fd.append("files", fileBlob(red, "image/png"), "red.png");
  const dup = await api("/api/items/upload", { method: "POST", body: fd });
  const r0 = dup.data?.results?.[0];
  ok(r0?.status === "duplicate" && r0?.existingItemId > 0, "重复上传命中提示并跳过");

  const fd2 = new FormData();
  fd2.append("files", fileBlob(red, "image/png"), "red.png");
  const forced = await api("/api/items/upload?force=1", { method: "POST", body: fd2 });
  const f0 = forced.data?.results?.[0];
  ok(f0?.status === "saved", "强制保存产生第二条目");
  redDupId = f0?.itemId ?? 0;

  const all = await api("/api/items?pageSize=60");
  const reds = all.data.items.filter((i) => i.title === "red");
  ok(reds.length === 2, "同内容两条目并存（1 跳过 + 1 强制）");
}

// ---------- URL fetch (analyze + download + failure reasons) ----------
{
  const good = await api("/api/fetch/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: `${pageBase}/test.html` }),
  });
  ok(good.status === 200 && good.data.title === "测试页面标题", "og:title 提取");
  ok(good.data.description === "测试描述文案", "og:description 提取");
  const cands = good.data.candidates ?? [];
  ok(
    cands.includes(`${pageBase}/cyan.png`) && cands.includes(`${pageBase}/orange.png`),
    "og:image 与 srcset 最大候选（相对地址补全）"
  );

  const badPage = await api("/api/fetch/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: `${pageBase}/nonexistent.html` }),
  });
  ok(
    badPage.status === 422 &&
      String(badPage.data.error).includes("HTTP 404"),
    "不可达页面返回明确失败原因"
  );
}

let fetchSavedTitles = 0;
{
  const submit = await api("/api/fetch/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pageUrl: `${pageBase}/test.html`,
      urls: [`${pageBase}/cyan.png`, `${pageBase}/orange.png`, `${pageBase}/missing.png`],
      title: "测试页面标题",
      description: "测试描述文案",
    }),
  });
  const ids = submit.data?.jobIds ?? [];
  ok(ids.length === 3, "批量下载建三个任务");

  const done = await poll(async () => {
    const r = await api(`/api/jobs?ids=${ids.join(",")}`);
    const jobs = r.data?.jobs ?? [];
    return (
      jobs.length === 3 && jobs.every((j) => j.status === "success" || j.status === "failed")
    );
  });
  const r = await api(`/api/jobs?ids=${ids.join(",")}`);
  const jobs = r.data?.jobs ?? [];
  ok(Boolean(done), "批量任务全部到达终态");
  ok(jobs.filter((j) => j.status === "success").length === 2, "两项成功（单项失败不影响批量）");
  const failedJob = jobs.find((j) => j.status === "failed");
  ok(
    Boolean(failedJob) && String(failedJob.error).includes("下载失败"),
    "坏 URL 失败且原因可见"
  );

  // Re-downloading the same image → job succeeds with result "duplicate"
  const dupSubmit = await api("/api/fetch/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pageUrl: `${pageBase}/test.html`,
      urls: [`${pageBase}/cyan.png`],
    }),
  });
  const dupId = dupSubmit.data?.jobIds?.[0];
  await poll(async () => {
    const jr = await api(`/api/jobs?ids=${dupId}`);
    const j = jr.data?.jobs?.[0];
    return j && j.status === "success";
  });
  const jr = await api(`/api/jobs?ids=${dupId}`);
  const payload = JSON.parse(jr.data?.jobs?.[0]?.payload ?? "{}");
  ok(payload.result === "duplicate", "URL 重复下载被跳过并记录");
}

// ---------- Keyword search (title/description/tags/source domain, multi-word AND) ----------
{
  const all = await api("/api/items?pageSize=60");
  const total = all.data.total;
  // Relative assertion: the DB may hold pre-existing items; only assert the 8 new ones exist
  ok(total >= 8, `当前库至少 8 条（实际 ${total}，含既有数据）`);

  const bySource = await api(`/api/items?q=${encodeURIComponent("127.0.0.1")}`);
  ok(bySource.data.total === 2, "来源域名命中抓取条目");

  const byTitle = await api("/api/items?q=red");
  ok(byTitle.data.items.every((i) => i.title === "red") && byTitle.data.total === 2, "标题命中");

  // Give the blue item a description for the multi-word AND and later edit tests
  const blueItem = all.data.items.find((i) => i.title === "blue");
  await api(`/api/items/${blueItem.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ description: "深蓝背景，网页截图参考" }),
  });
  const andSearch = await api(`/api/items?q=${encodeURIComponent("深蓝 截图")}`);
  ok(andSearch.data.total === 1, "多词 AND 取交集");
  const andMiss = await api(`/api/items?q=${encodeURIComponent("深蓝 不存在词")}`);
  ok(andMiss.data.total === 0, "多词一票否决");
}

// ---------- Tag AND and combined filters ----------
let red1Id = 0;
{
  const all = await api("/api/items?pageSize=60");
  // Two red items share content (skipped + forced); take the original with the smaller id
  const red1 = all.data.items
    .filter((i) => i.title === "red")
    .sort((a, b) => a.id - b.id)[0];
  red1Id = red1.id;
  await api(`/api/items/${red1.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tags: ["warm", "主角"] }),
  });

  const t1 = await api("/api/items?tags=warm");
  ok(t1.data.total === 1, "单标签命中");
  const t2 = await api("/api/items?tags=warm,主角");
  ok(t2.data.total === 1, "双标签 AND");
  const t3 = await api("/api/items?tags=warm,不存在");
  ok(t3.data.total === 0, "标签缺一即无");

  const combo = await api(`/api/items?q=red&tags=warm`);
  ok(combo.data.total === 1 && combo.data.items[0].id === red1.id, "关键词+标签交集");
  const tagRows = await api("/api/tags");
  ok(tagRows.data.tags.some((t) => t.name === "主角"), "标签面板可见");
}

// ---------- Dominant color filter (target colors equal sample colors to avoid threshold flakiness) ----------
{
  const redRes = await api(`/api/items?color=${encodeURIComponent("#dc2828")}`);
  ok(
    redRes.data.total === 2 &&
      redRes.data.items.every((i) => i.title === "red"),
    "红色筛选只命中红色条目（橙/黄不误入）"
  );
  const blueRes = await api(`/api/items?color=${encodeURIComponent("#2846c8")}`);
  ok(blueRes.data.total === 1 && blueRes.data.items[0].title === "blue", "蓝色筛选");
  const combo = await api(`/api/items?q=${encodeURIComponent("127.0.0.1")}&color=${encodeURIComponent("#1ea0c8")}`);
  ok(combo.data.total === 1 && combo.data.items[0].title.includes("测试页面标题"), "来源+颜色交集");
}

// ---------- Color family filter ----------
{
  // Add neutral and brown/navy samples (a solid-color image's dominant color is the color itself)
  const navy = await makePng(0, 0, 128);
  const saddle = await makePng(139, 69, 19);
  const black = await makePng(20, 20, 20);
  const white = await makePng(240, 240, 240);
  const gray = await makePng(128, 128, 128);
  const fd = new FormData();
  fd.append("files", fileBlob(navy, "image/png"), "navy.png");
  fd.append("files", fileBlob(saddle, "image/png"), "saddle.png");
  fd.append("files", fileBlob(black, "image/png"), "black.png");
  fd.append("files", fileBlob(white, "image/png"), "white.png");
  fd.append("files", fileBlob(gray, "image/png"), "gray.png");
  await api("/api/items/upload", { method: "POST", body: fd });

  const titles = async (qs) =>
    (await api(`/api/items?${qs}`)).data.items.map((i) => i.title);

  // A family spans a whole hue range: family=blue hits both bright and dark blues
  const blues = await titles("family=blue");
  ok(
    blues.includes("blue") && blues.includes("navy") && !blues.includes("red"),
    "family=blue 命中蓝+navy（深浅变体），不误入红"
  );
  const redHit = await titles("family=red");
  ok(
    redHit.includes("red") && !redHit.includes("blue") && !redHit.includes("gray"),
    "family=red 命中红样张，不误入蓝/灰"
  );

  // Neutral colors have three separate bands (black / white / gray)
  // Pre-existing items (black icons fall into the black band) mean asserting "has black samples, no colors" rather than exact totals
  const blackHit = await titles("family=black");
  ok(
    blackHit.includes("black") &&
      !blackHit.includes("red") &&
      !blackHit.includes("blue"),
    "family=black 命中黑样张与黑色系既有条目，排除彩色"
  );
  ok(
    (await titles("family=white")).includes("white") &&
      !(await titles("family=white")).includes("black"),
    "family=white 命中白样张"
  );
  ok(
    (await titles("family=gray")).includes("gray") &&
      !(await titles("family=gray")).includes("black") &&
      !(await titles("family=gray")).includes("white"),
    "family=gray 命中灰样张且黑白不互串"
  );

  // Brown/orange split by lightness: saddlebrown (l<0.55) counts as brown, not orange
  ok(
    (await titles("family=brown")).includes("saddle"),
    "family=brown 命中棕样张"
  );
  ok(
    !(await titles("family=orange")).includes("saddle"),
    "family=orange 不含 saddlebrown"
  );

  // family wins when both family and color are provided
  const both = await titles(`family=blue&color=${encodeURIComponent("#dc2828")}`);
  ok(
    both.includes("blue") && !both.includes("red"),
    "family 与 color 同传时 family 优先"
  );

  // Invalid keys are ignored: total matches the unfiltered count
  const all = await api("/api/items");
  const bad = await api("/api/items?family=nope");
  ok(bad.data.total === all.data.total, "无效 family key 被忽略");
}

// ---------- Structured filter dimensions (date=today/week/month + format + filesize bands) ----------
{
  // Backdated samples (three distinct blues to avoid SHA-256 dedup; backdates below)
  const backdateSamples = [
    ["old-sample", 70, 110, 220], // -400 days: excluded from all bands
    ["mid-sample", 90, 140, 200], // -100 days: outside this month
    ["week-sample", 120, 160, 230], // -2 days: within this week (after Monday)
  ];
  // Gaussian-noise PNGs: high entropy makes compressed sizes differ; the filesize=1m/10m samples
  const noiseLarge = await sharp({
    create: { width: 1600, height: 1600, channels: 3, noise: { type: "gaussian", mean: 128, sigma: 50 } },
  })
    .png()
    .toBuffer(); // ~2-3MB: >1m, <10m
  const noiseHuge = await sharp({
    create: { width: 4000, height: 4000, channels: 3, noise: { type: "gaussian", mean: 128, sigma: 50 } },
  })
    .png()
    .toBuffer(); // ~14-18MB: >10m, <50m
  const slSmall = await sharp({
    create: { width: 300, height: 200, channels: 3, background: { r: 90, g: 140, b: 200 } },
  })
    .png()
    .toBuffer();

  const fd = new FormData();
  for (const [name, r, g, b] of backdateSamples) {
    const buf = await sharp({
      create: { width: 640, height: 480, channels: 3, background: { r, g, b } },
    })
      .png()
      .toBuffer();
    fd.append("files", fileBlob(buf, "image/png"), `${name}.png`);
  }
  fd.append("files", fileBlob(noiseLarge, "image/png"), "noise-large.png");
  fd.append("files", fileBlob(noiseHuge, "image/png"), "noise-huge.png");
  fd.append("files", fileBlob(slSmall, "image/png"), "sl-small.png");
  const up = await api("/api/items/upload", { method: "POST", body: fd });
  const statuses = Object.fromEntries(
    (up.data?.results ?? []).map((r) => [r.filename, r.status])
  );
  for (const [name] of backdateSamples) {
    ok(statuses[`${name}.png`] === "saved", `筛选样张入库 ${name}`);
  }
  ok(statuses["noise-large.png"] === "saved", "筛选样张入库 noise-large");
  ok(statuses["noise-huge.png"] === "saved", "筛选样张入库 noise-huge");
  ok(statuses["sl-small.png"] === "saved", "筛选样张入库 sl-small");

  // Backdate created_at directly in SQLite (the walk-through DB is a copy, so this is safe)
  const db = new Database(path.join(dataDir, "db.sqlite"));
  db.prepare(
    "UPDATE items SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-400 days') WHERE title = 'old-sample'"
  ).run();
  db.prepare(
    "UPDATE items SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-100 days') WHERE title = 'mid-sample'"
  ).run();
  db.prepare(
    "UPDATE items SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-2 days') WHERE title = 'week-sample'"
  ).run();
  db.close();

  // Collect titles across pages (pageSize caps at 60; pre-existing items + samples may exceed one page)
  const titlesAll = async (qs) => {
    const out = [];
    for (let p = 1; p <= 12; p++) {
      const sep = qs ? "&" : "";
      const r = await api(`/api/items?${qs}${sep}pageSize=60&page=${p}`);
      for (const it of r.data.items) out.push(it.title);
      if (out.length >= r.data.total) break;
    }
    return out;
  };
  const totalOf = async (qs) => (await api(`/api/items?${qs}`)).data.total;
  const baseTotal = await totalOf("");

  // ---- Import date: today / week / month bands ----
  ok((await titlesAll("q=old-sample")).length === 1, "回拨样张仍在库（无 date 条件不受影响）");
  const todayHit = await titlesAll("date=today");
  ok(
    todayHit.includes("sl-small") &&
      !todayHit.includes("week-sample") &&
      !todayHit.includes("mid-sample") &&
      !todayHit.includes("old-sample"),
    "date=today 只含今日入库"
  );
  const weekHit = await titlesAll("date=week");
  ok(
    weekHit.includes("sl-small") &&
      weekHit.includes("week-sample") &&
      !weekHit.includes("mid-sample") &&
      !weekHit.includes("old-sample"),
    "date=week 含本周一以来（-2 天样张在内）"
  );
  const monthHit = await titlesAll("date=month");
  ok(
    monthHit.includes("sl-small") &&
      monthHit.includes("week-sample") &&
      !monthHit.includes("mid-sample") &&
      !monthHit.includes("old-sample"),
    "date=month 含本月 1 号以来（-100 天样张排除）"
  );
  ok((await totalOf("date=7d")) === baseTotal, "旧档位 date=7d 已移除（忽略）");
  ok((await totalOf("date=bogus")) === baseTotal, "无效 date 忽略");

  // ---- Format: union within the dimension; no jpg alias ----
  const jpegHit = await titlesAll("format=jpeg");
  ok(
    jpegHit.includes("yellow") && !jpegHit.includes("sl-small"),
    "format=jpeg 命中 jpeg 排除 png"
  );
  ok(
    !(await titlesAll("format=png")).includes("yellow") &&
      (await titlesAll("format=png")).includes("sl-small"),
    "format=png 不含 jpeg 样张"
  );
  const fmtOr = await titlesAll("format=png,webp");
  ok(fmtOr.includes("sl-small") && fmtOr.includes("green"), "format 多值并集");
  ok((await totalOf("format=bogus")) === baseTotal, "无效 format 忽略");

  // ---- Filesize: four exclusive bands, (min, max] each; multi-select is a union ----
  const bandSmall = await titlesAll("filesize=le1m");
  ok(
    bandSmall.includes("sl-small") &&
      !bandSmall.includes("noise-large") &&
      !bandSmall.includes("noise-huge"),
    "filesize=le1m 含纯色小图、排除两个噪声图"
  );
  const bandMid = await titlesAll("filesize=1m-10m");
  ok(
    bandMid.includes("noise-large") &&
      !bandMid.includes("noise-huge") &&
      !bandMid.includes("sl-small"),
    "filesize=1m-10m 只含 noise-large（≈7MB）"
  );
  const bandBig = await titlesAll("filesize=10m-50m");
  ok(
    bandBig.includes("noise-huge") &&
      !bandBig.includes("noise-large") &&
      !bandBig.includes("sl-small"),
    "filesize=10m-50m 只含 noise-huge"
  );
  const bandHuge = await titlesAll("filesize=gt50m");
  ok(
    !bandHuge.includes("noise-huge") &&
      !bandHuge.includes("noise-large") &&
      !bandHuge.includes("sl-small"),
    "filesize=gt50m 排除全部样张（均 <50MB）"
  );
  // Multi-select union: 1m-10m + 10m-50m hits both noise images
  const bandOr = await titlesAll("filesize=1m-10m,10m-50m");
  ok(
    bandOr.includes("noise-large") &&
      bandOr.includes("noise-huge") &&
      !bandOr.includes("sl-small"),
    "filesize 多选并集含两个噪声图、排除纯色小图"
  );
  // Bands are exclusive: each noise image lands only in its own band
  ok(
    !bandMid.includes("noise-huge") && !bandBig.includes("noise-large"),
    "档位互斥：noise-large 与 noise-huge 不同档互不串档"
  );
  // Legacy threshold keys removed; invalid values ignored
  ok((await totalOf("filesize=10m")) === baseTotal, "旧阈值 filesize=10m 已移除（忽略）");
  ok((await totalOf("filesize=bogus")) === baseTotal, "无效 filesize 忽略");

  // ---- Intersections across dimensions ----
  ok(
    (await totalOf("q=sl-small&date=today&format=png")) === 1,
    "q+date+format 交集命中"
  );
  ok(
    (await totalOf("q=sl-small&date=week&filesize=1m-10m")) === 0,
    "date 与 filesize 交集排除（小图 ∉ 1~10MB 档）"
  );
  ok(
    (await totalOf("q=week-sample&date=today")) === 0 &&
      (await totalOf("q=week-sample&date=week")) === 1,
    "date 档位区分上周与本周"
  );

  // ---- Intersection with an existing dimension: date + family (all three backdated samples are blue) ----
  const dateBlue = await titlesAll("date=week&family=blue");
  ok(
    dateBlue.includes("week-sample") &&
      dateBlue.includes("sl-small") &&
      !dateBlue.includes("mid-sample") &&
      !dateBlue.includes("old-sample") &&
      !dateBlue.includes("red"),
    "date=week 与 family=blue 交集命中"
  );
}
// ---------- Pagination (totals relative to baseline, tolerant of pre-existing items) ----------
{
  const baseline = await api("/api/items?pageSize=60");
  const expectedTotal = baseline.data.total;
  const pageSize = 6;
  const p1 = await api(`/api/items?pageSize=${pageSize}&page=1`);
  const p2 = await api(`/api/items?pageSize=${pageSize}&page=2`);
  ok(
    p1.data.items.length === pageSize && p1.data.total === expectedTotal,
    "第一页满页且计数正确"
  );
  ok(
    p2.data.items.length === Math.min(pageSize, expectedTotal - pageSize) &&
      p2.data.total === expectedTotal,
    "第二页返回余量"
  );
  ok(p1.data.items[0].createdAt >= p1.data.items[5].createdAt, "入库时间倒序");
}

// ---------- Collection CRUD and multi-membership ----------
let colA = 0;
let colB = 0;
let blueId = 0;
{
  const a = await api("/api/collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "首页灵感" }),
  });
  const b = await api("/api/collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "参考板" }),
  });
  colA = a.data.collection.id;
  colB = b.data.collection.id;
  ok(colA > 0 && colB > 0, "创建两个收藏集");

  const all = await api("/api/items?pageSize=60");
  blueId = all.data.items.find((i) => i.title === "blue").id;

  await api(`/api/collections/${colA}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemIds: [red1Id, blueId] }),
  });
  await api(`/api/collections/${colB}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemIds: [red1Id] }),
  });

  const flags = await api(`/api/collections?item=${red1Id}`);
  const inBoth = flags.data.collections.filter((c) => c.containsItem).length;
  ok(inBoth === 2, "同一条目同时属于两个收藏集");

  const dupCreate = await api("/api/collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "首页灵感" }),
  });
  ok(dupCreate.status === 409, "同名收藏集被拒");

  const ren = await api(`/api/collections/${colB}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "参考板二" }),
  });
  ok(ren.status === 200, "收藏集重命名");
}

// ---------- In-collection ordering persistence ----------
{
  const before = await api(`/api/collections/${colA}/items`);
  const ordered = before.data.items.map((i) => i.id).reverse();
  await api(`/api/collections/${colA}/items`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderedItemIds: ordered }),
  });
  const after = await api(`/api/collections/${colA}/items`);
  ok(
    JSON.stringify(after.data.items.map((i) => i.id)) === JSON.stringify(ordered),
    "拖拽排序持久化（读回顺序一致）"
  );

  await api(`/api/collections/${colA}/items?itemId=${blueId}`, { method: "DELETE" });
  const afterRemove = await api(`/api/collections/${colA}/items`);
  ok(afterRemove.data.items.length === 1, "移出收藏集");
  const wall = await api(`/api/items?pageSize=60`);
  ok(wall.data.items.some((i) => i.id === blueId), "移出后图墙仍在");
}

// ---------- Collection tree / uncategorized / cycle validation / drag ingest ----------
let treeChildId = 0;
let treeGrandId = 0;
{
  // Create child and grandchild collections (POST parentId)
  const child = await api("/api/collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "树测试子级", parentId: colA }),
  });
  treeChildId = child.data.collection.id;
  ok(child.status === 201 && child.data.collection.parentId === colA, "创建子分类（parentId 生效）");

  const grand = await api("/api/collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "树测试孙级", parentId: treeChildId }),
  });
  treeGrandId = grand.data.collection.id;
  ok(grand.status === 201, "创建孙分类");

  const badParent = await api("/api/collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "孤儿分类", parentId: 99999 }),
  });
  ok(badParent.status === 400, "不存在的父分类被拒");

  // Tree list shape: total / uncategorized / parentId / sortOrder / itemCount / descendantCount
  const list0 = await api("/api/collections");
  ok(
    typeof list0.data.total === "number" &&
      typeof list0.data.uncategorized === "number",
    "列表返回 total 与 uncategorized"
  );
  const childRow0 = list0.data.collections.find((c) => c.id === treeChildId);
  ok(childRow0 && childRow0.sortOrder > 0, "子分类带 sortOrder");

  // Membership rule: parents with children never take items directly (view-only aggregate); assign to leaves
  const parentReject = await api(`/api/collections/${treeChildId}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemIds: [red1Id] }),
  });
  ok(parentReject.status === 400, "母集（含子分类）拒绝直接归属");

  // Assigning to the grandchild accumulates subtree counts up the ancestor chain
  await api(`/api/collections/${treeGrandId}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemIds: [red1Id] }),
  });
  const list1 = await api("/api/collections");
  const aRow = list1.data.collections.find((c) => c.id === colA);
  const cRow = list1.data.collections.find((c) => c.id === treeChildId);
  const gRow = list1.data.collections.find((c) => c.id === treeGrandId);
  ok(gRow.itemCount === 1, "孙级直接计数 itemCount");
  ok(cRow.descendantCount === 1, "中间层子树计数累加");
  ok(aRow.itemCount === 1 && aRow.descendantCount === 2, "顶层 = 直接 + 全部后代");

  // Uncategorized in/out via collection=none: blue belongs to no collection right now
  const none0 = await api("/api/items?collection=none&pageSize=60");
  ok(none0.data.items.some((i) => i.id === blueId), "自由条目出现在未分类");
  // After assigning to the grandchild → gone from uncategorized
  await api(`/api/collections/${treeGrandId}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemIds: [blueId] }),
  });
  const none1 = await api("/api/items?collection=none&pageSize=60");
  ok(!none1.data.items.some((i) => i.id === blueId), "已归类条目不在未分类");
  // Removing from every collection (blue only belonged to the grandchild) → back to uncategorized
  await api(`/api/collections/${treeGrandId}/items?itemId=${blueId}`, {
    method: "DELETE",
  });
  const none2 = await api("/api/items?collection=none&pageSize=60");
  ok(none2.data.items.some((i) => i.id === blueId), "移出全部分类后回到未分类");
  const inScope = await api(`/api/items?collection=${treeGrandId}`);
  ok(
    inScope.data.total === 1 && inScope.data.items[0].id === red1Id,
    "分类范围查询命中归属条目"
  );

  // Subtree aggregation: a parent's scope includes all descendant items, deduped across memberships
  const inChild = await api(`/api/items?collection=${treeChildId}`);
  ok(
    inChild.data.total === 1 && inChild.data.items[0].id === red1Id,
    "父分类范围含孙级分类条目"
  );
  const inColA = await api(`/api/items?collection=${colA}`);
  ok(
    inColA.data.total === 1 && inColA.data.items[0].id === red1Id,
    "顶层分类范围含后代条目（同条目多归属去重）"
  );

  // Invalid collection → empty result
  const invalidScope = await api("/api/items?collection=99999");
  ok(invalidScope.data.total === 0 && invalidScope.data.items.length === 0, "无效 collection 返回空集");

  // Reparent cycle check: moving a collection under its own descendant → 400
  const cyc = await api(`/api/collections/${colA}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parentId: treeGrandId }),
  });
  ok(cyc.status === 400, "换父到自己的后代被拒（环校验）");
  const selfParent = await api(`/api/collections/${colA}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parentId: colA }),
  });
  ok(selfParent.status === 400, "把自己设为父分类被拒");

  // Sibling ordering: create a sibling placed before treeChild (sortOrder between parent and treeChild)
  const sib = await api("/api/collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "树测试次子级", parentId: colA }),
  });
  const sibId = sib.data.collection.id;
  const listBeforeSort = await api("/api/collections");
  const tcBefore = listBeforeSort.data.collections.find((c) => c.id === treeChildId);
  const sortResp = await api(`/api/collections/${sibId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sortOrder: tcBefore.sortOrder - 5 }),
  });
  ok(sortResp.status === 200, "同级排序更新");
  const listAfterSort = await api("/api/collections");
  const idxSib = listAfterSort.data.collections.findIndex((c) => c.id === sibId);
  const idxTc = listAfterSort.data.collections.findIndex((c) => c.id === treeChildId);
  ok(idxSib !== -1 && idxTc !== -1 && idxSib < idxTc, "列表按 sort_order 排序");

  // Deleting the middle collection promotes the grandchild one level
  const delChild = await api(`/api/collections/${treeChildId}`, { method: "DELETE" });
  ok(delChild.status === 200, "删除中间分类");
  const list3 = await api("/api/collections");
  // Truly deleted (not merely promoted): the removed collection must vanish from the list
  ok(!list3.data.collections.some((c) => c.id === treeChildId), "被删分类从列表消失");
  const g3 = list3.data.collections.find((c) => c.id === treeGrandId);
  ok(g3 && g3.parentId === colA, "删除后子分类提升一级");
  const stillThere = await api(`/api/items/${red1Id}`);
  ok(stillThere.status === 200, "删除分类后条目仍在库");

  // Drag ingest API: pageUrl omitted; a single failing URL does not affect the rest
  pageImages.set("drag1.png", await makePng(10, 200, 90));
  pageImages.set("drag2.png", await makePng(90, 10, 200));
  const dl = await api("/api/fetch/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      urls: [`${pageBase}/drag1.png`, `${pageBase}/missing.png`, `${pageBase}/drag2.png`],
    }),
  });
  ok(dl.status === 200 && dl.data.jobIds.length === 3, "无 pageUrl 批量采集建 3 个任务");
  const jobsDone = await poll(async () => {
    const r = await api(`/api/jobs?ids=${dl.data.jobIds.join(",")}`);
    return (r.data.jobs ?? []).every((j) => j.status === "success" || j.status === "failed")
      ? r.data.jobs
      : null;
  });
  ok(
    jobsDone &&
      jobsDone.filter((j) => j.status === "success").length === 2 &&
      jobsDone.some((j) => j.status === "failed"),
    "无 pageUrl 采集：2 成功 1 失败（单项失败不影响其余）"
  );
  const srcHit = await api("/api/items?q=" + encodeURIComponent("127.0.0.1"));
  // Without pageUrl there is no og title → title is null; match ingested items by sourceUrl
  ok(
    srcHit.data.items.filter((i) =>
      [`${pageBase}/drag1.png`, `${pageBase}/drag2.png`].includes(i.sourceUrl)
    ).length === 2,
    "无 pageUrl 采集入库（来源记录为图片直链）"
  );
  // Clean up the drag-ingested items
  for (const it of srcHit.data.items.filter((i) =>
    [`${pageBase}/drag1.png`, `${pageBase}/drag2.png`].includes(i.sourceUrl)
  )) {
    await api(`/api/items/${it.id}`, { method: "DELETE" });
  }
}

// ---------- Edit takes effect immediately + delete (DB and disk) ----------
{
  const edited = await api(`/api/items/${red1Id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "红色海报 hero" }),
  });
  ok(edited.status === 200, "编辑保存");

  const hit = await api(`/api/items?q=${encodeURIComponent("红色海报")}`);
  ok(hit.data.total === 1 && hit.data.items[0].id === red1Id, "编辑后搜索即时生效");
  const detail = await api(`/api/items/${red1Id}`);
  ok(detail.data.item.title === "红色海报 hero", "详情返回新标题");

  // Delete red1 (shares a content hash with the forced-saved red)
  const red1FileRel = decodeURIComponent(detail.data.item.fileUrl).replace("/api/files/", "");
  const absRedFile = path.join(dataDir, red1FileRel);
  ok(fs.existsSync(absRedFile), "删除前原图在磁盘");

  const del = await api(`/api/items/${red1Id}`, { method: "DELETE" });
  ok(del.status === 200, "删除条目");
  const gone = await api(`/api/items/${red1Id}`);
  ok(gone.status === 404, "删除后详情 404");
  ok(fs.existsSync(absRedFile), "同哈希兄弟条目仍在时磁盘原图保留（引用计数）");

  const wall = await api("/api/items?pageSize=60");
  ok(!wall.data.items.some((i) => i.id === red1Id), "删除后图墙不再出现");
  const colItems = await api(`/api/collections/${colA}/items`);
  ok(!colItems.data.items.some((i) => i.id === red1Id), "收藏集中级联移除");
  const tagsAfterRed = await api("/api/tags");
  const namesAfterRed = tagsAfterRed.data.tags.map((t) => t.name);
  ok(
    !namesAfterRed.includes("warm") && !namesAfterRed.includes("主角"),
    "条目删除后其独占标签从面板消失"
  );
}

// Deleting a unique-hash item removes its original and thumbnail from disk
{
  const all = await api("/api/items?pageSize=60");
  const yellow = all.data.items.find((i) => i.title === "yellow");
  await api(`/api/items/${yellow.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tags: ["临时标"] }),
  });
  const detail = await api(`/api/items/${yellow.id}`);
  const fileRel = decodeURIComponent(detail.data.item.fileUrl).replace("/api/files/", "");
  const thumbRel = decodeURIComponent(detail.data.item.thumbUrl).replace("/api/files/", "");
  const absOriginal = path.join(dataDir, fileRel);
  const absThumb = path.join(dataDir, thumbRel);
  ok(fs.existsSync(absOriginal) && fs.existsSync(absThumb), "删除前原图与缩略图在磁盘");

  const del = await api(`/api/items/${yellow.id}`, { method: "DELETE" });
  ok(del.status === 200, "删除唯一哈希条目");
  ok(!fs.existsSync(absOriginal) && !fs.existsSync(absThumb), "磁盘原图与缩略图一并清除");

  const tagsAfter = await api("/api/tags");
  const names = tagsAfter.data.tags.map((t) => t.name);
  ok(!names.includes("临时标"), "最后使用处移除后标签从面板消失");
}

// ---------- Web repo and aggregate search data layer ----------
{
  const fs = await import("node:fs");
  const path = await import("node:path");
  const relOf = (iconUrl) =>
    decodeURIComponent(iconUrl).replace("/api/files/", "");
  const absOf = (rel) => path.join(dataDir, rel);

  // Categories: create / duplicate name / rename
  const catA = await api("/api/web-categories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "走查分类甲" }),
  });
  const catB = await api("/api/web-categories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "走查分类乙" }),
  });
  ok(catA.status === 201 && catB.status === 201, "创建两个分类");
  const catAId = catA.data.category.id;
  const catBId = catB.data.category.id;

  const dupCat = await api("/api/web-categories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "走查分类甲" }),
  });
  ok(dupCat.status === 409, "同名分类被拒");

  const catRen = await api(`/api/web-categories/${catAId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "走查分类甲改" }),
  });
  const catList = await api("/api/web-categories");
  ok(
    catRen.status === 200 &&
      catList.data.categories.some((c) => c.name === "走查分类甲改"),
    "分类重命名生效"
  );

  // Sites: register / search template validation / bookmark
  const siteA = await api("/api/web-sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "走查站A",
      url: "https://a.example.com",
      categoryId: catAId,
      searchTemplate: "https://a.example.com/s?q={query}",
    }),
  });
  ok(siteA.status === 201, "登记带模板站点");
  const siteAId = siteA.data.site.id;

  const badTpl = await api("/api/web-sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "坏模板站",
      url: "https://bad.example.com",
      searchTemplate: "https://bad.example.com/s?q=abc",
    }),
  });
  ok(badTpl.status === 422, "模板缺 {query} 占位符被拒");

  const bookmark = await api("/api/web-sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "走查书签",
      url: "https://b.example.com",
    }),
  });
  ok(
    bookmark.status === 201 && bookmark.data.site.searchTemplate === null,
    "无模板站点保存为书签"
  );
  const bookmarkId = bookmark.data.site.id;

  // Icons: upload / content-addressed reuse / ref-count cleanup
  const iconPng = await makePng(210, 80, 160);
  const upIcon = async (siteId, name) => {
    const fd = new FormData();
    fd.append("file", fileBlob(iconPng, "image/png"), name);
    return api(`/api/web-sites/${siteId}/icon`, { method: "POST", body: fd });
  };
  const iconA = await upIcon(siteAId, "a.png");
  ok(iconA.status === 200 && iconA.data.iconUrl, "站点 A 上传 icon");
  const iconRel = relOf(iconA.data.iconUrl);
  const iconResp = await fetch(`${BASE}${iconA.data.iconUrl}`);
  ok(
    iconResp.status === 200 &&
      iconResp.headers.get("content-type") === "image/webp",
    "icon 经静态服务可访问（webp）"
  );

  const iconB = await upIcon(bookmarkId, "b.png");
  ok(relOf(iconB.data.iconUrl) === iconRel, "同图 icon 复用同一文件（内容寻址）");

  await api(`/api/web-sites/${siteAId}`, { method: "DELETE" });
  ok(fs.existsSync(absOf(iconRel)), "删除一处引用后 icon 文件保留");
  await api(`/api/web-sites/${bookmarkId}`, { method: "DELETE" });
  ok(!fs.existsSync(absOf(iconRel)), "最后一处引用删除后 icon 文件清除");

  // Removing an icon restores the text placeholder
  const siteC = await api("/api/web-sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "走查站C",
      url: "https://c.example.com",
      categoryId: catAId,
      searchTemplate: "https://c.example.com/find?q={query}",
    }),
  });
  const siteCId = siteC.data.site.id;
  const iconC = await upIcon(siteCId, "c.png");
  const iconCRel = relOf(iconC.data.iconUrl);
  const rmIcon = await api(`/api/web-sites/${siteCId}/icon`, {
    method: "DELETE",
  });
  const siteCAfter = (
    await api(`/api/web-sites?categoryId=${catAId}`)
  ).data.sites.find((s) => s.id === siteCId);
  ok(
    rmIcon.status === 200 &&
      siteCAfter.iconUrl === null &&
      !fs.existsSync(absOf(iconCRel)),
    "移除 icon 恢复无图标态且文件清除"
  );

  // Category filter / uncategorized filter (API shape)
  const inCatA = await api(`/api/web-sites?categoryId=${catAId}`);
  ok(inCatA.data.sites.length === 1, "按分类过滤站点列表");
  const inUnc = await api("/api/web-sites?categoryId=uncategorized");
  ok(inUnc.data.sites.length === 0, "未分类过滤（当前为空）");

  // Move between categories; deleting a category turns its sites uncategorized
  const move = await api(`/api/web-sites/${siteCId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ categoryId: catBId }),
  });
  ok(move.status === 200 && move.data.site.categoryId === catBId, "站点换分类");

  const delCatB = await api(`/api/web-categories/${catBId}`, {
    method: "DELETE",
  });
  const siteAfter = (await api("/api/web-sites")).data.sites.find(
    (s) => s.id === siteCId
  );
  ok(
    delCatB.status === 200 && siteAfter.categoryId === null,
    "删除分类后站点转入「未分类」"
  );

  // Clean up this round's sites and categories (icon files go with the last reference)
  await api(`/api/web-sites/${siteCId}`, { method: "DELETE" });
  const delCatA = await api(`/api/web-categories/${catAId}`, {
    method: "DELETE",
  });
  const catsLeft = await api("/api/web-categories");
  ok(
    delCatA.status === 200 &&
      !catsLeft.data.categories.some((c) => c.id === catAId),
    "走查分类清空（本轮新建分类已删）"
  );
}

// ---------- Tag colors/groups/browse/bulk tagging + collection icons and accent colors ----------
{
  const s1 = await makePng(10, 20, 30);
  const s2 = await makePng(200, 100, 50);
  const s3 = await makePng(5, 120, 80);
  const sfd = new FormData();
  sfd.append("files", fileBlob(s1, "image/png"), "st-a.png");
  sfd.append("files", fileBlob(s2, "image/png"), "st-b.png");
  sfd.append("files", fileBlob(s3, "image/png"), "st-c.png");
  const sup = await api("/api/items/upload", { method: "POST", body: sfd });
  const sidMap = Object.fromEntries(
    (sup.data?.results ?? []).map((r) => [r.filename, r.itemId])
  );
  const sidA = sidMap["st-a.png"];
  const sidB = sidMap["st-b.png"];
  const sidC = sidMap["st-c.png"];
  ok(sidA && sidB && sidC, "标签走查：3 张样张入库");

  const json = (body) => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  // 1) bulk-tags: auto-creates missing tags; updated = items actually changed
  const bt1 = await api(
    "/api/items/bulk-tags",
    json({ itemIds: [sidA, sidB, sidC], add: ["走查红", "走查蓝"] })
  );
  ok(bt1.status === 200 && bt1.data.updated === 3, "bulk-tags 添加：3 项全更新");
  // Idempotent: re-adding an existing tag → no change
  const bt2 = await api("/api/items/bulk-tags", json({ itemIds: [sidA], add: ["走查红"] }));
  ok(bt2.status === 200 && bt2.data.updated === 0, "bulk-tags 幂等：已含不重复计数");
  // Edge cases: empty itemIds / over limit / add+remove name clash / no-op
  const btBad1 = await api("/api/items/bulk-tags", json({ itemIds: [], add: ["x"] }));
  const btBad2 = await api(
    "/api/items/bulk-tags",
    json({ itemIds: Array.from({ length: 501 }, (_, i) => i + 1), add: ["x"] })
  );
  const btBad3 = await api("/api/items/bulk-tags", json({ itemIds: [sidA], add: ["x"], remove: ["x"] }));
  const btBad4 = await api("/api/items/bulk-tags", json({ itemIds: [sidA] }));
  ok(
    btBad1.status === 400 && btBad2.status === 400 && btBad3.status === 400 && btBad4.status === 400,
    "bulk-tags 非法请求全 400（空/超500/撞名/无操作）"
  );
  // Nonexistent item ids are skipped without error
  const btSkip = await api("/api/items/bulk-tags", json({ itemIds: [999999], add: ["走查红"] }));
  ok(btSkip.status === 200 && btSkip.data.updated === 0, "bulk-tags：不存在条目跳过");

  // 2) tags GET: objects carry color/groupId/sortOrder; item lists carry {id,name,color}
  const tg0 = await api("/api/tags");
  const zHong = (tg0.data.tags ?? []).find((t) => t.name === "走查红");
  const zLan = (tg0.data.tags ?? []).find((t) => t.name === "走查蓝");
  ok(
    zHong && zLan && "color" in zHong && "groupId" in zHong && "sortOrder" in zHong,
    "tags GET 携带 color/groupId/sortOrder 字段"
  );
  const listA = await api(`/api/items?q=st-a`);
  const tagOfA = (listA.data.items ?? [])[0]?.tags ?? [];
  ok(
    tagOfA.length === 2 && tagOfA.every((t) => typeof t === "object" && "id" in t && "color" in t),
    "items 列表 tags 元素为 {id,name,color} 对象数组"
  );

  // 3) PATCH color: valid set, invalid 400, null clears
  const c1 = await api("/api/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: zHong.id, color: "#F87171" }),
  });
  const c1back = await api("/api/tags");
  ok(
    c1.status === 200 &&
      (c1back.data.tags ?? []).find((t) => t.id === zHong.id)?.color === "#f87171",
    "PATCH 标签颜色生效（大小写归一）"
  );
  const c2 = await api("/api/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: zHong.id, color: "#123456" }),
  });
  ok(c2.status === 400, "色板外颜色 400");
  await api("/api/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: zHong.id, color: null }),
  });
  const c3back = await api("/api/tags");
  ok(
    (c3back.data.tags ?? []).find((t) => t.id === zHong.id)?.color === null,
    "PATCH color=null 清除颜色"
  );

  // 4) Group CRUD: create/duplicate/rename/GET itemCount/no nesting (flat, no parent concept)
  const g1 = await api("/api/tag-groups", json({ name: "走查组" }));
  ok(g1.status === 201 && g1.data.group?.id, "建标签组 201");
  const gid = g1.data.group.id;
  const g2 = await api("/api/tag-groups", json({ name: "走查组" }));
  ok(g2.status === 409, "重名组 409");
  const gp = await api(`/api/tag-groups/${gid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "走查组2" }),
  });
  ok(gp.status === 200 && gp.data.group?.name === "走查组2", "组重命名生效");
  const glist = await api("/api/tag-groups");
  const gRow = (glist.data.groups ?? []).find((g) => g.id === gid);
  ok(gRow && !("parentId" in gRow) && gRow.itemCount === 0, "组无 parent 字段（一层约束）、itemCount 初始 0");

  // 5) Move to group: PATCH groupId; invalid 400; null removes from group
  const mv1 = await api("/api/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: zHong.id, groupId: gid }),
  });
  ok(mv1.status === 200, "标签挂组生效");
  const mv2 = await api("/api/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: zHong.id, groupId: 999999 }),
  });
  ok(mv2.status === 400, "无效 groupId 400");
  // A also carries the second tag so tag= group union and tags= AND combos can be tested
  const mv3 = await api("/api/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: zLan.id, groupId: gid }),
  });
  ok(mv3.status === 200, "第二标签挂组");

  // 6) tag= browse: single tag / group union / invalid id / AND with tags=
  const t1 = await api(`/api/items?tag=${zHong.id}`);
  ok(t1.data.total === 3, "tag=单标签：3 项（红已批量打全）");
  const t2 = await api(`/api/items?tag=${gid}`);
  ok(t2.data.total === 3, "tag=组并集：红∪蓝 = 3 项");
  const t3 = await api("/api/items?tag=999999");
  ok(t3.status === 200 && t3.data.total === 0, "tag=无效 id 空集");
  // tags= AND after group union: results must also contain the tag → same set as the union
  const t4 = await api(`/api/items?tag=${gid}&tags=${encodeURIComponent("走查红")}`);
  ok(t4.data.total === 3, "tag= 与 tags= AND 组合：交集正确");
  // Scope exclusivity fallback: tag wins over collection
  const t5 = await api(`/api/items?tag=${gid}&collection=999999`);
  ok(t5.data.total === 3, "tag= 与 collection= 同时给：tag 优先");

  // 7) Dissolve group: DELETE releases tags back to top level, tags kept
  const gd = await api(`/api/tag-groups/${gid}`, { method: "DELETE" });
  ok(gd.status === 200 && gd.data.releasedTags === 2, "解散组：释放 2 个标签");
  const afterGd = await api("/api/tags");
  ok(
    (afterGd.data.tags ?? []).filter((t) => t.name === "走查红" || t.name === "走查蓝")
      .every((t) => t.groupId === null),
    "解散后组内标签回顶层（groupId null），标签保留"
  );
  const gd404 = await api(`/api/tag-groups/${gid}`, { method: "DELETE" });
  ok(gd404.status === 404, "重复删除组 404");

  // 8) Rename-collision merge: the surviving tag keeps its color and grouping
  const mA = await api("/api/items/bulk-tags", json({ itemIds: [sidA], add: ["走查重A"] }));
  const tgA = await api("/api/tags");
  const mergeTarget = (tgA.data.tags ?? []).find((t) => t.name === "走查重A");
  await api("/api/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: mergeTarget.id, color: "#60a5fa", groupId: null }),
  });
  const mB = await api("/api/items/bulk-tags", json({ itemIds: [sidB], add: ["走查重B"] }));
  const tgB = await api("/api/tags");
  const mergeSrc = (tgB.data.tags ?? []).find((t) => t.name === "走查重B");
  const mg = await api("/api/tags", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: mergeSrc.id, name: "走查重A" }),
  });
  ok(mg.status === 200 && mg.data.mergedInto === mergeTarget.id, "重命名撞名合并到已存在标签");
  const mgBack = await api("/api/tags");
  const merged = (mgBack.data.tags ?? []).find((t) => t.name === "走查重A");
  ok(
    merged && merged.id === mergeTarget.id && merged.color === "#60a5fa",
    "合并后存活标签颜色保留、消失标签不复存在"
  );
  const mgItem = await api(`/api/items?q=st-b`);
  ok(
    (mgItem.data.items ?? [])[0]?.tags.some((t) => t.id === mergeTarget.id),
    "合并后 B 条目标签指向存活标签"
  );

  // 9) Delete tag: item associations removed and gone from the panel
  const dt = await api("/api/tags", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: mergeTarget.id }),
  });
  ok(dt.status === 200, "删除标签 200");
  const dtBack = await api("/api/tags");
  ok(
    !(dtBack.data.tags ?? []).some((t) => t.name === "走查重A"),
    "删除后面板消失"
  );
  const dtItem = await api(`/api/items?q=st-a`);
  ok(
    !(dtItem.data.items ?? [])[0]?.tags.some((t) => t.name === "走查重A"),
    "删除标签后条目关联同步解除"
  );
  const dt404 = await api("/api/tags", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: mergeTarget.id }),
  });
  ok(dt404.status === 404, "重复删除标签 404");

  // Region annotations: CRUD / validation / search hits / separate from the tag system
  {
    const r1 = await api(`/api/items/${sidA}/regions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "走查区域甲", x: 0.1, y: 0.2, w: 0.3, h: 0.4 }),
    });
    ok(
      r1.status === 201 && r1.data.region?.label === "走查区域甲",
      "区域创建 201 回读"
    );
    const r1Back = await api(`/api/items/${sidA}/regions`);
    ok(
      (r1Back.data.regions ?? []).some(
        (r) => r.label === "走查区域甲" && r.x === 0.1 && r.w === 0.3
      ),
      "区域 GET 坐标一致"
    );
    // Out-of-range coordinates clamp to 0-1
    const r2 = await api(`/api/items/${sidA}/regions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "走查区域乙", x: 1.2, y: -0.2, w: 2, h: 3 }),
    });
    ok(
      r2.status === 201 && r2.data.region?.x === 1 && r2.data.region?.y === 0,
      "越界坐标 clamp 到边界"
    );
    const bad1 = await api(`/api/items/${sidA}/regions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "   ", x: 0, y: 0, w: 0.1, h: 0.1 }),
    });
    const bad2 = await api(`/api/items/${sidA}/regions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "x", x: "abc", y: 0, w: 0.1, h: 0.1 }),
    });
    const bad3 = await api(`/api/items/${sidA}/regions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "x", x: 0, y: 0, w: 0, h: 0.1 }),
    });
    ok(
      bad1.status === 400 && bad2.status === 400 && bad3.status === 400,
      "空名/非数字坐标/零宽 400"
    );
    const bad404 = await api("/api/items/999999/regions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "x", x: 0, y: 0, w: 0.1, h: 0.1 }),
    });
    ok(bad404.status === 404, "条目不存在 404");
    const rp = await api(`/api/items/${sidA}/regions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        regionId: r1.data.region.id,
        label: "走查区域甲改",
      }),
    });
    ok(rp.status === 200, "区域改名 200");
    // Search hits + multi-word AND
    const s1 = await api(`/api/items?q=${encodeURIComponent("走查区域甲改")}`);
    ok(
      (s1.data.items ?? []).some((i) => i.id === sidA),
      "区域名命中条目"
    );
    const s2 = await api(
      `/api/items?q=${encodeURIComponent("走查区域甲改 st-a")}`
    );
    ok(
      s2.data.total === 1 && (s2.data.items ?? [])[0]?.id === sidA,
      "区域名与标题多词 AND"
    );
    const s3 = await api(
      `/api/items?q=${encodeURIComponent("走查区域甲改 稀有词xyz")}`
    );
    ok(s3.data.total === 0, "AND 任一词无命中则不出现");
    // Separate from tags: excluded from /api/tags and item tag lists
    const tgRegions = await api("/api/tags");
    ok(
      !(tgRegions.data.tags ?? []).some((t) => t.name.includes("走查区域")),
      "区域名不进标签面板"
    );
    const itemRegionsBack = await api(`/api/items?q=st-a`);
    ok(
      !(itemRegionsBack.data.items ?? [])[0]?.tags?.some((t) =>
        t.name.includes("走查区域")
      ),
      "区域名不进条目标签列表"
    );
    // Deleted regions disappear and no longer match searches
    const rd1 = await api(
      `/api/items/${sidA}/regions?regionId=${r1.data.region.id}`,
      { method: "DELETE" }
    );
    await api(`/api/items/${sidA}/regions?regionId=${r2.data.region.id}`, {
      method: "DELETE",
    });
    const rdBack = await api(`/api/items/${sidA}/regions`);
    ok(
      rd1.status === 200 && (rdBack.data.regions ?? []).length === 0,
      "区域删除后消失"
    );
    const s4 = await api(`/api/items?q=${encodeURIComponent("走查区域甲改")}`);
    ok(s4.data.total === 0, "删除后不再命中搜索");
  }

  // Tag ordering persists / moving groups carries order / group ordering persists
  {
    await api("/api/items/bulk-tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemIds: [sidA], add: ["走查排序甲"] }),
    });
    await api("/api/items/bulk-tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemIds: [sidA], add: ["走查排序乙"] }),
    });
    const st0 = await api("/api/tags");
    const tagA = (st0.data.tags ?? []).find((t) => t.name === "走查排序甲");
    const tagB = (st0.data.tags ?? []).find((t) => t.name === "走查排序乙");
    const gNew = await api("/api/tag-groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "走查排序组" }),
    });
    const gidNew = gNew.data.group?.id;
    // Move to a group carrying order (one PATCH with both groupId and sortOrder)
    await api("/api/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: tagB.id, groupId: gidNew, sortOrder: 5 }),
    });
    const st1 = await api("/api/tags");
    const b1 = (st1.data.tags ?? []).find((t) => t.id === tagB.id);
    ok(
      b1?.groupId === gidNew && b1?.sortOrder === 5,
      "标签换组带排序回读一致"
    );
    // Sibling order persists
    await api("/api/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: tagA.id, sortOrder: 20 }),
    });
    const st2 = await api("/api/tags");
    ok(
      (st2.data.tags ?? []).find((t) => t.id === tagA.id)?.sortOrder === 20,
      "标签排序持久回读"
    );
    // Group order persists
    const gNew2 = await api("/api/tag-groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "走查排序组二" }),
    });
    const gidNew2 = gNew2.data.group?.id;
    await api(`/api/tag-groups/${gidNew2}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sortOrder: 99 }),
    });
    const ggBack = await api("/api/tag-groups");
    ok(
      (ggBack.data.groups ?? []).find((g) => g.id === gidNew2)?.sortOrder === 99,
      "组排序持久回读"
    );
    // Clean up leftover tags and groups
    for (const id of [tagA.id, tagB.id]) {
      await api("/api/tags", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
    }
    await api(`/api/tag-groups/${gidNew}`, { method: "DELETE" });
    await api(`/api/tag-groups/${gidNew2}`, { method: "DELETE" });
  }

  // 10) Collection icon/color: set on POST, read back on GET, invalid PATCH 400, null clears
  const col1 = await api(
    "/api/collections",
    json({ name: "走查标记分类", icon: "palette", color: "#4ade80" })
  );
  ok(col1.status === 201 && col1.data.collection?.icon === "palette" && col1.data.collection?.color === "#4ade80", "分类创建带 icon/color");
  const colId = col1.data.collection.id;
  const colBack = await api("/api/collections");
  const colRow = (colBack.data.collections ?? []).find((c) => c.id === colId);
  ok(colRow && colRow.icon === "palette" && colRow.color === "#4ade80", "GET 回读 icon/color");
  const colBad1 = await api(`/api/collections/${colId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ icon: "bogus" }),
  });
  const colBad2 = await api(`/api/collections/${colId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ color: "#123456" }),
  });
  ok(colBad1.status === 400 && colBad2.status === 400, "非法 icon/color 400");
  await api(`/api/collections/${colId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ icon: null, color: null }),
  });
  const colBack2 = await api("/api/collections");
  const colRow2 = (colBack2.data.collections ?? []).find((c) => c.id === colId);
  ok(colRow2 && colRow2.icon === null && colRow2.color === null, "icon/color null 清除回默认");
  await api(`/api/collections/${colId}`, { method: "DELETE" });

  // 11) Cleanup: sample items and walk-through tags (orphan cleanup removes unreferenced tags)
  for (const id of [sidA, sidB, sidC]) {
    await api(`/api/items/${id}`, { method: "DELETE" });
  }
  const tgEnd = await api("/api/tags");
  ok(
    !(tgEnd.data.tags ?? []).some((t) => t.name.startsWith("走查")),
    "走查标签随条目删除被孤儿清理"
  );
}

// ---------- Teardown: delete all items and collections, restore an empty DB ----------
{
  for (;;) {
    const pageData = await api("/api/items?pageSize=60");
    const rows = pageData.data.items ?? [];
    if (rows.length === 0) break;
    for (const r of rows) await api(`/api/items/${r.id}`, { method: "DELETE" });
  }
  const cols = await api("/api/collections");
  for (const c of cols.data.collections ?? []) {
    await api(`/api/collections/${c.id}`, { method: "DELETE" });
  }
  const colLeft = await api("/api/collections");
  ok((colLeft.data.collections ?? []).length === 0, "清场后分类清空");
  // Web repo: delete sites first (icons cleaned with references), then categories
  const wSites = await api("/api/web-sites");
  for (const s of wSites.data.sites ?? []) {
    await api(`/api/web-sites/${s.id}`, { method: "DELETE" });
  }
  const wCats = await api("/api/web-categories");
  for (const c of wCats.data.categories ?? []) {
    await api(`/api/web-categories/${c.id}`, { method: "DELETE" });
  }
  const wLeft = await api("/api/web-categories");
  ok(
    (wLeft.data.categories ?? []).length === 0 &&
      wLeft.data.uncategorizedCount === 0,
    "清场后网页仓库为空"
  );
  const final = await api("/api/items");
  ok(final.data.total === 0, "清场完成，恢复空库");
  const finalTags = await api("/api/tags");
  ok((finalTags.data.tags ?? []).length === 0, "清场后标签面板为空（孤儿清理闭环）");
}

server.close();
fs.rmSync(staticRoot, { recursive: true, force: true });

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails === 0 ? 0 : 1);
