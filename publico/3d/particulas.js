import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, NormalBlending, Points, ShaderMaterial } from './tres.js';

const tinta = new Color();

// Un puñado fijo de puntos que se reutilizan: nieve de los cascos, humo, corazones y cohetes.
export class Particulas {
  constructor(cupo, { brilla = false } = {}) {
    this.cupo = cupo;
    this.van = 0;
    const g = new BufferGeometry();
    this.datos = { position: [3], rapidez: [3], tinte: [3], ficha: [4] };
    for (const [nombre, [n]] of Object.entries(this.datos)) {
      const a = new BufferAttribute(new Float32Array(cupo * n), n);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(nombre, a);
      this.datos[nombre] = a;
    }
    this.datos.ficha.array.fill(-99);
    this.material = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: brilla ? AdditiveBlending : NormalBlending, defines: brilla ? { BRILLA: 1 } : {},
      uniforms: { reloj: { value: 0 }, escala: { value: 500 } },
      vertexShader: `attribute vec3 rapidez, tinte; attribute vec4 ficha; uniform float reloj, escala; varying vec3 vTinte; varying float vVida;
        void main(){
          float t = reloj - ficha.x; vVida = 1. - t / ficha.y; vTinte = tinte;
          if (vVida <= 0. || t < 0.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
          float roce = (1. - exp(-t * 1.6)) / 1.6;
          vec3 p = position + rapidez * roce - vec3(0., ficha.w * t * t * .5, 0.);
          vec4 v = modelViewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * v;
          #ifdef BRILLA
            gl_PointSize = max(1.5, ficha.z * escala / -v.z * (.35 + .65 * vVida));
          #else
            gl_PointSize = ficha.z * escala / -v.z * (1.5 - .8 * vVida);
          #endif
        }`,
      fragmentShader: `varying vec3 vTinte; varying float vVida;
        void main(){
          float r = length(gl_PointCoord - .5) * 2.;
          #ifdef BRILLA
            float a = (smoothstep(1., 0., r) * .55 + smoothstep(.45, 0., r) * 1.5) * min(1., vVida * 1.7);
            gl_FragColor = vec4(vTinte * a * 1.6, 1.);
          #else
            float a = smoothstep(1., .15, r) * min(1., vVida * 1.5) * .62;
            if (a < .01) discard;
            gl_FragColor = vec4(vTinte, a);
          #endif
        }`,
    });
    this.puntos = new Points(g, this.material);
    this.puntos.frustumCulled = false;
    this.puntos.renderOrder = 5;
  }

  lanzar(x, y, z, vx, vy, vz, color, vida = 1, tam = .3, peso = 0, retraso = 0) {
    const i = this.van;
    this.van = (i + 1) % this.cupo;
    const { position, rapidez, tinte, ficha } = this.datos;
    position.setXYZ(i, x, y, z);
    rapidez.setXYZ(i, vx, vy, vz);
    tinta.set(color);
    tinte.setXYZ(i, tinta.r, tinta.g, tinta.b);
    ficha.setXYZW(i, this.material.uniforms.reloj.value + retraso, vida, tam, peso);
    this.sucio = true;
  }

  actualizar(reloj, escala) {
    this.material.uniforms.reloj.value = reloj;
    this.material.uniforms.escala.value = escala;
    if (!this.sucio) return;
    for (const a of Object.values(this.datos)) a.needsUpdate = true;
    this.sucio = false;
  }
}

// Nieve que cae siempre alrededor de la cámara.
export function crearNevada(cuantos) {
  const g = new BufferGeometry();
  const lugar = new Float32Array(cuantos * 3), suerte = new Float32Array(cuantos);
  for (let i = 0; i < cuantos; i++) { for (let k = 0; k < 3; k++) lugar[i * 3 + k] = Math.random(); suerte[i] = Math.random(); }
  g.setAttribute('position', new BufferAttribute(lugar, 3));
  g.setAttribute('suerte', new BufferAttribute(suerte, 1));
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { reloj: { value: 0 }, escala: { value: 500 }, ojo: { value: null } },
    vertexShader: `attribute float suerte; uniform float reloj, escala; uniform vec3 ojo; varying float vA;
      void main(){
        vec3 caja = vec3(64., 26., 64.);
        vec3 p = position * caja + vec3(sin(reloj * .7 + suerte * 40.) * .9 + reloj * 1.1, -reloj * (1.3 + suerte * 1.4), cos(reloj * .5 + suerte * 70.) * .8);
        p = mod(p - ojo, caja) - caja * .5 + ojo;
        vec4 v = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * v;
        gl_PointSize = clamp((.05 + suerte * .06) * escala / -v.z, 1.2, 22.);
        vA = smoothstep(.6, 3., -v.z) * smoothstep(33., 16., -v.z) * (.45 + .5 * suerte);
      }`,
    fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(.9, .95, 1., vA * smoothstep(1., .2, r)); }',
  });
  const puntos = new Points(g, material);
  puntos.frustumCulled = false;
  puntos.renderOrder = 6;
  return puntos;
}
