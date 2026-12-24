import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, GLTFLoader, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, LineBasicMaterial, LineSegments,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Points, SRGBColorSpace, ShaderMaterial, TorusGeometry, Vector3, mergeGeometries,
} from './tres.js';
import { ANCHO, CARRIL, ruido } from './recorrido.js';
import { dado } from '/plan.js';

export const FOCOS = ['#ff3b3b', '#ffc23d', '#36d17c', '#4d8dff', '#ff5fb0'];
export const BRUMA = { color: 0x1c2c70, densidad: .0058 };
const azar = dado(2412);
const entre = (a, b) => a + azar() * (b - a);

// -- Modelos del decorado (Kenney, CC0) --------------------------------------

const MODELOS = ['tree-snow-a', 'tree-snow-b', 'tree-snow-c', 'tree-decorated-snow', 'snowman', 'snowman-hat', 'nutcracker', 'gingerbread-man', 'gingerbread-woman', 'train-locomotive', 'train-tender', 'train-wagon', 'train-wagon-logs',
  'candy-cane-red', 'candy-cane-green', 'lantern', 'present-a-cube', 'present-b-round', 'present-b-rectangle', 'present-a-rectangle', 'sled-long', 'rocks-large', 'snow-pile'];

export async function cargarModelos() {
  const cargador = new GLTFLoader();
  const lista = await Promise.all(MODELOS.map((m) => cargador.loadAsync(`/3d/modelos/${m}.glb`)));
  let material = null;
  const formas = {};
  lista.forEach((g, i) => {
    g.scene.updateMatrixWorld(true);
    const partes = [];
    g.scene.traverse((n) => {
      if (!n.isMesh) return;
      material ??= new MeshStandardMaterial({ map: n.material.map, roughness: .78, metalness: 0 });
      const parte = n.geometry.clone().applyMatrix4(n.matrixWorld);
      for (const nombre of Object.keys(parte.attributes)) if (!['position', 'normal', 'uv'].includes(nombre)) parte.deleteAttribute(nombre);
      partes.push(parte);
    });
    formas[MODELOS[i]] = partes.length > 1 ? mergeGeometries(partes) : partes[0];
  });
  return { formas, material };
}

const sembrar = (forma, material, matrices) => {
  const m = new InstancedMesh(forma, material, matrices.length);
  matrices.forEach((x, i) => m.setMatrixAt(i, x));
  m.computeBoundingSphere();
  return m;
};

// -- Letreros ----------------------------------------------------------------

