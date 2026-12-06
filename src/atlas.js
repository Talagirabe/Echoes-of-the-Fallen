import { land, lakes } from './geography.js';
import { mapChapter, stops, availableStops, stopKinds, travelTimeLabel } from './journey.js';

const REGION = 1;
const ROADS = 18;

export class Atlas {
  constructor(host, pickStop, chapter = mapChapter) {
    this.host = host;
    this.pickStop = pickStop;
    this.chapter = chapter;
    this.center = [...chapter.focus];
    this.zoom = REGION;
    this.previewStop = null;
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-label', 'Карта Балтийского региона ' + chapter.year + ' года');
    this.icons = document.createElement('div');
    this.icons.className = 'atlas-icons';
    host.append(this.canvas, this.icons);
    this.ctx = this.canvas.getContext('2d');
    new ResizeObserver(() => this.draw()).observe(host);
    this.canvas.addEventListener('wheel', event => {
      event.preventDefault();
      this.scale(Math.exp(-event.deltaY * .0025));
    }, { passive: false });
    this.canvas.addEventListener('pointerdown', event => {
      this.pointer = [event.clientX, event.clientY];
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener('pointermove', event => {
      if (!this.pointer || !this.pixels) return;
      this.center[0] -= (event.clientX - this.pointer[0]) / this.pixels;
      this.center[1] += (event.clientY - this.pointer[1]) / (this.pixels * 1.84);
      this.center[0] = Math.max(18, Math.min(34, this.center[0]));
      this.center[1] = Math.max(55, Math.min(64, this.center[1]));
      this.pointer = [event.clientX, event.clientY];
      this.draw();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.canvas.addEventListener(type, () => { this.pointer = null; });
    }
  }

  scale(factor) {
    this.zoom = Math.max(.8, Math.min(21, this.zoom * factor));
    this.draw();
  }

  frame(local) {
    this.center = [...(local ? this.chapter.localFocus : this.chapter.focus)];
    this.zoom = local ? ROADS : REGION;
    this.previewStop = null;
    this.draw();
  }

  update(state) {
    this.state = state;
    this.previewStop = null;
    this.draw();
  }

  preview(id) {
    if (this.previewStop === id) return;
    this.previewStop = id;
    this.draw(false);
  }

  project([lon, lat]) {
    return [this.width / 2 + (lon - this.center[0]) * this.pixels,
      this.height / 2 - (lat - this.center[1]) * this.pixels * 1.84];
  }

  path(points, close = false) {
    const ctx = this.ctx;
    points.forEach((point, index) => {
      const [x, y] = this.project(point);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    if (close) ctx.closePath();
  }

  draw(rebuildMarkers = true) {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height || !this.state || !this.ctx) return;
    const ctx = this.ctx;
    const { easternFrontier, southernFrontier, labels, places } = this.chapter;
    this.width = width;
    this.height = height;
    this.pixels = Math.max(28, Math.min(width / 16, height / 10)) * this.zoom;
    const ratio = Math.min(2, window.devicePixelRatio);
    this.canvas.width = width * ratio;
    this.canvas.height = height * ratio;
    ctx.scale(ratio, ratio);
    const water = ctx.createLinearGradient(0, 0, 0, height);
    water.addColorStop(0, '#45646a');
    water.addColorStop(1, '#1b353d');
    ctx.fillStyle = water;
    ctx.fillRect(0, 0, width, height);
    this.drawWaterLines();
    ctx.beginPath();
    for (const polygon of land) this.path(polygon, true);
    for (const [weight, ink] of [[12, '#a8c7ba20'], [7, '#9dbcb659'], [3, '#e3d2a79e']]) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = weight;
      ctx.stroke();
    }
    const paper = ctx.createLinearGradient(0, 0, width, height);
    paper.addColorStop(0, '#b9a47d');
    paper.addColorStop(.55, '#d6c49a');
    paper.addColorStop(1, '#a48b61');
    ctx.fillStyle = paper;
    ctx.fill();
    ctx.strokeStyle = '#dac59b90';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    this.path([...easternFrontier, [39, 65], [39, 54], [30, 54]], true);
    ctx.fillStyle = '#aa8a73';
    ctx.fill();
    ctx.beginPath();
    this.path([...southernFrontier, [30, 54], [20, 54], [20, 57.7]], true);
    ctx.fillStyle = '#a69977';
    ctx.fill();
    ctx.beginPath();
    this.path(southernFrontier);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#634f44';
    ctx.lineWidth = 1.45;
    ctx.stroke();
    ctx.beginPath();
    this.path(easternFrontier);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#634f44';
    ctx.lineWidth = 1.45;
    ctx.stroke();
    this.drawPaperTexture();
    ctx.restore();
    ctx.beginPath();
    for (const polygon of lakes) this.path(polygon, true);
    ctx.fillStyle = '#354953';
    ctx.fill();
    ctx.strokeStyle = '#71908a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = '#d4b99026';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let lon = 16; lon < 37; lon++) this.path([[lon, 54], [lon, 65]]);
    for (let lat = 55; lat < 65; lat++) this.path([[16, lat], [36, lat]]);
    ctx.stroke();
    const shade = ctx.createRadialGradient(width / 2, height / 2, height * .15, width / 2, height / 2, width * .72);
    shade.addColorStop(0, '#191e2200');
    shade.addColorStop(1, '#10171d7b');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
    ctx.font = 'bold 12px Georgia';
    for (const [label, x, y] of labels) {
      const [px, py] = this.project([x, y]);
      ctx.textAlign = 'center';
      ctx.fillStyle = label === 'ФИНСКИЙ ЗАЛИВ' ? '#d5c19a' : '#2d2922';
      ctx.fillText(label, px, py);
    }
    ctx.textAlign = 'left';
    ctx.font = '13px Georgia';
    for (const [label, x, y, labelOffset = -3] of places) {
      if (label === 'Нарва' && this.zoom >= 3) continue;
      const [px, py] = this.project([x, y]);
      ctx.fillStyle = '#352a24';
      ctx.fillRect(px - 2, py - 2, 4, 4);
      ctx.strokeStyle = '#382e25';
      ctx.lineWidth = 3;
      ctx.strokeText(label, px + 7, py + labelOffset);
      ctx.fillStyle = '#f9e8bc';
      ctx.fillText(label, px + 7, py + labelOffset);
    }
    if (this.zoom >= 3) this.drawLandmarks();
    this.drawRoutes(rebuildMarkers);
    this.drawCompass();
    this.drawScale();
  }

  drawLandmarks() {
    const ctx = this.ctx;
    for (const [id, stop] of Object.entries(stops)) {
      const [x, y] = this.project(stop.coords);
      ctx.save();
      ctx.translate(x, y - 32);
      ctx.strokeStyle = '#624c37';
      ctx.fillStyle = '#93785b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      if (id === 'ford') {
        ctx.moveTo(-15, 1);
        ctx.quadraticCurveTo(-4, -5, 15, 1);
        ctx.moveTo(-15, 8);
        ctx.quadraticCurveTo(-4, 2, 15, 8);
        for (const offset of [-11, -5, 2, 9]) {
          ctx.moveTo(offset, -1);
          ctx.lineTo(offset, 8);
        }
      } else if (id === 'narva' || id === 'patrol') {
        ctx.moveTo(-13, 7);
        ctx.lineTo(-4, -11);
        ctx.lineTo(5, 7);
        ctx.lineTo(-13, 7);
        ctx.moveTo(-4, -11);
        ctx.lineTo(3, -11);
        ctx.lineTo(13, 7);
        ctx.lineTo(5, 7);
      } else {
        ctx.moveTo(-14, -1);
        ctx.lineTo(-6, -11);
        ctx.lineTo(7, -11);
        ctx.lineTo(15, -1);
        ctx.lineTo(-14, -1);
        ctx.rect(-10, -1, 21, 10);
        if (id === 'muster') {
          ctx.moveTo(14, 9);
          ctx.lineTo(14, -17);
          ctx.lineTo(23, -13);
          ctx.lineTo(14, -9);
        }
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  drawWaterLines() {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let row = 16; row < this.height; row += 19) {
      for (let col = (row % 3) * 13 - 14; col < this.width; col += 47) {
        ctx.moveTo(col, row);
        ctx.quadraticCurveTo(col + 13, row - 3, col + 27, row);
      }
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#bbd6c228';
    ctx.stroke();
  }

  drawScale() {
    const ctx = this.ctx;
    const km = this.zoom < 3 ? 100 : 5;
    const length = km * this.pixels / (111 * Math.cos(this.center[1] * Math.PI / 180));
    const x = this.width - 35 - length;
    const y = 24;
    ctx.fillStyle = '#182526d9';
    ctx.fillRect(x - 13, y - 12, length + 26, 38);
    ctx.strokeStyle = '#eddbb2';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 5);
    ctx.lineTo(x + length, y + 5);
    ctx.lineTo(x + length, y);
    ctx.stroke();
    ctx.fillStyle = '#eddbb2';
    ctx.font = '11px Georgia';
    ctx.textAlign = 'center';
    ctx.fillText('≈ ' + km + ' км', x + length / 2, y + 19);
  }

  drawPaperTexture() {
    const ctx = this.ctx;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#3e33221b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i <= 900; i++) {
      const x = i * 237.37 % this.width;
      const y = i * 153.13 % this.height;
      ctx.moveTo(x, y);
      ctx.lineTo(x + 1 + i % 5, y - 1);
    }
    ctx.stroke();
    if (this.zoom < 3) return;
    ctx.strokeStyle = '#51432932';
    ctx.beginPath();
    for (let i = 0; i < 86; i++) {
      const coords = [28.06 + (i * .037 % .68), 59.19 + (i * .053 % .42)];
      const [x, y] = this.project(coords);
      const size = 3 + i % 6;
      ctx.moveTo(x - size, y + 3);
      ctx.lineTo(x, y - size);
      ctx.lineTo(x + size, y + 3);
      ctx.moveTo(x, y - size + 1);
      ctx.lineTo(x, y + 6);
    }
    ctx.stroke();
  }

  drawCompass() {
    const ctx = this.ctx;
    const x = this.width - 44;
    const y = this.height - 50;
    ctx.setLineDash([]);
    ctx.fillStyle = '#1c282eb5';
    ctx.strokeStyle = '#dfc590';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - 14);
    ctx.lineTo(x + 5, y + 8);
    ctx.lineTo(x, y + 4);
    ctx.lineTo(x - 5, y + 8);
    ctx.closePath();
    ctx.fillStyle = '#e7c58c';
    ctx.fill();
    ctx.font = '12px Georgia';
    ctx.textAlign = 'center';
    ctx.fillText('С', x, y - 29);
  }

  drawRoutes(rebuildMarkers) {
    const { journey } = this.state;
    const nearby = availableStops(journey);
    const ctx = this.ctx;
    if (rebuildMarkers) this.icons.replaceChildren();
    if (this.zoom < 3) {
      if (!rebuildMarkers) return;
      const marker = this.marker('К дорогам Нарвы', stops.narva.coords, () => this.frame(true), 'active');
      marker.setAttribute('aria-label', 'Приблизить дороги Нарвы');
      return;
    }
    ctx.lineWidth = 2;
    for (const [id, stop] of Object.entries(stops)) {
      for (const link of stop.links) {
        const traveled = journey.visited.indexOf(link) > 0 &&
          journey.visited[journey.visited.indexOf(link) - 1] === id;
        const open = journey.at === id && nearby.includes(link);
        const preview = open && this.previewStop === link;
        const blocked = id === 'depot' && link === 'muster' && !journey.scouted.includes('depot');
        const a = stop.coords;
        const b = stops[link].coords;
        const road = [a, [a[0] + (b[0] - a[0]) * .5, (a[1] + b[1]) / 2 + .013], b];
        ctx.beginPath();
        ctx.setLineDash(open || traveled ? [] : blocked ? [2, 7] : [5, 4]);
        ctx.strokeStyle = '#463a2c';
        ctx.lineWidth = open || traveled ? 6 : 2;
        this.path(road);
        ctx.stroke();
        ctx.strokeStyle = preview ? '#fff3bc' : open ? '#f9df9e' : traveled ? '#e5a750' : blocked ? '#a45e46' : '#736451';
        ctx.lineWidth = preview ? 5 : open || traveled ? 3 : 1.5;
        ctx.stroke();
      }
    }
    if (!rebuildMarkers) return;
    for (const [id, stop] of Object.entries(stops)) {
      const current = journey.at === id;
      const reachable = nearby.includes(id);
      const style = reachable ? 'active' : current ? 'current' : 'muted';
      const marker = this.marker(stop.name, stop.coords, reachable ? () => this.pickStop(id) : null, style);
      marker.dataset.symbol = stopKinds[id][0];
      marker.title = stopKinds[id][1] + (current ? ' · полк здесь' : '');
      if (reachable) {
        const duration = document.createElement('small');
        duration.className = 'marker-duration';
        duration.textContent = travelTimeLabel(journey.at, id);
        marker.append(duration);
        marker.addEventListener('pointerenter', () => this.preview(id));
        marker.addEventListener('pointerleave', () => this.preview(null));
        marker.addEventListener('focus', () => this.preview(id));
        marker.addEventListener('blur', () => this.preview(null));
      }
    }
  }

  marker(name, coords, click, style) {
    const [x, y] = this.project(coords);
    const element = document.createElement(click ? 'button' : 'span');
    element.className = 'atlas-marker ' + style;
    element.textContent = name;
    element.style.left = x + 'px';
    element.style.top = y + 'px';
    element.hidden = x < 10 || x > this.width - 10 || y < 10 || y > this.height - 10;
    if (click) {
      element.type = 'button';
      element.setAttribute('aria-label', name);
      element.addEventListener('click', click);
    }
    this.icons.append(element);
    return element;
  }
}
