import * as THREE from 'three';
import { SIZE, exits, key, routes, scene as campaign } from './campaign.js';
import { Battle } from './state.js';

const colors = { russian: 0x526b48, swedish: 0x405c86, neutral: 0x887966 };
const cube = new THREE.BoxGeometry(1, 1, 1);
const cone = new THREE.ConeGeometry(0.5, 1, 6);
const sphere = new THREE.IcosahedronGeometry(0.5, 0);
const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 7);
const softDisc = new THREE.CircleGeometry(0.5, 16);
softDisc.rotateX(-Math.PI / 2);
const materials = new Map();

function model(parent, geometry, color, x, y, z, sx, sy, sz, yaw = 0) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 }));
  const mesh = new THREE.Mesh(geometry, materials.get(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.rotation.y = yaw;
  parent.add(mesh);
  return mesh;
}

function tree(parent, x, z, height) {
  model(parent, softDisc, 0x858f80, x + .18, .013, z + .03, height * .65, 1, height * .47);
  model(parent, cylinder, 0x656052, x, height * 0.24, z, .14, height * .48, .14);
  for (let level = 0; level < 3; level++) {
    const width = height * (.65 - .12 * level);
    model(parent, cone, [0x394d43, 0x506355, 0x677968][level],
      x, height * (.42 + .22 * level), z, width, height * .59, width, level * .40);
  }
}

function badge(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.strokeStyle = '#eadcb8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(8, 8, 80, 80, 14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff3d5';
  ctx.font = 'bold 49px Georgia';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 48, 48);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
  sprite.scale.setScalar(.65);
  return sprite;
}

function figure(parent, x, z, color) {
  const swedish = color === colors.swedish;
  model(parent, cube, 0x393830, x - .046, .10, z, .06, .20, .08);
  model(parent, cube, 0x393830, x + .046, .10, z, .06, .20, .08);
  model(parent, cube, color, x, .285, z, .18, .25, .13);
  model(parent, cube, swedish ? 0xc5a465 : 0xc4b792, x, .31, z + .071, .18, .035, .018);
  model(parent, sphere, 0xbda07b, x, .47, z, .14, .16, .14);
  model(parent, cylinder, 0x292925, x, .54, z, swedish ? .17 : .23, .04, .16, Math.PI / 4);
  model(parent, swedish ? cone : cube, 0x333630, x, .57, z, .125, swedish ? .12 : .056, .11);
}

export class Renderer {
  constructor(element, onCell, initialState) {
    this.element = element;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x222d36);
    this.scene.fog = new THREE.Fog(0x384752, 33, 60);
    this.camera = new THREE.OrthographicCamera(-10, 10, 9, -9, .1, 110);
    this.target = new THREE.Vector3(5.5, 0, 5.5);
    this.webgl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.webgl.setClearColor(0xaeb9b0);
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.05;
    this.webgl.domElement.setAttribute('aria-label', 'Изометрическая карта из 144 клеток');
    element.append(this.webgl.domElement);

    this.scene.add(new THREE.HemisphereLight(0xb3d0ea, 0x494137, 1.85));
    const sun = new THREE.DirectionalLight(0xf6dcb3, 1.65);
    sun.position.set(-8, 11, 2);
    this.scene.add(sun);
    this.tiles = [];
    this.tileByKey = new Map();
    this.units = new Map();
    this.obstacles = new Map();
    this.exitMarkers = new Map();
    this.baseColors = new Map();
    this.tick = this.tick.bind(this);
    this.drawEnvironment();
    this.drawBoard();
    this.drawUnits(initialState.units);
    this.drawWeather();

