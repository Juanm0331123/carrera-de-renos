import {
  ACESFilmicToneMapping, CanvasTexture, Color, ConeGeometry, DirectionalLight, EffectComposer, FogExp2, HalfFloatType, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OutputPass, PCFShadowMap,
  PMREMGenerator, PerspectiveCamera, PlaneGeometry, RenderPass, SRGBColorSpace, Scene, UnrealBloomPass, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer,
} from './tres.js';
import { PRESENTACION, aCarrera, avance, dado, ordenEn, velocidad } from '/plan.js';
import { RENOS } from '/renos.js';
import { LUNA, crearCielo } from './cielo.js';
import { BRUMA, cargarModelos, crearMundo } from './mundo.js';
import { Particulas, crearNevada } from './particulas.js';
import { CARRIL, Recorrido } from './recorrido.js';
import { Reno, cargarReno } from './reno.js';

// La nariz va 1,8 m adelante del centro del reno: esa es la que cruza la raya.
const NARIZ = 1.8;
const CHISPAS = ['#7fb0ff', '#ff6a5e', '#ffe9c2', '#5be6a4', '#ffbe4d', '#ff7ac0'];
const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mezcla = (a, b, t) => a + (b - a) * t;
const NIVELES = [
  { puntos: .7, brillo: false, sombra: 0, nieve: 500, capas: 8, arboles: .4 },
  { puntos: 1.25, brillo: false, sombra: 0, nieve: 900, capas: 12, arboles: .6 },
  { puntos: 1.5, brillo: true, sombra: 1024, nieve: 1800, capas: 18, arboles: 1 },
  { puntos: 1.5, brillo: true, sombra: 2048, nieve: 2800, capas: 28, arboles: 1 },
];

// Sombra suave de contacto, para que los cascos no floten.
function borroso() {
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = 64;
  const c = lienzo.getContext('2d');
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  ['rgb(255 255 255 / 1)', 'rgb(255 255 255 / .55)', 'rgb(255 255 255 / 0)'].forEach((x, i) => g.addColorStop(i / 2, x));
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new CanvasTexture(lienzo);
}

export class Pista {
  constructor(lienzo, { nivel = 3, alCuadro = () => {}, alEstallar = () => {}, alCasco = () => {}, alRendirse = () => {} } = {}) {
    this.lienzo = lienzo;
    this.alCuadro = alCuadro;
    this.alEstallar = alEstallar;
    this.alCasco = alCasco;
    this.alRendirse = alRendirse;
    this.nivel = Math.min(nivel, Number(localStorage.getItem('renos-nivel') ?? 3));
    this.render = new WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' });
    this.render.outputColorSpace = SRGBColorSpace;
    this.render.toneMapping = ACESFilmicToneMapping;
    this.render.toneMappingExposure = .92;
    this.render.shadowMap.type = PCFShadowMap;
    this.camara = new PerspectiveCamera(45, 1, .12, 2400);
    this.margen = { izq: 0, der: 0, arr: 0, aba: 0 };
    this.modo = 'sala';
    this.propio = null;
    this.vista = 'tele';
    this.plano = '';
    this.renos = [];
    this.reloj = 0;
    this.cohetes = [];
    this.ojo = new Vector3();
    this.mira = new Vector3();
    this.lentos = [];
    new ResizeObserver(() => this.medir()).observe(lienzo);
  }

  async cargar() {
    await Promise.all([document.fonts.load('40px Shrikhand', 'Meta'), document.fonts.load('900 40px Archivo', '123')]);
    [this.modelos, this.base] = await Promise.all([cargarModelos(), cargarReno()]);
    this.listo = true;
  }