export function letrero(texto, { ancho = 1024, alto = 256, fondo = '#c8202a', hondo = '#7d0c13', tinta = '#fff4d6', escala = .7 } = {}) {
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const c = lienzo.getContext('2d');
  const oro = c.createLinearGradient(0, 0, ancho, alto);
  ['#fff0bf', '#e3b45c', '#94641d', '#ffe7a6', '#a87626'].forEach((x, i) => oro.addColorStop(i / 4, x));
  c.fillStyle = oro;
  c.fillRect(0, 0, ancho, alto);
  const r = alto * .075;
  const f = c.createLinearGradient(0, 0, 0, alto);
  f.addColorStop(0, fondo);
  f.addColorStop(1, hondo);
  c.fillStyle = f;
  c.fillRect(r, r, ancho - 2 * r, alto - 2 * r);
  c.font = `${alto * escala}px Shrikhand`;
  const mide = c.measureText(texto).width;
  const cabe = Math.min(1, (ancho * .84) / mide);
  c.font = `${alto * escala * cabe}px Shrikhand`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = 'rgb(0 0 0 / .4)';
  c.fillText(texto, ancho / 2, alto * .56);
  c.fillStyle = tinta;
  c.fillText(texto, ancho / 2, alto * .525);
  const t = new CanvasTexture(lienzo);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// -- Suelo -------------------------------------------------------------------

function crearSuelo(rec, carriles) {
  const lado = [ANCHO, 9.2, 9.7, 10.4, 11.4, 12.6, 14, 15.5, 18, 20, 21.5, 24, 28, 35, 44, 56, 72, 92, 118, 150, 190];
  const us = [...lado.map((u) => -u).reverse(), -5.8, -2.9, 0, 2.9, 5.8, ...lado];
  const puntos = [], via = [], caras = [];
  const filas = Math.ceil((rec.largo + 620) / 4);
  const p = new Vector3();
  for (let i = 0; i <= filas; i++) {
    const s = -300 + i * 4;
    const m = rec.marco(s);
    us.forEach((u, j) => {
      p.copy(m.punto).addScaledVector(m.lado, u);
      puntos.push(p.x, p.y + rec.altura(s, u), p.z);
      via.push(s, u);
      if (i && j) { const n = i * us.length + j; caras.push(n, n - us.length, n - 1, n - 1, n - us.length, n - us.length - 1); }
    });
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(puntos, 3));
  g.setAttribute('via', new Float32BufferAttribute(via, 2));
  g.setIndex(caras.reverse());
  g.computeVertexNormals();
  const material = new MeshStandardMaterial({ roughness: .86, metalness: 0 });
  material.onBeforeCompile = (s) => {
    s.uniforms.largo = { value: rec.largo };
    s.uniforms.mitad = { value: (carriles * CARRIL) / 2 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 via; varying vec2 vVia;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvVia = via;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vVia; uniform float largo, mitad;
      float azar(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(azar(i), azar(i + vec2(1, 0)), f.x), mix(azar(i + vec2(0, 1)), azar(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float s = vVia.x, u = vVia.y, a = abs(u);
        float cerca = smoothstep(70., 12., length(vViewPosition));
        float pista = smoothstep(9.3, 8.5, a);
        vec3 nieve = mix(vec3(.5, .62, .96), vec3(.82, .88, 1.), ruido(vVia * .19) * .6 + ruido(vVia * 1.3) * .4 * cerca);
        vec3 pisada = mix(vec3(.36, .48, .86), vec3(.58, .7, .98), ruido(vec2(s * .5, u * 3.)) * .55 + ruido(vec2(s * 2.2, u * 6.)) * .3 * cerca + ruido(vVia * vec2(7., 9.)) * .22 * cerca);
        diffuseColor.rgb = mix(nieve, pisada, pista);
        float c = (u + mitad) / ${CARRIL.toFixed(1)};
        float raya = abs(fract(c - .5) - .5) * ${CARRIL.toFixed(1)};
        float fino = fwidth(u) * 1.2;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .27, .74), smoothstep(.07 + fino, .035, raya) * step(a, mitad + .12) * .72);
        float marca = abs(mod(s + 25., 50.) - 25.);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .1, .16), smoothstep(.2 + fwidth(s), .1, marca) * step(a, mitad) * step(20., s) * step(s, largo - 20.) * .6);
        float meta = step(abs(s - largo - 1.2), 1.2) * step(a, 8.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(mod(floor((s - largo) / .6) + floor(u / .6), 2.) * .93 + .03), meta);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .06, .12), step(abs(s), .22) * step(a, 8.6));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float ds = abs(mod(s + 14., 28.) - 14.), du = a - 10.8;
        float farol = exp(-(ds * ds * .016 + du * du * .045));
        totalEmissiveRadiance += vec3(1., .5, .15) * farol * .62 * diffuseColor.rgb;
        vec3 tono = .5 + .5 * cos(6.2832 * (s / 42. + vec3(0., .33, .67)));
        totalEmissiveRadiance += tono * exp(-(a - 10.5) * (a - 10.5) * .07) * .1;
        vec2 q = vVia * vec2(21., 27.);
        q.y += azar(vec2(floor(q.x), 3.)) * 40.;
        vec2 grano = floor(q);
        float suerte = azar(grano);
        float chispa = step(.965, suerte) * pow(max(0., sin(suerte * 6283. + dot(normalize(vViewPosition), vec3(61., 47., 33.)))), 24.);
        totalEmissiveRadiance += vec3(.8, .9, 1.) * chispa * smoothstep(34., 9., length(vViewPosition)) * 1.1;`);
  };
  const suelo = new Mesh(g, material);
  suelo.receiveShadow = true;
  return suelo;
}

// -- Bombillos ---------------------------------------------------------------

class Bombillos {
  constructor() { this.lista = []; }

  poner(punto, color, tam = .11, halo = 1) { this.lista.push({ punto: punto.clone(), color: new Color(color), tam, halo }); }

  armar(conHalo) {
    const n = this.lista.length;
    const grupo = new Group();
    const tinte = new Float32Array(n * 3), fase = new Float32Array(n), lugar = new Float32Array(n * 3), tam = new Float32Array(n);
    const m = new InstancedMesh(new IcosahedronGeometry(1, 1), null, n);
    const x = new Matrix4();
    this.lista.forEach((b, i) => {
      m.setMatrixAt(i, x.makeScale(b.tam, b.tam * 1.25, b.tam).setPosition(b.punto));
      b.color.toArray(tinte, i * 3);
      b.punto.toArray(lugar, i * 3);
      fase[i] = i * 1.2566;
      tam[i] = b.tam * 13 * b.halo;
    });
    this.uniforms = { reloj: { value: 0 }, ritmo: { value: 2 }, escala: { value: 500 }, bruma: { value: BRUMA.densidad } };
    const pulso = 'float pulso = .5 + .5 * sin(reloj * ritmo + fase); pulso = .5 + .75 * pulso * pulso;';
    m.geometry.setAttribute('tinte', new InstancedBufferAttribute(tinte, 3));
    m.geometry.setAttribute('fase', new InstancedBufferAttribute(fase, 1));
    m.material = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `attribute vec3 tinte; attribute float fase; uniform float reloj, ritmo; varying vec3 vC; varying float vN;
        void main(){ ${pulso} vec4 v = modelViewMatrix * instanceMatrix * vec4(position, 1.); vC = tinte * pulso * mix(1., .3, smoothstep(40., 190., -v.z)); vN = normalize(normalMatrix * normal).z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec3 vC; varying float vN;
        void main(){
          float n = clamp(vN, 0., 1.); // un bombillo lejano es más chico que un píxel y el valor se desborda
          gl_FragColor = vec4(vC * (1.5 + n * 1.6) + vec3(.55) * pow(n, 5.), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    m.frustumCulled = false;
    grupo.add(m);
    if (conHalo) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(lugar, 3));
      g.setAttribute('tinte', new BufferAttribute(tinte, 3));
      g.setAttribute('fase', new BufferAttribute(fase, 1));
      g.setAttribute('tam', new BufferAttribute(tam, 1));
      const halo = new Points(g, new ShaderMaterial({
        uniforms: this.uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
        vertexShader: `attribute vec3 tinte; attribute float fase, tam; uniform float reloj, ritmo, escala, bruma; varying vec3 vC;
          void main(){ ${pulso} vec4 v = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v; gl_PointSize = min(260., tam * escala / -v.z); float f = v.z * bruma; vC = tinte * pulso * exp(-f * f) * smoothstep(3., 46., gl_PointSize); }`,
        fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = max(0., 1. - r); gl_FragColor = vec4(vC * a * a * .24, 1.); }',
      }));
      halo.frustumCulled = false;
      halo.renderOrder = 4;
      grupo.add(halo);
    }
    return grupo;
  }
}

