function createLayout(items, cols) {
  const occupied = [];
  const placements = [];

  const sortedItems = [...items].sort((a, b) => {
    const size = item =>
      item.isBundle ? 4 : item.isSkin ? 6 : 1;

    return size(b) - size(a);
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
          Math.abs(col - (cols - colSpan) / 2) * 0.1;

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

  return {
    placements,
    maxRows: Math.max(
      ...placements.map(p => p.row + p.rowSpan)
    )
  };
}