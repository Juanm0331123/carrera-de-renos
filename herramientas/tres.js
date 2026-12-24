// Lo que el juego usa de three.js. Con esto se arma publico/3d/tres.js:
//   npm i three@0.188.0 esbuild && npx esbuild herramientas/tres.js --bundle --minify --format=esm --outfile=publico/3d/tres.js
export {
  ACESFilmicToneMapping, AdditiveBlending, AnimationMixer, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry,
  Color, ConeGeometry, DirectionalLight, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, FogExp2, Group, HalfFloatType, HemisphereLight,
  IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, LinearFilter, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NormalBlending, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, RepeatWrapping, Scene, ShaderMaterial,
  SkinnedMesh, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { clone as clonarConHuesos } from 'three/addons/utils/SkeletonUtils.js';
export { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
export { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
export { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
export { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
export { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
export { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
