const API_URL = "https://fortnite-api.com/v2/shop?language=en";
const $ = (id) => document.getElementById(id);

// ---- Vászon beállítások -------------------------------------------------
// Fekvő: 2048x1152. Álló TikTokhoz pl.: 1080 x 1920 (az elrendezés alkalmazkodik).
const CANVAS_W = 2048;
const CANVAS_H = 1152;
const MARGIN = 20;
const GAP = 6;

let cosmetics = [];

function setMessage(text, bad = false) {
  $("message").textContent = text;
  $("message").style.color = bad ? "#ff9a9a" : "#9ba5bb";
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

  const result = [];
  const added = new Set();

  function pushItem(item, entry, groupId) {
    if (!item.id || added.has(item.id)) return;

    const image =
      item.images?.featured ||
      item.images?.icon ||
      item.albumArt ||
      "";

    if (!image || !item.name) return;

    added.add(item.id);

    result.push({
      id: item.id,
      groupId,
      name: item.name,
      image,
      color: getColor(item),
      shopColors: entry.colors || null,
      isBundle: false,
      isSkin: (item.type?.value || "").toLowerCase() === "outfit"
    });
  }

  // 1. lépés: bundle-ök + a tartalmuk (egymás mellett maradnak)
  for (const entry of entries) {
    if (!entry.bundle) continue;

    const bundle = entry.bundle;
    const allItems = collectItems(entry);
    const firstItem = allItems[0];

    const image =
      bundle.image ||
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
      color: firstItem ? getColor(firstItem) : "#a34be8",
      shopColors: entry.colors || null,
      isBundle: true,
      isSkin: false
    });

    for (const item of allItems) {
      pushItem(item, entry, groupId);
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
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// ---- Színsegédek --------------------------------------------------------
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

// amount > 0: világosítás, amount < 0: sötétítés
function shade(rgb, amount) {
  const target = amount >= 0 ? 255 : 0;
  const t = Math.abs(amount);

  const mixed = rgb.map(c => Math.round(c + (target - c) * t));
  return `rgb(${mixed[0]},${mixed[1]},${mixed[2]})`;
}

function tileBaseColor(item) {
  const c = item.shopColors || {};

  return (
    parseHex(c.color2) ||
    parseHex(c.color1) ||
    parseHex(item.color) ||
    [100, 116, 139]
  );
}

// ---- Elrendezés: sávok (a 2. és 3. kép stílusában) ----------------------
// Egység: egy sáv 2 egység magas.
//  - bundle: 2x2 nagy kártya, mellette a tartalma
//  - skin: 1x2 magas kártya
//  - egyéb tárgy: 1x1, kettesével egymás fölött (páratlan marad: 1x2)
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

  return bands;
}

function createBandLayout(items, W, H) {
  const { groupCols, freeCols } = buildColumns(items);

  const totalCols =
    groupCols.reduce((n, g) => n + g.length, 0) + freeCols.length;

  let best = null;

  for (let b = 1; b <= 8 && b <= totalCols; b++) {
    const bands = assignBands(groupCols, freeCols, b);
    const widths = bands.map(x => x.w);
    const maxW = Math.max(...widths);
    const minW = Math.min(...widths);

    if (minW === 0) continue;

    const avgW = widths.reduce((a, c) => a + c, 0) / b;
    const cellW = (W - MARGIN * 2) / avgW;
    const cellH = (H - MARGIN * 2) / (2 * b);

    const score =
      Math.abs(Math.log(cellW / cellH)) +
      2 * ((maxW - minW) / maxW);

    if (!best || score < best.score) {
      best = { bands, score };
    }
  }

  return best ? best.bands : null;
}

// ---- Rajzolás -----------------------------------------------------------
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

