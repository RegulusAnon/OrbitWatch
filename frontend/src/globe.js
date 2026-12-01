/** Three.js self-contained Earth scene: selected orbit, sub-satellite ground track and observer. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { meanPeriod, sample } from './propagation.js';

const DEG = Math.PI / 180;
const R = 2;
// Intentional visual compression of radial altitudes; angular coordinates remain exact.
function radial(altitudeKm) {
  return R + 0.46 * Math.log1p(Math.max(0, altitudeKm) / 1200);
}
export function xyz(latDeg, lonDeg, radius) {
  const lat = latDeg * DEG, lon = lonDeg * DEG;
  return new THREE.Vector3(
    radius * Math.cos(lat) * Math.cos(lon),
    radius * Math.sin(lat),
    -radius * Math.cos(lat) * Math.sin(lon),
  );
}

export class Globe {
  constructor(host, onSelect) {
    this.host = host;
    this.onSelect = onSelect;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 160);
    this.camera.position.set(-0.7, 2.3, 7.6);
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setClearAlpha(0);
    host.prepend(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.minDistance = 2.75;
    this.controls.maxDistance = 28;
    this.controls.autoRotate = false;
    this.controls.enablePan = false;
    this.scene.add(new THREE.AmbientLight(0x748dae, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(-7, 6, 8);
    this.scene.add(sun);
    const earthTex = new THREE.TextureLoader().load('/earth.jpg');
    earthTex.colorSpace = THREE.SRGBColorSpace;
    earthTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.earth = new THREE.Mesh(
      new THREE.SphereGeometry(R, 96, 64),
      new THREE.MeshPhongMaterial({ map: earthTex, shininess: 12, specular: 0x194663 }),
    );
    this.scene.add(this.earth);
    this.addAtmosphere();
    this.addStars();
    this.drawGrid();
    this.dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({
      size: 5, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.94,
      depthWrite: false,
    }));
    this.scene.add(this.dots);
    this.visibleIds = [];
    this.orbit = null;
    this.groundTrack = null;
    this.marker = null;
    this.observerMarker = null;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.params.Points.threshold = 0.16;
    this.pointer = new THREE.Vector2();
    this.renderer.domElement.addEventListener('pointerup', e => this.click(e));
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    this.loop = this.loop.bind(this);
    this.loop();
  }

  addAtmosphere() {
    const shader = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false,
      uniforms: { glowColor: { value: new THREE.Color(0x3691db) } },
      vertexShader: `varying vec3 vNormal; varying vec3 vWorld; void main(){ vNormal=normalize(normalMatrix*normal); vec4 viewPos=modelViewMatrix*vec4(position,1.); vWorld=normalize(-viewPos.xyz); gl_Position=projectionMatrix*viewPos; }`,
      fragmentShader: `uniform vec3 glowColor; varying vec3 vNormal; varying vec3 vWorld; void main(){ float f=pow(1.-abs(dot(normalize(vNormal),normalize(vWorld))),3.); gl_FragColor=vec4(glowColor,min(.34,f*.45)); }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.055, 70, 40), shader));
  }

  addStars() {
    // Deterministic stars; no request to third-party imagery servers.
    let seed = 10101;
    function rand() { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; }
    const xyzs = [];
    for (let i = 0; i < 1600; i++) {
      const z = rand() * 2 - 1, phi = rand() * 2 * Math.PI;
      const r = 58;
      xyzs.push(r * Math.sqrt(1 - z*z) * Math.cos(phi), r * z, r * Math.sqrt(1 - z*z) * Math.sin(phi));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyzs, 3));
    this.scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x779bb9, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.5, depthWrite: false })));
  }

  drawGrid() {
    const grid = new THREE.Group();
    const mat = new THREE.LineBasicMaterial({ color: 0x63b7e2, opacity: 0.13, transparent: true });
    for (let lat = -60; lat <= 60; lat += 30) {
      const points = [];
      for (let lon = -180; lon <= 180; lon += 3) points.push(xyz(lat, lon, R * 1.008));
      grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), mat));
    }
    for (let lon = -180; lon < 180; lon += 30) {
      const points = [];
      for (let lat = -90; lat <= 90; lat += 3) points.push(xyz(lat, lon, R * 1.008));
      grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), mat));
    }
    this.scene.add(grid);
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  loop() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.loop);
  }

  click(e) {
    const box = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - box.left) / box.width) * 2 - 1,
      -((e.clientY - box.top) / box.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.dots);
    if (hits.length && this.visibleIds[hits[0].index] != null)
      this.onSelect(this.visibleIds[hits[0].index]);
  }

  update(records, time, selectedId) {
    const points = [], colors = [];
    this.visibleIds = [];
    const c = new THREE.Color();
    for (const item of records) {
      const state = sample(item, time);
      if (!state || !Number.isFinite(state.altitude) || state.altitude < -50) continue;
      const pos = xyz(state.latitude, state.longitude, radial(state.altitude));
      points.push(pos.x, pos.y, pos.z);
      const group = item.groups[0] || '';
      c.set(item.id === selectedId ? 0xf4cb74 : group === 'starlink' ? 0xc69de8 : group === 'gps-ops' ? 0x80e0ac : 0x5ed3f6);
      colors.push(c.r, c.g, c.b);
      this.visibleIds.push(item.id);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    this.dots.geometry.dispose();
    this.dots.geometry = geometry;
    this.selectedOverlay(records.find(x => x.id === selectedId), time);
    return this.visibleIds.length;
  }

  clearObject(obj) {
    if (obj) {
      this.scene.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material && obj.material.dispose) obj.material.dispose();
    }
  }

  selectedOverlay(item, time) {
    for (const key of ['orbit', 'groundTrack', 'marker']) {
      this.clearObject(this[key]);
      this[key] = null;
    }
    if (!item) return;
    const state = sample(item, time);
    if (!state) return;
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12),
      new THREE.MeshBasicMaterial({color: 0xffd078}));
    this.marker.position.copy(xyz(state.latitude, state.longitude, radial(state.altitude)));
    this.scene.add(this.marker);
    const orbitPoints = [], groundPoints = [];
    const period = Math.min(1440, Math.max(20, meanPeriod(item)));
    for (let i = 0; i <= 180; i++) {
      const dt = ((i / 180) - 0.5) * period * 60000;
      const p = sample(item, new Date(time.getTime() + dt));
      if (!p) continue;
      orbitPoints.push(xyz(p.latitude, p.longitude, radial(p.altitude)));
      groundPoints.push(xyz(p.latitude, p.longitude, R * 1.016));
    }
    if (orbitPoints.length > 1) {
      this.orbit = new THREE.Line(new THREE.BufferGeometry().setFromPoints(orbitPoints),
        new THREE.LineBasicMaterial({ color: 0xffbf6c, transparent: true, opacity: 0.8 }));
      this.scene.add(this.orbit);
      this.groundTrack = new THREE.Line(new THREE.BufferGeometry().setFromPoints(groundPoints),
        new THREE.LineBasicMaterial({color: 0x55eeac, transparent: true, opacity: 0.9}));
      this.scene.add(this.groundTrack);
    }
  }

  setObserver(lat, lon) {
    this.clearObject(this.observerMarker);
    this.observerMarker = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12),
      new THREE.MeshBasicMaterial({color: 0xff7088}));
    this.observerMarker.position.copy(xyz(lat, lon, R * 1.018));
    this.scene.add(this.observerMarker);
  }
}