  // Arma el recorrido. Solo se rehace si cambia el número de renos o la duración.
  preparar(cuantos, largo) {
    const clave = `${cuantos} ${largo}`;
    if (!this.listo || clave === this.clave) return;
    this.clave = clave;
    this.escena?.traverse((n) => { n.geometry?.dispose?.(); });
    const nivel = NIVELES[this.nivel];
    const e = this.escena = new Scene();
    e.fog = new FogExp2(BRUMA.color, BRUMA.densidad);
    this.recorrido = new Recorrido(largo);
    this.cielo = crearCielo({ capas: nivel.capas });
    this.cielo.aurora.pintar(this.render, 0);
    const generador = new PMREMGenerator(this.render);
    const soloCielo = new Scene();
    soloCielo.add(this.cielo.grupo);
    e.environment = generador.fromScene(soloCielo, .04, .1, 2000).texture;
    e.environmentIntensity = .42;
    generador.dispose();
    e.add(this.cielo.grupo);

    e.add(new HemisphereLight(0x7f9bff, 0x2b3f96, .85));
    this.luna = new DirectionalLight(0xb9ccff, 1.75);
    this.luna.shadow.mapSize.setScalar(nivel.sombra || 512);
    Object.assign(this.luna.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 130 });
    this.luna.shadow.bias = -.0006;
    this.luna.shadow.normalBias = .035;
    this.luna.shadow.intensity = .82;
    this.relleno = new DirectionalLight(0xffc48a, 1.05);
    e.add(this.luna, this.luna.target, this.relleno, this.relleno.target);

