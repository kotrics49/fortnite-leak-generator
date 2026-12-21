const API_URL = "https://fortnite-api.com/v2/shop?language=en";
const $ = (id) => document.getElementById(id);

// ---- Beállítások ---------------------------------------------------------
// A mentett kép mérete (TikTok álló: 1080 x 1350).
const CANVAS_W = 1080;
const CANVAS_H = 1350;

const MARGIN = 24;   // külső margó
const GAP = 6;       // rés a kártyák között
const MAX_UNIT = 240; // egy "kocka" max. mérete (kevés tárgynál se legyenek óriásiak)

// Bundle-képek: honnan jöjjön a bundle kártya képe?
//  "auto"   - a bundle saját képe; ha az valószínűleg hiányos (a név nem
//             "... Bundle", vagy egyezik egy tag nevével), a tagok képeiből
//             állítjuk össze
//  "always" - minden bundle a tagok képeiből készül
//  "shop"   - mindig a bundle saját képe
const BUNDLE_MODE = "auto";

// A bundle tartalma (skin, tárgyak) külön kártyán is megjelenjen mellette?
const SHOW_BUNDLE_CONTENTS = true;

let cosmetics = [];

function setMessage(text, bad = false) {
  $("message").textContent = text;
  $("message").style.color = bad ? "#ff9a9a" : "#9ba5bb";
}

// ---- Segédek az API-adatokhoz --------------------------------------------
// Kis-/nagybetű-független kulcskeresés (pl. Background / background)
function pick(obj, name) {
  if (!obj) return undefined;
  const key = Object.keys(obj).find(
    k => k.toLowerCase() === name.toLowerCase()
  );
  return key ? obj[key] : undefined;
}

function parseHex(value) {
  if (!value) return null;
  const hex = String(value).replace("#", "").slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;

  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16)
  ];
}

// Az eredeti shop-megjelenés adatai egy ajánlatból:
//  - bgImage:    a shop csempe háttérképe (ha van)
//  - offerImage: a shop saját renderje a csempéhez (átlátszó PNG)
//  - bgColors:   a shop háttérszínei
function getVisuals(entry, allowOffer) {
  const asset = entry.newDisplayAsset;
  const instances = asset?.materialInstances || [];

  const mi =
    instances.find(
      m => pick(m.images, "Background") || pick(m.images, "OfferImage")
    ) || instances[0];

  const images = mi?.images || {};
  const matColors = mi?.colors || {};

  const bgImage = pick(images, "Background") || "";

  const offerImage = allowOffer
    ? pick(images, "OfferImage") ||
      asset?.renderImages?.[0]?.image ||
      ""
    : "";

  const colorList = [
    parseHex(pick(matColors, "Background_Color_A")),
    parseHex(pick(matColors, "Background_Color_B")),
    parseHex(pick(matColors, "FallOff_Color"))
  ].filter(Boolean);

  const shop = entry.colors || {};
  const shopList = [shop.color1, shop.color2, shop.color3]
    .map(parseHex)
    .filter(Boolean);

  return {
    bgImage,
    offerImage,
    bgColors: colorList.length >= 2 ? colorList : shopList
  };
}

