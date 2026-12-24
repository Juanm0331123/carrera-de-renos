import {
  AnimationMixer, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, ConeGeometry, GLTFLoader, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, SkinnedMesh, SphereGeometry, TorusGeometry, Vector3,
  clonarConHuesos, mergeGeometries, mergeVertices,
} from './tres.js';

// En el modelo original, x va de lado a lado, y de la cabeza a la cola y z hacia arriba; todo mide centésimas.
const VISTA = { y0: -.0315, y1: .0205, z0: -.002, z1: .045 };
const TAMANO = 58;

export async function cargarReno() {
  const g = await new GLTFLoader().loadAsync('/3d/modelos/reno.glb');
  const pieles = [];
  let cuernos = null;
  g.scene.traverse((n) => { if (n.isSkinnedMesh) pieles.push(n); else if (n.isMesh) cuernos = n; });
  const { skeleton } = pieles[0];
  const hueso = (nombre) => skeleton.bones.findIndex((b) => b.name === nombre);
  const enReposo = (nombre) => skeleton.boneInverses[hueso(nombre)].clone().invert();

  // Todo el animal en una sola malla: cada zona guarda su número y el color se pone después.
  const zonas = { 'Material.003': 1, Material: 0, 'Material.010': 2, 'Material.001': 3, 'Material.011': 4 };
  const partes = pieles.map((p) => {
    const forma = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone();
    const n = forma.attributes.position.count;
    forma.setAttribute('zona', new BufferAttribute(new Float32Array(n).fill(zonas[p.material.name] ?? 0), 1));
    forma.setAttribute('skinIndex', new BufferAttribute(Uint16Array.from(forma.attributes.skinIndex.array), 4));
    return forma;
  });
  const cuerno = (cuernos.geometry.index ? cuernos.geometry.toNonIndexed() : cuernos.geometry.clone());
  cuernos.updateMatrix();
  cuerno.applyMatrix4(enReposo('Head').multiply(cuernos.matrix));
  const nc = cuerno.attributes.position.count;
  const indice = new Uint16Array(nc * 4), peso = new Float32Array(nc * 4);
  for (let i = 0; i < nc; i++) { indice[i * 4] = hueso('Head'); peso[i * 4] = 1; }
  cuerno.setAttribute('skinIndex', new BufferAttribute(indice, 4));
  cuerno.setAttribute('skinWeight', new BufferAttribute(peso, 4));
  cuerno.setAttribute('zona', new BufferAttribute(new Float32Array(nc).fill(5), 1));
  const piel = mergeGeometries([...partes, cuerno]);

  // La manta y los arreos son la misma piel, un dedo más afuera, con un dibujo transparente encima.
  const solo = partes.slice(0, 3).map((p) => { const c = p.clone(); c.deleteAttribute('normal'); c.deleteAttribute('zona'); return c; });
  const funda = mergeVertices(mergeGeometries(solo), 1e-5);
  funda.computeVertexNormals();
  const reposo = funda.attributes.position.clone();
  const { position, normal } = funda.attributes;
  for (let i = 0; i < position.count; i++) position.setXYZ(i, position.getX(i) + normal.getX(i) * .00034, position.getY(i) + normal.getY(i) * .00034, position.getZ(i) + normal.getZ(i) * .00034);
  funda.setAttribute('reposo', reposo);
  return { escena: g.scene, animaciones: g.animations, piel, funda, enReposo, cual: hueso };
}

const PELO = ['pelo', '#e6d3b8', 'hondo', '#2a1d18', '#0b0908', '#c9a878'];

function pintarPiel(piel, reno) {
  const forma = new BufferGeometry();
  for (const [k, a] of Object.entries(piel.attributes)) if (k !== 'zona') forma.setAttribute(k, a);
  const zona = piel.attributes.zona.array;
  const { position, normal } = piel.attributes;
  const colores = new Float32Array(zona.length * 3);
  const paleta = PELO.map((c) => (c === 'pelo' ? new Color(reno.pelo) : c === 'hondo' ? new Color(reno.pelo).multiplyScalar(.5) : new Color(c)));
  const claro = new Color('#f5ead8');
  const c = new Color();
  for (let i = 0; i < zona.length; i++) {
    c.copy(paleta[zona[i]]);
    if (zona[i] === 0) c.lerp(claro, Math.min(.42, Math.max(0, normal.getZ(i)) * .2 + Math.max(0, .02 - position.getZ(i)) * 6)).multiplyScalar(.92 + .16 * Math.sin(i * 12.9));
    c.toArray(colores, i * 3);
  }
  forma.setAttribute('color', new BufferAttribute(colores, 3));
  return forma;
}