    this.mundo = crearMundo(this.recorrido, cuantos, this.modelos, { arboles: nivel.arboles, halos: true });
    e.add(this.mundo.grupo);
    this.renos = RENOS.slice(0, cuantos).map((r, i) => new Reno(this.base, r, i));
    this.sitios = this.renos.map((_, i) => ({ s: -NARIZ, u: this.carril(i), v: 0 }));
    for (const r of this.renos) e.add(r.grupo);
    const mancha = new MeshBasicMaterial({ color: 0x0a1650, map: borroso(), transparent: true, opacity: .62, depthWrite: false });
    this.manchas = new InstancedMesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mancha, cuantos);
    this.manchas.frustumCulled = false;
    this.manchas.renderOrder = 1;
    e.add(this.manchas);

    this.polvo = new Particulas(1400);
    this.brillos = new Particulas(4200, { brilla: true });
    this.nevada = crearNevada(nivel.nieve);
    this.nevada.material.uniforms.ojo.value = this.camara.position;
    e.add(this.polvo.puntos, this.brillos.puntos, this.nevada);

    this.flecha = new Mesh(new ConeGeometry(.26, .5, 4).rotateX(Math.PI), new MeshBasicMaterial({ color: new Color(1.5, .85, .06) }));
    this.flecha.visible = false;
    e.add(this.flecha);
    this.ajustarNivel();
    this.ponerGesto();
  }

  carril(i) { return (i - (this.renos.length - 1) / 2) * CARRIL; }

  ajustarNivel() {
    const nivel = NIVELES[this.nivel];
    this.render.shadowMap.enabled = nivel.sombra > 0;
    this.luna.castShadow = nivel.sombra > 0;
    this.composicion?.dispose();
    this.composicion = null;
    if (nivel.brillo) {
      this.composicion = new EffectComposer(this.render, new WebGLRenderTarget(8, 8, { type: HalfFloatType, samples: 4 }));
      this.composicion.addPass(new RenderPass(this.escena, this.camara));
      this.composicion.addPass(new UnrealBloomPass(new Vector2(8, 8), .34, .5, 1));
      this.composicion.addPass(new OutputPass());
    }
    this.medir(true);
  }

  medir(forzar = false) {
    const { clientWidth: w, clientHeight: h } = this.lienzo;
    if (!w || !h || (!forzar && w === this.w && h === this.h)) return;
    this.w = w;
    this.h = h;
    const puntos = Math.min(devicePixelRatio, NIVELES[this.nivel].puntos);
    this.render.setPixelRatio(puntos);
    this.render.setSize(w, h, false);
    this.composicion?.setPixelRatio(puntos);
    this.composicion?.setSize(w, h);
    this.puntos = puntos;
    if (this.quieta) this.cuadro(performance.now());
  }

  // -- Qué se muestra --------------------------------------------------------

  sala() { if (this.modo !== 'sala') { this.modo = 'sala'; this.plan = null; this.plano = ''; this.ponerGesto(); } }

  correr(plan, inicio) {
    if (this.plan?.semilla === plan.semilla && this.modo === 'carrera') { this.inicio = inicio; return; }
    this.modo = 'carrera';
    this.plan = plan;
    this.inicio = inicio;
    this.plano = '';
    this.planes = this.libreto(plan);
    this.ponerGesto();
  }

  podio(orden) {
    if (this.modo === 'podio') return;
    this.modo = 'podio';
    this.plan = null;
    this.orden = orden;
    this.plano = '';
    this.ponerGesto();
    if (!this.escena) return;
    this.pendientes = Array.from({ length: 16 }, (_, i) => ({ en: this.reloj + .5 + i * .55, i }));
  }

  ponerGesto() { for (const r of this.renos) { r.hacer(r.indice % 3 === 1 ? 'Idle_2' : 'Idle'); r.ganador = false; } }

  // Cambia de cámara cada pocos segundos, siempre igual en todas las pantallas.
  libreto(plan) {
    const azar = dado(plan.semilla ^ 0x5bd1);
    const planes = [{ desde: 0, cual: 'arranque' }];
    const bolsa = [];
    let t = 4.6;
    let antes = '';
    while (t < plan.duracion - 6.5) {
      if (!bolsa.length) bolsa.push(...['lado', 'dron', 'rasante', 'lider', 'tren', 'frente'].sort(() => azar() - .5));
      if (bolsa[0] === antes) bolsa.push(bolsa.shift());
      antes = bolsa.shift();
      planes.push({ desde: t, cual: antes, lado: azar() < .5 ? -1 : 1 });
      t += antes === 'rasante' ? 3.4 : 4.4 + azar() * 1.4;
    }
    planes.push({ desde: plan.duracion - 6, cual: 'recta' }, { desde: plan.duracion - 1.5, cual: 'meta' });
    return planes;
  }

  animar(i, cuantos = 1) {
    const r = this.renos[i];
    if (!r || !this.escena) return;
    const p = r.grupo.position;
    for (let k = 0; k < Math.min(14, cuantos * 2); k++) this.brillos.lanzar(p.x + (Math.random() - .5) * 1.2, p.y + 2.2, p.z + (Math.random() - .5) * 1.6, (Math.random() - .5) * 2.4, 2.4 + Math.random() * 2.4, (Math.random() - .5) * 2.4 + this.vz(i), k % 3 ? RENOS[i].color : '#fff3c4', .9 + Math.random() * .7, .2 + Math.random() * .16, .6);
    this.bulla = Math.min(1, (this.bulla ?? 0) + cuantos * .05);
  }
  vz(i) { return -this.sitios[i].v * .9; }

  lanzarCohete(x, y, z) {
    const color = CHISPAS[Math.floor(Math.random() * CHISPAS.length)];
    const sube = .85;
    for (let k = 0; k < 16; k++) this.brillos.lanzar(x, y + (k / 16) * 26, z, 0, 2, 0, '#ffd9a0', .28, .34, 0, (k / 16) * sube);
    this.cohetes.push({ en: this.reloj + sube, x, y: y + 27, z, color });
  }

  estallar({ x, y, z, color }) {
    const n = 120;
    const fuerza = 11 + Math.random() * 5;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1);
      const v = fuerza * (i % 3 ? 1 : .55) * (.9 + Math.random() * .2);
      this.brillos.lanzar(x, y, z, Math.sin(b) * Math.cos(a) * v, Math.cos(b) * v, Math.sin(b) * Math.sin(a) * v, i % 6 ? color : '#fff6dd', 1.1 + Math.random() * .8, .62, 3.2);
    }
    this.alEstallar();
  }

  // -- Cada cuadro -----------------------------------------------------------

  andar() { this.quieta = false; this.render.setAnimationLoop((ahora) => this.cuadro(ahora)); }
  parar() { this.quieta = true; this.render.setAnimationLoop(null); }

  cuadro(ahora) {
    if (!this.escena || !this.w) return;
    const dt = Math.min(.1, (ahora - (this.antes ?? ahora)) / 1000);
    if (this.antes && !document.hidden) this.vigilar(ahora - this.antes);
    this.antes = ahora;
    this.reloj += dt;
    this.bulla = Math.max(0, (this.bulla ?? 0) - dt * .35);
    const real = this.plan ? (performance.now() - this.inicio) / 1000 - PRESENTACION : 0;
    const t = this.plan ? aCarrera(this.plan, real) : 0;
    const lento = this.plan && real > this.plan.lenta.desde && t < this.plan.lenta.hasta ? .3 : 1;
    if (this.modo === 'podio') this.moverPodio(dt);
    else this.moverRenos(t, dt, lento);
    this.moverCamara(t, real, dt);
    this.ambientar(t, dt, lento);
    this.alCuadro({ t, real, dt, modo: this.modo, orden: this.plan ? ordenEn(this.plan, Math.max(0, t)) : null, plano: this.plano });
    if (this.composicion) this.composicion.render(dt);
    else this.render.render(this.escena, this.camara);
  }

  moverRenos(t, dt, lento) {
    const { recorrido: rec, plan } = this;
    this.renos.forEach((r, i) => {
      const sitio = this.sitios[i];
      const corre = plan && t > 0;
      const s = corre ? avance(plan, i, t) : 0;
      const v = corre ? velocidad(plan, i, t) : 0;
      sitio.s = s - NARIZ;
      sitio.v = v;
      const k = suave(10, 60, s) * (plan ? 1 - suave(plan.largo - 60, plan.largo - 15, s) : 1);
      sitio.u = this.carril(i) + k * (.42 * Math.sin(s / 17 + i * 2.1) + .2 * Math.sin(s / 7 + i));
      r.grupo.matrixAutoUpdate = false;
      const giro = -k * .42 / 17 * Math.cos(s / 17 + i * 2.1);
      r.grupo.matrix.copy(rec.matriz(sitio.s, sitio.u, .02, giro, 1, true));
      r.grupo.position.setFromMatrixPosition(r.grupo.matrix);
      r.grupo.visible = true;
      if (v > 2.5) r.hacer('Gallop', Math.max(.75, v / 11.5) * lento);
      else if (v > .25) r.hacer('Walk', Math.max(.6, v / 1.6));
      else if (r.gesto === 'Gallop' || r.gesto === 'Walk') r.hacer('Idle');
      else if (!plan && Math.random() < dt * .09) r.hacer(['Idle', 'Idle_2', 'Eating', 'Idle_Headlow'][Math.floor(Math.random() * 4)]);
      else if (plan && t < 0 && r.gesto !== 'Idle_2') r.hacer('Idle_2', 1.4);
      const antes = r.fase ?? 0;
      r.mover(dt, v);
      if (v > 4) {
        const pisa = (antes < .3 && r.fase >= .3) || (antes < .72 && r.fase >= .72);
        if (pisa) { this.levantarNieve(r, sitio, v, lento); this.alCasco(i); }
        if (v > 17.2 && Math.random() < dt * 60) this.brillos.lanzar(r.grupo.position.x + (Math.random() - .5), r.grupo.position.y + .5 + Math.random() * 1.5, r.grupo.position.z + 1.6, 0, .6, -v * .35, Math.random() < .5 ? '#ffe9a8' : r.reno.color, .5 + Math.random() * .5, .22, 0);
      }
    });
  }

  levantarNieve(r, sitio, v, lento) {
    const m = this.recorrido.marco(sitio.s);
    for (const [atras, n] of [[-1.05, 5], [.9, 3]]) {
      const p = m.punto.clone().addScaledVector(m.avanza, atras).addScaledVector(m.lado, sitio.u);
      for (let k = 0; k < n; k++) {
        const lado = (Math.random() - .5) * 3.2;
        const va = v * (.22 + Math.random() * .3);
        this.polvo.lanzar(p.x + m.lado.x * lado * .12, p.y + .08, p.z, (m.avanza.x * va + m.lado.x * lado) * lento, (1.2 + Math.random() * 2.6) * lento, (m.avanza.z * va + m.lado.z * lado) * lento, '#dfe9ff', (.45 + Math.random() * .5) / lento, .22 + Math.random() * .4, 6.5 * lento * lento);
      }
    }
  }

  moverPodio(dt) {
    const { matriz, puestos } = this.mundo.tarima;
    const m = new Matrix4();
    this.renos.forEach((r, i) => {
      const puesto = this.orden.indexOf(i);
      const [x, h, z, giro] = puesto < 3 ? [puestos[puesto][0], puestos[puesto][1], .1, [Math.PI - .5, Math.PI + .45, Math.PI - .45][puesto]]
        : [(puesto % 2 ? -1 : 1) * (7.6 + Math.floor((puesto - 3) / 2) * 2.3), 0, -.6 - Math.floor((puesto - 3) / 2) * .8, Math.PI + (puesto % 2 ? .5 : -.5)];
      r.grupo.matrixAutoUpdate = false;
      r.grupo.matrix.copy(matriz).multiply(m.makeRotationY(giro).setPosition(x, h, z));
      r.grupo.position.setFromMatrixPosition(r.grupo.matrix);
      Object.assign(this.sitios[i], { v: 0 });
      if (['Gallop', 'Walk'].includes(r.gesto)) r.hacer('Idle_2');
      r.mover(dt, 0);
    });
    while (this.pendientes?.length && this.pendientes[0].en < this.reloj) {
      this.pendientes.shift();
      const p = new Vector3((Math.random() - .5) * 46, 2, -16 - Math.random() * 22).applyMatrix4(matriz);
      this.lanzarCohete(p.x, p.y, p.z);
    }
  }

  // Dónde está el grupo que pelea la punta y qué tan regado va.
  grupo() {
    const s = this.sitios.map((x) => x.s).sort((a, b) => b - a);
    const cerca = s.filter((x) => x > s[0] - 20);
    return { punta: s[0], centro: cerca.reduce((a, b) => a + b, 0) / cerca.length, cola: cerca.at(-1), abre: cerca[0] - cerca.at(-1) };
  }

  moverCamara(t, real, dt) {
    const { recorrido: rec, camara, reloj } = this;
    const ojo = new Vector3(), mira = new Vector3();
    let fov = 42, sigue = 9, plano = this.modo, semi = 0;
    const pon = (s, u, h) => rec.sitio(s, u, Math.max(h, rec.altura(s, u) + .5), ojo);
    const ve = (s, u, h) => rec.sitio(s, u, h, mira);

    if (this.modo === 'sala') {
      const a = Math.sin(reloj * .11) * .62;
      const lejos = 9.5 + this.renos.length * .55 + Math.sin(reloj * .07) * 1.2;
      pon(Math.cos(a) * lejos, Math.sin(a) * lejos * 1.1, 2.6 + Math.sin(reloj * .09) * .7);
      ve(-1.2, 0, 1.75);
      fov = 40;
      semi = (this.renos.length * CARRIL + 1.6) / 2 / (lejos - 1.2);
    } else if (this.modo === 'podio') {
      const a = Math.sin(reloj * .16) * .3;
      ojo.set(Math.sin(a) * 13, 2.5 + Math.sin(reloj * .12) * .5, Math.cos(a) * 13).applyMatrix4(this.mundo.tarima.matriz);
      mira.set(0, 2.7, 0).applyMatrix4(this.mundo.tarima.matriz);
      semi = 7.3 / 12;
    } else if (real < 0) {
      const n = this.renos.length;
      const corte = -3.6;
      if (real < corte) {
        plano = 'desfile';
        const k = suave(-PRESENTACION + .3, corte - .2, real) * .55 + Math.min(1, Math.max(0, (real + PRESENTACION - .3) / (PRESENTACION + corte - .5))) * .45;
        const u = this.carril(mezcla(-.1, n - .9, k));
        pon(5.3, u + 1.5, 1.95);
        ve(-.6, u - .15, 1.62);
        this.presenta = Math.min(n - 1, Math.max(0, Math.round(k * (n - 1))));
        fov = 42;
      } else {
        plano = 'conteo';
        const k = (real - corte) / -corte;
        pon(mezcla(9, 20, k), mezcla(5, -1.5, k), mezcla(1.1, 4.6, k));
        ve(-1, 0, mezcla(2.2, 3.4, k));
        fov = 50;
      }
      sigue = 30;
    } else {
      const { punta, centro, abre } = this.grupo();
      const propio = this.vista === 'propio' && this.propio != null;
      const plan = this.plan;
      const actual = this.planes.findLast((p) => p.desde <= Math.min(real, plan.duracion));
      plano = propio && !['meta'].includes(actual.cual) ? 'propio' : actual.cual;
      const va = real - actual.desde;
      const ancho = Math.max(9, abre);
      if (plano === 'propio') {
        const { s, u, v } = this.sitios[this.propio];
        const entra = suave(0, 2.5, real);
        pon(s - mezcla(5, 7.4, entra), u * .82 + Math.sin(real * .5) * 1.1, 3.1 + Math.sin(real * 1.1) * .12);
        ve(s + 9, u * .7, 1.25);
        fov = 56 + Math.max(0, v - 13) * 1.6;
        sigue = 12;
      } else if (plano === 'arranque') {
        pon(punta + mezcla(13, 9.5, suave(0, 4, va)), mezcla(-2, 4.5, suave(0, 4.6, va)), mezcla(3.8, 1.5, suave(0, 2.4, va)));
        ve(centro, 0, 1.4);
        fov = 48;
      } else if (plano === 'frente') {
        pon(punta + 8.5 + ancho * .12, actual.lado * mezcla(6, 2.5, va / 5), 1.25 + va * .12);
        ve(punta - 5, 0, 1.45);
        fov = 44;
      } else if (plano === 'lado' || plano === 'tren') {
        if (plano === 'tren') { pon(centro + mezcla(-4, 5, va / 5.5), 10.1, 4.3); ve(centro + 1.5, .8, 1.3); } else { pon(centro + mezcla(9, 5, va / 5.5), 10.2, 1.5); ve(centro - .5, -1.5, 1.35); }
        fov = plano === 'tren' ? Math.min(68, 46 + ancho) : Math.min(66, 46 + ancho);
      } else if (plano === 'dron') {
        pon(centro - 15 - ancho * .35, actual.lado * mezcla(6.5, 2, va / 5), Math.min(5.3, 3.4 + va * .6));
        ve(centro + 12, 0, .9);
        fov = 52;
      } else if (plano === 'rasante') {
        if (this.plano !== `rasante${actual.desde}`) this.fijo = punta + 27;
        pon(this.fijo, actual.lado * 11, 1.35);
        ve(Math.min(centro + 1, this.fijo + 26), 0, 1.5);
        fov = 42;
        sigue = 14;
        plano = `rasante${actual.desde}`;
      } else if (plano === 'lider') {
        const i = this.sitios.reduce((m, x, k) => (x.s > this.sitios[m].s ? k : m), 0);
        const u = this.lideraU = mezcla(this.lideraU ?? this.sitios[i].u, this.sitios[i].u, Math.min(1, dt * 2.5));
        const a = mezcla(.5, 1.5, va / 5) * actual.lado;
        pon(punta + Math.cos(a) * 6.4, u + Math.sin(a) * 6, 1.75);
        ve(punta - .6, u, 1.5);
        fov = 40;
      } else if (plano === 'recta') {
        pon(punta + 10 + ancho * .2, mezcla(7.5, 3.6, va / 4.5), mezcla(2.7, 1.45, va / 4.5));
        ve(punta - 4, 0, 1.6);
        fov = 45;
      } else {
        const sale = suave(plan.duracion + 2.8, plan.total + .5, real);
        const gana = this.carril(plan.orden[0]);
        const lado = gana < 0 ? -1 : 1;
        pon(plan.largo + mezcla(6.4, 17, sale), lado * mezcla(9.6, 4, sale), mezcla(1.7, 3.4, sale));
        ve(plan.largo + mezcla(Math.min(-.6, (punta - plan.largo) * .35), 17, sale), mezcla(gana * .55, 0, sale), mezcla(1.6, 2, sale));
        fov = 47;
      }
    }

    const corte = plano !== this.plano;
    this.plano = plano;
    const k = corte ? 1 : 1 - Math.exp(-dt * sigue);
    if (this.modo === 'carrera' && real > 0 && !plano.startsWith('rasante') && plano !== 'meta') {
      // La cámara va montada en el grupo: se corrige la distancia, no el avance.
      const paso = new Vector3().subVectors(mira, this.metaMira ?? mira);
      if (!corte) { this.ojo.add(paso); this.mira.add(paso); }
    }
    this.metaMira = mira.clone();
    this.ojo.lerp(ojo, k);
    this.mira.lerp(mira, k);
    camara.position.copy(this.ojo);
    if (real > 0 && this.modo === 'carrera' && plano !== 'meta') camara.position.add({ x: Math.sin(reloj * 13) * .012, y: Math.sin(reloj * 17) * .02, z: 0 });
    camara.lookAt(this.mira);
    // Quien se atraviesa frente a la cámara no se dibuja: taparía toda la pantalla.
    if (this.modo === 'carrera') this.renos.forEach((r, i) => { r.grupo.visible = i === this.propio && plano === 'propio' || r.grupo.position.distanceTo(camara.position) > (plano === 'propio' ? 5.2 : 2.4); });

    // Lo importante queda en el centro de lo que dejan libre los tableros.
    const { izq, der, arr, aba } = this.margen;
    const libreW = Math.max(120, this.w - izq - der), libreH = Math.max(120, this.h - arr - aba);
    const quiere = Math.tan((fov * Math.PI) / 360) * Math.max(this.h / libreH, semi ? 0 : (this.h / libreW) * 1.25);
    camara.fov = Math.min(100, (Math.atan(Math.max(quiere, (semi * this.h) / libreW)) * 360) / Math.PI);
    camara.aspect = this.w / this.h;
    camara.setViewOffset(this.w, this.h, (der - izq) / 2, (aba - arr) / 2, this.w, this.h);
  }

  ambientar(t, dt, lento) {
    const { camara, reloj, mundo } = this;
    const escala = (this.h * this.puntos) / (2 * Math.tan((camara.fov * Math.PI) / 360));
    this.polvo.actualizar(reloj, escala);
    this.brillos.actualizar(reloj, escala);
    Object.assign(this.nevada.material.uniforms.reloj, { value: reloj });
    this.nevada.material.uniforms.escala.value = escala;
    this.cielo.grupo.position.copy(camara.position).setY(camara.position.y * .6);
    this.cielo.material.uniforms.reloj.value = reloj;
    this.vuelta = (this.vuelta ?? 0) + 1;
    if (this.vuelta % 3 === 0) this.cielo.aurora.pintar(this.render, reloj);
    this.cielo.material.uniforms.fiesta.value = this.modo === 'podio' ? 1 : 0;
    mundo.bombillos.reloj.value = reloj;
    mundo.bombillos.escala.value = escala;
    mundo.bombillos.ritmo.value = this.modo === 'sala' ? 1.8 : this.modo === 'podio' ? 7 : 4.5;
    mundo.publico.reloj.value = reloj;
    const fiesta = this.modo === 'podio' ? .8 : this.modo === 'carrera' ? (t > this.plan.duracion - 5 ? .9 : .4) : .12;
    mundo.publico.brinco.value += (Math.min(1.3, fiesta + this.bulla * .7) - mundo.publico.brinco.value) * Math.min(1, dt * 3);

    // Luces que siguen al grupo.
    const centro = this.modo === 'podio' ? this.renos[this.orden[0]].grupo.position : this.recorrido.centro(this.grupo().centro, new Vector3());
    this.luna.target.position.copy(centro);
    this.luna.position.copy(centro).addScaledVector(LUNA, 62);
    this.relleno.target.position.copy(this.mira);
    this.relleno.position.copy(camara.position).add({ x: 0, y: 5, z: 0 });
    const m = new Matrix4(), gira = new Matrix4();
    this.renos.forEach((r, i) => {
      m.copy(r.grupo.matrix).multiply(gira.makeScale(1, 1, 2).setPosition(0, .012, .15));
      this.manchas.setMatrixAt(i, m);
    });
    this.manchas.instanceMatrix.needsUpdate = true;

    // El tren adelanta y se deja alcanzar.
    if (this.modo === 'carrera' && t > 0) this.via = this.grupo().centro + 16 + Math.sin(t * .21) * 26;
    else this.via = this.modo === 'podio' ? this.recorrido.largo + 58 : ((reloj * 9) % 230) - 85;
    mundo.moverTren(this.via);
    this.humo = (this.humo ?? 0) + dt * 14 * lento;
    while (this.humo > 1) { this.humo -= 1; const c = mundo.chimenea; this.polvo.lanzar(c.x, c.y, c.z, (Math.random() - .5) * .8, 3 + Math.random(), this.modo === 'carrera' ? -5 : -3, '#aebbe6', 1.5 + Math.random(), 1 + Math.random() * .8, -.4); }

    this.cohetes = this.cohetes.filter((c) => (c.en > reloj ? true : (this.estallar(c), false)));
    this.flecha.visible = this.propio != null && this.modo !== 'podio';
    if (this.flecha.visible) {
      const p = this.renos[this.propio].grupo.position;
      this.flecha.position.set(p.x, p.y + 3.35 + Math.sin(reloj * 5) * .14, p.z);
      this.flecha.rotation.y = reloj * 2.4;
    }
  }

  // Si el equipo no da abasto, baja la calidad en vez de trabarse.
  vigilar(ms) {
    if (this.sinVigilar || ms > 3000) return;
    this.lentos.push(ms);
    this.sumado = (this.sumado ?? 0) + ms;
    if (this.lentos.length < 90 && (this.sumado < 5000 || this.lentos.length < 8)) return;
    const orden = this.lentos.slice(Math.floor(this.lentos.length / 4)).sort((a, b) => a - b);
    const media = orden[Math.floor(orden.length / 2)];
    this.lentos = [];
    this.sumado = 0;
    if (media < 27) { this.previa = null; return; }
    if (this.nivel === 0) {
      if (media > 130) { this.parar(); this.alRendirse(); }
      this.sinVigilar = true;
      return;
    }
    // Si bajar no sirvió, el límite es la pantalla (ahorro de batería) y no el dibujo: se deja como estaba.
    if (this.previa && media > this.previa.media * .93 && media < 45) {
      this.nivel = this.previa.nivel;
      this.sinVigilar = true;
      localStorage.removeItem('renos-nivel');
      this.ajustarNivel();
      return;
    }
    this.previa = { media, nivel: this.nivel };
    this.nivel -= media > 60 ? Math.min(2, this.nivel) : 1;
    localStorage.setItem('renos-nivel', this.nivel);
    this.ajustarNivel();
  }
}