// -- Casas y arcos -----------------------------------------------------------

const pintada = (g, color) => {
  const c = new Color(color);
  const n = g.attributes.position.count;
  const colores = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colores, i * 3);
  g.setAttribute('color', new BufferAttribute(colores, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
};
const caja = (x, y, z, ancho, alto, hondo, color) => pintada(new BoxGeometry(ancho, alto, hondo).translate(x, y, z), color);
const techo = (ancho, alto, hondo, y, color) => {
  const a = ancho / 2, h = hondo / 2;
  const v = [-a, 0, h, a, 0, h, 0, alto, h, -a, 0, -h, 0, alto, -h, a, 0, -h, -a, 0, h, 0, alto, h, 0, alto, -h, -a, 0, h, 0, alto, -h, -a, 0, -h, a, 0, h, a, 0, -h, 0, alto, -h, a, 0, h, 0, alto, -h, 0, alto, h];
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return pintada(g.translate(0, y, 0), color);
};

function casita(madera, puerta) {
  const oscura = new Color(madera).multiplyScalar(.72);
  const partes = [];
  for (let i = 0; i < 6; i++) partes.push(caja(0, .3 + i * .6, 0, 6.2 + (i % 2) * .12, .58, 5 + (i % 2) * .12, i % 2 ? madera : oscura));
  partes.push(techo(6.2, 2.5, 4.9, 3.6, madera), techo(8, 3, 6, 3.72, 0x4a2a1c), techo(8.2, 3.15, 6.1, 4.02, 0xf4f8ff), caja(1.9, 6, -1, 1, 2.6, 1, 0x8a3b2e), caja(1.9, 7.4, -1, 1.25, .35, 1.25, 0xf4f8ff));
  partes.push(caja(0, 1.15, 2.56, 1.35, 2.3, .16, puerta), caja(0, 2.4, 2.62, 1.7, .22, .3, 0xf4f8ff));
  for (const x of [-2, 2]) partes.push(caja(x, 1.95, 2.52, 1.5, 1.5, .12, 0xf1e2c4), caja(x, 1.12, 2.62, 1.6, .2, .4, 0xf4f8ff));
  const luz = [];
  for (const x of [-2, 2]) for (const dx of [-.33, .33]) for (const dy of [-.33, .33]) luz.push(caja(x + dx, 1.95 + dy, 2.6, .56, .56, .06, 0xffffff));
  for (const z of [-1, 1]) for (const x of [-3.16, 3.16]) luz.push(caja(x, 1.95, z, .08, 1, .9, 0xffffff));
  luz.push(caja(0, 4.9, 2.72, .8, .8, .7, 0xffffff));
  return { cuerpo: mergeGeometries(partes), luz: mergeGeometries(luz) };
}

function arco(rec, bombillos, { s, texto, fondo, hondo, alto = 8.4, grande = false }) {
  const grupo = new Group();
  const m = rec.matriz(s, 0, 0);
  const vara = grande ? .42 : .26;
  const medio = new Mesh(new TorusGeometry(1, vara / alto, 10, 48, Math.PI), new MeshStandardMaterial({ map: rayas(), roughness: .35 }));
  medio.material.map.repeat.set(grande ? 34 : 26, 1);
  medio.scale.set(11.2, alto, alto * .9);
  medio.castShadow = true;
  grupo.add(medio);
  const p = new Vector3();
  const n = grande ? 44 : 30;
  for (const z of grande ? [-.6, .6] : [.36]) {
    for (let i = 1; i < n; i++) {
      const a = (i / n) * Math.PI;
      bombillos.poner(p.set(Math.cos(a) * (11.2 - vara), Math.sin(a) * (alto - vara), z).applyMatrix4(m), FOCOS[i % 5], grande ? .15 : .12);
    }
  }
  if (texto) {
    const [w, h] = grande ? [11, 2.75] : [6.4, 1.6];
    const y = alto + (grande ? .75 : .1);
    const z0 = grande ? .66 : .44;
    const cara = new MeshBasicMaterial({ map: letrero(texto, { fondo, hondo }) });
    cara.color.setScalar(.92);
    for (const giro of [0, Math.PI]) {
      const tabla = new Mesh(new PlaneGeometry(w, h), cara);
      tabla.position.set(0, y, giro ? -z0 - .02 : z0 + .02);
      tabla.rotation.y = giro;
      grupo.add(tabla);
    }
    const cuerpo = new Mesh(new BoxGeometry(w + .3, h + .3, z0 * 2), new MeshStandardMaterial({ color: 0x7c4f14, roughness: .4, metalness: .5 }));
    cuerpo.position.y = y;
    cuerpo.castShadow = true;
    grupo.add(cuerpo);
    const cuantos = grande ? 22 : 12;
    for (const z of [-z0, z0]) for (let i = 0; i <= cuantos; i++) for (const k of [-1, 1]) bombillos.poner(p.set((i / cuantos - .5) * (w + .3), y + k * (h / 2 + .15), z).applyMatrix4(m), i % 2 ? '#fff1c4' : '#ffc23d', grande ? .11 : .08, .8);
    if (grande) for (const k of [-1, 1]) for (let i = 1; i < 4; i++) for (const z of [-z0, z0]) bombillos.poner(p.set(k * (w / 2 + .15), y + (i / 4 - .5) * h, z).applyMatrix4(m), i % 2 ? '#ffc23d' : '#fff1c4', .11, .8);
  }
  grupo.applyMatrix4(m);
  return grupo;
}

function rayas() {
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = 64;
  const c = lienzo.getContext('2d');
  c.fillStyle = '#fff6ec';
  c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#d3202c';
  for (const x of [-64, 0, 64]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 32, 0); c.lineTo(x + 96, 64); c.lineTo(x + 64, 64); c.fill(); }
  const t = new CanvasTexture(lienzo);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = 1000;
  return t;
}

