export function screenToWorld(camera, viewport, point) {
  return {
    x: camera.x + (point.x - viewport.width / 2) / camera.zoom,
    y: camera.y + (point.y - viewport.height / 2) / camera.zoom,
  };
}

export function worldToScreen(camera, viewport, point) {
  return {
    x: (point.x - camera.x) * camera.zoom + viewport.width / 2,
    y: (point.y - camera.y) * camera.zoom + viewport.height / 2,
  };
}

export function zoomAt(camera, viewport, point, requestedZoom) {
  const zoom = Number.isFinite(requestedZoom) ? Math.max(Math.min(0.05, camera.zoom), Math.min(8, requestedZoom)) : camera.zoom;
  const world = screenToWorld(camera, viewport, point);
  return {
    x: world.x - (point.x - viewport.width / 2) / zoom,
    y: world.y - (point.y - viewport.height / 2) / zoom,
    zoom,
  };
}

export function fitBounds(bounds, viewport, padding = 52, maxZoom = 8) {
  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
    zoom: Math.min(maxZoom, Math.max(1, viewport.width - padding * 2) / bounds.width,
      Math.max(1, viewport.height - padding * 2) / bounds.height),
  };
}

export function levelOfDetail(width, previous = 0) {
  const thresholds = [48, 120, 280, 480];
  let level = previous;
  while (level < thresholds.length && width >= thresholds[level]) level++;
  while (level > 0 && width < thresholds[level - 1] * 0.9) level--;
  return level;
}

export function unionBounds(bounds) {
  if (!bounds.length) return { x: 0, y: 0, width: 600, height: 400 };
  const left = Math.min(...bounds.map(rect => rect.x));
  const top = Math.min(...bounds.map(rect => rect.y));
  return {
    x: left,
    y: top,
    width: Math.max(...bounds.map(rect => rect.x + rect.width)) - left,
    height: Math.max(...bounds.map(rect => rect.y + rect.height)) - top,
  };
}

export function intersects(a, b, gap = 0) {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap
    && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
}
