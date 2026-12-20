
const API_URL = "https://fortnite-api.com/v2/shop?language=en";
const $ = id => document.getElementById(id);

let cosmetics = [];
let generatedBlob = null;

const STORAGE_KEY = "fortniteShopDailyHistory";

function setMessage(message, bad = false) {
  $("message").textContent = message;
  $("message").style.color = bad ? "#ff9a9a" : "#9ba5bb";
}

function setStatus(message) {
  $("status").textContent = message;
}

function todayKey() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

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

function normalize(data) {
  const entries = data?.data?.entries || [];

  if (!entries.length) {
    throw new Error("Nem találhatók Item Shop ajánlatok.");
  }

  const groups = [
    "brItems",
    "tracks",
    "instruments",
    "cars",
    "legoKits",
    "beans",
    "jamTracks"
  ];

  const bundleItemIds = new Set();

  for (const entry of entries) {
    if (!entry.bundle) continue;

    for (const group of groups) {
      for (const item of entry[group] || []) {
        if (item.id) bundleItemIds.add(item.id);
      }
    }
  }

  const result = [];
  const added = new Set();

  for (const entry of entries) {
    const allItems = [];

    for (const group of groups) {
      allItems.push(...(entry[group] || []));
    }

    if (entry.bundle) {
      const bundle = entry.bundle;
      const firstItem = allItems[0];

      const image =
        bundle.image ||
        firstItem?.images?.featured ||
        firstItem?.images?.icon ||
        "";

      const id = entry.offerId || bundle.name;

      if (image && id && !added.has(id)) {
        added.add(id);

        result.push({
          id: String(id),
          name: bundle.name || "Bundle",
          image,
          color: firstItem ? getColor(firstItem) : "#a34be8",
          rarity: firstItem?.rarity?.value || "Bundle",
          shopColors: entry.colors || null,
          isBundle: true,
          isSkin: false
        });
      }

      continue;
    }

    for (const item of allItems) {
      if (!item.id || bundleItemIds.has(item.id)) continue;
      if (added.has(item.id)) continue;

      const image =
        item.images?.featured ||
        item.images?.icon ||
        item.images?.smallIcon ||
        item.albumArt ||
        "";

      if (!image || !item.name) continue;

      added.add(item.id);

      result.push({
        id: String(item.id),
        name: item.name,
        image,
        color: getColor(item),
        rarity: item.rarity?.value || "Common",
        shopColors: entry.colors || null,
        isBundle: false,
        isSkin: (
          item.type?.value || ""
        ).toLowerCase() === "outfit"
      });
    }
  }

  if (!result.length) {
    throw new Error("Nem sikerült feldolgozni az ajánlatokat.");
  }

  return result;
}

// Lista megjelenítése
function renderList() {
  const root = $("items");
  root.classList.remove("empty");
  root.innerHTML = "";

  if (!cosmetics.length) {
    root.textContent = "Nincsenek megjeleníthető tárgyak.";
    root.classList.add("empty");
    return;
  }

  const perPage = Number($("perPage")?.value || 8);
  const showRarity = $("showRarity")?.checked !== false;

  cosmetics.slice(0, perPage).forEach(item => {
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

    if (showRarity) {
      const rarity = document.createElement("small");
      rarity.textContent = item.rarity || "";
      info.append(rarity);
    }

    el.append(img, info);
    root.append(el);
  });

  if (cosmetics.length > perPage) {
    const note = document.createElement("p");
    note.className = "muted small";
    note.textContent =
      `Az első ${perPage} tárgy látható a listában. A képgenerálás az összes tárgyat használja.`;
    root.append(note);
  }
}

// Aktuális Item Shop lekérése
async function fetchCosmetics() {
  const fetchBtn = $("fetchBtn");
  const generateBtn = $("generateBtn");

  fetchBtn.disabled = true;
  generateBtn.disabled = true;

  setStatus("LEKÉRÉS…");
  setMessage("Az aktuális Item Shop lekérése…");

  try {
    const response = await fetch(API_URL, {
      headers: { Accept: "application/json" },
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error(`API-hiba: ${response.status}`);
    }

    const json = await response.json();
    const allItems = normalize(json);

    const today = todayKey();

    let saved = null;

    try {
      saved = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "null"
      );
    } catch {
      saved = null;
    }

    if (!saved || saved.date !== today) {
      const previousIds = new Set(saved?.ids || []);

      const newItems = saved
        ? allItems.filter(
            item => !previousIds.has(String(item.id))
          )
        : allItems;

      saved = {
        date: today,
        ids: allItems.map(item => String(item.id)),
        newIds: newItems.map(item => String(item.id))
      };

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(saved)
      );
    }

    const newIds = new Set(saved.newIds || []);

    cosmetics = allItems.filter(item =>
      newIds.has(String(item.id))
    );

    const outfitCount = cosmetics.filter(
      item => item.isSkin
    ).length;

    const otherCount = cosmetics.filter(
      item => !item.isSkin
    ).length;

    $("totalCount").textContent = cosmetics.length;
    $("outfitCount").textContent = outfitCount;
    $("otherCount").textContent = otherCount;

    $("updated").textContent =
      "Frissítve: " +
      new Date().toLocaleString("hu-HU");

    renderList();

    generateBtn.disabled = cosmetics.length === 0;
    setStatus("ONLINE");

    setMessage(
      `${cosmetics.length} új ajánlat található a mai lekérésben.`
    );

  } catch (error) {
    console.error(error);
    setStatus("HIBA");
    setMessage(
      error.message || "Nem sikerült lekérni az adatokat.",
      true
    );
  } finally {
    fetchBtn.disabled = false;
  }
}