// ---- Adatfeldolgozás ----------------------------------------------------
function normalize(data) {
  const entries = data?.data?.entries || [];

  if (!entries.length) {
    throw new Error("Nem találhatók Item Shop ajánlatok.");
  }

  const itemGroups = [
    "brItems", "tracks", "instruments", "cars",
    "legoKits", "beans", "jamTracks"
  ];

  function getColor(item) {
    const rarity = (item.rarity?.value || "common").toLowerCase();
    const series = (item.series?.value || "").toLowerCase();

    if (series.includes("marvel")) return "#d52d43";
    if (series.includes("dc")) return "#2774c9";
    if (series.includes("icon")) return "#e7a3d8";
    if (series.includes("gaming")) return "#d4a2e8";

    const colors = {
      common: "#a0a0a0",
      uncommon: "#55aa44",
      rare: "#35a9ed",
      epic: "#a34be8",
      legendary: "#e99532",
      mythic: "#e8bd35"
    };

    return colors[rarity] || "#64748b";
  }

  function collectItems(entry) {
    const all = [];
    for (const group of itemGroups) {
      all.push(...(entry[group] || []));
    }
    return all;
  }

  // Önálló ajánlatok: itt van a tárgy saját shop-háttere és renderje
  const ownEntryByItemId = new Map();

  for (const entry of entries) {
    if (entry.bundle) continue;

    const items = collectItems(entry);

    for (const item of items) {
      if (!item.id || ownEntryByItemId.has(item.id)) continue;
      ownEntryByItemId.set(item.id, {
        entry,
        single: items.length === 1
      });
    }
  }

  const result = [];
  const added = new Set();

  function pushItem(item, fallbackEntry, groupId) {
    if (!item.id || added.has(item.id)) return;

    const image =
      item.images?.featured ||
      item.images?.icon ||
      item.albumArt ||
      "";

    if (!image || !item.name) return;

    added.add(item.id);

    const own = ownEntryByItemId.get(item.id);
    const entry = own?.entry || fallbackEntry;
    const visuals = getVisuals(entry, own ? own.single : false);

    result.push({
      id: item.id,
      groupId,
      name: item.name,
      image,
      offerImage: visuals.offerImage,
      bgImage: visuals.bgImage,
      bgColors: visuals.bgColors,
      color: getColor(item),
      parts: null,
      isBundle: false,
      isSkin: (item.type?.value || "").toLowerCase() === "outfit"
    });
  }

  // 1. lépés: bundle-ök (+ a tartalmuk, egymás mellett)
  for (const entry of entries) {
    if (!entry.bundle) continue;

    const bundle = entry.bundle;
    const allItems = collectItems(entry);
    const firstItem = allItems[0];
    const visuals = getVisuals(entry, true);

    // Bundle-tagok képei: összeállított képhez, ha a bundle saját képe
    // nyilvánvalóan hiányos
    const parts = allItems
      .map(it => ({
        name: it.name || "",
        image: it.images?.featured || it.images?.icon || it.albumArt || "",
        isSkin: (it.type?.value || "").toLowerCase() === "outfit"
      }))
      .filter(p => p.image);

    const bundleName = (bundle.name || "").trim().toLowerCase();

    const nameMatchesPart = parts.some(
      p => p.name.trim().toLowerCase() === bundleName
    );

    // Az "X Bundle" nevű csomagok képe általában teljes, a "Bundle" szó
    // nélküli neveké (pl. "Lois Griffin") gyakran csak a skint mutatja.
    const looksIncomplete =
      nameMatchesPart || !bundleName.includes("bundle");

    const compose =
      parts.length >= 2 &&
      (BUNDLE_MODE === "always" ||
        (BUNDLE_MODE === "auto" && looksIncomplete));

    // A bundle saját képe az elsődleges (skinnel és tárgyakkal együtt)
    const image =
      bundle.image ||
      visuals.offerImage ||
      firstItem?.images?.featured ||
      firstItem?.images?.icon ||
      "";

    if (!image) continue;

    const groupId = String(entry.offerId || bundle.name);
    if (added.has("bundle:" + groupId)) continue;
    added.add("bundle:" + groupId);

    result.push({
      id: groupId,
      groupId,
      name: bundle.name || "Bundle",
      image,
      offerImage: "",
      bgImage: visuals.bgImage,
      bgColors: visuals.bgColors,
      color: firstItem ? getColor(firstItem) : "#a34be8",
      parts: compose ? parts : null,
      isBundle: true,
      isSkin: false
    });

    for (const item of allItems) {
      if (SHOW_BUNDLE_CONTENTS) {
        pushItem(item, entry, groupId);
      } else if (item.id) {
        added.add(item.id);
      }
    }
  }

  // 2. lépés: önálló tárgyak
  for (const entry of entries) {
    if (entry.bundle) continue;

    for (const item of collectItems(entry)) {
      pushItem(item, entry, null);
    }
  }

  if (!result.length) {
    throw new Error("Nem sikerült feldolgozni a shop ajánlatait.");
  }

  return result;
}

function renderList() {
  const root = $("items");
  root.classList.remove("empty");
  root.innerHTML = "";

  if (!cosmetics.length) {
    root.textContent = "Nincsenek megjeleníthető tárgyak.";
    return;
  }

  cosmetics.forEach(item => {
    const el = document.createElement("article");
    el.className = "item";

    const img = document.createElement("img");
    img.src = item.image;
    img.alt = item.name;
    img.loading = "lazy";

    const info = document.createElement("div");
    const name = document.createElement("div");
    name.className = "item-name";
    name.textContent = item.name;

    info.append(name);
    el.append(img, info);
    root.append(el);
  });
}

