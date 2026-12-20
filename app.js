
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

  const result = [];
  const added = new Set();

  for (const entry of entries) {
    const allItems = [];

    for (const group of itemGroups) {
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
            isBundle: true
          });
        }
      }

      continue;
    }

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
        isBundle: false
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

    let saved = JSON.parse(localStorage.getItem(storageKey) || "null");

    if (!saved || saved.date !== today) {
      const previousIds = new Set(saved?.ids || []);

      const newItems = saved
        ? allCosmetics.filter(item => !previousIds.has(String(item.id)))
        : allCosmetics;

      saved = {
        date: today,
        ids: allCosmetics.map(item => String(item.id)),
        newIds: newItems.map(item => String(item.id))
      };

      localStorage.setItem(storageKey, JSON.stringify(saved));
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

    setMessage(`${cosmetics.length} tárgy érkezett az aktuális Item Shopból.`);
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

// Többsoros felirat készítése
function wrapText(ctx, text, maxWidth, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";

  for (const word of words) {
    const test = line ? line + " " + word : word;

    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }

  if (line) lines.push(line);

  if (lines.length > maxLines) {
    const visible = lines.slice(0, maxLines);
    let last = visible[maxLines - 1];

    while (
      ctx.measureText(last + "…").width > maxWidth &&
      last.length > 2
    ) {
      last = last.slice(0, -1);
    }

    visible[maxLines - 1] = last.trim() + "…";
    return visible;
  }

  return lines;
}

async function generate() {
  if (!cosmetics.length) return;

  const canvas = $("art");
  const ctx = canvas.getContext("2d");

  const W = 1080;
  const H = 1350;

  // Finomított elrendezés
  const margin = 16;
  const gap = 6;
  const cols = 8;

  canvas.width = W;
  canvas.height = H;

  const occupied = [];
  const placements = [];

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

  // Mozaikos elhelyezés
  for (const item of cosmetics) {
    const colSpan = item.isBundle ? 2 : 1;
    const rowSpan = item.isBundle ? 2 : 1;

    let placed = false;

    for (let row = 0; !placed; row++) {
      for (let col = 0; col <= cols - colSpan; col++) {
        if (isFree(row, col, rowSpan, colSpan)) {
          occupy(row, col, rowSpan, colSpan);

          placements.push({
            item,
            row,
            col,
            rowSpan,
            colSpan
          });

          placed = true;
          break;
        }
      }
    }
  }

  const rows = occupied.length;

  const cellW =
    (W - margin * 2 - gap * (cols - 1)) / cols;

  const cellH =
    (H - margin * 2 - gap * (rows - 1)) / rows;

  // Háttér
  ctx.fillStyle = "#101010";
  ctx.fillRect(0, 0, W, H);

  // Kártyák
  for (const placement of placements) {
    const item = placement.item;

    const x = margin + placement.col * (cellW + gap);
    const y = margin + placement.row * (cellH + gap);

    const cardW =
      placement.colSpan * cellW +
      (placement.colSpan - 1) * gap;

    const cardH =
      placement.rowSpan * cellH +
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

    // Kép betöltése
    const img = await loadImage(item.image);

    // Felirat területe
    const nameHeight = Math.max(
      48,
      Math.min(cardH * 0.18, 82)
    );

    const imageAreaHeight = cardH - nameHeight;

    // Tárgykép nagyobb megjelenítése
    if (img) {
      const maxW = cardW * 0.97;
      const maxH = imageAreaHeight * 0.97;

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

    // Felirat háttere
    const labelY = y + cardH - nameHeight;

    ctx.fillStyle = "rgba(0,0,0,0.78)";
    ctx.fillRect(
      x,
      labelY,
      cardW,
      nameHeight
    );

    // Felirat beállításai
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    let fontSize = Math.min(
      item.isBundle ? 25 : 19,
      Math.max(12, cardW / 7),
      Math.max(12, nameHeight * 0.42)
    );

    const maxTextWidth = cardW - 12;
    const maxLines = nameHeight >= 60 ? 2 : 1;

    let lines = [];

    // Automatikus betűméret-csökkentés
    while (fontSize >= 10) {
      ctx.font = `bold ${fontSize}px Arial`;
      lines = wrapText(
        ctx,
        item.name || "Unknown",
        maxTextWidth,
        maxLines
      );

      if (
        lines.length <= maxLines &&
        lines.every(line =>
          ctx.measureText(line).width <= maxTextWidth
        )
      ) {
        break;
      }

      fontSize--;
    }

    ctx.font = `bold ${fontSize}px Arial`;

    const lineHeight = fontSize * 1.15;
    const totalTextHeight = lines.length * lineHeight;

    lines.forEach((line, index) => {
      ctx.fillText(
        line,
        x + cardW / 2,
        labelY + nameHeight / 2 -
          totalTextHeight / 2 +
          lineHeight * (index + 0.5),
        maxTextWidth
      );
    });

    // Finom keret a kártyák körül
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, cardW, cardH);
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
    `Elkészült! ${cosmetics.length} ajánlat egyetlen képen.`
  );
}

$("fetchBtn").addEventListener("click", fetchCosmetics);
$("generateBtn").addEventListener("click", generate);
