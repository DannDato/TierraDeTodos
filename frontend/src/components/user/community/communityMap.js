const edge = 20;
const bottom = 34;

export function isFlagVisible(viewport, point, hitWidth, hitHeight) {
  const left = point.x - hitWidth / 2;
  const right = point.x + hitWidth / 2;
  const top = point.y - hitHeight / 2;
  const lower = point.y + hitHeight / 2;
  return left >= edge && right <= viewport.width - edge
    && top >= edge && lower <= viewport.height - bottom
    && !overlapsHotspot(viewport, left, top, right, lower);
}

function overlapsHotspot(viewport, left, top, right, lower) {
  return viewport.hotspots.some(zone => left < zone.right && right > zone.left
    && top < zone.bottom && lower > zone.top);
}

export function flagOpacity(viewport, point, hitWidth, hitHeight) {
  const left = point.x - hitWidth / 2;
  const right = point.x + hitWidth / 2;
  const top = point.y - hitHeight / 2;
  const lower = point.y + hitHeight / 2;

  const visibleLeft = Math.max(0, left);
  const visibleRight = Math.min(right, viewport.width);
  const visibleTop = Math.max(0, top);
  const visibleBottom = Math.min(lower, viewport.height);
  const visibleArea = Math.max(0, visibleRight - visibleLeft) * Math.max(0, visibleBottom - visibleTop);
  if (!visibleArea) return 0;

  const coveredArea = viewport.hotspots.reduce((total, zone) => {
    const width = Math.max(0, Math.min(visibleRight, zone.right) - Math.max(visibleLeft, zone.left));
    const height = Math.max(0, Math.min(visibleBottom, zone.bottom) - Math.max(visibleTop, zone.top));
    return total + width * height;
  }, 0);
  const edgeFade = Math.min(1, visibleArea / (hitWidth * hitHeight * 0.6));
  const hotspotFade = 1 - 0.88 * Math.min(1, coveredArea / visibleArea);
  return edgeFade * hotspotFade;
}

export function createCommunityMap(viewport, count) {
  const { width, height, hotspots } = viewport;
  const headerBottom = hotspots.reduce((limit, zone) => Math.max(limit, zone.bottom), 76);
  const previewTop = Math.min(headerBottom, Math.max(edge, height - bottom - 90));
  const usableHeight = Math.max(1, height - previewTop - bottom);
  const hitWidth = Math.min(188, width * 0.135);
  const hitHeight = Math.min(208, usableHeight * 0.42);
  const centerY = previewTop + usableHeight / 2;
  const minX = hitWidth + 20;
  const minY = hitHeight + 20;
  let panX = width * 0.225;
  let panY = Math.max(height * 0.175, previewTop + hitHeight / 2 - edge);
  let seed = 873421;

  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const positions = [];
  const left = edge + hitWidth / 2;
  const right = width - left;
  const top = edge + hitHeight / 2;
  const lower = height - bottom - hitHeight / 2;

  function place(attempts, extraX = 0, extraY = 0) {
    for (let attempt = 0; attempt < attempts && positions.length < count; attempt++) {
      const point = {
        x: left - extraX + random() * (right - left + 2 * extraX),
        y: top - extraY + random() * (lower - top + 2 * extraY),
      };
      const centerX = width / 2;
      const reached = {
        x: point.x + Math.max(-panX, Math.min(panX, centerX - point.x)),
        y: point.y + Math.max(-panY, Math.min(panY, centerY - point.y)),
      };
      if (!isFlagVisible(viewport, reached, hitWidth, hitHeight)) continue;
      if (!extraX && !isFlagVisible(viewport, point, hitWidth, hitHeight)) continue;
      if (positions.some(other => Math.abs(other.x - point.x) < minX && Math.abs(other.y - point.y) < minY)) continue;
      positions.push({ ...point, rotation: (random() * 2 - 1) * 5 });
    }
  }

  const visibleAttempts = Math.max(100, Math.min(700, count * 65));
  let best = [];
  for (let pass = 0; pass < 8 && best.length < count; pass++) {
    positions.length = 0;
    place(visibleAttempts);
    if (positions.length > best.length) best = [...positions];
  }
  positions.splice(0, positions.length, ...best);
  while (positions.length < count) {
    const before = positions.length;
    place(100, panX, panY);
    if (positions.length === before) {
      panX += minX / 2;
      panY += minY / 2;
    }
  }

  return {
    positions, previewTop, centerY, hitWidth, hitHeight, panX, panY,
    worldWidth: width + panX * 2,
    worldHeight: height + panY * 2,
    zoom: Math.min(1, (width - 2 * edge) / 360, (usableHeight - 18) / 541),
  };
}