async function fetchCosmetics() {
  $("fetchBtn").disabled = true;
  $("status").textContent = "LEKÉRÉS…";
  setMessage("Az aktuális Item Shop lekérése…");

  try {
    const res = await fetch(API_URL, {
      headers: { Accept: "application/json" }
    });

    if (!res.ok) {
      throw new Error(`API-hiba: ${res.status}`);
    }

    const json = await res.json();
    const allCosmetics = normalize(json);

    const storageKey = "fortniteShopDailyHistory";
    const today = new Date().toLocaleDateString("sv-SE");

    let saved = JSON.parse(
      localStorage.getItem(storageKey) || "null"
    );

    if (!saved || saved.date !== today) {
      const previousIds = new Set(saved?.ids || []);

      const newItems = saved
        ? allCosmetics.filter(
            item => !previousIds.has(String(item.id))
          )
        : allCosmetics;

      saved = {
        date: today,
        ids: allCosmetics.map(item => String(item.id)),
        newIds: newItems.map(item => String(item.id))
      };

      localStorage.setItem(storageKey, JSON.stringify(saved));
    }

    const newIds = new Set(saved.newIds || []);

    // Új bundle esetén a tartalma is megjelenik mellette,
    // akkor is, ha egy tárgy korábban már szerepelt a shopban.
    cosmetics = allCosmetics.filter(item =>
      newIds.has(String(item.id)) ||
      (!item.isBundle && item.groupId && newIds.has(String(item.groupId)))
    );

    $("totalCount").textContent = cosmetics.length;
    $("outfitCount").textContent =
      cosmetics.filter(i => i.isSkin).length;
    $("otherCount").textContent =
      cosmetics.filter(i => !i.isSkin && !i.isBundle).length;

    $("updated").textContent =
      "Frissítve: " + new Date().toLocaleString("hu-HU");

    renderList();

    $("generateBtn").disabled = false;
    $("status").textContent = "ONLINE";

    setMessage(
      `${cosmetics.length} tárgy érkezett az aktuális Item Shopból.`
    );
  } catch (err) {
    $("status").textContent = "HIBA";
    setMessage(err.message, true);
  } finally {
    $("fetchBtn").disabled = false;
  }
}

