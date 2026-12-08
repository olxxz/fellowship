// Protótipo do nosso próprio renderizador de dados (three.js + cannon-es), para comparar no laboratório.
//
// O que o deixa bonito, em ordem de importância:
// 1. Luz de ambiente (RoomEnvironment pré-filtrado): os dados refletem um "quarto" em volta, como no mundo real.
// 2. Materiais físicos: plástico com verniz, vidro que deixa a luz passar, pedra polida, metal.
// 3. Quinas chanfradas (lib/dice/geometry.ts), que pegam o brilho.
// 4. Números gravados (um mapa de relevo com o número afundado) e sombras suaves.
//
// O resultado vem de fora (do servidor, na Mesa): a física roda inteira antes, sem mostrar; vemos qual face caiu
// para cima e trocamos os números das faces para que a de cima seja a sorteada. Depois só reproduzimos os quadros
// gravados. Quem recebe o mesmo arremesso vê a mesma rolagem.
import type * as CANNON from "cannon-es";
import type * as THREE from "three";
import { chamferedDie, type ChamferedDie, type DieSides, upFace, type Vec3 } from "@/lib/dice/geometry";

export type SkinId = "marfim" | "rubi" | "obsidiana" | "ouro";

export const SKINS: Record<SkinId, { nome: string; corpo: string; numero: string; kind: "plastico" | "vidro" | "pedra" | "metal" }> = {
  marfim: { nome: "Marfim (plástico)", corpo: "#efe6d2", numero: "#1d1a16", kind: "plastico" },
  rubi: { nome: "Rubi (vidro)", corpo: "#c0182f", numero: "#fff1c7", kind: "vidro" },
  obsidiana: { nome: "Obsidiana (pedra e ouro)", corpo: "#121015", numero: "#d4a24c", kind: "pedra" },
  ouro: { nome: "Ouro (metal)", corpo: "#e3b25a", numero: "#2a1d08", kind: "metal" },
};

export interface DieRoll {
  sides: DieSides;
  value: number;
}

/** Tamanho de cada dado (o d20 é maior que o d4, como na mesa). */
const SIZE: Record<DieSides, number> = { 4: 1.05, 6: 0.85, 8: 0.95, 10: 0.95, 12: 1.0, 20: 1.08 };
const FPS = 60;

type Three = typeof THREE;
type Cannon = typeof CANNON;

interface Shown {
  mesh: THREE.Mesh;
  frames: Float32Array;
}

export class FellowshipDice {
  private readonly T: Three;
  private readonly C: Cannon;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly ro: ResizeObserver;
  /** Geometria de cada tipo de dado e, por face numerada, a base do número (t1 = direita, t2 = para cima do número). */
  private readonly geometries = new Map<DieSides, { die: ChamferedDie; geometry: THREE.BufferGeometry; basis: Array<{ t1: THREE.Vector3; t2: THREE.Vector3 }> }>();
  private readonly textures = new Map<string, THREE.Texture>();
  /** Texturas giradas da face sorteada: só desta rolagem (somem com ela, não entram no cache). */
  private rollTextures: THREE.Texture[] = [];
  private shown: Shown[] = [];
  private skin: SkinId = "marfim";
  private bounds = { w: 7, d: 4.5 };
  private frame = 0;
  private destroyed = false;

  static async create(host: HTMLElement): Promise<FellowshipDice> {
    const [T, C, env] = await Promise.all([import("three"), import("cannon-es"), import("three/examples/jsm/environments/RoomEnvironment.js")]);
    return new FellowshipDice(T, C, env.RoomEnvironment, host);
  }

  private constructor(T: Three, C: Cannon, Room: new () => THREE.Scene, private readonly host: HTMLElement) {
    this.T = T;
    this.C = C;
    const r = new T.WebGLRenderer({ antialias: true, alpha: true });
    // Qualidade máxima: a resolução real da tela (até 3×) e sombras de 2048.
    r.setPixelRatio(Math.min(3, window.devicePixelRatio || 1));
    r.outputEncoding = T.sRGBEncoding;
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.physicallyCorrectLights = true;
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFSoftShadowMap;
    host.appendChild(r.domElement);
    this.renderer = r;

    this.scene = new T.Scene();
    const pmrem = new T.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new Room(), 0.04).texture;
    pmrem.dispose();