    const ray = new THREE.Raycaster();
    this.webgl.domElement.addEventListener('click', event => {
      const rect = element.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
        1 - (event.clientY - rect.top) / rect.height * 2), this.camera);
      const markers = [...this.units.values()].filter(item => item.visible).map(item => item.userData.marker);
      const marker = ray.intersectObjects(markers, false)[0];
      if (marker) {
        onCell(marker.object.userData.x, marker.object.userData.y);
        return;
      }
      const hit = ray.intersectObjects(this.tiles, false)[0];
      if (hit) onCell(hit.object.userData.x, hit.object.userData.y);
    });
    this.webgl.domElement.addEventListener('wheel', event => {
      event.preventDefault();
      this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom * Math.exp(-event.deltaY * .001), .8, 1.5);
      this.camera.updateProjectionMatrix();
    }, { passive: false });
    new ResizeObserver(() => this.resize()).observe(element);
    this.resize();
    requestAnimationFrame(this.tick);
  }

  drawEnvironment() {
    const world = this.scene;
    model(world, cube, 0x515d62, 6, -.56, 6, 62, .25, 62);
    model(world, cube, 0x294a5b, 15.05, -.40, 5, 5.8, .1, 59);
    for (let i = 0; i < 24; i++) {
      const x = i % 2 ? 11.77 : 18.01;
      const z = -13 + i * 1.65;
      model(world, sphere, i % 3 ? 0x9da9b2 : 0x69808c, x, -.34, z,
        .65 + i % 3 * .35, .13, 2.2, .16 - i % 4 * .11);
    }
    for (let i = 0; i < 38; i++) {
      const x = 13.9 + (i % 7) * .6;
      const z = -17 + i * 1.15;
      model(world, cube, i % 2 ? 0x5a7884 : 0x748289, x, -.33, z, .035, .016, 1.2 + i % 3 * .39, .04);
    }
    for (let i = 0; i < 28; i++) {
      const x = i % 2 ? -2.1 - i % 4 * .8 : i * .8 - 5;
      const z = i % 2 ? i * .74 - 6 : -3.2 - i % 5 * .76;
      model(world, sphere, i % 3 ? 0x607079 : 0x7b8a90, x, -.41, z,
        1.6 + i % 3, .65 + i % 4 * .31, 1.8 + i % 2, i * .4);
    }
    for (let i = 0; i < 57; i++) {
      const x = i % 3 === 0 ? -2 - (i % 6) * .83 : (i % 16) * 1.12 - 4;
      const z = i % 3 === 0 ? (i * .91 % 23) - 6 : -2 - (i % 8) * .77;
      tree(world, x, z, 1.15 + (i * 7 % 11) * .16);
    }
    for (let i = 0; i < 18; i++) {
      const x = 18.6 + i % 5 * 1.3;
      const z = i * 1.25 - 8;
      tree(world, x, z, 1.25 + (i % 4) * .39);
    }
    // Distant silhouette, deliberately outside the fictional tactical grid.
    const fort = new THREE.Group();
    fort.position.set(20.7, -.72, -.5);
    world.add(fort);
    model(fort, cube, 0x89908a, 0, .75, 0, 3.8, 1.5, 6.1);
    for (let i = 0; i < 9; i++) {
      model(fort, cube, 0x9c9d91, -1.81, 1.65, -2.8 + i * .7, .34, .31, .34);
    }
    model(fort, cube, 0x9fa59b, -.25, 1.62, -1.8, 2.07, 3.24, 2.05);
    model(fort, cone, 0x595e53, -.25, 3.49, -1.8, 2.62, .63, 2.62, .49);
    model(fort, cube, 0x656d66, -1.29, 2.22, -1.8, .05, .44, .16);

    this.fires = [];
    for (const [x, z] of [[-1.15, 2.7], [-1.25, 7.1], [10.5, 10.2]]) {
      model(world, cube, 0x52443c, x, .01, z, .49, .1, .14, .55);
      model(world, cube, 0x55453c, x, .015, z, .49, .1, .15, -.59);
      const flame = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xffac56 }));
      flame.position.set(x, .22, z);
      flame.scale.set(.31, .42, .27);
      world.add(flame);
      this.fires.push(flame);
      const light = new THREE.PointLight(0xff9b48, 5, 2.3);
      light.position.set(x, .48, z);
      world.add(light);
    }
  }

  drawBoard() {
    const world = this.scene;
    model(world, cube, 0x495158, 5.5, -.30, 5.5, 12, .40, 12);
    const rock = [0x66717a, 0x77858c, 0x52616a];
    const pale = [0x909da9, 0x9eaab4, 0x87949e, 0xafbac0, 0x9ba5ad];
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const id = key(x, z);
        const isExit = exits.includes(id);
        const choice = (x * 19 + z * 11 + x * z * 3) % 5;
        const road = ([2, 5, 8].includes(z) && x >= 1 && x <= 9) ||
          (x === 1 && z >= 2 && z <= 8) || (x === 9 && z >= 2 && z <= 8);
        const color = isExit ? 0x828b51 : (road ? [0x7f7067, 0x8d7d71, 0x756b67, 0x938479, 0xa09280][choice] : pale[choice]);
        const tile = new THREE.Mesh(cube, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
        tile.position.set(x, -.115, z);
        tile.scale.set(.981, .23, .981);
        tile.userData = { x, y: z };
        world.add(tile);
        this.tiles.push(tile);
        this.tileByKey.set(id, tile);
        this.baseColors.set(id, color);
        if (!road && choice === 3 && !campaign.obstacles[id]) {
          model(world, sphere, 0xbdc8ce, x + .26, .015, z - .20, .40, .055, .23, .25);
          model(world, sphere, 0xa3b4bd, x - .30, .021, z + .26, .29, .074, .16, .65);
        }
        if (road && !isExit && !campaign.obstacles[id]) {
          for (const stagger of [-.17, .17]) {
            model(world, cube, 0x685e57, x, .007, z + stagger, .91, .01, .022);
          }
        }
        if (isExit) {
          const flag = badge('↑', '#4e643b');
          flag.position.set(x + .23, .72, z - .23);
          world.add(flag);
          this.exitMarkers.set(id, flag);
          model(world, cylinder, 0x766c50, x + .23, .32, z - .23, .039, .64, .039);
        }
        const obstacle = campaign.obstacles[id];
        if (!obstacle) continue;
        const prop = new THREE.Group();
        prop.position.set(x, 0, z);
        world.add(prop);
        this.obstacles.set(id, prop);
        if (obstacle.q) {
          if (obstacle.q === 50) {
            figure(prop, -.19, .03, colors.swedish);
            figure(prop, .16, -.13, colors.swedish);
          } else {
            model(prop, cube, colors.neutral, -.16, .17, 0, .32, .34, .56, .32);
            model(prop, cube, 0xa39372, .2, .11, .17, .26, .22, .36, -.35);
          }
          const sign = badge(obstacle.q === 50 ? '✕' : '!', obstacle.q === 50 ? '#405c86' : '#766654');
          sign.position.y = .73;
          prop.add(sign);
        } else if (obstacle.name === 'Ельник') {
          tree(prop, -.18, -.12, 1.23);
          tree(prop, .22, .18, .87);
        } else if (obstacle.name === 'Укрытие') {
          model(prop, cube, 0x645348, 0, .23, 0, .71, .46, .66);
          const roof = model(prop, cube, 0x9babb7, 0, .51, 0, .85, .10, .79);
          roof.rotation.z = .19;
          model(prop, cube, 0xffb370, -.14, .28, .332, .14, .11, .012);
        } else {
          for (let i = 0; i < 3; i++) model(prop, sphere, rock[i], -.2 + i * .2, .12, .14 - i * .09,
            .48 - i * .08, .42 - i * .06, .43, i * .4);
        }
      }
    }
  }

  drawWeather() {
    const points = new Float32Array(420 * 3);
    for (let i = 0; i < points.length; i += 3) {
      points[i] = (i * 0.263 % 26) - 7;
      points[i + 1] = i * 0.137 % 11;
      points[i + 2] = (i * 0.317 % 29) - 8;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    this.snow = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: 0xd8edf6, size: .047, transparent: true, opacity: .52, depthWrite: false
    }));
    this.scene.add(this.snow);
    this.motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  drawUnits(units) {
    for (const unit of units) {
      const group = new THREE.Group();
      const disc = model(group, cylinder, colors.russian, 0, .04, 0, .83, .08, .83);
      const outline = new THREE.Mesh(new THREE.RingGeometry(.44, .5, 36), new THREE.MeshBasicMaterial({ color: 0xf5cd78, side: THREE.DoubleSide }));
      outline.rotation.x = -Math.PI / 2;
      outline.position.y = .03;
      group.add(outline);
      figure(group, -.23, .13, colors.russian);
      figure(group, .18, .13, colors.russian);
      figure(group, 0, -.20, colors.russian);
      const marker = badge(unit.symbol, '#526b48');
      marker.position.y = .91;
      group.add(marker);
      group.userData = { marker, outline, disc, target: new THREE.Vector3(unit.x, 0, unit.y) };
      group.position.copy(group.userData.target);
      this.scene.add(group);
      this.units.set(unit.id, group);
    }
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.element;
    if (!width || !height) return;
    this.webgl.setSize(width, height, false);
    const aspect = width / height;
    const view = Math.max(7.35, 9.05 / aspect);
    this.camera.left = -view * aspect;
    this.camera.right = view * aspect;
    this.camera.bottom = -view;
    this.camera.top = view;
    this.camera.updateProjectionMatrix();
  }

  renderState(state, selected) {
    const inBattle = state.phase === 'BATTLE';
    const menu = state.phase === 'MENU';
    const target = menu ? this.target.clone().add(new THREE.Vector3(-4.8, 0, 4.8)) : this.target;
    this.camera.position.copy(target).add(new THREE.Vector3(17, 17 * Math.SQRT2, 17));
    this.camera.lookAt(target);
    const options = new Map(Battle.options(state, selected).map(cell => [key(cell.x, cell.y), cell.type]));
    const marked = routes.find(route => route.id === state.route)?.exit;
    for (const [id, tile] of this.tileByKey) {
      tile.material.color.setHex(this.baseColors.get(id));
      if (inBattle && selected && !options.has(id) && !exits.includes(id)) tile.material.color.lerp(new THREE.Color(0x828988), .59);
      if (options.has(id)) tile.material.color.lerp(new THREE.Color(options.get(id) === 'MOVE' ? 0xb8ce76 : 0xd59761), .8);
      if (inBattle && id === marked) tile.material.color.setHex(0xd2ab60);
    }
    for (const [id, flag] of this.exitMarkers) flag.scale.setScalar(inBattle && id === marked ? .92 : .65);
    for (const [id, prop] of this.obstacles) prop.visible = !!state.obstacles[id];
    for (const unit of state.units) {
      const group = this.units.get(unit.id);
      group.visible = unit.n > 0 && !unit.exited;
      group.userData.target.set(unit.x, 0, unit.y);
      group.userData.marker.userData = { x: unit.x, y: unit.y };
      group.userData.outline.visible = inBattle && selected === unit.id;
      if (!inBattle) group.position.copy(group.userData.target);
    }
  }

  tick(time) {
    if (this.element.hidden) {
      requestAnimationFrame(this.tick);
      return;
    }
    for (const group of this.units.values()) group.position.lerp(group.userData.target, this.motion ? .24 : 1);
    if (this.motion) {
      const snow = this.snow.geometry.attributes.position;
      const points = snow.array;
      for (let i = 0; i < points.length; i += 3) {
        points[i] += .010;
        points[i + 1] -= .014;
        if (points[i] > 19) points[i] -= 26;
        if (points[i + 1] < .07) points[i + 1] += 11;
      }
      snow.needsUpdate = true;
      for (const [index, fire] of this.fires.entries()) fire.scale.y = .42 + .13 * Math.sin(time / 67 + index);
    }
    this.webgl.render(this.scene, this.camera);
    requestAnimationFrame(this.tick);
  }
}