// ---- Képek --------------------------------------------------------------
function loadImage(url) {
  return new Promise(resolve => {
    if (!url) return resolve(null);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// ---- Színsegédek --------------------------------------------------------
// amount > 0: világosítás, amount < 0: sötétítés
function shade(rgb, amount) {
  const target = amount >= 0 ? 255 : 0;
  const t = Math.abs(amount);

  const mixed = rgb.map(c => Math.round(c + (target - c) * t));
  return `rgb(${mixed[0]},${mixed[1]},${mixed[2]})`;
}

function rgbString(rgb) {
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

function fallbackRgb(item) {
  return parseHex(item.color) || [100, 116, 139];
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---- Elrendezés: sávok négyzet alakú egységekkel -------------------------
// Egy sáv 2 egység magas, minden egység négyzet.
//  - bundle: 2x2 kártya, mellette a tartalma
//  - skin:   1x2 magas kártya
//  - egyéb tárgy / emote: 1x1 kocka, kettesével egymás fölött
//    (páratlan marad: 1x2)
function packMembers(list) {
  const skins = list.filter(i => i.isSkin);
  const others = list.filter(i => !i.isSkin);

  const cols = skins.map(s => ({
    units: 1,
    tiles: [{ item: s, h: 2 }]
  }));

  for (let i = 0; i < others.length; i += 2) {
    if (i + 1 < others.length) {
      cols.push({
        units: 1,
        tiles: [
          { item: others[i], h: 1 },
          { item: others[i + 1], h: 1 }
        ]
      });
    } else {
      cols.push({ units: 1, tiles: [{ item: others[i], h: 2 }] });
    }
  }

  return cols;
}

function buildColumns(items) {
  const groups = new Map();
  const standalone = [];

  for (const it of items) {
    if (it.isBundle) groups.set(it.groupId, { bundle: it, members: [] });
  }

  for (const it of items) {
    if (it.isBundle) continue;

    const g = it.groupId && groups.get(it.groupId);
    if (g) g.members.push(it);
    else standalone.push(it);
  }

  const groupCols = [...groups.values()].map(g => [
    { units: 2, tiles: [{ item: g.bundle, h: 2 }] },
    ...packMembers(g.members)
  ]);

  // A nagyobb csoportok kerülnek előre (jobb kiegyensúlyozás)
  const groupUnits = cols => cols.reduce((n, c) => n + c.units, 0);
  groupCols.sort((a, b) => groupUnits(b) - groupUnits(a));

  const freeCols = packMembers(standalone);

  return { groupCols, freeCols };
}

function assignBands(groupCols, freeCols, bandCount) {
  const bands = Array.from({ length: bandCount }, () => ({
    cols: [],
    w: 0
  }));

  const shortest = () =>
    bands.reduce((a, b) => (b.w < a.w ? b : a));

  // A bundle-csoportok egyben maradnak...
  for (const cols of groupCols) {
    const band = shortest();
    for (const c of cols) {
      band.cols.push(c);
      band.w += c.units;
    }
  }

  // ...az önálló tárgyak kiegyenlítik a sávok hosszát.
  for (const c of freeCols) {
    const band = shortest();
    band.cols.push(c);
    band.w += c.units;
  }

  return bands.filter(b => b.cols.length);
}

// Kiválasztja a sávok számát úgy, hogy a kocka (u) a lehető legnagyobb
// legyen, de minden elférjen a vásznon.
function createBandLayout(items, W, H) {
  const { groupCols, freeCols } = buildColumns(items);

  const totalCols =
    groupCols.reduce((n, g) => n + g.length, 0) + freeCols.length;

  const availW = W - MARGIN * 2;
  const availH = H - MARGIN * 2;

  let best = null;

  for (let b = 1; b <= 16 && b <= totalCols; b++) {
    const bands = assignBands(groupCols, freeCols, b);
    const n = bands.length;
    const maxW = Math.max(...bands.map(x => x.w));

    // sávszélesség: w * u + (w - 1) * GAP
    const uByWidth = (availW - (maxW - 1) * GAP) / maxW;

    // teljes magasság: n * (2u + GAP) + (n - 1) * GAP
    const uByHeight = (availH - (2 * n - 1) * GAP) / (2 * n);

    const u = Math.min(uByWidth, uByHeight, MAX_UNIT);

    if (u > 0 && (!best || u > best.u + 0.01)) {
      best = { bands, u };
    }
  }

  return best;
}

// ---- Rajzolás -----------------------------------------------------------
function roundedRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";

  for (const word of words) {
    const test = line ? line + " " + word : word;

    if (ctx.measureText(test).width <= maxWidth || !line) {
      line = test;
    } else {
      lines.push(line);
      line = word;
    }
  }

  if (line) lines.push(line);
  return lines;
}

const FONT_FAMILY =
  `"Barlow Condensed","Arial Narrow","Roboto Condensed",Arial,sans-serif`;

function drawLabel(ctx, item, x, y, w, h, tall, u) {
  const pad = clamp(u * 0.09, 4, 12);
  const maxWidth = w - pad * 2;

  const base =
    item.isBundle ? 0.22 : item.isSkin ? 0.19 : tall ? 0.18 : 0.165;

  let fontSize = Math.min(base * u, 34);
  const minFont = 8;

  let lines = [];

  while (fontSize >= minFont) {
    ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
    lines = wrapText(ctx, item.name || "Unknown", maxWidth);

    if (
      lines.length <= 3 &&
      lines.every(l => ctx.measureText(l).width <= maxWidth)
    ) {
      break;
    }

    fontSize -= 0.5;
  }

  fontSize = Math.max(fontSize, minFont);
  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  lines = wrapText(ctx, item.name || "Unknown", maxWidth);

  const lineHeight = fontSize * 1.1;
  const textHeight = lines.length * lineHeight;

  // Sötét átmenet a kártya alján
  const overlayH = Math.min(h * 0.62, textHeight + pad * 2.8);
  const grad = ctx.createLinearGradient(0, y + h - overlayH, 0, y + h);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.82)");

  ctx.fillStyle = grad;
  ctx.fillRect(x, y + h - overlayH, w, overlayH);

  ctx.save();
  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.85)";
  ctx.shadowBlur = Math.max(2, u * 0.03);

  lines.forEach((line, i) => {
    const baseline =
      y + h - pad - (lines.length - 1 - i) * lineHeight;
    ctx.fillText(line, x + pad, baseline, maxWidth);
  });

  ctx.restore();
}

// A shop saját háttere: kép (cover), ennek hiányában színátmenet
function drawBackground(ctx, bgImg, item, x, y, w, h) {
  if (bgImg) {
    const scale = Math.max(w / bgImg.width, h / bgImg.height);
    const iw = bgImg.width * scale;
    const ih = bgImg.height * scale;

    ctx.drawImage(bgImg, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    return;
  }

  const cols = item.bgColors || [];
  const grad = ctx.createLinearGradient(0, y, 0, y + h);

  if (cols.length >= 2) {
    grad.addColorStop(0, rgbString(cols[0]));
    grad.addColorStop(0.6, rgbString(cols[1]));
    grad.addColorStop(1, shade(cols[2] || cols[1], -0.35));
  } else {
    const a = fallbackRgb(item);
    grad.addColorStop(0, shade(a, 0.1));
    grad.addColorStop(0.55, shade(a, -0.25));
    grad.addColorStop(1, shade(a, -0.6));
  }

  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
}

function drawWithShadow(ctx, img, dx, dy, dw, dh, u) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = Math.max(3, u * 0.1);
  ctx.shadowOffsetY = Math.max(1, u * 0.03);
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

function drawArt(ctx, art, isOffer, item, x, y, w, h, tall, u) {
  if (!art) return;

  const contain = Math.min(w / art.width, h / art.height);
  const cover = Math.max(w / art.width, h / art.height);

  let scale;
  let cy;

  if (item.isBundle) {
    // Bundle: a teljes kép látszódjon (a felirat fölött)
    const areaW = w * 0.96;
    const areaH = h * 0.86;
    scale = Math.min(areaW / art.width, areaH / art.height);
    cy = y + h * 0.45;
  } else if (isOffer) {
    // A shop saját renderje: majdnem kitölti a kártyát
    scale = Math.min(contain * 1.12, cover);
    cy = y + h / 2;
  } else if (item.isSkin) {
    scale = cover;
    cy = y + h / 2;
  } else {
    // Kisebb tárgyak: középen, a felirat fölött
    const areaH = h * 0.78;
    scale = Math.min((w * 0.92) / art.width, (areaH * 0.92) / art.height);

    if (tall) scale *= 1.25;
    cy = y + areaH / 2 + h * 0.03;
  }

  const iw = art.width * scale;
  const ih = art.height * scale;

  const dx = x + (w - iw) / 2;
  const dy = cy - ih / 2;

  if (isOffer) {
    ctx.drawImage(art, dx, dy, iw, ih);
  } else {
    drawWithShadow(ctx, art, dx, dy, iw, ih, u);
  }
}

// Bundle-kép összeállítása a tagok képeiből:
// a skin(ek) nagyban jobb oldalon, a többi tárgy rácsban bal oldalon.
function drawComposite(ctx, parts, x, y, w, h, u) {
  const skins = parts.filter(p => p.isSkin);
  const others = parts.filter(p => !p.isSkin);

  const areaTop = y + h * 0.03;
  const areaH = h * 0.82; // alul a felirat marad

  function drawContain(img, ax, ay, aw, ah, zoom = 1) {
    const scale = Math.min(aw / img.width, ah / img.height) * zoom;
    const iw = img.width * scale;
    const ih = img.height * scale;

    drawWithShadow(
      ctx, img,
      ax + (aw - iw) / 2, ay + (ah - ih) / 2,
      iw, ih, u
    );
  }

  function drawGrid(list, ax, ay, aw, ah) {
    const n = list.length;
    if (!n) return;

    const cols = n === 1 ? 1 : n <= 4 ? 2 : 3;
    const rows = Math.ceil(n / cols);
    const cw = aw / cols;
    const ch = ah / rows;

    list.forEach((p, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      drawContain(p.img, ax + c * cw, ay + r * ch, cw, ch, 0.9);
    });
  }

  function drawRow(list, ax, ay, aw, ah) {
    const cw = aw / list.length;

    list.forEach((p, i) => {
      drawContain(p.img, ax + i * cw, ay, cw, ah, 1.05);
    });
  }

  if (skins.length && others.length) {
    const skinW = w * 0.56;
    drawGrid(others, x + w * 0.02, areaTop, w - skinW - w * 0.02, areaH);
    drawRow(skins, x + w - skinW, areaTop, skinW, areaH);
  } else if (skins.length) {
    drawRow(skins, x, areaTop, w, areaH);
  } else {
    drawGrid(others, x, areaTop, w, areaH);
  }
}

function drawTile(ctx, imgs, tile, x, y, w, h, u) {
  const item = tile.item;
  const tall = tile.h === 2;
  const radius = clamp(u * 0.14, 6, 22);

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();

  drawBackground(ctx, imgs.bg, item, x, y, w, h);

  if (imgs.parts && imgs.parts.length) {
    drawComposite(ctx, imgs.parts, x, y, w, h, u);
  } else {
    const isOffer = !!imgs.offer;
    drawArt(
      ctx, imgs.offer || imgs.main, isOffer,
      item, x, y, w, h, tall, u
    );
  }

  drawLabel(ctx, item, x, y, w, h, tall, u);

  ctx.restore();

  // Finom keret a kerekített kártya körül
  roundedRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, radius);
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

async function generate() {
  if (!cosmetics.length) {
    setMessage("Először kérd le az Item Shopot!", true);
    return;
  }

  const canvas = $("art");
  const ctx = canvas.getContext("2d");

  const W = CANVAS_W;
  const H = CANVAS_H;

  canvas.width = W;
  canvas.height = H;

  $("generateBtn").disabled = true;
  setMessage("Automatikus elrendezés készítése…");

  try {
    const layout = createBandLayout(cosmetics, W, H);

    if (!layout) {
      throw new Error("Nem sikerült elrendezni a tárgyakat.");
    }

    const { bands, u } = layout;

    // Betűtípus előtöltése (ha az oldalon be van linkelve)
    try {
      await document.fonts?.load(`bold 24px "Barlow Condensed"`);
    } catch (e) { /* nem gond, marad a tartalék betű */ }

    // Képek párhuzamos betöltése (URL szerint egyszer)
    const urlCache = new Map();
    const urls = new Set();

    for (const item of cosmetics) {
      [item.image, item.offerImage, item.bgImage]
        .filter(Boolean)
        .forEach(url => urls.add(url));

      (item.parts || []).forEach(p => urls.add(p.image));
    }

    await Promise.all(
      [...urls].map(async url => urlCache.set(url, await loadImage(url)))
    );

    const imageSet = item => ({
      main: urlCache.get(item.image) || null,
      offer: item.offerImage && !item.parts
        ? urlCache.get(item.offerImage) || null
        : null,
      bg: item.bgImage ? urlCache.get(item.bgImage) || null : null,
      parts: item.parts
        ? item.parts
            .map(p => ({ img: urlCache.get(p.image) || null, isSkin: p.isSkin }))
            .filter(p => p.img)
        : null
    });

    ctx.fillStyle = "#101216";
    ctx.fillRect(0, 0, W, H);

    const bandH = 2 * u + GAP;
    const totalH = bands.length * bandH + (bands.length - 1) * GAP;

    // A teljes blokk függőlegesen középre kerül
    const top = (H - totalH) / 2;

    let tileCount = 0;

    bands.forEach((band, bi) => {
      const y0 = top + bi * (bandH + GAP);

      // minden sáv vízszintesen középre kerül
      const bandW = band.w * u + (band.w - 1) * GAP;
      let x = (W - bandW) / 2;

      for (const col of band.cols) {
        const colW = col.units * u + (col.units - 1) * GAP;
        let y = y0;

        for (const tile of col.tiles) {
          const h = tile.h === 2 ? bandH : u;

          drawTile(ctx, imageSet(tile.item), tile, x, y, colW, h, u);

          y += h + GAP;
          tileCount++;
        }

        x += colW + GAP;
      }
    });

    const link = $("download");

    canvas.toBlob(async blob => {
      if (!blob) {
        setMessage("Nem sikerült elkészíteni a PNG-képet.", true);
        return;
      }

      const file = new File(
        [blob],
        "fortnite-ujdonsagok.png",
        { type: "image/png" }
      );

      link.hidden = false;
      link.textContent = "PNG-kép mentése";

      link.onclick = async event => {
        event.preventDefault();

        if (
          navigator.share &&
          navigator.canShare &&
          navigator.canShare({ files: [file] })
        ) {
          try {
            await navigator.share({
              files: [file],
              title: "Fortnite újdonságok"
            });
          } catch (error) {
            if (error.name !== "AbortError") {
              setMessage("A megosztás nem sikerült.", true);
            }
          }
        } else {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");

          a.href = url;
          a.download = "fortnite-ujdonsagok.png";
          a.click();

          setTimeout(() => URL.revokeObjectURL(url), 3000);
        }
      };
    }, "image/png");

    setMessage(
      `Elkészült! ${tileCount} kártya, ${bands.length} sávban elrendezve.`
    );
  } catch (error) {
    setMessage(error.message, true);
  } finally {
    $("generateBtn").disabled = false;
  }
}

$("fetchBtn").addEventListener("click", fetchCosmetics);
$("generateBtn").addEventListener("click", generate);