function drawLabel(ctx, item, x, y, w, h, tall, s) {
  const pad = 11 * s;
  const maxWidth = w - pad * 2;

  let fontSize =
    (item.isBundle ? 27 : item.isSkin ? 23 : tall ? 20 : 18) * s;

  const family = `"Barlow Condensed","Arial Narrow","Roboto Condensed",Arial,sans-serif`;
  let lines = [];

  while (fontSize >= 10 * s) {
    ctx.font = `bold ${fontSize}px ${family}`;
    lines = wrapText(ctx, item.name || "Unknown", maxWidth);

    if (lines.length <= 3 && lines.every(l => ctx.measureText(l).width <= maxWidth)) {
      break;
    }

    fontSize -= 1;
  }

  const lineHeight = fontSize * 1.12;
  const textHeight = lines.length * lineHeight;

  // Sötét átmenet a kártya alján
  const overlayH = Math.min(h * 0.6, textHeight + pad * 2.6);
  const grad = ctx.createLinearGradient(0, y + h - overlayH, 0, y + h);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.82)");

  ctx.fillStyle = grad;
  ctx.fillRect(x, y + h - overlayH, w, overlayH);

  ctx.save();
  ctx.font = `bold ${fontSize}px ${family}`;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.85)";
  ctx.shadowBlur = 4 * s;

  lines.forEach((line, i) => {
    const baseline =
      y + h - pad - (lines.length - 1 - i) * lineHeight;
    ctx.fillText(line, x + pad, baseline, maxWidth);
  });

  ctx.restore();
}

function drawArt(ctx, img, item, x, y, w, h, tall) {
  if (!img) return;

  let scale;
  let cy;

  if (item.isBundle) {
    // Bundle: a teljes összeállítás látszódjon
    scale = Math.min(w / img.width, h / img.height);
    cy = y + h / 2;
  } else if (item.isSkin) {
    // Skin: kitölti a magas kártyát (oldalt levágódhat)
    scale = Math.max(w / img.width, h / img.height);
    cy = y + h / 2;
  } else {
    // Kisebb tárgyak: középen, a felirat fölött
    const areaH = h * 0.78;
    scale = Math.min((w * 0.92) / img.width, (areaH * 0.92) / img.height);

    if (tall) scale *= 1.25;
    cy = y + areaH / 2 + h * 0.03;
  }

  const iw = img.width * scale;
  const ih = img.height * scale;

  ctx.drawImage(img, x + (w - iw) / 2, cy - ih / 2, iw, ih);
}

function drawTile(ctx, img, tile, x, y, w, h, s) {
  const item = tile.item;
  const tall = tile.h === 2;
  const base = tileBaseColor(item);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Háttér: felül világosabb, lefelé sötétedő átmenet
  const bg = ctx.createLinearGradient(0, y, 0, y + h);
  bg.addColorStop(0, shade(base, 0.1));
  bg.addColorStop(0.55, shade(base, -0.25));
  bg.addColorStop(1, shade(base, -0.6));

  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  drawArt(ctx, img, item, x, y, w, h, tall);
  drawLabel(ctx, item, x, y, w, h, tall, s);

  ctx.restore();

  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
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
  const s = W / 2048;

  canvas.width = W;
  canvas.height = H;

  $("generateBtn").disabled = true;
  setMessage("Automatikus elrendezés készítése…");

  try {
    const bands = createBandLayout(cosmetics, W, H);

    if (!bands) {
      throw new Error("Nem sikerült elrendezni a tárgyakat.");
    }

    // Képek párhuzamos betöltése
    const imageCache = new Map();
    await Promise.all(
      cosmetics.map(async item => {
        imageCache.set(item.id, await loadImage(item.image));
      })
    );

    ctx.fillStyle = "#101216";
    ctx.fillRect(0, 0, W, H);

    const bandCount = bands.length;
    const bandH =
      (H - MARGIN * 2 - GAP * (bandCount - 1)) / bandCount;
    const smallH = (bandH - GAP) / 2;
    const availW = W - MARGIN * 2;

    let tileCount = 0;

    bands.forEach((band, bi) => {
      const y0 = MARGIN + bi * (bandH + GAP);
      const unit =
        (availW - GAP * (band.cols.length - 1)) / band.w;

      let x = MARGIN;

      for (const col of band.cols) {
        const colW = col.units * unit;
        let y = y0;

        for (const tile of col.tiles) {
          const h = tile.h === 2 ? bandH : smallH;

          drawTile(
            ctx,
            imageCache.get(tile.item.id),
            tile,
            x, y, colW, h, s
          );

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
      `Elkészült! ${tileCount} kártya, ${bandCount} sávban elrendezve.`
    );
  } catch (error) {
    setMessage(error.message, true);
  } finally {
    $("generateBtn").disabled = false;
  }
}

$("fetchBtn").addEventListener("click", fetchCosmetics);
$("generateBtn").addEventListener("click", generate);