// Kép betöltése
function loadImage(url) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);

    img.src = url;
  });
}

// Dinamikus mozaikelrendezés
function createLayout(items, cols) {
  const occupied = [];
  const placements = [];

  // Nagy tárgyak előre, az eredeti sorrend megtartásával
  const sortedItems = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const priority = x => {
        if (x.item.isBundle) return 3;
        if (x.item.isSkin) return 2;
        return 1;
      };

      return priority(b) - priority(a) ||
        a.index - b.index;
    });

  function isFree(row, col, rowSpan, colSpan) {
    for (let r = row; r < row + rowSpan; r++) {
      for (let c = col; c < col + colSpan; c++) {
        if (
          c >= cols ||
          (occupied[r] && occupied[r][c])
        ) {
          return false;
        }
      }
    }

    return true;
  }

  function occupy(row, col, rowSpan, colSpan) {
    for (let r = row; r < row + rowSpan; r++) {
      if (!occupied[r]) occupied[r] = [];

      for (let c = col; c < col + colSpan; c++) {
        occupied[r][c] = true;
      }
    }
  }

  for (const entry of sortedItems) {
    const item = entry.item;

    const colSpan = item.isBundle || item.isSkin ? 2 : 1;
    const rowSpan = item.isSkin ? 3 : item.isBundle ? 2 : 1;

    let best = null;
    let bestScore = Infinity;

    for (let row = 0; row < items.length * 3 + 10; row++) {
      for (let col = 0; col <= cols - colSpan; col++) {
        if (!isFree(row, col, rowSpan, colSpan)) continue;

        // A már meglévő sorok kitöltését részesíti előnyben
        let neighboring = 0;

        for (let c = col; c < col + colSpan; c++) {
          if (occupied[row]?.[c]) neighboring++;
          if (occupied[row + rowSpan - 1]?.[c]) neighboring++;
        }

        const score =
          row * 100 +
          Math.abs(col - (cols - colSpan) / 2) * 0.15 -
          neighboring * 0.2;

        if (score < bestScore) {
          bestScore = score;
          best = { row, col };
        }
      }

      if (best && row > best.row + 1) break;
    }

    if (!best) continue;

    occupy(best.row, best.col, rowSpan, colSpan);

    placements.push({
      item,
      row: best.row,
      col: best.col,
      rowSpan,
      colSpan,
      originalIndex: entry.index
    });
  }

  const maxRows = placements.length
    ? Math.max(...placements.map(
        p => p.row + p.rowSpan
      ))
    : 0;

  return { placements, maxRows };
}

// Szöveg tördelése
function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";

  for (const word of words) {
    const test = line ? `${line} ${word}` : word;

    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);

      if (ctx.measureText(word).width > maxWidth) {
        let part = "";

        for (const char of word) {
          const next = part + char;

          if (
            ctx.measureText(next).width <= maxWidth ||
            !part
          ) {
            part = next;
          } else {
            lines.push(part);
            part = char;
          }
        }

        line = part;
      } else {
        line = word;
      }
    }
  }

  if (line) lines.push(line);
  return lines;
}

// Felirat rajzolása
function drawLabel(ctx, item, x, y, w, h) {
  let fontSize = item.isBundle ? 23 : item.isSkin ? 22 : 18;
  let lines = [];
  const maxWidth = w - 14;

  while (fontSize >= 9) {
    ctx.font = `bold ${fontSize}px Arial`;
    lines = wrapText(ctx, item.name, maxWidth);

    if (lines.length * fontSize * 1.12 <= h - 8) {
      break;
    }

    fontSize--;
  }

  ctx.font = `bold ${fontSize}px Arial`;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const lineHeight = fontSize * 1.12;
  const totalHeight = lines.length * lineHeight;

  lines.forEach((line, index) => {
    ctx.fillText(
      line,
      x + w / 2,
      y + h / 2 - totalHeight / 2 +
        lineHeight * (index + 0.5),
      maxWidth
    );
  });
}