// -- El mundo completo -------------------------------------------------------

export function crearMundo(rec, carriles, { formas, material }, { arboles = 1, halos = true } = {}) {
  const grupo = new Group();
  const bombillos = new Bombillos();
  const { largo } = rec;
  const fin = largo + 95;
  const pueblo = (s) => s < 60 || s > largo - 95;
  const sombra = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  grupo.add(crearSuelo(rec, carriles));

  // Bastones de dulce y extensiones de luces a los dos lados.
  const bastones = { 'candy-cane-red': [], 'candy-cane-green': [] };
  const cable = [];
  const faroles = [];
  const A = new Vector3(), B = new Vector3(), p = new Vector3(), q = new Vector3();
  for (const lado of [-1, 1]) {
    for (let k = 0, s = -42; s < fin; s += 14, k++) {
      bastones[k % 2 ? 'candy-cane-green' : 'candy-cane-red'].push(rec.matriz(s, lado * 10.7, rec.altura(s, lado * 10.7) - .3, lado > 0 ? Math.PI : 0, [6.4, 9.6, 6.4]));
      rec.sitio(s, lado * 10.4, 4.5, A);
      rec.sitio(s + 14, lado * 10.4, 4.5, B);
      q.copy(A);
      for (let i = 1; i <= 9; i++) {
        const t = i / 9;
        p.lerpVectors(A, B, t).setY(p.y - 4 * t * (1 - t) * 1.15);
        cable.push(q.x, q.y, q.z, p.x, p.y, p.z);
        if (i < 9) bombillos.poner(p.clone().setY(p.y - .12), FOCOS[(i + k * 3) % 5], .115);
        q.copy(p);
      }
      if (k % 2) {
        faroles.push(rec.matriz(s + 7, lado * 12, rec.altura(s + 7, lado * 12) - .2, lado > 0 ? -Math.PI / 2 : Math.PI / 2, 2.1));
        bombillos.poner(rec.suelo(s + 7, lado * 12, 2.85), '#ffab45', .16, 2.4);
      }
    }
  }
  for (const [cual, lista] of Object.entries(bastones)) grupo.add(sombra(sembrar(formas[cual], material, lista)));
  grupo.add(sembrar(formas.lantern, material, faroles));
  const hilo = new BufferGeometry();
  hilo.setAttribute('position', new Float32BufferAttribute(cable, 3));
  grupo.add(new LineSegments(hilo, new LineBasicMaterial({ color: 0x0a1236 })));

  // Pinos: más tupidos en la mitad del recorrido. Van por tramos para dibujar solo los que se ven.
  for (let s0 = -230; s0 < fin + 200; s0 += 80) {
    const tramo = { 'tree-snow-a': [], 'tree-snow-b': [], 'tree-snow-c': [] };
    const lejos = s0 < -75 || s0 > fin;
    const cuantos = Math.round((lejos ? 60 : pueblo(s0 + 40) ? 46 : 105) * arboles);
    for (let i = 0; i < cuantos; i++) {
      const s = s0 + azar() * 80;
      const lado = azar() < .5 ? -1 : 1;
      const u = lado * ((lado < 0 ? 26 : 19) + azar() ** 1.7 * 100 + (pueblo(s) && !lejos ? 34 : 0));
      tramo[`tree-snow-${'abc'[Math.floor(azar() * 3)]}`].push(rec.matriz(s, u, rec.altura(s, u) - .3, azar() * 6.3, entre(3.2, 6.2)));
    }
    for (const [cual, lista] of Object.entries(tramo)) if (lista.length) { const m = sembrar(formas[cual], material, lista); m.receiveShadow = true; grupo.add(m); }
  }

  // El pueblo de la salida y el de la meta, con ventanas prendidas.
  const casas = [];
  for (const [desde, hasta] of [[-55, 62], [largo - 95, largo + 85]]) {
    for (const lado of [-1, 1]) for (let s = desde; s < hasta; s += entre(11, 15)) for (const fila of [0, 1]) {
      if (fila && azar() < .35) continue;
      const u = lado * ((lado < 0 ? 31 : 25) + fila * 15 + azar() * 4);
      casas.push(rec.matriz(s + fila * 6, u, rec.altura(s + fila * 6, u) - .4, (lado > 0 ? -Math.PI / 2 : Math.PI / 2) + entre(-.25, .25), entre(.95, 1.25)));
    }
  }
  for (let i = 0; i < 9; i++) { const s = largo * (.24 + .06 * i), u = (i % 2 ? 1 : -1) * entre(29, 44); casas.push(rec.matriz(s, u, rec.altura(s, u) - .4, u > 0 ? -Math.PI / 2 : Math.PI / 2, 1.1)); }
  const barniz = new MeshStandardMaterial({ vertexColors: true, roughness: .85 });
  const lumbre = new MeshBasicMaterial({ color: new Color(1, .62, .22).multiplyScalar(1.9) });
  [[0x9a5a34, 0xb3242b], [0x7f4a30, 0x1f7a50], [0xa96b3e, 0x2f5fb5]].forEach(([madera, puerta], k) => {
    const { cuerpo, luz } = casita(madera, puerta);
    const mias = casas.filter((_, i) => i % 3 === k);
    grupo.add(sembrar(cuerpo, barniz, mias), sembrar(luz, lumbre, mias));
  });
  for (const c of casas) bombillos.poner(p.set(0, 2.2, 3.4).applyMatrix4(c), '#ff9a3c', .02, 26);

  // Público: muñecos de nieve, cascanueces y galletas que saltan más cuando la gente anima.
  const publico = material.clone();
  const animo = { reloj: { value: 0 }, brinco: { value: .15 } };
  publico.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, animo);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float fase; uniform float reloj, brinco;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat salto = abs(sin(reloj * (4.2 + fract(fase) * 2.) + fase * 6.283)); transformed.y += salto * brinco * .5; transformed.x += sin(reloj * 2.6 + fase * 6.283) * position.y * brinco * .16;');
  };
  const gente = { snowman: [], 'snowman-hat': [], nutcracker: [], 'gingerbread-man': [], 'gingerbread-woman': [] };
  const tallas = { snowman: 1.5, 'snowman-hat': 1.45, nutcracker: 1.75, 'gingerbread-man': 4.4, 'gingerbread-woman': 4.4 };
  const clases = Object.keys(gente);
  const invitar = (s, u) => { const cual = clases[Math.floor(azar() * 5)]; gente[cual].push(rec.matriz(s, u, rec.altura(s, u) - .08, (u > 0 ? -Math.PI / 2 : Math.PI / 2) + entre(-.35, .35), tallas[cual] * entre(.85, 1.2))); };
  for (const lado of [-1, 1]) {
    for (const [desde, hasta] of [[-16, 34], [largo - 62, largo + 26]]) for (let s = desde; s < hasta; s += entre(1.1, 1.9)) { invitar(s, lado * entre(11.4, 12.1)); if (azar() < .75) invitar(s + .7, lado * entre(13, 14.1)); }
    for (let s = 50; s < largo - 70; s += entre(7, 26)) for (let k = 0; k < 1 + azar() * 3; k++) invitar(s + k * 1.5, lado * entre(11.5, 13.4));
  }
  for (const [cual, lista] of Object.entries(gente)) {
    const m = sembrar(formas[cual].clone(), publico, lista);
    m.geometry.setAttribute('fase', new InstancedBufferAttribute(Float32Array.from(lista, () => azar() * 10), 1));
    grupo.add(m);
  }

  // Regalos, trineos y piedras sueltas.
  const sueltos = { 'present-a-cube': [], 'present-b-round': [], 'present-b-rectangle': [], 'present-a-rectangle': [], 'sled-long': [], 'rocks-large': [], 'snow-pile': [] };
  const nombres = Object.keys(sueltos);
  for (let s = -30; s < fin; s += entre(5, 11)) {
    const cual = nombres[Math.floor(azar() * nombres.length)];
    const lado = azar() < .5 ? -1 : 1;
    const u = lado * entre(lado < 0 ? 24.5 : 14.6, lado < 0 ? 28 : 20);
    sueltos[cual].push(rec.matriz(s, u, rec.altura(s, u) - .1, azar() * 6.3, { 'rocks-large': 1.3, 'snow-pile': 3, 'sled-long': 2.6 }[cual] ?? entre(3, 6)));
  }
  for (const [cual, lista] of Object.entries(sueltos)) if (lista.length) grupo.add(sembrar(formas[cual], material, lista));

  // Pinos de Navidad gigantes.
  const navidenos = [];
  for (const [s, u] of [[-14, 21], [26, -27], [40, 22], [largo * .5, 20], [largo - 50, 22], [largo - 24, -27], [largo + 20, 21], [largo + 52, -9], [largo + 52, 9]]) {
    navidenos.push(rec.matriz(s, u, rec.altura(s, u) - .3, azar() * 6, 5.4));
    const y = rec.altura(s, u);
    bombillos.poner(rec.sitio(s, u, y + 11.6), '#ffd45c', .42, 1.6);
    for (let i = 0; i < 46; i++) { const h = i / 46, a = i * 2.4; bombillos.poner(rec.sitio(s + Math.sin(a) * 3.3 * (1 - h), u + Math.cos(a) * 3.3 * (1 - h), y + 1.8 + h * 8.8), FOCOS[i % 5], .12); }
  }
  grupo.add(sombra(sembrar(formas['tree-decorated-snow'], material, navidenos)));

  // Arcos: salida, un cuarto, mitad, tres cuartos y meta.
  grupo.add(
    arco(rec, bombillos, { s: -11, texto: 'Salida', fondo: '#1f8a5b', hondo: '#0b4a30', alto: 9, grande: true }),
    arco(rec, bombillos, { s: largo * .25, texto: `${Math.round(largo * .75)} m`, fondo: '#2f62b5', hondo: '#173468' }),
    arco(rec, bombillos, { s: largo * .5, texto: 'Mitad', fondo: '#e08a1e', hondo: '#8f4c08' }),
    arco(rec, bombillos, { s: largo * .75, texto: `${Math.round(largo * .25)} m`, fondo: '#7b45c8', hondo: '#3f1d78' }),
    arco(rec, bombillos, { s: largo + 1.2, texto: 'Meta', alto: 9, grande: true }),
  );

  // Rieles por la izquierda.
  const riel = [];
  const caras = [];
  for (const u of [-18.55, -17.05]) {
    const base = riel.length / 3;
    let n = 0;
    for (let s = -78; s < largo + 140; s += 4, n++) for (const [du, h] of [[-.09, .72], [-.09, .92], [.09, .92], [.09, .72]]) { rec.sitio(s, u + du, h, p); riel.push(p.x, p.y, p.z); }
    for (let i = 1; i < n; i++) for (let k = 0; k < 3; k++) { const a = base + i * 4 + k; caras.push(a, a + 1, a - 4, a + 1, a - 3, a - 4); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(riel, 3));
  g.setIndex(caras);
  g.computeVertexNormals();
  grupo.add(new Mesh(g, new MeshStandardMaterial({ color: 0xaebbe0, metalness: .8, roughness: .3, side: DoubleSide })));
  const durmientes = [];
  for (let s = -76; s < largo + 138; s += 1.6) durmientes.push(rec.matriz(s, -17.8, .7));
  grupo.add(sembrar(new BoxGeometry(2.5, .14, .42), new MeshStandardMaterial({ color: 0x5b3b2a, roughness: .9 }), durmientes));

  // El tren navideño corre al lado de la pista.
  const tren = [];
  [['train-locomotive', 7.4], ['train-tender', 5.4], ['train-wagon', 7.4], ['train-wagon-logs', 7.4], ['train-wagon', 7.4]].reduce((d, [cual, paso]) => {
    const m = sombra(new Mesh(formas[cual], material));
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    tren.push({ m, d: d + paso / 2 });
    grupo.add(m);
    return d + paso;
  }, 0);

  // Tarima de premiación, detrás de la meta.
  const tarima = new Group();
  const PUESTOS = [[0, 1.5, '#f0b93c'], [-3.6, 1, '#c3ccdd'], [3.6, .65, '#c77b45']];
  PUESTOS.forEach(([x, h, color], i) => {
    const bloque = new Mesh(new BoxGeometry(3.5, h, 5.4), new MeshStandardMaterial({ color, roughness: .32, metalness: .55 }));
    bloque.position.set(x, h / 2, 0);
    const frente = new Mesh(new PlaneGeometry(h * 1.15, h * .82), new MeshBasicMaterial({ map: letrero(String(i + 1), { ancho: 256, alto: 184, fondo: '#c8202a', escala: .8 }) }));
    frente.position.set(x, h / 2, 2.72);
    tarima.add(sombra(bloque), frente);
  });
  const alfombra = new Mesh(new BoxGeometry(12.4, .16, 8.6), new MeshStandardMaterial({ color: 0xa3141d, roughness: .95 }));
  alfombra.receiveShadow = true;
  alfombra.position.y = .06;
  tarima.add(alfombra);
  const giroTarima = rec.matriz(largo + 40, 0, 0, Math.PI);
  tarima.applyMatrix4(giroTarima);
  for (let i = 0; i <= 24; i++) for (const z of [-4.3, 4.3]) bombillos.poner(p.set((i / 24 - .5) * 12.6, .2, z).applyMatrix4(giroTarima), i % 2 ? '#ffc23d' : '#fff1c4', .1);
  grupo.add(tarima);

  grupo.add(bombillos.armar(halos));
  const punta = new Vector3();
  const giro = new Matrix4();
  return {
    grupo, bombillos: bombillos.uniforms, publico: animo, tarima: { matriz: giroTarima, puestos: PUESTOS },
    chimenea: punta,
    moverTren(s) {
      for (const { m, d } of tren) m.matrix.copy(rec.matriz(s - d, -17.8, .84, Math.PI / 2, 9.6, true));
      punta.set(-.2, .44, 0).applyMatrix4(giro.copy(tren[0].m.matrix));
    },
  };
}
