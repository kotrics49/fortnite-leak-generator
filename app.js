
const API_URL = "https://fortnite-api.com/v2/shop?language=en";
const $ = (id) => document.getElementById(id);

let cosmetics = [];

function setMessage(text, bad = false) {
  $("message").textContent = text;
  $("message").style.color = bad ? "#ff9a9a" : "#9ba5bb";
}

function pickImage(item) {
  const images = item.images || {};
  return images.icon || images.smallIcon || images.featured ||
    images.other || images.large || "";
}

function normalize(data) {
  const entries = data?.data?.entries || [];

  if (!entries.length) {
    throw new Error("Nem találhatók Item Shop ajánlatok.");
  }

  const itemGroups = [
    "brItems", "tracks", "instruments", "cars",
    "legoKits", "beans", "jamTracks"
  ];

  const bundleItemIds = new Set();

  for (const entry of entries) {
    if (entry.bundle) {
      for (const group of itemGroups) {
        for (const item of entry[group] || []) {
          if (item.id) bundleItemIds.add(item.id);
        }
      }
    }
  }

  function getColor(item) {
    const rarity = (
      item.rarity?.value || "common"
    ).toLowerCase();

    const series = (
      item.series?.value || ""
    ).toLowerCase();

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

  const result = [];
  const added = new Set();

  for (const entry of entries) {
    const allItems = [];

    for (const group of itemGroups) {
      allItems.push(...(entry[group] || []));
    }

    // Bundle
    if (entry.bundle) {
      const bundle = entry.bundle;
      const firstItem = allItems[0];

      const image =
        bundle.image ||
        firstItem?.images?.featured ||
        firstItem?.images?.icon ||
        "";

      if (image) {
        const id = entry.offerId || bundle.name;

        if (!added.has(id)) {
          added.add(id);

          result.push({
            id,
            name: bundle.name || "Bundle",
            image,
            color: firstItem ? getColor(firstItem) : "#a34be8",
            shopColors: entry.colors || null,
            isBundle: true,
            isSkin: false
          });
        }
      }

      continue;
    }

    // Önálló tárgyak
    for (const item of allItems) {
      if (!item.id || bundleItemIds.has(item.id)) continue;
      if (added.has(item.id)) continue;

      const image =
        item.images?.featured ||
        item.images?.icon ||
        item.albumArt ||
        "";

      if (!image || !item.name) continue;

      added.add(item.id);

      result.push({
        id: item.id,
        name: item.name,
        image,
        color: getColor(item),
        shopColors: entry.colors || null,
        isBundle: false,
        isSkin: (
          item.type?.value || ""
        ).toLowerCase() === "outfit"
      });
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

      localStorage.setItem(
        storageKey,
        JSON.stringify(saved)
      );
    }

    const newIds = new Set(saved.newIds || []);

    cosmetics = allCosmetics.filter(item =>
      newIds.has(String(item.id))
    );

    $("totalCount").textContent = cosmetics.length;
    $("outfitCount").textContent = "—";
    $("otherCount").textContent = "—";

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

function loadImage(url) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// Lekerekített téglalap
function roundedRect(ctx, x, y, w, h, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
}

// Automatikus mozaikelrendezés
function createLayout(items, cols) {
  const occupied = [];
  const placements = [];

  const sortedItems = [...items].sort((a, b) => {
    const priority = item => {
      if (item.isBundle) return 3;
      if (item.isSkin) return 2;
      return 1;
    };

    return priority(b) - priority(a);
  });

  function isFree(row, col, rowSpan, colSpan) {
    for (let r = row; r < row + rowSpan; r++) {
      for (let c = col; c < col + colSpan; c++) {
        if (c >= cols || (occupied[r] && occupied[r][c])) {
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

  for (const item of sortedItems) {
    const colSpan = item.isBundle || item.isSkin ? 2 : 1;
    const rowSpan = item.isSkin ? 3 : item.isBundle ? 2 : 1;

    let best = null;
    let bestScore = Infinity;

    for (let row = 0; row < items.length * 3; row++) {
      for (let col = 0; col <= cols - colSpan; col++) {
        if (!isFree(row, col, rowSpan, colSpan)) continue;

        const score =
          row * 100 +
          Math.abs(col - (cols - colSpan) / 2) * 0.15;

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
      colSpan
    });
  }

  const maxRows = Math.max(
    ...placements.map(p => p.row + p.rowSpan)
  );

  return { placements, maxRows };
}

// Szöveg több sorba tördelése
function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";

  for (const word of words) {
    const test = line ? line + " " + word : word;

    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) {
        lines.push(line);
        line = "";
      }

      if (ctx.measureText(word).width > maxWidth) {
        let part = "";

        for (const char of word) {
          const testPart = part + char;

          if (
            ctx.measureText(testPart).width <= maxWidth ||
            !part
          ) {
            part = testPart;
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

// Dátum a kép tetején
function drawHeader(ctx, W) {
  const now = new Date();

  const weekday = new Intl.DateTimeFormat("hu-HU", {
    weekday: "long"
  }).format(now);

  const date = new Intl.DateTimeFormat("hu-HU", {
    year: "numeric",
    month: "long",
    day: "numeric"
  }).format(now);

  const heading =
    `${weekday.toLocaleUpperCase("hu-HU")}  •  ${date.toLocaleUpperCase("hu-HU")}`;

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.font = "bold 23px Arial";

  ctx.fillText(heading, W / 2, 29);

  // Finom elválasztó vonal
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1;

  ctx.beginPath();
  ctx.moveTo(20, 52);
  ctx.lineTo(W - 20, 52);
  ctx.stroke();
}

// Felirat rajzolása
function drawLabel(ctx, item, x, y, w, h) {
  const maxWidth = w - 14;

  let fontSize = item.isBundle ? 23 : item.isSkin ? 22 : 18;
  let lines = [];

  while (fontSize >= 9) {
    ctx.font = `bold ${fontSize}px Arial`;
    lines = wrapText(ctx, item.name || "Unknown", maxWidth);

    const lineHeight = fontSize * 1.12;

    if (lines.length * lineHeight <= h - 8) {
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
      y + h / 2 -
        totalHeight / 2 +
        lineHeight * (index + 0.5),
      maxWidth
    );
  });
}

// ZLTRI vízjel a tárgynév felett, bal oldalon
function drawWatermark(ctx, x, y, w, imageAreaHeight) {
  ctx.save();

  ctx.globalAlpha = 0.25;
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 17px Arial";
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";

  ctx.fillText(
    "ZLTRI",
    x + 12,
    y + imageAreaHeight - 10
  );

  ctx.restore();
}

async function generate() {
  if (!cosmetics.length) {
    setMessage("Először kérd le az Item Shopot!", true);
    return;
  }

  const canvas = $("art");
  const ctx = canvas.getContext("2d");

  const W = 1080;
  const H = 1350;

  const margin = 16;
  const gap = 6;
  const cols = 6;

  const headerHeight = 62;
  const radius = 12;

  canvas.width = W;
  canvas.height = H;

  setMessage("Kép készítése…");

  const layout = createLayout(cosmetics, cols);
  const placements = layout.placements;
  const rows = layout.maxRows;

  if (!rows || !placements.length) {
    setMessage("Nem sikerült elrendezni a tárgyakat.", true);
    return;
  }

  const availableW = W - margin * 2;
  const availableH = H - margin * 2 - headerHeight;

  const widthCell =
    (availableW - gap * (cols - 1)) / cols;

  const heightCell =
    (availableH - gap * (rows - 1)) / rows;

  const cellSize = Math.min(widthCell, heightCell);

  const gridW = cols * cellSize + (cols - 1) * gap;
  const gridH = rows * cellSize + (rows - 1) * gap;

  const offsetX = (W - gridW) / 2;
  const offsetY =
    headerHeight + margin +
    (availableH - gridH) / 2;

  // Háttér
  ctx.fillStyle = "#101010";
  ctx.fillRect(0, 0, W, H);

  // Felső dátum
  drawHeader(ctx, W);

  for (const placement of placements) {
    const item = placement.item;

    const x =
      offsetX + placement.col * (cellSize + gap);

    const y =
      offsetY + placement.row * (cellSize + gap);

    const cardW =
      placement.colSpan * cellSize +
      (placement.colSpan - 1) * gap;

    const cardH =
      placement.rowSpan * cellSize +
      (placement.rowSpan - 1) * gap;

    // Fortnite háttérszínek
    const colors = item.shopColors || {};

    const toColor = (value) => {
      if (!value) return null;
      return value.startsWith("#") ? value : "#" + value;
    };

    const color1 = toColor(colors.color1);
    const color2 = toColor(colors.color2);
    const color3 = toColor(colors.color3);

    let background = item.color || "#64748b";

    if (color1 && color2) {
      const gradient = ctx.createLinearGradient(
        x, y, x, y + cardH
      );

      gradient.addColorStop(0, color1);
      gradient.addColorStop(0.5, color2);
      gradient.addColorStop(1, color3 || color2);

      background = gradient;
    }

    // Lekerekített kártya és képek vágása a kártya széléhez
    ctx.save();

    roundedRect(ctx, x, y, cardW, cardH, radius);
    ctx.clip();

    ctx.fillStyle = background;
    ctx.fillRect(x, y, cardW, cardH);

    // Kép betöltése
    const img = await loadImage(item.image);

    const nameHeight = Math.min(
      Math.max(46, cardH * 0.16),
      88
    );

    const imageAreaHeight = cardH - nameHeight;

    // Kép teljes megjelenítése biztonsági margóval
    if (img && imageAreaHeight > 0) {
      const imagePaddingX = cardW * 0.08;

      // Skineknél még több helyet hagyunk a lábaknak
      const imagePaddingY = item.isSkin
        ? Math.max(22, imageAreaHeight * 0.10)
        : Math.max(16, imageAreaHeight * 0.08);

      const maxW = cardW - imagePaddingX * 2;
      const maxH = imageAreaHeight - imagePaddingY * 2;

      const scale = Math.min(
        maxW / img.width,
        maxH / img.height
      );

      const iw = img.width * scale;
      const ih = img.height * scale;

      const imageX = x + (cardW - iw) / 2;
      const imageY =
        y + imagePaddingY +
        (maxH - ih) / 2;

      ctx.drawImage(
        img,
        imageX,
        imageY,
        iw,
        ih
      );
    }

    // ZLTRI vízjel a tárgynév felett
    drawWatermark(ctx, x, y, cardW, imageAreaHeight);

    // Tárgynév háttere
    const labelY = y + cardH - nameHeight;

    ctx.fillStyle = "rgba(0,0,0,0.80)";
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

    ctx.restore();

    // Lekerekített keret
    ctx.save();

    roundedRect(ctx, x, y, cardW, cardH, radius);
    ctx.strokeStyle = "rgba(255,255,255,0.20)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();
  }

  // PNG mentése és megosztása
  const link = $("download");

  canvas.toBlob(async (blob) => {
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

    link.onclick = async (event) => {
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
    `Elkészült! ${placements.length} ajánlat automatikusan elrendezve.`
  );
}

$("fetchBtn").addEventListener("click", fetchCosmetics);
$("generateBtn").addEventListener("click", generate);