    this.camera = new T.PerspectiveCamera(30, 1, 0.1, 100);
    // Um pouco inclinada (não de cima): os reflexos ficam naturais e os dados ganham volume.
    this.camera.position.set(0, 13, 10);
    this.camera.lookAt(0, 0, 0);

    const key = new T.DirectionalLight(0xfff4e0, 2.6);
    key.position.set(5, 14, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -12;
    key.shadow.camera.right = 12;
    key.shadow.camera.top = 12;
    key.shadow.camera.bottom = -12;
    key.shadow.radius = 4;
    this.scene.add(key, new T.HemisphereLight(0xffffff, 0x223322, 0.35));

    // Chão transparente que só recebe a sombra (o fundo da mesa é o do próprio painel).
    const floor = new T.Mesh(new T.PlaneGeometry(80, 80), new T.ShadowMaterial({ opacity: 0.4 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
  }

  setSkin(id: SkinId) {
    this.skin = id;
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // A área visível no chão (aproximada pelo campo de visão): as paredes ficam um pouco para dentro.
    const dist = this.camera.position.length();
    const half = Math.tan((this.camera.fov * Math.PI) / 360) * dist;
    this.bounds = { w: half * this.camera.aspect * 0.85, d: half * 0.75 };
    this.draw();
  }

  private draw() {
    if (!this.destroyed) this.renderer.render(this.scene, this.camera);
  }

  /** Rola os dados até os valores dados. Resolve quando param. */
  async roll(list: DieRoll[]) {
    cancelAnimationFrame(this.frame);
    this.clear();
    const sim = this.simulate(list);
    this.shown = sim.map((s, i) => {
      const mesh = this.mesh(list[i]!.sides, s.labels, s.upright);
      this.scene.add(mesh);
      return { mesh, frames: s.frames };
    });
    const total = Math.max(...sim.map((s) => s.frames.length / 7));
    const start = performance.now();
    await new Promise<void>((done) => {
      const tick = () => {
        if (this.destroyed) return done();
        const f = Math.min(total - 1, Math.floor(((performance.now() - start) / 1000) * FPS));
        for (const s of this.shown) {
          const n = Math.min(f, s.frames.length / 7 - 1) * 7;
          s.mesh.position.set(s.frames[n]!, s.frames[n + 1]!, s.frames[n + 2]!);
          s.mesh.quaternion.set(s.frames[n + 3]!, s.frames[n + 4]!, s.frames[n + 5]!, s.frames[n + 6]!);
        }
        this.draw();
        if (f >= total - 1) return done();
        this.frame = requestAnimationFrame(tick);
      };
      tick();
    });
  }

  /** Física inteira de uma vez, sem desenhar: os quadros de cada dado e os números das faces. */
  private simulate(list: DieRoll[]) {
    const C = this.C;
    const world = new C.World({ gravity: new C.Vec3(0, -60, 0), allowSleep: true });
    world.defaultContactMaterial.friction = 0.22;
    world.defaultContactMaterial.restitution = 0.38;
    const plane = (pos: [number, number, number], axis: [number, number, number], angle: number) => {
      const b = new C.Body({ mass: 0, shape: new C.Plane() });
      b.position.set(...pos);
      b.quaternion.setFromAxisAngle(new C.Vec3(...axis), angle);
      world.addBody(b);
    };
    const { w, d } = this.bounds;
    plane([0, 0, 0], [1, 0, 0], -Math.PI / 2);
    plane([-w, 0, 0], [0, 1, 0], Math.PI / 2);
    plane([w, 0, 0], [0, 1, 0], -Math.PI / 2);
    plane([0, 0, -d], [0, 1, 0], 0);
    plane([0, 0, d], [0, 1, 0], Math.PI);

    const bodies = list.map((roll, i) => {
      const { die } = this.geometry(roll.sides);
      const s = SIZE[roll.sides];
      const shape = new C.ConvexPolyhedron({ vertices: die.hull.vertices.map((v) => new C.Vec3(v[0] * s, v[1] * s, v[2] * s)), faces: die.hull.faces });
      const body = new C.Body({ mass: 1, shape, linearDamping: 0.12, angularDamping: 0.12, sleepSpeedLimit: 0.25, sleepTimeLimit: 0.25 });
      const rand = (a: number, b: number) => a + Math.random() * (b - a);
      body.position.set(-w + 1.2 + (i % 3) * 0.9, 2.5 + Math.floor(i / 3) * 1.4, rand(-d * 0.5, d * 0.5));
      body.quaternion.setFromEuler(rand(0, 6.3), rand(0, 6.3), rand(0, 6.3));
      body.velocity.set(rand(9, 14), rand(-3, 0), rand(-4, 4));
      body.angularVelocity.set(rand(-18, 18), rand(-18, 18), rand(-18, 18));
      world.addBody(body);
      return body;
    });

    const frames: number[][] = bodies.map(() => []);
    let still = 0;
    for (let step = 0; step < 8 * FPS && still < 12; step++) {
      world.step(1 / FPS);
      bodies.forEach((b, i) => frames[i]!.push(b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
      still = bodies.every((b) => b.sleepState === C.Body.SLEEPING) ? still + 1 : 0;
    }

    const T = this.T;
    const camUp = new T.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    return bodies.map((b, i) => {
      const { die, basis } = this.geometry(list[i]!.sides);
      const labels = [...die.values];
      const q: [number, number, number, number] = [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w];
      // A face que mais olha para a câmera (não para o teto: a câmera é inclinada) mostra o valor sorteado:
      // troca de número com a face que o tinha.
      const toCam = this.camera.position.clone().sub(new T.Vector3(b.position.x, b.position.y, b.position.z)).normalize();
      const top = upFace(die.normals as Vec3[], q, [toCam.x, toCam.y, toCam.z]);
      const at = labels.indexOf(list[i]!.value);
      if (top >= 0 && at >= 0) [labels[top], labels[at]] = [labels[at]!, labels[top]!];
      // E o número dessa face fica de pé para quem vê: gira até o "para cima" dele apontar para o alto da tela.
      const rot = new T.Quaternion(...q);
      const t1 = basis[top]!.t1.clone().applyQuaternion(rot);
      const t2 = basis[top]!.t2.clone().applyQuaternion(rot);
      const angle = Math.atan2(camUp.dot(t1), camUp.dot(t2));
      return { frames: Float32Array.from(frames[i]!), labels, upright: { face: top, angle } };
    });
  }

  private geometry(sides: DieSides) {
    let entry = this.geometries.get(sides);
    if (entry) return entry;
    const T = this.T;
    const die = chamferedDie(sides, sides === 4 ? 0.14 : 0.11);
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const g = new T.BufferGeometry();
    let index = 0;
    const basis: Array<{ t1: THREE.Vector3; t2: THREE.Vector3 }> = [];
    // Primeiro as faces numeradas (um grupo e um material para cada), depois os chanfros (grupo 0).
    const order = [...die.polygons.filter((p) => p.face >= 0), ...die.polygons.filter((p) => p.face < 0)];
    for (const poly of order) {
      const pts = poly.points;
      const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length] as Vec3, [0, 0, 0] as Vec3);
      const n = new T.Vector3(...pts[1]!).sub(new T.Vector3(...pts[0]!)).cross(new T.Vector3(...pts[2]!).sub(new T.Vector3(...pts[0]!))).normalize();
      const t1 = new T.Vector3(...pts[0]!).sub(new T.Vector3(...c)).normalize();
      const t2 = new T.Vector3().crossVectors(n, t1);
      const R = Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
      if (poly.face >= 0) basis[poly.face] = { t1: t1.clone(), t2: t2.clone() };
      const start = index;
      for (let k = 1; k < pts.length - 1; k++) {
        for (const p of [pts[0]!, pts[k]!, pts[k + 1]!]) {
          pos.push(p[0], p[1], p[2]);
          nor.push(n.x, n.y, n.z);
          const rel = new T.Vector3(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
          uv.push(0.5 + (0.5 * rel.dot(t1)) / R, 0.5 + (0.5 * rel.dot(t2)) / R);
          index++;
        }
      }
      g.addGroup(start, index - start, poly.face >= 0 ? poly.face + 1 : 0);
    }
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    entry = { die, geometry: g, basis };
    this.geometries.set(sides, entry);
    return entry;
  }

  /** Textura de um número: `kind` "cor" (corpo e número), "relevo" (número afundado), "mascara" (número em preto). */
  private texture(sides: DieSides, value: number, kind: "cor" | "relevo" | "mascara" | "brilho", angle = 0) {
    const skin = SKINS[this.skin];
    const key = `${this.skin}:${sides}:${value}:${kind}`;
    const cached = angle ? undefined : this.textures.get(key);
    if (cached) return cached;
    const T = this.T;
    // 512 px e mipmaps: o número fica liso de perto e de longe.
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const bg = kind === "cor" ? skin.corpo : kind === "relevo" ? "#ffffff" : kind === "mascara" ? "#ffffff" : "#000000";
    const fg = kind === "cor" ? skin.numero : kind === "relevo" ? "#000000" : kind === "mascara" ? "#000000" : "#ffffff";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
    const { die } = this.geometry(sides);
    const text = String(value);
    const px = size * die.textScale * (text.length > 1 ? 0.62 : 0.8);
    ctx.fillStyle = fg;
    ctx.translate(size / 2, size / 2);
    ctx.rotate(angle);
    ctx.translate(-size / 2, -size / 2);
    // O relevo vem levemente borrado: a borda do número afunda em rampa, sem serrilhar.
    if (kind === "relevo") ctx.filter = "blur(3px)";
    ctx.font = `700 ${px}px "Space Grotesk", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, size / 2, size / 2 + px * 0.04);
    // 6 e 9 com um traço embaixo, para não confundir.
    if ((value === 6 || value === 9) && sides > 6) ctx.fillRect(size / 2 - px * 0.22, size / 2 + px * 0.45, px * 0.44, px * 0.07);
    const tex = new T.CanvasTexture(canvas);
    if (kind === "cor") tex.encoding = T.sRGBEncoding;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    if (angle) this.rollTextures.push(tex);
    else this.textures.set(key, tex);
    return tex;
  }

  /** Cor do design (sRGB) no espaço de cor em que o three 0.143 calcula a luz (linear). */
  private color(hex: string) {
    return new this.T.Color(hex).convertSRGBToLinear();
  }

  private mesh(sides: DieSides, labels: number[], upright: { face: number; angle: number }) {
    const T = this.T;
    const skin = SKINS[this.skin];
    const { geometry } = this.geometry(sides);
    const base = (): THREE.MeshPhysicalMaterial => {
      switch (skin.kind) {
        case "vidro":
          {
          const glass = new T.MeshPhysicalMaterial({ roughness: 0.08, transmission: 0.7, ior: 1.5, attenuationColor: this.color(skin.corpo), clearcoat: 0.6, clearcoatRoughness: 0.08, envMapIntensity: 0.6 });
          // Os tipos do three 0.143 não listam estes dois no construtor, mas o material tem.
          Object.assign(glass, { thickness: 1.6, attenuationDistance: 0.35 });
          return glass;
        }
        case "metal":
          return new T.MeshPhysicalMaterial({ metalness: 1, roughness: 0.34, clearcoat: 0.3, envMapIntensity: 1.4 });
        case "pedra":
          return new T.MeshPhysicalMaterial({ roughness: 0.26, clearcoat: 0.7, clearcoatRoughness: 0.25, envMapIntensity: 0.7 });
        default:
          return new T.MeshPhysicalMaterial({ roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.2, envMapIntensity: 0.85 });
      }
    };
    const body = base();
    body.color = this.color(skin.corpo);
    const faces = labels.map((value, face) => {
      const m = base();
      const angle = face === upright.face ? upright.angle : 0;
      m.map = this.texture(sides, value, "cor", angle);
      m.bumpMap = this.texture(sides, value, "relevo", angle);
      m.bumpScale = 0.8;
      // Números pintados: opacos no vidro, de ouro na pedra.
      if (skin.kind === "vidro") m.transmissionMap = this.texture(sides, value, "mascara", angle);
      if (skin.kind === "pedra") m.metalnessMap = this.texture(sides, value, "brilho", angle);
      if (skin.kind === "pedra") m.metalness = 1;
      return m;
    });
    const mesh = new T.Mesh(geometry, [body, ...faces]);
    mesh.scale.setScalar(SIZE[sides]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private clear() {
    for (const s of this.shown) {
      this.scene.remove(s.mesh);
      for (const m of s.mesh.material as THREE.Material[]) m.dispose();
    }
    this.shown = [];
    for (const t of this.rollTextures) t.dispose();
    this.rollTextures = [];
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.clear();
    for (const { geometry } of this.geometries.values()) geometry.dispose();
    for (const t of this.textures.values()) t.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