// El dibujo se ve de perfil: manta con el número, cincha, pretal, collar y cabezada.
function dibujarArreos(reno, numero) {
  const W = 1024, H = Math.round(W * (VISTA.z1 - VISTA.z0) / (VISTA.y1 - VISTA.y0));
  const lienzo = document.createElement('canvas');
  lienzo.width = W;
  lienzo.height = H;
  const c = lienzo.getContext('2d');
  const X = (y) => ((y - VISTA.y0) / (VISTA.y1 - VISTA.y0)) * W;
  const Y = (z) => H - ((z - VISTA.z0) / (VISTA.z1 - VISTA.z0)) * H;
  const banda = (puntos, ancho, color) => { c.strokeStyle = color; c.lineWidth = ancho; c.lineCap = 'butt'; c.lineJoin = 'round'; c.beginPath(); puntos.forEach(([y, z], i) => (i ? c.lineTo(X(y), Y(z)) : c.moveTo(X(y), Y(z)))); c.stroke(); };
  const correa = (puntos, ancho) => { banda(puntos, ancho, '#5a0d12'); banda(puntos, ancho * .72, '#e3b45c'); banda(puntos, ancho * .3, reno.color); };
  correa([[-.0085, 0], [-.0085, .03]], 26);
  correa([[-.0215, .0135], [-.0125, .0205], [-.004, .0225]], 26);
  const [x0, x1, y0, y1] = [X(-.0098), X(.0112), Y(.045), Y(.0163)];
  const forma = (m) => { c.beginPath(); c.moveTo(x0 + m, y0); c.lineTo(x1 - m, y0); c.lineTo(x1 - m, y1 - 46 - m); c.quadraticCurveTo(x1 - m, y1 - m, x1 - 52 - m, y1 - m); c.lineTo(x0 + 52 + m, y1 - m); c.quadraticCurveTo(x0 + m, y1 - m, x0 + m, y1 - 46 - m); c.closePath(); };
  forma(0); c.fillStyle = '#f0c56a'; c.fill();
  forma(13); c.fillStyle = reno.hondo; c.fill();
  forma(20); const f = c.createLinearGradient(0, y0, 0, y1); f.addColorStop(.3, reno.color); f.addColorStop(1, reno.hondo); c.fillStyle = f; c.fill();
  forma(32); c.strokeStyle = 'rgb(255 240 200 / .75)'; c.lineWidth = 3; c.setLineDash([12, 9]); c.stroke(); c.setLineDash([]);
  const cx = (x0 + x1) / 2, cy = Y(.0229), r = 86;
  c.fillStyle = '#f0c56a'; c.beginPath(); c.arc(cx, cy, r + 9, 0, 7); c.fill();
  c.fillStyle = '#fffaf0'; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill();
  c.fillStyle = '#1b1030'; c.font = '900 142px Archivo, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(numero), cx, cy + 9);
  correa([[-.0198, .0215], [-.0139, .0322]], 40);
  correa([[-.0287, .0335], [-.0272, .0385]], 17);
  correa([[-.0252, .0335], [-.0232, .041]], 17);
  correa([[-.0282, .0362], [-.0242, .0372]], 13);
  const t = new CanvasTexture(lienzo);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function materialFunda(textura) {
  const m = new MeshStandardMaterial({ map: textura, alphaTest: .5, roughness: .6, metalness: .05, side: 2 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 reposo; varying vec3 vReposo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvReposo = reposo;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vReposo;').replace('#include <map_fragment>', `
      float ancho = (vReposo.y - (${VISTA.y0})) / ${(VISTA.y1 - VISTA.y0).toFixed(5)};
      vec2 lugar = vec2(ancho, (vReposo.z - (${VISTA.z0})) / ${(VISTA.z1 - VISTA.z0).toFixed(5)});
      if (vReposo.x < 0. && lugar.y < .78 && abs(ancho - ${((.0007 - VISTA.y0) / (VISTA.y1 - VISTA.y0)).toFixed(4)}) < .19) lugar.x = ${(2 * (.0007 - VISTA.y0) / (VISTA.y1 - VISTA.y0)).toFixed(4)} - lugar.x;
      diffuseColor *= texture2D(map, lugar);`);
  };
  m.customProgramCacheKey = () => 'arreos';
  return m;
}

const tenida = (g, color, brillo = 0) => {
  const c = new Color(color);
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  const colores = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < colores.length; i += 3) c.toArray(colores, i);
  n.setAttribute('color', new BufferAttribute(colores, 3));
  return n;
};
const entre = (a, b, radio, color) => {
  const [p, q] = [new Vector3(...a), new Vector3(...b)];
  const g = new CapsuleGeometry(radio, p.distanceTo(q), 4, 10);
  const giro = new Matrix4().lookAt(p, q, Math.abs(q.x - p.x) + Math.abs(q.z - p.z) < .01 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).multiply(new Matrix4().makeRotationX(Math.PI / 2));
  g.applyMatrix4(giro).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
  return tenida(g, color);
};

// El jinete: un duende agachado sobre el lomo, vestido con el color de su reno. Mira hacia -z.
function duende(reno) {
  const piel = '#f0b98d', oro = '#f0c56a', bota = '#4a2413';
  return mergeGeometries([
    entre([0, .26, .1], [0, .56, -.18], .15, reno.color),
    tenida(new TorusGeometry(.155, .035, 8, 20).rotateX(1.05).translate(0, .3, .06), oro),
    ...[-1, 1].flatMap((k) => [
      entre([k * .1, .22, .1], [k * .3, .1, -.16], .085, reno.hondo), entre([k * .3, .1, -.16], [k * .33, -.22, .02], .07, '#fff4e6'),
      entre([k * .33, -.24, .03], [k * .33, -.27, -.13], .072, bota), tenida(new SphereGeometry(.045, 8, 6).translate(k * .33, -.2, -.24), oro),
      entre([k * .15, .52, -.14], [k * .2, .36, -.36], .055, reno.color), entre([k * .2, .36, -.36], [k * .08, .34, -.56], .048, reno.color),
      tenida(new SphereGeometry(.066, 10, 8).translate(k * .08, .34, -.6), '#fff4e6'),
      tenida(new ConeGeometry(.045, .2, 8).rotateZ(-k * 1.25).translate(k * .24, .78, -.24), piel),
      tenida(new SphereGeometry(.022, 8, 6).translate(k * .068, .79, -.425), '#1b1030'),
    ]),
    tenida(new SphereGeometry(.18, 18, 14).translate(0, .76, -.26), piel),
    tenida(new SphereGeometry(.04, 8, 6).translate(0, .74, -.45), '#e0735c'),
    tenida(new TorusGeometry(.172, .052, 8, 22).rotateX(1.25).translate(0, .86, -.24), '#fff9ee'),
    tenida(new ConeGeometry(.17, .34, 14).rotateX(.55).translate(0, 1.02, -.13), reno.color),
    tenida(new ConeGeometry(.1, .3, 12).rotateX(1.25).translate(0, 1.13, .1), reno.color),
    tenida(new SphereGeometry(.07, 10, 8).translate(0, 1.13, .26), '#fff9ee'),
  ]);
}

export class Reno {
  constructor(base, reno, indice, { sombra = true } = {}) {
    this.reno = reno;
    this.indice = indice;
    this.grupo = new Group();
    const cuerpo = clonarConHuesos(base.escena);
    cuerpo.scale.setScalar(TAMANO / 100);
    cuerpo.rotation.y = Math.PI;
    this.grupo.add(cuerpo);
    let modelo = null;
    const sobran = [];
    cuerpo.traverse((n) => { if (n.isSkinnedMesh) { modelo ??= n; sobran.push(n); } else if (n.isMesh) sobran.push(n); });
    this.huesos = Object.fromEntries(modelo.skeleton.bones.map((b) => [b.name, b]));
    const vestir = (forma, material) => {
      const m = new SkinnedMesh(forma, material);
      m.bind(modelo.skeleton, modelo.bindMatrix);
      m.castShadow = sombra;
      m.receiveShadow = true;
      m.frustumCulled = false;
      modelo.parent.add(m);
      m.position.copy(modelo.position); m.quaternion.copy(modelo.quaternion); m.scale.copy(modelo.scale);
      return m;
    };
    vestir(pintarPiel(base.piel, reno), new MeshStandardMaterial({ vertexColors: true, roughness: .82 }));
    vestir(base.funda, materialFunda(dibujarArreos(reno, indice + 1))).castShadow = false;
    for (const m of sobran) m.removeFromParent();

    // Lo rígido cuelga de un hueso, ubicado como si el reno estuviera quieto.
    const colgar = (hueso, objeto, [x, y, z], escala, giro = 0) => {
      const quieto = new Matrix4().makeBasis(new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0))
        .multiply(new Matrix4().makeRotationX(giro)).scale(new Vector3(escala, escala, escala)).setPosition(x, y, z);
      objeto.applyMatrix4(base.enReposo(hueso).invert().multiply(quieto));
      this.huesos[hueso].add(objeto);
      return objeto;
    };
    const unidad = 1 / TAMANO;
    this.jinete = colgar('Torso2', new Group(), [0, -.0035, .0288], unidad * 1.12);
    const muneco = new Mesh(duende(reno), new MeshStandardMaterial({ vertexColors: true, roughness: .7 }));
    muneco.castShadow = sombra;
    this.jinete.add(muneco);
    const oro = new MeshStandardMaterial({ color: '#ffcf5c', roughness: .22, metalness: .9 });
    const cascabeles = mergeGeometries([-2, -1, 0, 1, 2].map((k) => new SphereGeometry(.075, 12, 9).translate(Math.sin(k * .55) * .3, -Math.cos(k * .55) * .26 + .1, Math.cos(k * .55) * -.12)));
    colgar('Neck1', new Mesh(cascabeles, oro), [0, -.0189, .0228], unidad);
    const color = new Color(reno.color);
    this.nariz = colgar('Head', new Mesh(new SphereGeometry(.085, 14, 10), new MeshBasicMaterial({ color: color.clone().multiplyScalar(2.2) })), [0, -.03035, .03475], unidad);

    this.mezcla = new AnimationMixer(cuerpo);
    this.gestos = Object.fromEntries(base.animaciones.map((a) => { const g = this.mezcla.clipAction(a); g.play(); g.setEffectiveWeight(0); g.time = (indice * .37 * a.duration) % a.duration; return [a.name, g]; }));
    this.pesos = { Idle: 1 };
    this.gesto = 'Idle';
    this.gestos.Idle.setEffectiveWeight(1);
    this.brinco = 0;
  }

  // Pasa de un gesto a otro sin saltos.
  hacer(gesto, ritmo = 1) { this.gesto = gesto; this.gestos[gesto].timeScale = ritmo; }

  mover(dt, rapidez = 0) {
    for (const [nombre, g] of Object.entries(this.gestos)) {
      const meta = nombre === this.gesto ? 1 : 0;
      const peso = (this.pesos[nombre] ??= 0);
      this.pesos[nombre] = peso + (meta - peso) * Math.min(1, dt * 7);
      g.setEffectiveWeight(this.pesos[nombre]);
      g.enabled = this.pesos[nombre] > .002;
    }
    this.mezcla.update(dt);
    const fase = this.gestos.Gallop.time / this.gestos.Gallop.getClip().duration;
    this.fase = fase;
    this.jinete.children[0].position.y = rapidez > 1 ? .07 + .07 * Math.sin(fase * Math.PI * 2 + 1) : Math.sin(performance.now() / 700 + this.indice) * .012;
    this.jinete.children[0].rotation.x = rapidez > 1 ? -.1 + .1 * Math.sin(fase * Math.PI * 2) : .28;
  }
}
