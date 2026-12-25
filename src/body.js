// The 3D body: loads the anatomy, lights it, moves the camera. It knows nothing about the lesson;
// main.js tells it how much blood is flowing and it shows that.

import {
  ACESFilmicToneMapping, AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, HalfFloatType,
  Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Points, Quaternion, Scene, ShaderMaterial, Vector2,
  Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  CHEST, HEART, PULSES, arteryFragment, bodyVertex, brainFragment, floorFragment, floorVertex,
  heartFragment, ringFragment, ringVertex, shellFragment, sparkFragment, sparkVertex,
} from './shaders.js';

const DRAW_ORDER = { heart: 0, coronary: 0, brain: 0, veins: 1, arteries: 2, lungs: 3, bones: 4, skin: 5 };
const IS_HEART = '#define IS_HEART\n';
const SPARKS = 1500;
const FOV = 32;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => x * x * (3 - 2 * x);

// manual: frames are stepped from outside (tests, video capture), so keep the picture readable
// after drawing and draw at the full pixel ratio.
export async function createBody(canvas, glb, { manual = false } = {}) {
  const renderer = new WebGLRenderer({
    canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: manual,
  });
  renderer.setClearColor(0x020305, 1);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 30);

  // Shared by every material, so one change reaches the whole body.
  const shared = {
    uPress: { value: 0 },          // how far the chest is pushed in
    uSqueeze: { value: 0 },        // how hard the heart is squeezed
    uTime: { value: 0 },
    uBrain: { value: 1 },          // how much of the brain is lit
    uFlow: { value: 1 },           // blood flow, brightens the arteries
    uLife: { value: 1 },           // colour of the heart, cold to warm
    uFade: { value: 1 },           // whole picture, for cuts to black
    uPulse: { value: Array.from({ length: PULSES }, () => new Vector2(99, 0)) },
  };

  const light = { transparent: true, blending: AdditiveBlending, depthWrite: false };
  const solid = { transparent: true };                       // only while the picture fades
  const material = (fragmentShader, { uniforms = {}, define = '', options = {} } = {}) =>
    new ShaderMaterial({ vertexShader: define + bodyVertex, fragmentShader: define + fragmentShader, uniforms: { ...shared, ...uniforms }, ...options });
  const shell = (color, alpha, pow, base, head = 1) =>
    material(shellFragment, {
      uniforms: {
        uColor: { value: new Color(color) }, uAlpha: { value: alpha }, uPow: { value: pow },
        uBase: { value: base }, uHead: { value: head },            // head < 1 dims it in front of the brain
      },
      options: light,
    });

  const materials = {
    skin: shell('#7fa8d4', 0.3, 2.8, 0.012),
    bones: shell('#c3ccd6', 0.115, 1.8, 0.07, 0.42),
    lungs: shell('#7f8fb5', 0.035, 1.5, 0.1),
    veins: shell('#35589c', 0.11, 1.3, 0.16, 0.5),
    arteries: material(arteryFragment, { options: light }),
    coronary: material(arteryFragment, { define: IS_HEART, options: solid }),
    heart: material(heartFragment, { define: IS_HEART, options: solid }),
    brain: material(brainFragment, { options: solid }),
  };

  // --- the anatomy -------------------------------------------------------------------------
  await MeshoptDecoder.ready;
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, '');
  const body = new Group();
  let brainGeometry;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((node) => {
    if (!node.isMesh) return;
    const name = node.name || node.parent.name;
    const from = node.geometry.attributes;
    const count = from.position.count;
    // The file stores small integers. Unpack them into plain floats, in metres.
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const dist = new Float32Array(count);
    const v = new Vector3();
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(from.position, i).applyMatrix4(node.matrixWorld).toArray(position, i * 3);
      v.fromBufferAttribute(from.normal, i).normalize().toArray(normal, i * 3);
      if (from._dist) dist[i] = from._dist.getX(i);
    }
    const geometry = new BufferGeometry();
    geometry.setIndex(node.geometry.index);
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setAttribute('_dist', new BufferAttribute(dist, 1));
    const mesh = new Mesh(geometry, materials[name]);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = DRAW_ORDER[name] ?? 1;
    body.add(mesh);
    if (name === 'brain') brainGeometry = geometry;
  });

  const sparks = makeSparks(brainGeometry, shared);
  body.add(sparks);

  // --- the ring on the chest and the floor ---------------------------------------------------
  const ringMaterial = new ShaderMaterial({
    uniforms: { ...shared, uBeat: { value: 0 }, uShow: { value: 0 }, uGood: { value: 0 } },
    vertexShader: ringVertex, fragmentShader: ringFragment, ...light, depthTest: false,
  });
  const ring = new Mesh(new PlaneGeometry(0.26, 0.26), ringMaterial);
  ring.position.set(CHEST[0], CHEST[1], CHEST[2] + 0.012);
  ring.renderOrder = 9;
  body.add(ring);

  const floorMaterial = new ShaderMaterial({
    uniforms: { ...shared, uShow: { value: 0 } },
    vertexShader: floorVertex, fragmentShader: floorFragment, transparent: true, depthWrite: false,
  });
  const floor = new Mesh(new PlaneGeometry(12, 12), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -1;
  scene.add(floor, body);

  // Two poses. The origin is always under the heart, so the camera can stay on it.
  const standing = { turn: new Quaternion(), at: new Vector3(0, -HEART[1], 0) };
  const lying = {
    turn: new Quaternion().setFromRotationMatrix(
      new Matrix4().makeBasis(new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0))),
    at: new Vector3(HEART[1], 0.148, 0),
  };

  // --- drawing -------------------------------------------------------------------------------
  const composer = new EffectComposer(renderer, new WebGLRenderTarget(2, 2, { type: HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(2, 2), 0.42, 0.62, 0.3);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const size = { w: 1, h: 1, ratio: 1 };
  let quality = 1;
  function resize() {
    size.w = canvas.clientWidth || innerWidth;
    size.h = canvas.clientHeight || innerHeight;
    size.ratio = Math.min(devicePixelRatio || 1, manual ? 2 : 1.75) * quality;
    renderer.setPixelRatio(size.ratio);
    renderer.setSize(size.w, size.h, false);
    composer.setPixelRatio(size.ratio);
    composer.setSize(size.w, size.h);
    camera.aspect = size.w / size.h;
    sparks.material.uniforms.uScale.value = size.h * size.ratio * 0.0062;
  }
  resize();
  addEventListener('resize', resize);

  // --- camera and motion ----------------------------------------------------------------------
  const state = { lying: false, squeeze: 0, press: 0, shake: 0, time: 0, nextPulse: 0 };
  const move = { shot: 'stand', from: null, progress: 1, seconds: 1 };
  const eye = new Vector3();
  const aim = new Vector3();

  // Where the camera stands and looks. Narrow screens step back so the body still fits.
  function framing(shot, time) {
    const narrow = clamp01((1.25 - size.w / size.h) / 0.75);
    const sway = Math.sin(time * 0.22);
    switch (shot) {
      case 'stand':
        return [new Vector3(Math.sin(time * 0.16) * 0.5 - 0.05, 0.22, 1.72 + narrow * 0.75),
          new Vector3(-0.27 * (1 - narrow), 0.1 - narrow * 0.1, 0)];
      case 'close':                                          // the chest, while the heart stops
        return [new Vector3(0.3 + sway * 0.02, 0.1, 1.15 + narrow * 0.6), new Vector3(0, 0.235, 0)];
      case 'lobby':                                          // like 'stand', further right: the class code needs the room
        return [new Vector3(Math.sin(time * 0.16) * 0.4 - 0.4, 0.2, 1.72 + narrow * 0.75),
          new Vector3(-0.54 * (1 - narrow), 0.08 - narrow * 0.1, 0)];
      case 'portrait':                                       // head and chest, upright, for the pictures on phones
        return [new Vector3(0, 0.17, 1.5), new Vector3(0, 0.03, 0)];
      case 'close-lie':                                      // head and chest, for the question
        return [new Vector3(-0.2, 0.74 + narrow * 0.75, 0.88 + narrow * 0.75), new Vector3(-0.13, 0.15, -0.14)];
      default:                                               // 'over': above the body, where you kneel
        return [new Vector3(-0.06 + sway * 0.05, 0.86 + narrow * 0.75, 0.98 + narrow * 0.75),
          new Vector3(-0.04 - narrow * 0.06, 0.1, -0.06)];
    }
  }

  return {
    setLying(on) { state.lying = on; },

    cutTo(shot) {
      Object.assign(move, { shot, from: null, progress: 1 });
    },
    moveTo(shot, seconds = 1.6) {
      Object.assign(move, { shot, from: [eye.clone(), aim.clone()], progress: 0, seconds });
    },

    // Sends one wave of light down the arteries. pressed: also dent the chest.
    beat(strength, pressed) {
      shared.uPulse.value[state.nextPulse].set(0, strength);
      state.nextPulse = (state.nextPulse + 1) % PULSES;
      state.squeeze = Math.max(state.squeeze, 0.35 + 0.65 * strength);
      if (pressed) state.press = 1;
    },
    jolt(amount) { state.shake = amount; },

    // look: { brain, flow, life, fade, beat, ring, good }, each 0 to 1
    update(dt, look) {
      state.time += dt;
      shared.uTime.value = state.time;
      for (const pulse of shared.uPulse.value) pulse.x += dt;
      state.squeeze *= Math.exp(-dt / 0.11);
      state.press *= Math.exp(-dt / 0.1);
      state.shake *= Math.exp(-dt / 0.25);
      shared.uSqueeze.value = state.squeeze;
      shared.uPress.value = state.press;

      const ease = 1 - Math.exp(-dt / 0.18);
      const follow = (uniform, value) => { uniform.value += (value - uniform.value) * ease; };
      follow(shared.uBrain, look.brain);
      follow(shared.uFlow, look.flow);
      follow(shared.uLife, look.life);
      shared.uFade.value = look.fade;
      ringMaterial.uniforms.uBeat.value = look.beat;
      follow(ringMaterial.uniforms.uShow, look.ring);
      follow(ringMaterial.uniforms.uGood, look.good);
      floor.visible = state.lying;
      floorMaterial.uniforms.uShow.value = look.fade;

      const pose = state.lying ? lying : standing;
      body.quaternion.copy(pose.turn);
      body.position.copy(pose.at);

      const [toEye, toAim] = framing(move.shot, state.time);
      if (move.from && move.progress < 1) {
        move.progress = Math.min(1, move.progress + dt / move.seconds);
        const p = smooth(move.progress);
        eye.lerpVectors(move.from[0], toEye, p);
        aim.lerpVectors(move.from[1], toAim, p);
      } else {
        eye.copy(toEye);
        aim.copy(toAim);
      }
      camera.fov = FOV;
      camera.position.copy(eye);
      if (state.shake > 0.002) {
        camera.position.add(new Vector3(Math.sin(state.time * 61), Math.sin(state.time * 47), 0)
          .multiplyScalar(state.shake * 0.03));
      }
      camera.lookAt(aim);
      camera.updateProjectionMatrix();
    },

    render() { composer.render(); },

    // Slow computer: draw fewer pixels, then drop the glow. False when there is nothing left to drop.
    lowerQuality() {
      if (quality <= 0.55) return false;
      quality *= 0.78;
      bloom.enabled = quality > 0.7;
      resize();
      return true;
    },

    info: () => ({ triangles: renderer.info.render.triangles, ...size }),
  };
}

function makeSparks(brain, shared) {
  const { position, normal, _dist } = brain.attributes;
  const spots = new Float32Array(SPARKS * 3);
  const seeds = new Float32Array(SPARKS);
  const dist = new Float32Array(SPARKS);
  let n = 7;                                                 // fixed seed: the same sparks every time
  const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < SPARKS; i++) {
    const j = Math.floor(random() * position.count);
    for (let k = 0; k < 3; k++) spots[i * 3 + k] = position.array[j * 3 + k] + normal.array[j * 3 + k] * 0.0015;
    seeds[i] = random();
    dist[i] = _dist.array[j];
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(spots, 3));
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1));
  geometry.setAttribute('_dist', new BufferAttribute(dist, 1));
  const points = new Points(geometry, new ShaderMaterial({
    uniforms: { ...shared, uScale: { value: 1 } },
    vertexShader: sparkVertex, fragmentShader: sparkFragment,
    transparent: true, blending: AdditiveBlending, depthWrite: false,
  }));
  points.renderOrder = 3;
  points.frustumCulled = false;
  return points;
}