// Szín átalakítása
function toColor(value) {
  if (!value) return null;
  return value.startsWith("#") ? value : `#${value}`;
}

// Kép generálása
async function generate() {
  if (!cosmetics.length) {
    setMessage("Először kérd le az Item Shopot!", true);
    return;
  }

  const button = $("generateBtn");
  button.disabled = true;

  try {
    const canvas = $("art");
    const ctx = canvas.getContext("2d");

    const W = 1080;
    const H = 1350;
    const margin = 16;
    const gap = 6;
    const cols = 6;

    canvas.width = W;
    canvas.height = H;

    setMessage("Mozaikelrendezés készítése…");

    const layout = createLayout(cosmetics, cols);
    const placements = layout.placements;
    const rows = layout.maxRows;

    if (!rows || !placements.length) {
      throw new Error("Nem sikerült elrendezni a tárgyakat.");
    }

    const availableW = W - margin * 2;
    const availableH = H - margin * 2;

    const cellW =
      (availableW - gap * (cols - 1)) / cols;

    const cellH =
      (availableH - gap * (rows - 1)) / rows;

    ctx.fillStyle = "#101010";
    ctx.fillRect(0, 0, W, H);

    setMessage("Képek betöltése és grafika készítése…");

    for (const placement of placements) {
      const item = placement.item;

      const x =
        margin + placement.col * (cellW + gap);

      const y =
        margin + placement.row * (cellH + gap);

      const cardW =
        placement.colSpan * cellW +
        (placement.colSpan - 1) * gap;

      const cardH =
        placement.rowSpan * cellH +
        (placement.rowSpan - 1) * gap;

      const colors = item.shopColors || {};

      const color1 = toColor(colors.color1);
      const color2 = toColor(colors.color2);
      const color3 = toColor(colors.color3);

      if (color1 && color2) {
        const gradient = ctx.createLinearGradient(
          x, y, x, y + cardH
        );

        gradient.addColorStop(0, color1);
        gradient.addColorStop(0.5, color2);
        gradient.addColorStop(1, color3 || color2);

        ctx.fillStyle = gradient;
      } else {
        ctx.fillStyle = item.color || "#64748b";
      }

      ctx.fillRect(x, y, cardW, cardH);

      const nameHeight = Math.min(
        Math.max(46, cardH * 0.16),
        88
      );

      const imageAreaHeight = cardH - nameHeight;
      const img = await loadImage(item.image);

      if (img && imageAreaHeight > 0) {
        // Kisebb tárgyaknál is hagyunk elegendő belső helyet
        const paddingX = Math.max(10, cardW * 0.07);
        const paddingY = Math.max(10, imageAreaHeight * 0.07);

        const maxW = cardW - paddingX * 2;
        const maxH = imageAreaHeight - paddingY * 2;

        const scale = Math.min(
          maxW / img.width,
          maxH / img.height
        );

        const iw = img.width * scale;
        const ih = img.height * scale;

        ctx.drawImage(
          img,
          x + (cardW - iw) / 2,
          y + (imageAreaHeight - ih) / 2,
          iw,
          ih
        );
      }

      const labelY = y + cardH - nameHeight;

      ctx.fillStyle = "rgba(0,0,0,0.78)";
      ctx.fillRect(
        x,
        labelY,
        cardW,
        nameHeight
      );

      drawLabel(
        ctx,
        item,
        x,
        labelY,
        cardW,
        nameHeight
      );

      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, cardW, cardH);
    }

    generatedBlob = await new Promise(resolve => {
      canvas.toBlob(resolve, "image/png");
    });

    if (!generatedBlob) {
      throw new Error("Nem sikerült elkészíteni a PNG-képet.");
    }

    const link = $("download");
    const file = new File(
      [generatedBlob],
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
        const url = URL.createObjectURL(generatedBlob);
        const a = document.createElement("a");

        a.href = url;
        a.download = "fortnite-ujdonsagok.png";
        a.click();

        setTimeout(() => URL.revokeObjectURL(url), 3000);
      }
    };

    setMessage(
      `Elkészült! ${placements.length} tárgy került a grafikára.`
    );

  } catch (error) {
    console.error(error);
    setMessage(
      error.message || "Hiba történt a képgenerálás során.",
      true
    );
  } finally {
    button.disabled = cosmetics.length === 0;
  }
}

// Gombok és beállítások
$("fetchBtn").addEventListener("click", fetchCosmetics);
$("generateBtn").addEventListener("click", generate);

$("perPage").addEventListener("change", renderList);
$("showRarity").addEventListener("change", renderList);
