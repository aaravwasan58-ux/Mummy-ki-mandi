import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MandiAudio } from './audio';
import {
  createBrickTexture,
  createContactShadowTexture,
  createFaceTexture,
  createGroundTexture,
  createRoadTexture,
  createStallSignTexture,
  createStripedAwningTexture,
  createThailaTexture,
  FaceOptions,
} from './textures';
import {
  GamePhase,
  HudSnapshot,
  RideOption,
  TIME_LABELS,
  TIME_MODES,
  TimeMode,
  VehicleType,
  WEATHER_LABELS,
  WEATHER_MODES,
  WeatherMode,
  VendorConfig,
} from './types';
import { AUTO_RIDE_FARE, STARTING_CASH, VENDORS } from './vendors';

interface MovingVehicle {
  group: THREE.Group;
  speed: number;
  baseSpeed: number;
  wheels: THREE.Mesh[];
  type: VehicleType;
  enterable: boolean;
}

interface StallActor {
  config: VendorConfig;
  vendorGroup: THREE.Group;
  armGroup: THREE.Group;
  beaconRing: THREE.Mesh;
  bulbMat: THREE.MeshStandardMaterial;
  wavePhase: number;
}

interface HeadlightPair {
  mat: THREE.MeshStandardMaterial;
  spot: THREE.SpotLight;
}

interface Puddle {
  x: number;
  z: number;
  rx: number;
  rz: number;
  meshes: THREE.Mesh[];
  mats: THREE.MeshStandardMaterial[];
  ripple: THREE.Mesh;
  rippleMat: THREE.MeshBasicMaterial;
  phase: number;
}

interface FlyActor {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  speed: number;
  phase: number;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

interface RippleRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onTalk: (vendor: VendorConfig) => void;
  onLightningFlash: () => void;
}

// Pre-allocated math helpers outside the render loop (zero GC)
const _camDesired = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _skyDay = new THREE.Color(0x88c8e8);
const _skySunset = new THREE.Color(0xe68b67);
const _skyNight = new THREE.Color(0x131d33);
const _skyStorm = new THREE.Color(0x4a5568);
const _skyHaze = new THREE.Color(0xd8cfc2);
const _skyTarget = new THREE.Color();

export class MandiEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  public audio = new MandiAudio();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private hudEmitAccum = 0;

  // Game state
  private phase: GamePhase = 'title';
  private cash = STARTING_CASH;
  private boughtItems = new Set<string>();
  private modalOpen = false;
  private thirdPerson = false;
  private timeModeIdx = 0;
  private weatherModeIdx = 0;
  private cycleClock = 0.36;
  private lightningTimer = 6;
  private chatterText: string | null = null;
  private chatterTimeout = 0;
  private chatterTimer = 0;

  // Home -> Mandi Ride animation state
  private rideElapsed = 0;
  private readonly rideDuration = 16.5;
  private rideMilestone = 0;
  private rideOption: RideOption = 'auto';
  private rideFare = 0;
  private ridePaid = false;
  private rideVehicleLabel = 'Auto-Rickshaw';
  private rideProp: MovingVehicle | null = null;

  // Player & Vehicle state
  private player = { x: 0, z: -21, eyeY: 1.72, yaw: Math.PI, pitch: 0 };
  private vel = { x: 0, z: 0 };
  private bobTime = 0;
  private targetYaw: number | null = null;
  private targetYawTimer = 0;
  private keys: Record<string, boolean> = {};
  private joystick = { x: 0, y: 0 };
  private drivePedal = 0; // -1 brake/reverse, 0 coast, 1 gas
  private driveSteer = 0; // -1 left, 0 straight, 1 right
  private looking = false;
  private activePointerId: number | null = null;
  private lastPointer = { x: 0, y: 0 };
  private lookVel = { yaw: 0, pitch: 0 };

  private drivingVehicle: MovingVehicle | null = null;
  private vehicleSpeed = 0;
  private hornCooldown = 0;

  // Scene references for dynamic updates
  private sunDisc!: THREE.Mesh;
  private sunHalo!: THREE.Mesh;
  private moonDisc!: THREE.Mesh;
  private moonHalo!: THREE.Mesh;
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private roadMat!: THREE.MeshStandardMaterial;
  private groundMat!: THREE.MeshStandardMaterial;
  private streetBulbMats: THREE.MeshStandardMaterial[] = [];
  private streetPointLights: THREE.PointLight[] = [];
  private buildingWindows: THREE.MeshStandardMaterial[] = [];
  private vehicleHeadlights: HeadlightPair[] = [];
  private movingVehicles: MovingVehicle[] = [];
  private stallActors: StallActor[] = [];
  private rainPoints!: THREE.Points;
  private rainGeo!: THREE.BufferGeometry;
  private readonly RAIN_COUNT = 700;

  // Post-rain puddles, flies & pooled ground/splash FX
  private roadWetness = 0;
  private puddles: Puddle[] = [];
  private flyActors: FlyActor[] = [];
  private burstPool: BurstParticle[] = [];
  private ripplePool: RippleRing[] = [];
  private stepSign = 1;
  private splashCooldown = 0;
  private driveDustAccum = 0;
  private fxSplashAccum = 0;
  private insideShopId: string | null = null;

  // Home Kitchen Sabzi Cooking Station
  private kitchenGroup!: THREE.Group;
  private gasFlameMat!: THREE.MeshBasicMaterial;
  private curryMat!: THREE.MeshStandardMaterial;
  private curryTopGroup!: THREE.Group;
  private garnishGroup!: THREE.Group;
  private cookSpoon!: THREE.Group;
  private cookStage = 0;
  private cookStirSpin = 0;
  private steamAccum = 0;

  // Mummy character meshes
  private mummyMesh!: THREE.Group;
  private mLeftLeg!: THREE.Group;
  private mRightLeg!: THREE.Group;
  private mLeftArm!: THREE.Group;
  private mRightArm!: THREE.Group;
  private thirdPersonThaila!: THREE.Group;
  private fpThaila!: THREE.Group;
  private contactShadow!: THREE.Mesh;

  // Track disposables
  private texturesToDispose: THREE.Texture[] = [];
  private flashTimeoutId = 0;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.init();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private init(): void {
    this.isSoftwareGl = this.detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x88c8e8);
    this.scene.fog = new THREE.FogExp2(0x88c8e8, 0.011);

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.15, 200);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Mandatory studio environment map for crisp metallic & glass reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.buildLights();
    this.buildWorld();
    this.buildStalls();
    this.buildMovingVehicles();
    this.buildMummyCharacter();
    this.buildRain();
    this.buildPuddles();
    this.buildFlies();
    this.buildEffectsPool();
    this.buildHomeKitchen();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.showChatter('Namaste Bhen ji! Bargain at all stalls or hop into a vehicle!');
    this.emitHud();

    this.lastTime = performance.now();
    this.tick();
  }

  private buildLights(): void {
    this.hemi = new THREE.HemisphereLight(0xaed8ff, 0x8a6d4f, 1.65);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff0cc, 1.75);
    this.sun.position.set(-22, 36, 20);
    this.sun.castShadow = !this.isSoftwareGl;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 95;
    this.sun.shadow.camera.left = -28;
    this.sun.shadow.camera.right = 28;
    this.sun.shadow.camera.top = 56;
    this.sun.shadow.camera.bottom = -18;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun);

    const rim = new THREE.DirectionalLight(0x88b4e6, 0.35);
    rim.position.set(18, 14, -22);
    this.scene.add(rim);

    // Sky sun disc & soft halo
    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(4.2, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false })
    );
    this.sunDisc.position.set(-28, 34, 66);
    this.scene.add(this.sunDisc);

    this.sunHalo = new THREE.Mesh(
      new THREE.CircleGeometry(8.8, 24),
      new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0.35, fog: false, depthWrite: false })
    );
    this.sunHalo.position.set(-28, 34, 65.5);
    this.scene.add(this.sunHalo);

    // Moon disc & soft halo for dusk/night cycle
    this.moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(3.1, 24),
      new THREE.MeshBasicMaterial({ color: 0xf4f8ff, fog: false })
    );
    this.moonDisc.position.set(28, -24, 66);
    this.scene.add(this.moonDisc);

    this.moonHalo = new THREE.Mesh(
      new THREE.CircleGeometry(6.4, 24),
      new THREE.MeshBasicMaterial({ color: 0x9ec5ff, transparent: true, opacity: 0.22, fog: false, depthWrite: false })
    );
    this.moonHalo.position.set(28, -24, 65.5);
    this.scene.add(this.moonHalo);
  }

  private addBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    parent: THREE.Object3D = this.scene,
    castShadow = false
  ): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = castShadow && !this.isSoftwareGl;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private addCyl(
    x: number,
    y: number,
    z: number,
    rt: number,
    rb: number,
    h: number,
    material: THREE.Material,
    segs = 10,
    parent: THREE.Object3D = this.scene,
    castShadow = false
  ): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), material);
    m.position.set(x, y, z);
    m.castShadow = castShadow && !this.isSoftwareGl;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private addCone(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    material: THREE.Material,
    segs = 8,
    parent: THREE.Object3D = this.scene
  ): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, segs), material);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private addSphere(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    material: THREE.Material,
    parent: THREE.Object3D = this.scene
  ): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), material);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private buildWorld(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const groundTex = createGroundTexture(maxAniso);
    const roadTex = createRoadTexture(maxAniso);
    const creamTex = createBrickTexture(maxAniso, '#ebd8b7', '#c9b38f');
    const brickTex = createBrickTexture(maxAniso, '#c86446', '#a89079');
    this.texturesToDispose.push(groundTex, roadTex, creamTex, brickTex);

    this.groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.92, metalness: 0 });
    this.roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85, metalness: 0.04 });

    // Extended outdoor ground covering Mummy's Home -> Sabzi Mandi -> Kiryana Colony
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(190, 260), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, 42);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Asphalt lane running from Home Street (-34) -> Mandi (0..50) -> Gate (56) -> Colony & Kiryana (60..112)
    const road = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 162), this.roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.025, 39);
    road.receiveShadow = true;
    this.scene.add(road);

    // Curbs flanking both sides of the full lane
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.88 });
    this.addBox(-4.65, 0.09, 39, 0.45, 0.16, 162, curbMat);
    this.addBox(4.65, 0.09, 39, 0.45, 0.16, 162, curbMat);

    const mats = {
      cream: new THREE.MeshStandardMaterial({ map: creamTex, roughness: 0.86 }),
      brick: new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.88 }),
      red: new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.72 }),
      green: new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.72 }),
      iron: new THREE.MeshStandardMaterial({ color: 0x2a303c, metalness: 0.78, roughness: 0.34 }),
      terracotta: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }),
    };

    // Side buildings with colorful facades, parapets, balconies & night-emissive windows
    for (let i = 0; i < 9; i++) {
      const z = -9 + i * 7.2;
      const bMatL = i % 2 ? mats.cream : mats.brick;
      const bMatR = i % 2 ? mats.brick : mats.cream;
      const hL = 4.6 + (i % 3) * 1.1;
      const hR = 4.6 + ((i + 1) % 3) * 1.1;

      this.addBox(-14.2, hL / 2, z, 5.2, hL, 5.8, bMatL, this.scene, true);
      this.addBox(-14.2, hL + 0.18, z, 5.5, 0.36, 6.1, i % 2 ? mats.red : mats.green);
      // Balcony ledge
      this.addBox(-11.45, 2.55, z, 0.7, 0.14, 3.6, mats.cream);
      this.addBox(-11.15, 2.95, z, 0.08, 0.68, 3.6, mats.iron);

      this.addBox(14.2, hR / 2, z, 5.2, hR, 5.8, bMatR, this.scene, true);
      this.addBox(14.2, hR + 0.18, z, 5.5, 0.36, 6.1, i % 2 ? mats.green : mats.red);
      this.addBox(11.45, 2.55, z, 0.7, 0.14, 3.6, mats.cream);
      this.addBox(11.15, 2.95, z, 0.08, 0.68, 3.6, mats.iron);

      for (const wy of [1.6, 3.4]) {
        const winL = this.addBox(
          -11.58,
          wy,
          z,
          0.14,
          0.98,
          1.35,
          new THREE.MeshStandardMaterial({ color: 0x3f5e6e, emissive: 0xffb347, emissiveIntensity: 0, roughness: 0.25 })
        );
        const winR = this.addBox(
          11.58,
          wy,
          z,
          0.14,
          0.98,
          1.35,
          new THREE.MeshStandardMaterial({ color: 0x3f5e6e, emissive: 0xffb347, emissiveIntensity: 0, roughness: 0.25 })
        );
        this.buildingWindows.push(winL.material as THREE.MeshStandardMaterial, winR.material as THREE.MeshStandardMaterial);
      }
    }

    // Distant market gate arch at the far end of the lane (+Z) and backdrop buildings for horizon framing
    const gateMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 });
    this.addBox(-5.2, 3.6, 56, 1.3, 7.2, 1.3, pillarMat, this.scene, true);
    this.addBox(5.2, 3.6, 56, 1.3, 7.2, 1.3, pillarMat, this.scene, true);
    this.addBox(0, 6.9, 56, 11.8, 1.1, 1.5, gateMat, this.scene, true);
    this.addCone(-5.2, 7.8, 56, 0.9, 1.4, mats.red, 8);
    this.addCone(5.2, 7.8, 56, 0.9, 1.4, mats.red, 8);

    const signMat = new THREE.MeshStandardMaterial({
      map: createStallSignTexture(maxAniso, 'APNI MANDI', '🛒', '#b45309'),
      roughness: 0.6,
    });
    this.texturesToDispose.push(signMat.map!);
    const gateSign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.2), signMat);
    gateSign.position.set(0, 6.9, 55.22);
    gateSign.rotation.y = Math.PI;
    this.scene.add(gateSign);

    // Sign facing back from Colony side too
    const colonySignMat = new THREE.MeshStandardMaterial({
      map: createStallSignTexture(maxAniso, 'KIRYANA COLONY', '🏘️', '#0f766e'),
      roughness: 0.6,
    });
    this.texturesToDispose.push(colonySignMat.map!);
    const colonySign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.2), colonySignMat);
    colonySign.position.set(0, 6.9, 56.78);
    this.scene.add(colonySign);

    // --- MUMMY'S HOME COMPOUND (z = -24 to -14) ---
    const homeWallMat = new THREE.MeshStandardMaterial({ color: 0xfde2c4, roughness: 0.82 });
    const homeTrimMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.68 });
    const gateWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.78 });
    const plantPotMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.8 });
    const leafColonyMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.82 });

    // Main family house framing Mummy's starting porch on the left side facing the lane
    this.addBox(-10.8, 3.0, -23.5, 6.2, 6.0, 8.2, homeWallMat, this.scene, true);
    this.addBox(-10.8, 6.2, -23.5, 6.6, 0.42, 8.6, homeTrimMat);
    // Front balcony & porch awning
    this.addBox(-7.2, 2.85, -23.5, 1.4, 0.16, 4.8, homeTrimMat);
    this.addBox(-6.6, 3.25, -23.5, 0.1, 0.72, 4.8, mats.iron);
    this.addBox(-7.3, 1.25, -23.5, 0.2, 2.4, 1.3, gateWoodMat); // front door
    // Welcome sign
    const homeSignTex = createStallSignTexture(maxAniso, 'SHARMA NIWAS', '🏠', '#be123c');
    this.texturesToDispose.push(homeSignTex);
    const homeSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.72),
      new THREE.MeshStandardMaterial({ map: homeSignTex, roughness: 0.5 })
    );
    homeSign.position.set(-7.58, 3.85, -23.5);
    homeSign.rotation.y = Math.PI / 2;
    this.scene.add(homeSign);
    // Tulsi pot & doormat outside door
    this.addCyl(-6.1, 0.32, -22.2, 0.24, 0.18, 0.64, plantPotMat, 8);
    this.addSphere(-6.1, 0.78, -22.2, 0.34, 0.28, 0.34, leafColonyMat);
    this.addBox(-6.5, 0.04, -23.5, 0.7, 0.04, 1.1, new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.95 }));
    // Glowing home windows
    for (const wz of [-25.5, -21.5]) {
      const hWin = this.addBox(
        -7.65,
        4.4,
        wz,
        0.14,
        1.1,
        1.4,
        new THREE.MeshStandardMaterial({ color: 0x3f5e6e, emissive: 0xffb347, emissiveIntensity: 0.4, roughness: 0.25 })
      );
      this.buildingWindows.push(hWin.material as THREE.MeshStandardMaterial);
    }

    // Neighbor house directly across from Mummy's home (right side of home street)
    const nbrWallMat = new THREE.MeshStandardMaterial({ color: 0xd9f0e1, roughness: 0.84 });
    this.addBox(11.4, 2.8, -23.5, 5.8, 5.6, 8.0, nbrWallMat, this.scene, true);
    this.addBox(11.4, 5.8, -23.5, 6.2, 0.38, 8.4, mats.green);
    this.addBox(7.8, 0.55, -23.5, 0.24, 1.1, 10.2, new THREE.MeshStandardMaterial({ color: 0xeee5d5, roughness: 0.9 }));

    // --- RESIDENTIAL COLONY HOMES BEYOND THE SABZI MANDI (z = 64 to 104) ---
    const colonyPalettes = [
      { wall: 0xfef3c7, trim: 0xb45309 },
      { wall: 0xdbeafe, trim: 0x1d4ed8 },
      { wall: 0xfce7f3, trim: 0xbe185d },
      { wall: 0xdcfce7, trim: 0x15803d },
      { wall: 0xffedd5, trim: 0xc2410c },
    ];
    for (let i = 0; i < 5; i++) {
      const cz = 65 + i * 8.2;
      const palL = colonyPalettes[i % colonyPalettes.length];
      const palR = colonyPalettes[(i + 2) % colonyPalettes.length];
      const wallL = new THREE.MeshStandardMaterial({ color: palL.wall, roughness: 0.84 });
      const trimL = new THREE.MeshStandardMaterial({ color: palL.trim, roughness: 0.72 });
      const wallR = new THREE.MeshStandardMaterial({ color: palR.wall, roughness: 0.84 });
      const trimR = new THREE.MeshStandardMaterial({ color: palR.trim, roughness: 0.72 });

      // Left home behind Kiryana shops
      this.addBox(-14.6, 2.9, cz, 5.8, 5.8, 6.2, wallL, this.scene, true);
      this.addBox(-14.6, 5.95, cz, 6.2, 0.38, 6.6, trimL);
      // Rooftop blue water tank (classic Indian colony silhouette!)
      this.addCyl(-14.2, 6.75, cz - 1.2, 0.55, 0.55, 1.2, new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 }), 10);
      // Right home
      this.addBox(14.6, 2.7, cz, 5.8, 5.4, 6.2, wallR, this.scene, true);
      this.addBox(14.6, 5.55, cz, 6.2, 0.38, 6.6, trimR);
      this.addCyl(14.2, 6.35, cz + 1.0, 0.55, 0.55, 1.2, new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 }), 10);

      for (const wy of [2.1, 4.1]) {
        const wL = this.addBox(
          -11.65,
          wy,
          cz,
          0.14,
          1.0,
          1.35,
          new THREE.MeshStandardMaterial({ color: 0x3f5e6e, emissive: 0xffb347, emissiveIntensity: 0, roughness: 0.25 })
        );
        const wR = this.addBox(
          11.65,
          wy,
          cz,
          0.14,
          1.0,
          1.35,
          new THREE.MeshStandardMaterial({ color: 0x3f5e6e, emissive: 0xffb347, emissiveIntensity: 0, roughness: 0.25 })
        );
        this.buildingWindows.push(wL.material as THREE.MeshStandardMaterial, wR.material as THREE.MeshStandardMaterial);
      }
    }
    // Far-end colony park gatehouse so the road ends naturally in a cozy neighborhood
    const endWallMat = new THREE.MeshStandardMaterial({ color: 0xffe4e6, roughness: 0.85 });
    this.addBox(0, 3.0, 108, 18, 6.0, 4.5, endWallMat, this.scene, true);
    this.addBox(0, 6.2, 108, 18.6, 0.45, 5.0, mats.green);
    this.addSphere(-6, 1.5, 103.5, 1.8, 1.6, 1.8, leafColonyMat);
    this.addSphere(6, 1.5, 103.5, 1.8, 1.6, 1.8, leafColonyMat);

    // Festive marigold & bunting strings crisscrossing overhead
    const flagColors = [0xf97316, 0xfacc15, 0xef4444, 0x22c55e, 0xec4899];
    const flagMats = flagColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 }));
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.9 });
    for (let i = 0; i < 8; i++) {
      const bz = -3 + i * 7.2;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const x = -11.4 + t * 22.8;
        const sag = Math.sin(t * Math.PI) * 1.15;
        pts.push(new THREE.Vector3(x, 5.2 - sag, bz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.03, 6, false), ropeMat);
      this.scene.add(rope);
      for (let f = 1; f < 12; f++) {
        const p = curve.getPoint(f / 12);
        const flag = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.34, 4), flagMats[(i + f) % flagMats.length]);
        flag.position.set(p.x, p.y - 0.16, p.z);
        flag.rotation.z = Math.PI;
        this.scene.add(flag);
      }
    }

    // Perimeter trees placed cleanly outside the buildings & far from the road corridor
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6d34, roughness: 0.85 });
    for (let z = -26; z <= 108; z += 18) {
      for (const side of [-1, 1]) {
        const tx = side * (22 + ((Math.abs(z * 7) % 10)));
        const tz = z + (side === 1 ? 5 : -2);
        if (Math.abs(tx) < 18) continue;
        this.addCyl(tx, 2.2, tz, 0.35, 0.5, 4.4, trunkMat, 7);
        this.addSphere(tx, 5.2, tz, 2.6, 2.2, 2.6, leafMat);
      }
    }

    // Roadside trash: plastic wrappers, crushed cans, paper cups, peels, torn bags & overflowing bins
    const trashMats = [
      new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.55 }),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.6 }),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.85 }),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.55, roughness: 0.36 }),
    ];
    for (let i = 0; i < 68; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tx = side * (4.35 + (((i * 19) % 100) / 100) * 2.5);
      const tz = -8 + (((i * 37) % 100) / 100) * 58;
      const kind = i % 5;
      if (kind === 0) {
        const m = this.addBox(tx, 0.05, tz, 0.22, 0.05, 0.14, trashMats[i % trashMats.length]);
        m.rotation.y = i * 1.1;
      } else if (kind === 1) {
        const m = this.addCyl(tx, 0.07, tz, 0.055, 0.055, 0.14, trashMats[5], 8);
        m.rotation.z = Math.PI * 0.44;
        m.rotation.y = i * 0.7;
      } else if (kind === 2) {
        this.addCone(tx, 0.09, tz, 0.08, 0.17, trashMats[0], 8);
      } else if (kind === 3) {
        this.addSphere(tx, 0.06, tz, 0.14, 0.06, 0.11, trashMats[4]);
      } else {
        this.addSphere(tx, 0.11, tz, 0.24, 0.12, 0.2, trashMats[1 + (i % 3)]);
      }
    }

    const binMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.58 });
    for (const bz of [-2, 16, 34]) {
      const bx = bz === 16 ? 5.1 : -5.1;
      this.addCyl(bx, 0.52, bz, 0.42, 0.35, 1.04, binMat, 10, this.scene, true);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        this.addSphere(bx + Math.cos(a) * 0.18, 1.08 + (k % 2) * 0.08, bz + Math.sin(a) * 0.18, 0.14, 0.1, 0.12, trashMats[k % trashMats.length]);
      }
    }

    // Street lights from Mummy's Home through Sabzi Mandi to Kiryana Colony
    const lampZs = [-21, -9, 3, 15, 27, 39, 51, 64, 78, 92];
    lampZs.forEach((lz, i) => {
      for (const side of [-1, 1]) {
        const px = side * 4.55;
        const pole = new THREE.Group();
        pole.position.set(px, 0, lz);
        this.addCyl(0, 2.7, 0, 0.075, 0.11, 5.4, mats.iron, 8, pole, true);
        this.addBox(-side * 0.62, 5.32, 0, 1.35, 0.09, 0.09, mats.iron, pole);
        this.addBox(-side * 1.22, 5.26, 0, 0.42, 0.08, 0.26, mats.iron, pole);
        const bulbMat = new THREE.MeshStandardMaterial({
          color: 0xfff5d6,
          emissive: 0xffc864,
          emissiveIntensity: 0,
          roughness: 0.2,
        });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), bulbMat);
        bulb.position.set(-side * 1.22, 5.16, 0);
        pole.add(bulb);
        this.scene.add(pole);
        this.streetBulbMats.push(bulbMat);

        if ((i === 0 || i === 2 || i === 4 || i === 7) && side === -1) {
          const pl = new THREE.PointLight(0xffbe5c, 0, 21, 1.4);
          pl.position.set(px - side * 1.22, 5.05, lz);
          this.scene.add(pl);
          this.streetPointLights.push(pl);
        }
      }
    });
  }

  private buildDetailedHead(
    maxAniso: number,
    radiusX: number,
    radiusY: number,
    radiusZ: number,
    skinHex: number,
    hairMat: THREE.Material,
    opts: FaceOptions & {
      bun?: boolean;
      gajra?: boolean;
      earrings?: boolean;
      turbanColor?: number;
      openHelmetColor?: number;
    }
  ): THREE.Group {
    const head = new THREE.Group();
    const faceTex = createFaceTexture(maxAniso, opts);
    this.texturesToDispose.push(faceTex);

    const headGeo = new THREE.SphereGeometry(1, 18, 14);
    const headMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.62 });
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headMesh.scale.set(radiusX, radiusY, radiusZ);
    // SphereGeometry u=0.5 faces +X; rotate -PI/2 around Y so painted face points straight at +Z
    headMesh.rotation.y = -Math.PI / 2;
    headMesh.castShadow = !this.isSoftwareGl;
    head.add(headMesh);

    const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.65 });

    // Sculpted 3D nose
    const nose = new THREE.Mesh(new THREE.SphereGeometry(radiusX * 0.16, 8, 6), skinMat);
    nose.scale.set(0.8, 0.9, 1.35);
    nose.position.set(0, -radiusY * 0.06, radiusZ * 0.98);
    head.add(nose);

    // Sculpted 3D ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(radiusX * 0.16, 8, 6), skinMat);
      ear.scale.set(0.55, 0.95, 0.65);
      ear.position.set(side * radiusX * 0.98, -radiusY * 0.04, 0);
      head.add(ear);

      if (opts.earrings) {
        const jhumka = new THREE.Mesh(
          new THREE.SphereGeometry(radiusX * 0.1, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.22 })
        );
        jhumka.position.set(side * radiusX * 1.0, -radiusY * 0.25, 0.01);
        head.add(jhumka);
      }
    }

    // Optional hair bun + white/marigold gajra garland
    if (opts.bun) {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(radiusX * 0.5, 10, 8), hairMat);
      bun.position.set(0, radiusY * 0.12, -radiusZ * 1.06);
      head.add(bun);
      if (opts.gajra) {
        const gajra = new THREE.Mesh(
          new THREE.TorusGeometry(radiusX * 0.44, radiusX * 0.09, 6, 12),
          new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.78 })
        );
        gajra.position.set(0, radiusY * 0.12, -radiusZ * 0.96);
        head.add(gajra);
      }
    }

    // Optional 3D bindi jewel
    if (opts.bindi) {
      const bindi = new THREE.Mesh(
        new THREE.SphereGeometry(radiusX * 0.09, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xdc2626 })
      );
      bindi.scale.set(1, 1, 0.4);
      bindi.position.set(0, radiusY * 0.28, radiusZ * 0.96);
      head.add(bindi);
    }

    // Optional turban or open-face helmet
    if (opts.turbanColor !== undefined) {
      const turbanMat = new THREE.MeshStandardMaterial({ color: opts.turbanColor, roughness: 0.72 });
      const cap = new THREE.Mesh(new THREE.SphereGeometry(radiusX * 1.08, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), turbanMat);
      cap.position.set(0, radiusY * 0.18, -radiusZ * 0.04);
      head.add(cap);
    } else if (opts.openHelmetColor !== undefined) {
      const helmetMat = new THREE.MeshStandardMaterial({ color: opts.openHelmetColor, roughness: 0.28, metalness: 0.25 });
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(radiusX * 1.14, 14, 10, Math.PI * 0.15, Math.PI * 1.7, 0, Math.PI * 0.65),
        helmetMat
      );
      shell.rotation.y = Math.PI * 0.5;
      shell.position.set(0, radiusY * 0.14, -radiusZ * 0.08);
      head.add(shell);
    } else {
      // Back & top hair cap leaving front face clear
      const hairCap = new THREE.Mesh(
        new THREE.SphereGeometry(radiusX * 1.04, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.44),
        hairMat
      );
      hairCap.position.set(0, radiusY * 0.2, -radiusZ * 0.08);
      head.add(hairCap);
    }

    return head;
  }

  private buildStalls(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.85 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4b2e16, roughness: 0.82 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc98a63, roughness: 0.68 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.78 });
    const greyHairMat = new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.8 });

    VENDORS.forEach((cfg, idx) => {
      const g = new THREE.Group();
      const isKiryana = cfg.zone === 'kiryana';
      // Kiryana shops are full walk-in buildings tucked between sidewalk (5.65) and colony homes (11.7)
      g.position.set(isKiryana ? cfg.side * 8.4 : cfg.x, 0, cfg.z);
      // Orient stall / shopfront to face the road (side -1 faces +X, side +1 faces -X)
      g.rotation.y = cfg.side === -1 ? Math.PI / 2 : -Math.PI / 2;

      const prodMat = new THREE.MeshStandardMaterial({ color: cfg.produceHex, roughness: 0.55 });
      const altMat = new THREE.MeshStandardMaterial({ color: cfg.awningA, roughness: 0.55 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, metalness: 0.85, roughness: 0.22 });
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfff7d6,
        emissive: isKiryana ? 0xfff4d4 : 0xffc864,
        emissiveIntensity: isKiryana ? 1.4 : 0.4,
        roughness: 0.2,
      });

      const vGroup = new THREE.Group();
      const armGroup = new THREE.Group();
      let beaconRing!: THREE.Mesh;

      if (isKiryana) {
        // --- ENTERABLE BRICK-AND-MORTAR KIRYANA SHOP ---
        const wallMat = new THREE.MeshStandardMaterial({ color: 0xf5efe2, roughness: 0.86 });
        const innerWallMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.9 });
        const trimMat = new THREE.MeshStandardMaterial({ color: cfg.awningA, roughness: 0.65 });
        const floorMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd1, roughness: 0.58 });
        const shutterMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.55, roughness: 0.42 });
        const shelfMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 });
        const glassMat = new THREE.MeshStandardMaterial({
          color: 0xdbeafe,
          transparent: true,
          opacity: 0.42,
          roughness: 0.12,
          metalness: 0.4,
        });

        // Tiled floor slab & sidewalk entrance step
        this.addBox(0, 0.04, 0, 5.6, 0.08, 5.6, floorMat, g);
        this.addBox(0, 0.03, 3.05, 3.2, 0.06, 0.55, new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8 }), g);
        // Welcome doormat right at open doorway
        this.addBox(0, 0.07, 2.55, 1.55, 0.03, 0.72, new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.95 }), g);

        // Checker accent tiles down the interior center aisle
        const tileAccent = new THREE.MeshStandardMaterial({ color: 0xcdc4b2, roughness: 0.6 });
        for (let tx = -1; tx <= 1; tx++) {
          for (let tz = -1; tz <= 1; tz++) {
            if ((tx + tz) % 2 === 0) {
              this.addBox(tx * 1.4, 0.085, tz * 1.4 + 0.35, 1.1, 0.012, 1.1, tileAccent, g);
            }
          }
        }

        // Solid back wall, left wall & right wall (open interior room!)
        this.addBox(0, 2.05, -2.65, 5.6, 4.1, 0.28, wallMat, g, true);
        this.addBox(-2.66, 2.05, 0, 0.28, 4.1, 5.58, wallMat, g, true);
        this.addBox(2.66, 2.05, 0, 0.28, 4.1, 5.58, wallMat, g, true);
        // Brighter inner wall paint accent band
        this.addBox(0, 0.62, -2.49, 5.0, 1.15, 0.04, trimMat, g);
        this.addBox(-2.5, 0.62, 0, 0.04, 1.15, 5.0, trimMat, g);
        this.addBox(2.5, 0.62, 0, 0.04, 1.15, 5.0, trimMat, g);

        // Front facade flanking piers leaving a WIDE 3.1m x 2.85m open walk-in doorway!
        this.addBox(-2.15, 2.05, 2.65, 1.3, 4.1, 0.28, wallMat, g, true);
        this.addBox(2.15, 2.05, 2.65, 1.3, 4.1, 0.28, wallMat, g, true);
        // Header lintel above doorway
        this.addBox(0, 3.48, 2.65, 3.1, 1.24, 0.28, wallMat, g, true);
        // Rolled-up classic steel kiryana shutter tucked inside doorway top
        this.addCyl(0, 2.82, 2.52, 0.16, 0.16, 3.05, shutterMat, 12, g).rotation.z = Math.PI / 2;
        this.addBox(0, 2.74, 2.62, 3.05, 0.18, 0.08, shutterMat, g);

        // Roof slab & colorful parapet trim
        this.addBox(0, 4.15, 0, 5.9, 0.28, 5.9, innerWallMat, g, true);
        this.addBox(0, 4.42, 2.82, 5.96, 0.34, 0.24, trimMat, g);

        // Striped rain awning over the front entrance
        const awningTex = createStripedAwningTexture(maxAniso, cfg.awningA, cfg.awningB);
        this.texturesToDispose.push(awningTex);
        const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.8, side: THREE.DoubleSide });
        const awning = this.addBox(0, 3.02, 3.35, 5.4, 0.1, 1.45, awningMat, g, true);
        awning.rotation.x = 0.22;

        // Large painted shop signboard above the doorway
        const signTex = createStallSignTexture(maxAniso, cfg.stallTitle, cfg.emoji, cfg.awningA);
        this.texturesToDispose.push(signTex);
        const signBoard = new THREE.Mesh(
          new THREE.BoxGeometry(4.4, 0.92, 0.12),
          [
            darkWoodMat,
            darkWoodMat,
            darkWoodMat,
            darkWoodMat,
            new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.48 }),
            darkWoodMat,
          ]
        );
        signBoard.position.set(0, 3.82, 2.84);
        g.add(signBoard);

        // Fluorescent ceiling tubelight + warm interior point light so shelves glow clearly!
        this.addBox(0, 3.92, 0.2, 2.1, 0.08, 0.14, bulbMat, g);
        const shopLight = new THREE.PointLight(0xfff1d6, 2.4, 10, 1.6);
        shopLight.position.set(0, 3.6, 0.4);
        g.add(shopLight);

        // Stocked 3-tier shelves along LEFT, RIGHT & BACK interior walls
        const itemColors = [cfg.produceHex, 0xef4444, 0xf59e0b, 0x3b82f6, 0x10b981, 0xfef3c7, 0xec4899];
        const shelfMats = itemColors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }));

        for (const side of [-1, 1]) {
          for (let tier = 0; tier < 3; tier++) {
            const sy = 1.05 + tier * 0.72;
            this.addBox(side * 2.24, sy, 0.15, 0.48, 0.06, 3.9, shelfMat, g);
            // Stock jars/boxes along each side shelf
            for (let k = 0; k < 6; k++) {
              const sz = -1.55 + k * 0.65;
              const sMat = shelfMats[(tier * 3 + k + idx) % shelfMats.length];
              if ((k + tier) % 2 === 0) {
                this.addCyl(side * 2.2, sy + 0.2, sz, 0.12, 0.12, 0.34, sMat, 8, g);
              } else {
                this.addBox(side * 2.2, sy + 0.18, sz, 0.26, 0.3, 0.32, sMat, g);
              }
            }
          }
          // Floor gunny sacks of atta / dal / rice at base of side shelves
          this.addBox(side * 2.1, 0.34, 1.65, 0.65, 0.52, 0.58, new THREE.MeshStandardMaterial({ color: 0xc8a97e, roughness: 0.92 }), g);
        }

        // Back wall tall display rack behind the shopkeeper
        for (let tier = 0; tier < 3; tier++) {
          const sy = 1.25 + tier * 0.72;
          this.addBox(0, sy, -2.28, 3.8, 0.06, 0.46, shelfMat, g);
          for (let k = 0; k < 7; k++) {
            const sx = -1.55 + k * 0.52;
            const sMat = shelfMats[(tier * 2 + k + 1) % shelfMats.length];
            this.addBox(sx, sy + 0.2, -2.24, 0.32, 0.34, 0.24, sMat, g);
          }
        }

        // Hanging snack/shampoo packet strip right beside the doorway inside
        for (let k = 0; k < 5; k++) {
          this.addBox(-1.32, 2.3 - k * 0.26, 2.38, 0.24, 0.2, 0.04, shelfMats[(k + idx) % shelfMats.length], g);
          this.addBox(1.32, 2.3 - k * 0.26, 2.38, 0.24, 0.2, 0.04, shelfMats[(k + idx + 2) % shelfMats.length], g);
        }

        // Interior glass-front display counter facing the walk-in aisle
        this.addBox(0, 0.52, -0.65, 3.4, 0.9, 0.85, woodMat, g, true);
        this.addBox(0, 0.99, -0.65, 3.46, 0.05, 0.92, brassMat, g);
        this.addBox(0, 0.62, -0.21, 3.1, 0.52, 0.04, glassMat, g);
        // Brass weighing scale & featured goods on counter
        this.addCyl(-0.95, 1.07, -0.62, 0.2, 0.24, 0.12, brassMat, 10, g);
        this.addBox(0.15, 1.15, -0.62, 0.48, 0.28, 0.36, prodMat, g);
        this.addBox(0.85, 1.16, -0.62, 0.42, 0.3, 0.36, altMat, g);

        // Glowing amber floor beacon right at the open front doorway so players see it's enterable!
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.62,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        beaconRing = new THREE.Mesh(new THREE.RingGeometry(0.68, 0.96, 24), ringMat);
        beaconRing.rotation.x = -Math.PI / 2;
        beaconRing.position.set(0, 0.06, 3.45);
        g.add(beaconRing);

        // Position shopkeeper inside behind the counter
        vGroup.position.set(0, 0.1, -1.55);
      } else {
        // --- OPEN-AIR SABZI MANDI STALL ---
        this.addBox(0, 0.08, 0, 3.7, 0.16, 2.3, darkWoodMat, g);
        for (const px of [-1.65, 1.65]) {
          for (const pz of [-0.95, 0.95]) {
            this.addCyl(px, 1.45, pz, 0.07, 0.08, 2.9, woodMat, 7, g, true);
          }
        }
        const awningTex = createStripedAwningTexture(maxAniso, cfg.awningA, cfg.awningB);
        this.texturesToDispose.push(awningTex);
        const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.8, side: THREE.DoubleSide });
        const awning = this.addBox(0, 2.86, 0.15, 3.9, 0.12, 2.8, awningMat, g, true);
        awning.rotation.x = 0.22;

        this.addBox(0, 0.56, 0.55, 3.4, 0.86, 0.88, woodMat, g, true);
        this.addBox(0, 1.0, 0.55, 3.44, 0.04, 0.92, new THREE.MeshStandardMaterial({ color: cfg.awningA, roughness: 0.82 }), g);

        const signTex = createStallSignTexture(maxAniso, cfg.stallTitle, cfg.emoji, cfg.awningA);
        this.texturesToDispose.push(signTex);
        const signBoard = new THREE.Mesh(
          new THREE.BoxGeometry(2.8, 0.68, 0.08),
          [
            woodMat,
            woodMat,
            woodMat,
            woodMat,
            new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.52 }),
            woodMat,
          ]
        );
        signBoard.position.set(0, 3.22, 1.15);
        g.add(signBoard);

        for (let p = -1; p <= 1; p++) {
          const px = p * 0.95;
          this.addBox(px, 1.09, 0.58, 0.72, 0.14, 0.58, darkWoodMat, g);
          if (cfg.produceKind === 'pots') {
            this.addCyl(px, 1.28, 0.58, 0.22, 0.16, 0.24, brassMat, 12, g);
            this.addSphere(px, 1.44, 0.58, 0.14, 0.1, 0.14, brassMat, g);
          } else if (cfg.produceKind === 'tea' || cfg.produceKind === 'spices') {
            this.addCyl(px, 1.28, 0.58, 0.2, 0.2, 0.28, p === 0 ? altMat : prodMat, 10, g);
            this.addCyl(px, 1.43, 0.58, 0.16, 0.16, 0.04, brassMat, 10, g);
          } else if (cfg.produceKind === 'grains' || cfg.produceKind === 'dairy' || cfg.produceKind === 'sweets') {
            this.addBox(px, 1.28, 0.58, 0.54, 0.26, 0.42, p === 0 ? prodMat : altMat, g);
          } else {
            for (let k = 0; k < 5; k++) {
              const ox = ((k % 3) - 1) * 0.16;
              const oz = k >= 3 ? -0.1 : 0.1;
              const oy = k >= 3 ? 1.32 : 1.2;
              this.addSphere(px + ox, oy, 0.58 + oz, 0.11, 0.1, 0.11, k % 2 === 0 ? prodMat : altMat, g);
            }
          }
        }

        this.addCyl(0, 2.58, 0.72, 0.015, 0.015, 0.34, darkWoodMat, 6, g);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), bulbMat);
        bulb.position.set(0, 2.38, 0.72);
        g.add(bulb);

        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        beaconRing = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.92, 24), ringMat);
        beaconRing.rotation.x = -Math.PI / 2;
        beaconRing.position.set(0, 0.05, 2.35);
        g.add(beaconRing);

        vGroup.position.set(0, 0.16, -0.35);
      }

      // Composite Vendor / Shopkeeper character standing behind counter with detailed smiling face
      const shirtMat = new THREE.MeshStandardMaterial({ color: cfg.shirtHex, roughness: 0.75 });
      this.addCyl(0, 0.92, 0, 0.26, 0.3, 0.78, shirtMat, 10, vGroup, true);

      const isFemale = cfg.id === 'sita-fruits' || cfg.id === 'meera-bartan' || cfg.id === 'verma-soap';
      const hasGlasses = cfg.id === 'gupta-masala' || cfg.id === 'sharma-anaaj' || cfg.id === 'aggarwal-kiryana';
      const hasMustache =
        cfg.id === 'gupta-masala' ||
        cfg.id === 'sharma-anaaj' ||
        cfg.id === 'chacha-mewa' ||
        cfg.id === 'bhola-mithai' ||
        cfg.id === 'ramesh-sabzi' ||
        cfg.id === 'aggarwal-kiryana';
      const isElder = cfg.id === 'chacha-mewa' || cfg.id === 'sharma-anaaj' || cfg.id === 'aggarwal-kiryana';
      const vHead = this.buildDetailedHead(maxAniso, 0.22, 0.24, 0.22, 0xc98a63, isElder ? greyHairMat : hairMat, {
        skinHex: isFemale ? '#d4956e' : '#c98a63',
        hairHex: isElder ? '#4b5563' : '#1c1917',
        bindi: isFemale,
        earrings: isFemale,
        bun: isFemale,
        gajra: cfg.id === 'sita-fruits',
        glasses: hasGlasses,
        mustache: hasMustache,
        smile: cfg.id === 'bhola-mithai' || cfg.id === 'golu-phool' || cfg.id === 'raju-bakery' ? 'big' : 'warm',
        turbanColor: cfg.id === 'chacha-mewa' ? 0xf8fafc : cfg.id === 'pappu-chai' ? 0xd97706 : undefined,
      });
      vHead.position.set(0, 1.54, 0);
      vGroup.add(vHead);

      // Waving right arm
      armGroup.position.set(0.32, 1.22, 0);
      this.addCyl(0, -0.22, 0, 0.075, 0.065, 0.46, shirtMat, 8, armGroup);
      this.addSphere(0, -0.46, 0, 0.075, 0.075, 0.075, skinMat, armGroup);
      vGroup.add(armGroup);
      // Resting left arm
      this.addCyl(-0.32, 1.0, 0.05, 0.075, 0.065, 0.46, shirtMat, 8, vGroup);
      g.add(vGroup);

      this.scene.add(g);
      this.stallActors.push({
        config: cfg,
        vendorGroup: vGroup,
        armGroup,
        beaconRing,
        bulbMat,
        wavePhase: idx * 0.9,
      });
    });
  }

  private createMovingVehicle(type: VehicleType, x: number, z: number, speed: number, colorHex: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.28, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.12, metalness: 0.85, transparent: true, opacity: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.86 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.9, roughness: 0.18 });
    const autoYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38, metalness: 0.15 });
    const autoGreen = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.48 });
    const blueShirt = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.75 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc98a63, roughness: 0.7 });

    const wheels: THREE.Mesh[] = [];
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2c2, emissiveIntensity: 0.25 });

    const addHeadlight = (hx: number, hy: number, hz: number) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headMat);
      hl.position.set(hx, hy, hz);
      g.add(hl);
      const spot = new THREE.SpotLight(0xfff0c8, 0, 26, Math.PI / 5, 0.55, 1.2);
      spot.position.set(hx, hy, hz);
      const tgt = new THREE.Object3D();
      tgt.position.set(hx, 0.2, hz + 12);
      g.add(tgt);
      spot.target = tgt;
      g.add(spot);
      this.vehicleHeadlights.push({ mat: headMat, spot });
    };

    if (type === 'car') {
      this.addBox(0, 0.58, 0, 1.68, 0.62, 3.45, bodyMat, g, true);
      this.addBox(0, 1.15, -0.15, 1.44, 0.58, 1.88, glassMat, g);
      this.addBox(0, 1.48, -0.15, 1.48, 0.12, 1.92, bodyMat, g, true);
      // Chrome bumpers
      this.addBox(0, 0.34, 1.76, 1.72, 0.16, 0.12, chromeMat, g);
      this.addBox(0, 0.34, -1.76, 1.72, 0.16, 0.12, chromeMat, g);
      // Rear tail lights
      const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.6 });
      this.addBox(-0.56, 0.62, -1.73, 0.28, 0.14, 0.06, tailMat, g);
      this.addBox(0.56, 0.62, -1.73, 0.28, 0.14, 0.06, tailMat, g);
      addHeadlight(-0.55, 0.6, 1.74);
      addHeadlight(0.55, 0.6, 1.74);
      for (const wx of [-0.86, 0.86]) {
        for (const wz of [-1.1, 1.1]) {
          const w = this.addCyl(wx, 0.34, wz, 0.34, 0.34, 0.24, darkMat, 12, g);
          w.rotation.z = Math.PI / 2;
          wheels.push(w);
        }
      }
    } else if (type === 'auto') {
      // Classic Indian yellow-green auto-rickshaw
      this.addBox(0, 0.52, 0, 1.34, 0.62, 2.35, autoYellow, g, true);
      this.addBox(0, 1.18, -0.12, 1.28, 0.78, 1.78, autoGreen, g, true);
      this.addBox(0, 1.62, -0.1, 1.32, 0.14, 1.88, autoYellow, g);
      this.addBox(0, 1.18, 0.84, 1.08, 0.54, 0.08, glassMat, g);
      addHeadlight(0, 0.66, 1.2);
      for (const wx of [-0.72, 0.72]) {
        const w = this.addCyl(wx, 0.3, -0.68, 0.3, 0.3, 0.2, darkMat, 12, g);
        w.rotation.z = Math.PI / 2;
        wheels.push(w);
      }
      const fw = this.addCyl(0, 0.3, 0.96, 0.3, 0.3, 0.2, darkMat, 12, g);
      fw.rotation.z = Math.PI / 2;
      wheels.push(fw);
    } else {
      // Bike or Scooter with rider
      this.addBox(0, 0.62, 0, 0.44, 0.42, 1.56, bodyMat, g, true);
      this.addBox(0, 0.96, 0.55, 0.76, 0.08, 0.08, chromeMat, g);
      addHeadlight(0, 0.84, 0.8);
      for (const wz of [-0.58, 0.58]) {
        const w = this.addCyl(0, 0.32, wz, 0.32, 0.32, 0.16, darkMat, 12, g);
        w.rotation.z = Math.PI / 2;
        wheels.push(w);
      }
      const rider = new THREE.Group();
      rider.position.set(0, 0.82, -0.05);
      this.addCyl(0, 0.4, 0, 0.2, 0.24, 0.72, blueShirt, 8, rider);
      const rHead = this.buildDetailedHead(
        this.renderer.capabilities.getMaxAnisotropy(),
        0.18,
        0.2,
        0.18,
        0xc98a63,
        new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.78 }),
        {
          skinHex: '#cc8f68',
          mustache: type === 'bike',
          smile: 'calm',
          openHelmetColor: type === 'bike' ? 0x18181b : 0xfacc15,
        }
      );
      rHead.position.set(0, 0.92, 0);
      rider.add(rHead);
      g.add(rider);
    }

    if (speed < 0) g.rotation.y = Math.PI;
    this.scene.add(g);
    this.movingVehicles.push({
      group: g,
      speed,
      baseSpeed: speed,
      wheels,
      type,
      enterable: true,
    });
  }

  private buildMovingVehicles(): void {
    // Starter parked vehicles tucked cleanly at the curb edges so moving lanes stay clear!
    this.createMovingVehicle('auto', -2.85, -1.2, 0, 0xe8b824);
    this.createMovingVehicle('car', 2.85, 2.2, 0, 0xd64535);
    // Live moving traffic smoothly spaced down the entire Home <-> Mandi <-> Kiryana street
    this.createMovingVehicle('car', -1.15, -14, 3.6, 0xe6ece8);
    this.createMovingVehicle('bike', -1.15, 16, 4.8, 0x222629);
    this.createMovingVehicle('auto', -1.15, 48, 3.2, 0xf59e0b);
    this.createMovingVehicle('car', -1.15, 76, 3.8, 0x0ea5e9);
    this.createMovingVehicle('scooter', 1.15, 8, -3.9, 0x3b7ca8);
    this.createMovingVehicle('auto', 1.15, 34, -3.1, 0xeab308);
    this.createMovingVehicle('car', 1.15, 62, -3.5, 0x2563eb);
    this.createMovingVehicle('bike', 1.15, 88, -4.5, 0x1e293b);
  }

  private buildMummyCharacter(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const thailaTex = createThailaTexture(maxAniso);
    const shadowTex = createContactShadowTexture();
    this.texturesToDispose.push(thailaTex, shadowTex);

    const sareeMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.72 });
    const goldBorder = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.35, metalness: 0.5 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd0926c, roughness: 0.68 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.78 });
    const thailaMat = new THREE.MeshStandardMaterial({ map: thailaTex, roughness: 0.85 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.85 });

    // Soft contact shadow directly under Mummy
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.1),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.55 })
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.04;
    this.scene.add(this.contactShadow);

    // 3rd-person Mummy composite figure
    this.mummyMesh = new THREE.Group();
    // Legs
    this.mLeftLeg = new THREE.Group();
    this.mLeftLeg.position.set(-0.14, 0.55, 0);
    this.addCyl(0, -0.26, 0, 0.1, 0.09, 0.52, sareeMat, 8, this.mLeftLeg);
    this.mummyMesh.add(this.mLeftLeg);

    this.mRightLeg = new THREE.Group();
    this.mRightLeg.position.set(0.14, 0.55, 0);
    this.addCyl(0, -0.26, 0, 0.1, 0.09, 0.52, sareeMat, 8, this.mRightLeg);
    this.mummyMesh.add(this.mRightLeg);

    // Saree skirt & blouse + golden border
    this.addCyl(0, 0.66, 0, 0.25, 0.34, 0.76, sareeMat, 12, this.mummyMesh, true);
    this.addCyl(0, 0.3, 0, 0.33, 0.35, 0.07, goldBorder, 12, this.mummyMesh);
    this.addCyl(0, 1.16, 0, 0.22, 0.25, 0.42, sareeMat, 10, this.mummyMesh, true);
    // Pallu sash
    const pallu = this.addBox(0.02, 1.16, 0.2, 0.46, 0.44, 0.08, goldBorder, this.mummyMesh);
    pallu.rotation.z = 0.35;

    // Detailed Mummy head with eyes, brows, smile, rosy cheeks, red bindi, gold earrings & gajra hair bun
    const mummyHead = this.buildDetailedHead(maxAniso, 0.21, 0.23, 0.21, 0xd0926c, hairMat, {
      skinHex: '#d4956e',
      bindi: true,
      earrings: true,
      bun: true,
      gajra: true,
      smile: 'warm',
    });
    mummyHead.position.set(0, 1.56, 0);
    this.mummyMesh.add(mummyHead);

    // Arms
    this.mLeftArm = new THREE.Group();
    this.mLeftArm.position.set(-0.3, 1.28, 0);
    this.addCyl(0, -0.22, 0, 0.075, 0.065, 0.45, sareeMat, 8, this.mLeftArm);
    this.addSphere(0, -0.46, 0, 0.07, 0.07, 0.07, skinMat, this.mLeftArm);
    this.mummyMesh.add(this.mLeftArm);

    this.mRightArm = new THREE.Group();
    this.mRightArm.position.set(0.3, 1.28, 0);
    this.addCyl(0, -0.22, 0, 0.075, 0.065, 0.45, sareeMat, 8, this.mRightArm);
    this.addSphere(0, -0.46, 0, 0.07, 0.07, 0.07, skinMat, this.mRightArm);

    // Carried cloth Thaila on right hand
    this.thirdPersonThaila = new THREE.Group();
    this.thirdPersonThaila.position.set(0, -0.48, 0.04);
    this.addBox(0, -0.22, 0, 0.34, 0.38, 0.18, thailaMat, this.thirdPersonThaila);
    this.addBox(-0.08, -0.02, 0, 0.03, 0.12, 0.03, strapMat, this.thirdPersonThaila);
    this.addBox(0.08, -0.02, 0, 0.03, 0.12, 0.03, strapMat, this.thirdPersonThaila);
    this.mRightArm.add(this.thirdPersonThaila);
    this.mummyMesh.add(this.mRightArm);

    this.mummyMesh.visible = this.thirdPerson;
    this.scene.add(this.mummyMesh);

    // 1st-person swaying cloth Thaila attached to camera
    this.fpThaila = new THREE.Group();
    this.addBox(0, -0.04, 0, 0.32, 0.36, 0.16, thailaMat, this.fpThaila);
    this.addBox(-0.09, 0.16, 0, 0.03, 0.12, 0.03, strapMat, this.fpThaila);
    this.addBox(0.09, 0.16, 0, 0.03, 0.12, 0.03, strapMat, this.fpThaila);
    this.fpThaila.position.set(0.46, -0.38, -0.78);
    this.fpThaila.rotation.z = 0.06;
    this.fpThaila.visible = !this.thirdPerson;
    this.camera.add(this.fpThaila);
  }

  private buildRain(): void {
    const rainPositions = new Float32Array(this.RAIN_COUNT * 3);
    for (let i = 0; i < this.RAIN_COUNT; i++) {
      rainPositions[i * 3] = (Math.random() - 0.5) * 34;
      rainPositions[i * 3 + 1] = Math.random() * 18;
      rainPositions[i * 3 + 2] = -12 + Math.random() * 66;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({ color: 0xdbeafe, size: 0.16, transparent: true, opacity: 0.0 });
    this.rainPoints = new THREE.Points(this.rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);
  }

  private buildPuddles(): void {
    const spots: Array<{ x: number; z: number; rx: number; rz: number }> = [
      { x: -1.1, z: -17.5, rx: 1.55, rz: 2.3 },
      { x: 1.2, z: -11.5, rx: 1.4, rz: 2.0 },
      { x: -0.6, z: -4.2, rx: 1.7, rz: 2.1 },
      { x: 1.2, z: 6.5, rx: 1.6, rz: 2.5 },
      { x: -1.25, z: 12.8, rx: 1.5, rz: 2.2 },
      { x: 0.25, z: 19.5, rx: 1.75, rz: 2.1 },
      { x: 1.15, z: 25.5, rx: 1.5, rz: 2.4 },
      { x: -1.2, z: 32.2, rx: 1.65, rz: 2.6 },
      { x: 0.4, z: 38.8, rx: 1.55, rz: 2.1 },
      { x: -1.1, z: 45.5, rx: 1.6, rz: 2.4 },
      { x: 1.2, z: 54.0, rx: 1.7, rz: 2.3 },
      { x: -1.0, z: 67.0, rx: 1.65, rz: 2.4 },
      { x: 1.15, z: 76.5, rx: 1.55, rz: 2.2 },
      { x: -0.2, z: 86.0, rx: 1.7, rz: 2.3 },
    ];
    const discGeo = new THREE.CircleGeometry(1, 18);
    const ringGeo = new THREE.RingGeometry(0.18, 0.26, 20);
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      const mats: THREE.MeshStandardMaterial[] = [];
      const meshes: THREE.Mesh[] = [];
      for (let lobe = 0; lobe < 3; lobe++) {
        const m = new THREE.MeshStandardMaterial({
          color: 0x3b6380,
          roughness: 0.05,
          metalness: 0.62,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        mats.push(m);
        const mesh = new THREE.Mesh(discGeo, m);
        mesh.rotation.x = -Math.PI / 2;
        const ox = lobe === 0 ? 0 : lobe === 1 ? s.rx * 0.34 : -s.rx * 0.28;
        const oz = lobe === 0 ? 0 : lobe === 1 ? s.rz * 0.24 : -s.rz * 0.22;
        const sc = lobe === 0 ? 1 : lobe === 1 ? 0.66 : 0.58;
        mesh.position.set(s.x + ox, 0.036 + lobe * 0.001, s.z + oz);
        mesh.scale.set(s.rx * sc, s.rz * sc, 1);
        mesh.visible = false;
        this.scene.add(mesh);
        meshes.push(mesh);
      }
      const rippleMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const ripple = new THREE.Mesh(ringGeo, rippleMat);
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.set(s.x, 0.044, s.z);
      ripple.visible = false;
      this.scene.add(ripple);

      this.puddles.push({
        x: s.x,
        z: s.z,
        rx: s.rx * 1.15,
        rz: s.rz * 1.15,
        meshes,
        mats,
        ripple,
        rippleMat,
        phase: i * 1.37,
      });
    }
  }

  private buildFlies(): void {
    // Subtle, realistic: only 2 tiny buzzing flies hovering over each of the 3 overflowing trash bins
    const anchors: Array<{ x: number; y: number; z: number; r: number }> = [
      { x: -5.1, y: 1.42, z: -2, r: 0.5 },
      { x: 5.1, y: 1.42, z: 16, r: 0.5 },
      { x: -5.1, y: 1.42, z: 34, r: 0.5 },
    ];

    const bodyGeo = new THREE.SphereGeometry(0.026, 6, 5);
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0x1a1818 });
    const wingGeo = new THREE.PlaneGeometry(0.05, 0.025);
    const wingMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      for (let k = 0; k < 2; k++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.scale.set(0.8, 0.75, 1.35);
        g.add(body);
        const lw = new THREE.Mesh(wingGeo, wingMat);
        lw.position.set(-0.024, 0.014, 0);
        lw.rotation.x = -Math.PI / 2;
        g.add(lw);
        const rw = new THREE.Mesh(wingGeo, wingMat);
        rw.position.set(0.024, 0.014, 0);
        rw.rotation.x = -Math.PI / 2;
        g.add(rw);
        this.scene.add(g);
        this.flyActors.push({
          group: g,
          leftWing: lw,
          rightWing: rw,
          cx: a.x,
          cy: a.y + k * 0.14,
          cz: a.z,
          rx: a.r * (0.65 + k * 0.2),
          rz: a.r * (0.55 + k * 0.25),
          speed: 2.6 + (i % 2) * 0.6 + k * 0.8,
          phase: i * 1.9 + k * 3.1,
        });
      }
    }
  }

  private buildEffectsPool(): void {
    const sphereGeo = new THREE.SphereGeometry(0.11, 6, 5);
    const ringGeo = new THREE.RingGeometry(0.16, 0.23, 18);

    // Pooled dust + splash particles (total 116)
    for (let i = 0; i < 116; i++) {
      const isSplash = i >= 36;
      const mat = new THREE.MeshBasicMaterial({
        color: isSplash ? 0xdbeafe : 0xd6c3a5,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.burstPool.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.5,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: isSplash ? 9.5 : 0.4,
        startScale: 1,
        endScale: 0.2,
        baseOpacity: isSplash ? 0.85 : 0.45,
      });
    }

    // Pooled expanding puddle ripple rings
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      this.ripplePool.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.65,
        startScale: 0.5,
        endScale: 3.6,
        baseOpacity: 0.72,
      });
    }
  }

  private findPuddleAt(x: number, z: number): Puddle | null {
    if (this.roadWetness < 0.14) return null;
    for (let i = 0; i < this.puddles.length; i++) {
      const p = this.puddles[i];
      const dx = (x - p.x) / p.rx;
      const dz = (z - p.z) / p.rz;
      if (dx * dx + dz * dz <= 1.05) return p;
    }
    return null;
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    kind: 'dust' | 'splash',
    scale = 1,
    maxLife = 0.48
  ): void {
    const startIdx = kind === 'dust' ? 0 : 36;
    const endIdx = kind === 'dust' ? 36 : this.burstPool.length;
    for (let i = startIdx; i < endIdx; i++) {
      const p = this.burstPool[i];
      if (!p.active) {
        p.active = true;
        p.life = 0;
        p.maxLife = maxLife;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.gravity = kind === 'splash' ? 10.5 : -0.35;
        p.startScale = kind === 'dust' ? 0.8 * scale : 0.72 * scale;
        p.endScale = kind === 'dust' ? 2.4 * scale : 0.25 * scale;
        p.baseOpacity = kind === 'splash' ? 0.88 : 0.42;
        p.mat.color.setHex(kind === 'splash' ? (Math.random() > 0.35 ? 0xdbeafe : 0xffffff) : 0xd6c3a5);
        p.mat.opacity = p.baseOpacity;
        p.mesh.position.set(x, y, z);
        p.mesh.scale.setScalar(p.startScale);
        p.mesh.visible = true;
        return;
      }
    }
  }

  private spawnRipple(x: number, z: number, startScale = 0.55, endScale = 3.2, maxLife = 0.65): void {
    for (let i = 0; i < this.ripplePool.length; i++) {
      const r = this.ripplePool[i];
      if (!r.active) {
        r.active = true;
        r.life = 0;
        r.maxLife = maxLife;
        r.startScale = startScale;
        r.endScale = endScale;
        r.baseOpacity = Math.min(0.78, 0.35 + this.roadWetness * 0.45);
        r.mat.opacity = r.baseOpacity;
        r.mesh.position.set(x, 0.048, z);
        r.mesh.scale.setScalar(startScale);
        r.mesh.visible = true;
        return;
      }
    }
  }

  private emitVehicleSplash(x: number, z: number, yaw: number, speed: number, width: number, isPlayer: boolean): void {
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const count = isPlayer ? 5 : 3;
    const strength = Math.min(1.6, 0.55 + Math.abs(speed) * 0.08);
    for (const side of [-1, 1]) {
      const wx = x + rightX * side * width * 0.42;
      const wz = z + rightZ * side * width * 0.42;
      for (let i = 0; i < count; i++) {
        this.spawnBurst(
          wx + (Math.random() - 0.5) * 0.25,
          0.14,
          wz + (Math.random() - 0.5) * 0.25,
          rightX * side * (1.8 + Math.random() * 2.2) * strength + (Math.random() - 0.5) * 0.6,
          (2.2 + Math.random() * 2.4) * strength,
          rightZ * side * (1.8 + Math.random() * 2.2) * strength + (Math.random() - 0.5) * 0.6,
          'splash',
          0.8 + strength * 0.35,
          0.42 + Math.random() * 0.18
        );
      }
      this.spawnRipple(wx, wz, 0.55, 2.8 + strength * 1.1, 0.62);
    }
    if (isPlayer && this.splashCooldown <= 0) {
      this.splashCooldown = 0.28;
      this.audio.playSplash(strength);
    }
  }

  private buildHomeKitchen(): void {
    this.kitchenGroup = new THREE.Group();
    // Placed right on the sunlit Sharma Niwas porch facing the camera/road
    this.kitchenGroup.position.set(-5.3, 0, -23.4);
    this.kitchenGroup.rotation.y = Math.PI / 2;

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.78 });
    const graniteMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.35 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.22 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.65, roughness: 0.5 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, metalness: 0.82, roughness: 0.25 });

    // Wooden counter cabinet & dark granite countertop
    this.addBox(0, 0.44, 0, 2.35, 0.88, 0.92, woodMat, this.kitchenGroup, true);
    this.addBox(0, 0.91, 0, 2.45, 0.08, 1.0, graniteMat, this.kitchenGroup, true);

    // Classic Indian 2-burner stainless steel gas stove
    this.addBox(-0.22, 0.99, 0, 1.15, 0.09, 0.64, steelMat, this.kitchenGroup);
    this.addCyl(-0.46, 1.05, 0, 0.14, 0.16, 0.04, ironMat, 12, this.kitchenGroup);
    this.addCyl(0.08, 1.05, 0, 0.12, 0.14, 0.04, ironMat, 12, this.kitchenGroup);
    // Front gas knobs
    this.addCyl(-0.46, 0.99, 0.33, 0.035, 0.035, 0.05, ironMat, 8, this.kitchenGroup).rotation.x = Math.PI / 2;
    this.addCyl(0.08, 0.99, 0.33, 0.035, 0.035, 0.05, ironMat, 8, this.kitchenGroup).rotation.x = Math.PI / 2;

    // Glowing blue LPG flame ring underneath the kadhai
    this.gasFlameMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.22, 18), this.gasFlameMat);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(-0.46, 1.08, 0);
    this.kitchenGroup.add(flame);

    // Heavy iron kadhai (wok) with side ear handles
    this.addCyl(-0.46, 1.2, 0, 0.34, 0.22, 0.24, ironMat, 18, this.kitchenGroup, true);
    this.addCyl(-0.83, 1.27, 0, 0.04, 0.04, 0.14, steelMat, 8, this.kitchenGroup).rotation.z = Math.PI / 2;
    this.addCyl(-0.09, 1.27, 0, 0.04, 0.04, 0.14, steelMat, 8, this.kitchenGroup).rotation.z = Math.PI / 2;

    // Dynamic curry surface inside the kadhai
    this.curryMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.28, metalness: 0.15 });
    const curryDisc = new THREE.Mesh(new THREE.CircleGeometry(0.305, 18), this.curryMat);
    curryDisc.rotation.x = -Math.PI / 2;
    curryDisc.position.set(-0.46, 1.29, 0);
    this.kitchenGroup.add(curryDisc);

    // Fresh sabzi & paneer chunks (revealed from stage >= 2)
    this.curryTopGroup = new THREE.Group();
    this.curryTopGroup.position.set(-0.46, 1.31, 0);
    const veggieColors = [0x22c55e, 0xf97316, 0xfef3c7, 0xef4444];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = 0.09 + (i % 2) * 0.1;
      const cMat = new THREE.MeshStandardMaterial({ color: veggieColors[i % veggieColors.length], roughness: 0.55 });
      this.addBox(Math.cos(a) * r, 0, Math.sin(a) * r, 0.07, 0.045, 0.07, cMat, this.curryTopGroup);
    }
    this.curryTopGroup.visible = false;
    this.kitchenGroup.add(this.curryTopGroup);

    // Fresh green dhaniya garnish leaves (revealed at stage >= 4)
    this.garnishGroup = new THREE.Group();
    this.garnishGroup.position.set(-0.46, 1.335, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      this.addSphere(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12, 0.035, 0.012, 0.028, leafMat, this.garnishGroup);
    }
    this.garnishGroup.visible = false;
    this.kitchenGroup.add(this.garnishGroup);

    // Wooden stirring spoon (karchi) circling inside the kadhai
    this.cookSpoon = new THREE.Group();
    this.cookSpoon.position.set(-0.46, 1.32, 0);
    const spoonShaft = this.addCyl(0.11, 0.24, 0, 0.018, 0.018, 0.52, woodMat, 8, this.cookSpoon);
    spoonShaft.rotation.z = -0.45;
    this.cookSpoon.visible = false;
    this.kitchenGroup.add(this.cookSpoon);

    // Classic round brass masala dabba (spice box) right beside the stove
    this.addCyl(0.76, 1.0, 0.08, 0.22, 0.22, 0.1, brassMat, 14, this.kitchenGroup);
    const spiceColors = [0xeab308, 0xdc2626, 0x92400e, 0x65a30d, 0xf97316];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      this.addCyl(
        0.76 + Math.cos(a) * 0.11,
        1.06,
        0.08 + Math.sin(a) * 0.11,
        0.045,
        0.045,
        0.03,
        new THREE.MeshStandardMaterial({ color: spiceColors[i], roughness: 0.78 }),
        8,
        this.kitchenGroup
      );
    }

    // Small warm kitchen light right over the stove
    const stoveLight = new THREE.PointLight(0xffcf86, 1.9, 6.5, 1.5);
    stoveLight.position.set(-0.2, 2.55, 0.35);
    this.kitchenGroup.add(stoveLight);

    this.kitchenGroup.visible = false;
    this.scene.add(this.kitchenGroup);
  }

  // Event listeners
  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.modalOpen) {
      if (e.key === 'Escape') return;
      return;
    }
    const k = e.key.toLowerCase();
    this.keys[k] = true;
    this.audio.unlock();
    if (k === 'e') this.talk();
    if (k === 'f') this.toggleDrive();
    if (k === 'v') this.toggleView();
    if (k === 'h' && this.drivingVehicle && this.hornCooldown <= 0) {
      this.triggerHorn();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.key.toLowerCase()] = false;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.modalOpen) return;
    this.audio.unlock();
    this.looking = true;
    this.activePointerId = e.pointerId;
    this.lastPointer.x = e.clientX;
    this.lastPointer.y = e.clientY;
    this.lookVel.yaw = 0;
    this.lookVel.pitch = 0;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.looking || e.pointerId !== this.activePointerId || this.modalOpen) return;
    const dx = e.clientX - this.lastPointer.x;
    const dy = e.clientY - this.lastPointer.y;
    this.lastPointer.x = e.clientX;
    this.lastPointer.y = e.clientY;
    const sens = 0.0042;
    this.targetYaw = null;
    this.player.yaw -= dx * sens;
    this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - dy * sens, -0.55, 0.55);
    this.lookVel.yaw = -dx * sens * 0.45;
    this.lookVel.pitch = -dy * sens * 0.45;
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.activePointerId) {
      this.looking = false;
      this.activePointerId = null;
    }
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  // Public API for React HUD
  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    this.keys = {};
    this.looking = false;
    this.fpThaila.visible = !this.thirdPerson && !this.drivingVehicle && !open;
    this.emitHud();
  }

  public setJoystick(x: number, y: number): void {
    this.joystick.x = x;
    this.joystick.y = y;
  }

  public setDrivePedal(pedal: number): void {
    this.drivePedal = pedal;
  }

  public setDriveSteer(steer: number): void {
    this.driveSteer = steer;
  }

  public toggleView(): void {
    this.audio.playClick();
    this.thirdPerson = !this.thirdPerson;
    this.mummyMesh.visible = this.thirdPerson && !this.drivingVehicle;
    this.fpThaila.visible = !this.thirdPerson && !this.drivingVehicle && !this.modalOpen;
    this.emitHud();
  }

  public cycleTime(): void {
    this.audio.playClick();
    this.timeModeIdx = (this.timeModeIdx + 1) % TIME_MODES.length;
    this.emitHud();
  }

  public cycleWeather(): void {
    this.audio.playClick();
    this.weatherModeIdx = (this.weatherModeIdx + 1) % WEATHER_MODES.length;
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.toggleMute();
    this.emitHud();
  }

  public faceNearestStall(): void {
    const v = this.nearestVendor();
    if (!v || this.drivingVehicle) return;
    this.audio.playClick();
    const targetX = v.zone === 'kiryana' ? v.side * 9.95 : v.x;
    const dx = targetX - this.player.x;
    const dz = v.z - this.player.z;
    this.targetYaw = Math.atan2(-dx, -dz);
    this.targetYawTimer = 1.1;
  }

  public triggerHorn(): void {
    if (!this.drivingVehicle || this.hornCooldown > 0) return;
    this.hornCooldown = 0.6;
    this.audio.playHorn(this.drivingVehicle.type);
    this.showChatter('📢 Peep peep! Make way for Mummy!');
  }

  public toggleDrive(): void {
    if (this.drivingVehicle) {
      const v = this.drivingVehicle;
      this.drivingVehicle = null;
      this.vehicleSpeed = 0;
      this.drivePedal = 0;
      this.driveSteer = 0;
      v.group.rotation.z = 0;
      // Only resume moving traffic; parked vehicles stay where Mummy parked them!
      v.speed = v.baseSpeed;
      const sideExit = v.group.position.x >= 0 ? -1.9 : 1.9;
      this.player.x = THREE.MathUtils.clamp(v.group.position.x + sideExit, -4.3, 4.3);
      this.player.z = THREE.MathUtils.clamp(v.group.position.z, -26, 98);
      this.mummyMesh.visible = this.thirdPerson;
      this.fpThaila.visible = !this.thirdPerson && !this.modalOpen;
      this.audio.playClick();
      this.showChatter('Mummy stepped out of the vehicle.');
      this.emitHud();
      return;
    }
    const v = this.nearestVehicle();
    if (!v) return;
    this.drivingVehicle = v;
    this.vehicleSpeed = 0;
    this.drivePedal = 0;
    this.driveSteer = 0;
    v.speed = 0;
    this.player.yaw = v.group.rotation.y + Math.PI;
    this.player.pitch = 0;
    this.mummyMesh.visible = false;
    this.fpThaila.visible = false;
    this.audio.playHorn(v.type);
    this.showChatter(`Driving ${v.type}! Use Gas/Brake & Steer • H horn • F exit`);
    this.emitHud();
  }

  public talk(): void {
    if (this.drivingVehicle || this.modalOpen) return;
    const v = this.nearestVendor();
    if (!v) return;
    if (this.boughtItems.has(v.id)) {
      this.showChatter(`${v.emoji} ${v.name}: "You already bought ${v.item}!"`);
      return;
    }
    this.audio.playTalk();
    this.callbacks.onTalk(v);
  }

  public applyPurchase(vendorId: string, paid: number): void {
    this.boughtItems.add(vendorId);
    this.cash = Math.max(0, this.cash - paid);
    // Visibly grow the thaila slightly as Mummy fills it up!
    const fillScale = 1 + this.boughtItems.size * 0.032;
    this.fpThaila.scale.set(fillScale, 1 + this.boughtItems.size * 0.018, fillScale);
    this.thirdPersonThaila.scale.set(fillScale, 1 + this.boughtItems.size * 0.018, fillScale);

    if (this.boughtItems.size === VENDORS.length) {
      this.audio.playVictory();
      this.showChatter('Shabash! Mummy conquered the entire mandi!');
    } else {
      this.audio.playBuy();
      const v = VENDORS.find((item) => item.id === vendorId);
      if (v) this.showChatter(`Added ${v.emoji} ${v.item} to thaila for ₹${paid}!`);
    }
    this.emitHud();
  }

  public enterHome(): void {
    this.audio.unlock();
    this.audio.playClick();
    this.phase = 'home';
    this.insideShopId = null;
    this.drivingVehicle = null;
    this.vehicleSpeed = 0;
    this.kitchenGroup.visible = false;
    this.player = { x: 0, z: -21.5, eyeY: 1.72, yaw: Math.PI, pitch: 0 };
    this.vel = { x: 0, z: 0 };
    this.mummyMesh.visible = true;
    this.fpThaila.visible = false;
    this.showChatter('Mummy is ready at home! Book an auto or take a vehicle to Sabzi Mandi.');
    this.emitHud();
  }

  public startCooking(): void {
    this.audio.unlock();
    this.audio.playClick();
    if (this.drivingVehicle) {
      this.drivingVehicle.speed = this.drivingVehicle.baseSpeed;
      this.drivingVehicle = null;
      this.vehicleSpeed = 0;
    }
    this.insideShopId = null;
    this.phase = 'cook';
    this.cookStage = 0;
    this.cookStirSpin = 0;
    this.kitchenGroup.visible = true;
    this.curryMat.color.setHex(0x2a2420);
    this.curryTopGroup.visible = false;
    this.garnishGroup.visible = false;
    this.cookSpoon.visible = false;
    this.gasFlameMat.opacity = 0;
    this.mummyMesh.visible = true;
    this.fpThaila.visible = false;
    this.showChatter('Back home at Sharma Niwas! Time to cook fresh garma-garam Sabzi!');
    this.emitHud();
  }

  public setCookStage(stage: number, stirBoost: number): void {
    this.cookStage = stage;
    this.gasFlameMat.opacity = stage >= 1 && stage < 5 ? 0.92 : 0;
    if (stage === 0) {
      this.curryMat.color.setHex(0x2a2420);
      this.curryTopGroup.visible = false;
      this.garnishGroup.visible = false;
      this.cookSpoon.visible = false;
    } else if (stage === 1) {
      this.curryMat.color.setHex(0xeab308); // hot golden oil / ghee
      this.curryTopGroup.visible = false;
      this.garnishGroup.visible = false;
      this.cookSpoon.visible = false;
    } else if (stage === 2) {
      this.curryMat.color.setHex(0xc2410c); // sizzling masala tadka
      this.curryTopGroup.visible = false;
      this.garnishGroup.visible = false;
      this.cookSpoon.visible = true;
    } else if (stage === 3) {
      this.curryMat.color.setHex(0xd97706); // simmering mixed sabzi curry
      this.curryTopGroup.visible = true;
      this.garnishGroup.visible = false;
      this.cookSpoon.visible = true;
      if (stirBoost > 0) this.cookStirSpin += 2.2;
    } else {
      this.curryMat.color.setHex(0xb45309); // rich finished sabzi masala
      this.curryTopGroup.visible = true;
      this.garnishGroup.visible = true;
      this.cookSpoon.visible = stage < 5;
    }
    if (stage >= 1 && stage <= 4) {
      // Burst warm steam puffs right from the kadhai on every cooking action!
      for (let k = 0; k < 5; k++) {
        this.spawnBurst(
          -5.3 + (Math.random() - 0.5) * 0.45,
          1.38,
          -22.94 + (Math.random() - 0.5) * 0.45,
          (Math.random() - 0.5) * 0.4,
          1.1 + Math.random() * 0.7,
          (Math.random() - 0.5) * 0.4,
          'dust',
          1.2,
          0.95
        );
      }
    }
  }

  public exitCookingToMandi(): void {
    this.audio.playClick();
    this.kitchenGroup.visible = false;
    this.phase = 'play';
    this.player = { x: 0, z: -2.0, eyeY: 1.72, yaw: Math.PI, pitch: 0 };
    this.vel = { x: 0, z: 0 };
    this.mummyMesh.visible = this.thirdPerson;
    this.fpThaila.visible = !this.thirdPerson;
    this.showChatter('Back at Sabzi Mandi! Pick up anything else you need.');
    this.emitHud();
  }

  public startRide(option: RideOption): void {
    this.audio.unlock();
    if (option === 'walk') {
      this.audio.playClick();
      this.phase = 'play';
      this.player = { x: 0, z: -18, eyeY: 1.72, yaw: Math.PI, pitch: 0 };
      this.mummyMesh.visible = this.thirdPerson;
      this.fpThaila.visible = !this.thirdPerson;
      this.showChatter('Walking to Sabzi Mandi! You can also hop in any vehicle on the way.');
      this.emitHud();
      return;
    }

    const fare = option === 'auto' ? AUTO_RIDE_FARE : 0;
    if (fare > this.cash) return;

    this.rideOption = option;
    this.rideFare = fare;
    this.ridePaid = false;
    this.rideElapsed = 0;
    this.rideMilestone = 0;
    this.rideVehicleLabel = option === 'auto' ? 'Auto-Rickshaw' : option === 'car' ? 'Family Car' : 'Scooter';
    this.phase = 'ride';

    // Pick matching parked starter vehicle for the live animated ride
    const targetType: VehicleType = option === 'auto' ? 'auto' : option === 'car' ? 'car' : 'scooter';
    let veh = this.movingVehicles.find((m) => m.type === targetType && m.baseSpeed === 0) ?? null;
    if (!veh) {
      veh = this.movingVehicles.find((m) => m.type === targetType) ?? this.movingVehicles[0];
    }
    this.rideProp = veh;
    veh.speed = 0;
    veh.group.position.set(0, 0, -24.5);
    veh.group.rotation.set(0, 0, 0);
    this.mummyMesh.visible = false;
    this.fpThaila.visible = false;
    this.audio.playHorn(targetType);
    this.showChatter(`Leaving Sharma Niwas by ${this.rideVehicleLabel}! Sit back & enjoy the ride or skip anytime.`);
    this.emitHud();
  }

  public skipRide(): void {
    if (this.phase !== 'ride') return;
    this.finishRide();
  }

  private finishRide(): void {
    if (!this.ridePaid && this.rideFare > 0) {
      this.cash = Math.max(0, this.cash - this.rideFare);
      this.ridePaid = true;
    }
    if (this.rideProp) {
      if (this.rideProp.type === 'auto') {
        this.rideProp.group.position.set(-2.85, 0, -1.2);
        this.rideProp.speed = this.rideProp.baseSpeed;
      } else if (this.rideProp.type === 'car') {
        this.rideProp.group.position.set(2.85, 0, 2.2);
        this.rideProp.speed = this.rideProp.baseSpeed;
      } else {
        this.rideProp.group.position.set(2.85, 0, -3.0);
        this.rideProp.speed = 0;
      }
      this.rideProp.group.rotation.set(0, 0, 0);
      this.rideProp = null;
    }
    this.phase = 'play';
    this.player = { x: 0, z: -2.0, eyeY: 1.72, yaw: Math.PI, pitch: 0 };
    this.vel = { x: 0, z: 0 };
    this.mummyMesh.visible = this.thirdPerson;
    this.fpThaila.visible = !this.thirdPerson;
    this.audio.playBuy();
    this.showChatter(
      this.rideFare > 0
        ? `Reached Sabzi Mandi! Paid ₹${this.rideFare} auto fare. Time to bargain!`
        : 'Reached Sabzi Mandi! Time to bargain with the stall vendors!'
    );
    this.emitHud();
  }

  public goToZone(zone: 'home' | 'mandi' | 'kiryana'): void {
    this.audio.playClick();
    if (this.drivingVehicle) {
      this.drivingVehicle.speed = this.drivingVehicle.baseSpeed;
      this.drivingVehicle = null;
      this.vehicleSpeed = 0;
    }
    const zPos = zone === 'home' ? -21 : zone === 'kiryana' ? 65 : -2;
    this.phase = 'play';
    this.insideShopId = null;
    this.player = { x: 0, z: zPos, eyeY: 1.72, yaw: zone === 'kiryana' ? Math.PI * 0.5 : Math.PI, pitch: 0 };
    this.vel = { x: 0, z: 0 };
    this.mummyMesh.visible = this.thirdPerson;
    this.fpThaila.visible = !this.thirdPerson;
    this.showChatter(
      zone === 'home'
        ? 'Back at Sharma Niwas (Home)!'
        : zone === 'kiryana'
        ? 'Walk straight inside any Kiryana shop to browse & bargain!'
        : 'Welcome to Apni Sabzi Mandi!'
    );
    this.emitHud();
  }

  public announceWalkAway(vendor: VendorConfig, lastOffer: number): void {
    this.audio.playCallBack();
    this.showChatter(
      `${vendor.emoji} ${vendor.name} calls from behind: "Arre Bhen ji, wapas aao! ₹${lastOffer} mein de dunga!"`
    );
  }

  public announceRivalSteal(stubborn: VendorConfig, rival: VendorConfig, price: number): void {
    this.audio.playBuy();
    this.showChatter(
      `${stubborn.name}: "Haww! ${rival.name} took my customer!" Bought ${stubborn.emoji} ${stubborn.item} from ${rival.name} for ₹${price}!`
    );
  }

  public resetGame(): void {
    this.cash = STARTING_CASH;
    this.boughtItems.clear();
    this.drivingVehicle = null;
    this.vehicleSpeed = 0;
    this.fpThaila.scale.set(1, 1, 1);
    this.thirdPersonThaila.scale.set(1, 1, 1);
    this.enterHome();
  }

  private showChatter(text: string): void {
    this.chatterText = text;
    this.chatterTimeout = 4.2;
    this.emitHud();
  }

  private nearestVendor(): VendorConfig | null {
    // If Mummy is physically inside a Kiryana shop, prioritize that shopkeeper immediately
    if (this.insideShopId) {
      const inside = VENDORS.find((v) => v.id === this.insideShopId);
      if (inside) return inside;
    }
    let best: VendorConfig | null = null;
    let dist = Infinity;
    for (const v of VENDORS) {
      const tx = v.zone === 'kiryana' ? v.side * 6.0 : v.x;
      const d = Math.hypot(this.player.x - tx, this.player.z - v.z);
      if (d < dist) {
        dist = d;
        best = v;
      }
    }
    return dist < 5.3 ? best : null;
  }

  private nearestVehicle(): MovingVehicle | null {
    let best: MovingVehicle | null = null;
    let dist = Infinity;
    for (const mv of this.movingVehicles) {
      const d = Math.hypot(this.player.x - mv.group.position.x, this.player.z - mv.group.position.z);
      if (d < dist) {
        dist = d;
        best = mv;
      }
    }
    return dist < 6.8 ? best : null;
  }

  private getEffectiveEnv(): {
    tMode: TimeMode;
    wMode: WeatherMode;
    sunElev: number;
    isNight: boolean;
    isSunset: boolean;
    effectiveWeather: WeatherMode;
    isRain: boolean;
    isStorm: boolean;
    periodLabel: string;
  } {
    const tMode = TIME_MODES[this.timeModeIdx];
    const dayPhase =
      tMode === 'morning' ? 0.25 : tMode === 'afternoon' ? 0.5 : tMode === 'sunset' ? 0.74 : tMode === 'night' ? 0.96 : this.cycleClock;
    const sunAngle = (dayPhase - 0.25) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);
    const isNight = sunElev < -0.08;
    const isSunset = !isNight && sunElev < 0.28;
    const wMode = WEATHER_MODES[this.weatherModeIdx];
    const effectiveWeather: WeatherMode =
      wMode === 'auto' ? (Math.sin(this.cycleClock * Math.PI * 6) > 0.86 ? 'rain' : 'sunny') : wMode;
    const isRain = effectiveWeather === 'rain' || effectiveWeather === 'storm';
    const isStorm = effectiveWeather === 'storm';
    const periodLabel = isNight ? 'Night' : isSunset ? 'Sunset' : sunElev > 0.65 ? 'Afternoon' : 'Morning';
    return { tMode, wMode, sunElev, isNight, isSunset, effectiveWeather, isRain, isStorm, periodLabel };
  }

  private emitHud(): void {
    const v = this.nearestVendor();
    const nearVeh = this.nearestVehicle();
    const env = this.getEffectiveEnv();

    let hint = 'Drag to look • WASD / Stick to move • F to drive vehicles';
    if (this.boughtItems.size === VENDORS.length) {
      hint = 'Shabash! Mummy has conquered the entire mandi!';
    } else if (this.drivingVehicle) {
      hint = `Driving ${this.drivingVehicle.type} • WASD / Stick to steer • H horn • F exit`;
    } else if (v) {
      hint = this.boughtItems.has(v.id)
        ? `Already bought ${v.item} from ${v.name}`
        : `Press E or Talk to bargain with ${v.name} (${v.item})`;
    } else if (nearVeh) {
      hint = `Press F or Drive to hop in the ${nearVeh.type}`;
    }

    const zoneLabel =
      this.player.z < -10 ? 'Home Street' : this.player.z > 56 ? 'Kiryana Colony' : 'Sabzi Mandi';

    this.callbacks.onHudUpdate({
      phase: this.phase,
      cash: this.cash,
      boughtCount: this.boughtItems.size,
      totalVendors: VENDORS.length,
      timeMode: env.tMode,
      weatherMode: env.wMode,
      thirdPerson: this.thirdPerson,
      muted: this.audio.isMuted(),
      nearVendorId: v ? v.id : null,
      nearVendorName: v ? v.name : null,
      nearVendorItem: v ? v.item : null,
      nearVendorEmoji: v ? v.emoji : null,
      nearVendorBought: v ? this.boughtItems.has(v.id) : false,
      drivingVehicleType: this.drivingVehicle ? this.drivingVehicle.type : null,
      nearVehicleType: nearVeh ? nearVeh.type : null,
      hint,
      speedKmh: Math.round(Math.abs(this.vehicleSpeed) * 3.8),
      chatter: this.chatterText,
      activePeriodLabel: TIME_LABELS[env.tMode] === 'Auto' ? env.periodLabel : TIME_LABELS[env.tMode],
      activeWeatherLabel: WEATHER_LABELS[env.effectiveWeather],
      rideProgress: this.phase === 'ride' ? Math.min(1, this.rideElapsed / this.rideDuration) : 0,
      rideVehicleLabel: this.rideVehicleLabel,
      rideFare: this.rideFare,
      zoneLabel,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.updateScene(dt, now);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateScene(dt: number, now: number): void {
    // Day/Night & Weather cycle update
    this.cycleClock = (this.cycleClock + dt * 0.008) % 1;
    const env = this.getEffectiveEnv();

    if (env.isNight) {
      _skyTarget.copy(_skyNight);
    } else if (env.isSunset) {
      _skyTarget.copy(_skySunset).lerp(_skyDay, Math.max(0, env.sunElev / 0.28));
    } else {
      _skyTarget.copy(_skyDay);
    }
    if (env.effectiveWeather === 'hazy') _skyTarget.lerp(_skyHaze, 0.55);
    if (env.isRain) _skyTarget.lerp(_skyStorm, env.isStorm ? 0.78 : 0.55);

    (this.scene.background as THREE.Color).lerp(_skyTarget, Math.min(1, dt * 2.5));
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(this.scene.background as THREE.Color);
    fog.density = env.isStorm ? 0.025 : env.isRain ? 0.018 : env.effectiveWeather === 'hazy' ? 0.021 : 0.011;

    this.sunDisc.position.set(-28, env.sunElev * 46, 66);
    this.sunHalo.position.set(-28, env.sunElev * 46, 65.5);
    this.sunDisc.visible = env.sunElev > -0.15 && !env.isStorm;
    this.sunHalo.visible = this.sunDisc.visible;

    this.moonDisc.position.set(28, -env.sunElev * 42, 66);
    this.moonHalo.position.set(28, -env.sunElev * 42, 65.5);
    this.moonDisc.visible = env.isNight && !env.isStorm;
    this.moonHalo.visible = this.moonDisc.visible;

    this.hemi.intensity = env.isNight ? 0.7 : env.isStorm ? 0.95 : 1.65;
    this.sun.intensity = env.isNight ? 0.25 : env.isStorm ? 0.45 : env.isSunset ? 1.15 : 1.75;
    this.sun.color.setHex(env.isSunset ? 0xff9d66 : env.isNight ? 0x7ca2d6 : 0xfff0cc);

    // Wet road & persistent puddles after rain
    if (env.isRain) {
      this.roadWetness = Math.min(1, this.roadWetness + dt * (env.isStorm ? 0.55 : 0.35));
    } else {
      // Dries slowly so puddles linger visibly on the road after rain stops!
      this.roadWetness = Math.max(0, this.roadWetness - dt * 0.014);
    }
    this.roadMat.roughness = THREE.MathUtils.lerp(0.85, 0.14, this.roadWetness);
    this.groundMat.roughness = THREE.MathUtils.lerp(0.92, 0.28, this.roadWetness);

    const lightGlow = env.isNight ? 2.4 : env.isStorm ? 1.8 : env.isSunset ? 0.9 : 0.0;
    const flicker = 0.93 + Math.sin(now * 0.017) * 0.07;
    for (let i = 0; i < this.streetBulbMats.length; i++) {
      this.streetBulbMats[i].emissiveIntensity = lightGlow * flicker;
    }
    const plIntensity = (env.isNight ? 7.5 : env.isStorm ? 5.2 : env.isSunset ? 2.2 : 0) * flicker;
    for (let i = 0; i < this.streetPointLights.length; i++) {
      this.streetPointLights[i].intensity = plIntensity;
    }
    const winGlow = env.isNight ? 1.35 : env.isSunset ? 0.55 : 0;
    for (let i = 0; i < this.buildingWindows.length; i++) {
      this.buildingWindows[i].emissiveIntensity = winGlow;
    }

    const hlIntensity = env.isNight || env.isStorm || env.isRain ? 4.2 : 0.0;
    const hlMatGlow = env.isNight || env.isStorm || env.isRain ? 2.0 : 0.25;
    for (let i = 0; i < this.vehicleHeadlights.length; i++) {
      this.vehicleHeadlights[i].spot.intensity = hlIntensity;
      this.vehicleHeadlights[i].mat.emissiveIntensity = hlMatGlow;
    }

    const puddleOpacity = this.roadWetness * 0.72;
    for (let i = 0; i < this.puddles.length; i++) {
      const p = this.puddles[i];
      const vis = puddleOpacity > 0.02;
      for (let m = 0; m < p.mats.length; m++) {
        p.mats[m].opacity = puddleOpacity * (m === 0 ? 1 : 0.9);
        p.meshes[m].visible = vis;
      }
      if (env.isRain && vis) {
        const cyc = (now * 0.0014 + p.phase) % 1;
        p.ripple.visible = true;
        p.ripple.scale.setScalar(0.35 + cyc * 3.4);
        p.rippleMat.opacity = (1 - cyc) * 0.55 * this.roadWetness;
      } else {
        p.ripple.visible = false;
      }
    }

    // Rain particle update
    if (env.isRain) {
      this.rainPoints.visible = true;
      (this.rainPoints.material as THREE.PointsMaterial).opacity = env.isStorm ? 0.62 : 0.42;
      const pos = this.rainGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < this.RAIN_COUNT; i++) {
        pos[i * 3 + 1] -= dt * (env.isStorm ? 32 : 24);
        pos[i * 3] -= dt * (env.isStorm ? 5.5 : 1.8);
        if (pos[i * 3 + 1] < 0) {
          pos[i * 3 + 1] = 17 + Math.random() * 3;
          pos[i * 3] = this.player.x + (Math.random() - 0.5) * 32;
          pos[i * 3 + 2] = this.player.z + (Math.random() - 0.5) * 48;
        }
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    } else {
      this.rainPoints.visible = false;
    }

    if (this.splashCooldown > 0) this.splashCooldown -= dt;
    this.fxSplashAccum += dt;

    // Storm lightning flash & thunder
    if (env.isStorm) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 4.5 + Math.random() * 8;
        this.callbacks.onLightningFlash();
        this.audio.playThunder();
      }
    }

    if (this.hornCooldown > 0) this.hornCooldown -= dt;

    // Stall vendor wave animations & unbought ring pulse
    const stallGlow = env.isNight ? 1.8 : env.isStorm ? 1.3 : env.isSunset ? 0.8 : 0.25;
    for (let i = 0; i < this.stallActors.length; i++) {
      const sa = this.stallActors[i];
      sa.armGroup.rotation.z = -0.35 + Math.sin(now * 0.004 + sa.wavePhase) * 0.45;
      sa.vendorGroup.position.y = 0.16 + Math.abs(Math.sin(now * 0.002 + sa.wavePhase)) * 0.04;
      sa.bulbMat.emissiveIntensity = stallGlow;
      const bought = this.boughtItems.has(sa.config.id);
      sa.beaconRing.visible = !bought;
      if (!bought) {
        const s = 0.96 + Math.sin(now * 0.0045 + sa.wavePhase) * 0.1;
        sa.beaconRing.scale.set(s, s, 1);
      }
    }

    // Phase-specific camera & movement logic
    if (this.phase === 'title') {
      // Gentle cinematic overview behind the fierce Mummy Enter Page
      const sway = Math.sin(now * 0.00035) * 2.2;
      this.camera.position.set(sway, 4.8, -14 + Math.cos(now * 0.00025) * 4);
      _lookTarget.set(0, 1.8, 18);
      this.camera.lookAt(_lookTarget);
      this.mummyMesh.visible = false;
      this.fpThaila.visible = false;
    } else if (this.phase === 'home') {
      // Frame Mummy standing right outside her family home facing the road & waiting vehicles
      this.mummyMesh.visible = true;
      this.mummyMesh.position.set(-2.2, 0, -21.5);
      this.mummyMesh.rotation.y = Math.PI * 0.16;
      this.contactShadow.visible = true;
      this.contactShadow.position.set(-2.2, 0.04, -21.5);
      const bob = Math.sin(now * 0.0025) * 0.04;
      _camDesired.set(3.6 + Math.sin(now * 0.0005) * 0.5, 2.75 + bob, -15.5);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-4 * dt));
      _lookTarget.set(-3.2, 1.65, -22.5);
      this.camera.lookAt(_lookTarget);
    } else if (this.phase === 'cook') {
      // Warm intimate view of Mummy standing at her steaming kadhai on Sharma Niwas porch!
      this.kitchenGroup.visible = true;
      this.mummyMesh.visible = true;
      this.mummyMesh.position.set(-6.35, 0, -23.1);
      this.mummyMesh.rotation.y = Math.PI * 0.48;
      this.contactShadow.visible = true;
      this.contactShadow.position.set(-6.35, 0.04, -23.1);
      this.mRightArm.rotation.x = this.cookStage === 3 ? -0.85 + Math.sin(now * 0.008) * 0.25 : -0.45;
      this.mLeftArm.rotation.x = -0.35;
      this.mLeftLeg.rotation.x = this.mRightLeg.rotation.x = 0;

      // Flickering gas flame glow & stirring spoon rotation
      if (this.cookStage >= 1 && this.cookStage < 5) {
        this.gasFlameMat.opacity = 0.78 + Math.sin(now * 0.03) * 0.18;
      }
      if (this.cookSpoon.visible) {
        const spinSpeed = this.cookStirSpin > 0 ? 5.2 : 1.1;
        if (this.cookStirSpin > 0) this.cookStirSpin = Math.max(0, this.cookStirSpin - dt * 2.5);
        this.cookSpoon.rotation.y += dt * spinSpeed;
      }
      if (this.cookStage >= 1) {
        this.steamAccum += dt;
        const rate = this.cookStage === 3 ? 0.18 : 0.34;
        if (this.steamAccum >= rate) {
          this.steamAccum = 0;
          this.spawnBurst(
            -5.3 + (Math.random() - 0.5) * 0.35,
            1.4,
            -22.94 + (Math.random() - 0.5) * 0.35,
            (Math.random() - 0.5) * 0.25,
            0.95 + Math.random() * 0.45,
            (Math.random() - 0.5) * 0.25,
            'dust',
            0.95,
            0.9
          );
        }
      }

      _camDesired.set(-1.35 + Math.sin(now * 0.0007) * 0.25, 2.35, -20.5);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-5 * dt));
      _lookTarget.set(-5.6, 1.35, -23.15);
      this.camera.lookAt(_lookTarget);
    } else if (this.phase === 'ride') {
      // Longer scenic ride cruising smoothly from Sharma Niwas (-24.5) into Sabzi Mandi (-1.5)
      this.rideElapsed += dt;
      const t = Math.min(1, this.rideElapsed / this.rideDuration);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const rideZ = THREE.MathUtils.lerp(-24.5, -1.5, ease);
      const bump = Math.sin(now * 0.022) * 0.032;
      if (this.rideProp) {
        this.rideProp.group.position.set(0, Math.abs(bump), rideZ);
        this.rideProp.group.rotation.y = 0;
        for (const w of this.rideProp.wheels) w.rotation.x += dt * 9;
        if (this.fxSplashAccum > 0.14 && this.findPuddleAt(0, rideZ)) {
          this.emitVehicleSplash(0, rideZ, 0, 6.5, this.rideProp.type === 'car' ? 1.7 : 1.15, true);
        }
      }
      this.player.x = 0;
      this.player.z = rideZ;

      // Dynamic milestone narration & honk during the longer scenic ride
      if (t >= 0.25 && this.rideMilestone < 1) {
        this.rideMilestone = 1;
        this.showChatter('Crossing Home Street… watch the colony traffic zoom past!');
      } else if (t >= 0.55 && this.rideMilestone < 2) {
        this.rideMilestone = 2;
        this.audio.playHorn(this.rideProp?.type ?? 'auto');
        this.showChatter('Peep peep! Heading straight toward Sabzi Mandi stalls!');
      } else if (t >= 0.85 && this.rideMilestone < 3) {
        this.rideMilestone = 3;
        this.showChatter('Sabzi Mandi is right ahead — get your bargaining game ready!');
      }

      // Smooth cinematic camera arc: rear reveal -> side 3/4 view -> rear arrival into mandi
      const sideSweep = Math.sin(t * Math.PI);
      const camX = sideSweep * 3.8 + Math.sin(now * 0.001) * 0.35;
      const camY = 2.85 + sideSweep * 0.65 + bump * 0.4;
      const camBack = 5.6 + sideSweep * 0.8;
      _camDesired.set(camX, camY, rideZ - camBack);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-5.5 * dt));
      _lookTarget.set(0, 1.4, rideZ + 5.2);
      this.camera.lookAt(_lookTarget);
      if (t >= 1) {
        this.finishRide();
      }
    } else if (!this.modalOpen) {
      const keyFwd = (this.keys.w || this.keys.arrowup ? -1 : 0) + (this.keys.s || this.keys.arrowdown ? 1 : 0);
      const forwardInput = -(this.joystick.y || keyFwd);
      const keySide = (this.keys.d || this.keys.arrowright ? 1 : 0) - (this.keys.a || this.keys.arrowleft ? 1 : 0);
      const sideInput = this.joystick.x || keySide;

      if (this.drivingVehicle) {
        const dv = this.drivingVehicle;
        // Combine keyboard, virtual joystick, and mobile landscape Gas/Brake/Steer pedals
        const activeGas = this.drivePedal !== 0 ? this.drivePedal : forwardInput;
        const activeSteer = this.driveSteer !== 0 ? this.driveSteer : sideInput;

        const maxFwd = dv.type === 'car' ? 14.5 : dv.type === 'bike' ? 13.5 : 11.8;
        const maxRev = -6.5;
        const targetSpd = activeGas > 0 ? activeGas * maxFwd : activeGas < 0 ? activeGas * Math.abs(maxRev) : 0;
        const accel = activeGas !== 0 ? 4.8 : 2.8;
        this.vehicleSpeed += (targetSpd - this.vehicleSpeed) * Math.min(1, dt * accel);
        if (Math.abs(this.vehicleSpeed) < 0.04 && activeGas === 0) this.vehicleSpeed = 0;

        // Smooth responsive steering at both low and high speeds
        const steerDir = Math.abs(this.vehicleSpeed) < 0.35 ? (activeGas < 0 ? -1 : 1) : Math.sign(this.vehicleSpeed);
        const steerRate = dv.type === 'car' ? 2.05 : 2.35;
        dv.group.rotation.y -= activeSteer * dt * steerRate * steerDir * (0.45 + 0.55 * Math.min(1, Math.abs(this.vehicleSpeed) / 6));

        // Gentle playful body roll on turns
        const targetRoll = -activeSteer * Math.min(1, Math.abs(this.vehicleSpeed) / 10) * (dv.type === 'bike' || dv.type === 'scooter' ? 0.16 : 0.045);
        dv.group.rotation.z = THREE.MathUtils.damp(dv.group.rotation.z, targetRoll, 8, dt);

        const fwdX = Math.sin(dv.group.rotation.y);
        const fwdZ = Math.cos(dv.group.rotation.y);
        const nextX = dv.group.position.x + fwdX * this.vehicleSpeed * dt;
        const nextZ = dv.group.position.z + fwdZ * this.vehicleSpeed * dt;

        // Soft curb bounce if vehicle touches edge of road
        if (Math.abs(nextX) > 3.85) {
          dv.group.position.x = Math.sign(nextX) * 3.85;
          this.vehicleSpeed *= 0.65;
        } else {
          dv.group.position.x = nextX;
        }
        if (nextZ < -26 || nextZ > 98) {
          dv.group.position.z = THREE.MathUtils.clamp(nextZ, -26, 98);
          this.vehicleSpeed *= 0.5;
        } else {
          dv.group.position.z = nextZ;
        }

        for (const w of dv.wheels) w.rotation.x += this.vehicleSpeed * dt * 2.4;
        this.player.x = dv.group.position.x;
        this.player.z = dv.group.position.z;
        this.player.yaw = dv.group.rotation.y + Math.PI;
        this.contactShadow.visible = false;

        // Vehicle puddle splash OR dry road tire dust puffs!
        const absSpd = Math.abs(this.vehicleSpeed);
        if (absSpd > 1.2) {
          this.driveDustAccum += dt;
          if (this.findPuddleAt(this.player.x, this.player.z)) {
            if (this.driveDustAccum >= 0.095) {
              this.driveDustAccum = 0;
              this.emitVehicleSplash(this.player.x, this.player.z, dv.group.rotation.y, this.vehicleSpeed, dv.type === 'car' ? 1.7 : 1.1, true);
            }
          } else if (absSpd > 3.5 && this.driveDustAccum >= 0.14) {
            this.driveDustAccum = 0;
            this.spawnBurst(
              this.player.x - fwdX * 1.4 + (Math.random() - 0.5) * 0.7,
              0.18,
              this.player.z - fwdZ * 1.4 + (Math.random() - 0.5) * 0.7,
              -fwdX * 0.8 + (Math.random() - 0.5) * 0.5,
              0.6 + Math.random() * 0.45,
              -fwdZ * 0.8 + (Math.random() - 0.5) * 0.5,
              'dust',
              1.1,
              0.52
            );
          }
        }

        // Subtle dynamic FOV cue when driving fast
        const targetFov = 62 + Math.min(10, Math.abs(this.vehicleSpeed) * 0.65);
        if (Math.abs(this.camera.fov - targetFov) > 0.1) {
          this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
          this.camera.updateProjectionMatrix();
        }

        if (this.thirdPerson) {
          const backDist = dv.type === 'car' ? 6.0 : 5.0;
          const camH = dv.type === 'car' ? 3.2 : 2.85;
          _camDesired.set(this.player.x - fwdX * backDist, camH, this.player.z - fwdZ * backDist);
          this.camera.position.lerp(_camDesired, 1 - Math.exp(-9 * dt));
          _lookTarget.set(this.player.x + fwdX * 4.5, 1.35, this.player.z + fwdZ * 4.5);
          this.camera.lookAt(_lookTarget);
        } else {
          // Clear windshield / cockpit view positioned slightly ahead of roof pillar
          const fwdOff = dv.type === 'car' ? 0.95 : dv.type === 'auto' ? 0.65 : 0.25;
          const eyeH = dv.type === 'car' ? 1.48 : dv.type === 'auto' ? 1.42 : 1.72;
          this.camera.position.set(this.player.x + fwdX * fwdOff, eyeH, this.player.z + fwdZ * fwdOff);
          this.camera.rotation.set(this.player.pitch * 0.35, this.player.yaw, 0);
        }
      } else {
        const turnInput = (this.keys.q ? 1 : 0) - (this.keys.r ? 1 : 0);
        if (turnInput !== 0) {
          this.targetYaw = null;
          this.player.yaw += turnInput * dt * 2.1;
        }
        if (this.targetYaw !== null && this.targetYawTimer > 0) {
          this.targetYawTimer -= dt;
          let diff = this.targetYaw - this.player.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.player.yaw += diff * (1 - Math.exp(-10 * dt));
          if (Math.abs(diff) < 0.03 || this.targetYawTimer <= 0) this.targetYaw = null;
        } else if (!this.looking) {
          this.player.yaw += this.lookVel.yaw * Math.pow(0.06, dt);
          this.player.pitch = THREE.MathUtils.clamp(this.player.pitch + this.lookVel.pitch * Math.pow(0.06, dt), -0.55, 0.55);
          this.lookVel.yaw *= Math.pow(0.04, dt);
          this.lookVel.pitch *= Math.pow(0.04, dt);
        }

        const sprint = this.keys.shift ? 1.35 : 1.0;
        const maxSpeed = 7.8 * sprint;
        const sinY = Math.sin(this.player.yaw);
        const cosY = Math.cos(this.player.yaw);
        const wishX = (-sinY * forwardInput + cosY * sideInput) * maxSpeed;
        const wishZ = (-cosY * forwardInput - sinY * sideInput) * maxSpeed;
        const accelRate = Math.abs(forwardInput) + Math.abs(sideInput) > 0.05 ? 12 : 9;
        const blend = 1 - Math.exp(-accelRate * dt);
        this.vel.x += (wishX - this.vel.x) * blend;
        this.vel.z += (wishZ - this.vel.z) * blend;

        const candX = this.player.x + this.vel.x * dt;
        const candZ = THREE.MathUtils.clamp(this.player.z + this.vel.z * dt, -26, 98);

        // Allow Mummy to walk right through the open doorway into any of the 4 Kiryana shops!
        const currentlyInside = this.insideShopId ? VENDORS.find((v) => v.id === this.insideShopId) ?? null : null;
        if (currentlyInside) {
          const shopSide = currentlyInside.side;
          const absX = candX * shopSide;
          if (absX <= 4.35) {
            // Stepped back out onto the road
            this.insideShopId = null;
            this.player.x = THREE.MathUtils.clamp(candX, -4.4, 4.4);
            this.player.z = candZ;
          } else if (absX < 5.65) {
            // Passing back through the open doorway
            this.player.x = candX;
            this.player.z = THREE.MathUtils.clamp(candZ, currentlyInside.z - 1.25, currentlyInside.z + 1.25);
          } else {
            // Free to browse inside the shop room right up to the shelves & counter!
            this.player.x = shopSide * Math.min(8.2, Math.max(5.65, absX));
            this.player.z = THREE.MathUtils.clamp(candZ, currentlyInside.z - 2.05, currentlyInside.z + 2.05);
          }
        } else {
          // Check if stepping into any Kiryana shop doorway
          let enteredShop: VendorConfig | null = null;
          if (Math.abs(candX) > 4.4) {
            for (const v of VENDORS) {
              if (v.zone !== 'kiryana') continue;
              if (Math.sign(candX) === v.side && Math.abs(candZ - v.z) < 1.32) {
                enteredShop = v;
                break;
              }
            }
          }
          if (enteredShop) {
            this.player.x = enteredShop.side * Math.min(8.2, Math.abs(candX));
            this.player.z = THREE.MathUtils.clamp(candZ, enteredShop.z - 1.25, enteredShop.z + 1.25);
            if (Math.abs(this.player.x) > 5.05) {
              this.insideShopId = enteredShop.id;
              this.showChatter(`Entered ${enteredShop.stallTitle}! Walk up to the counter to bargain.`);
            }
          } else {
            this.player.x = THREE.MathUtils.clamp(candX, -4.4, 4.4);
            this.player.z = candZ;
          }
        }

        const speedMag = Math.hypot(this.vel.x, this.vel.z);
        const moving = speedMag > 0.2;
        if (moving) this.bobTime += dt * (8 + speedMag * 0.45);
        const bob = moving ? Math.sin(this.bobTime) * 0.048 : 0;

        this.mummyMesh.position.set(this.player.x, 0, this.player.z);
        this.mummyMesh.rotation.y = this.player.yaw + Math.PI;
        this.contactShadow.visible = this.thirdPerson;
        this.contactShadow.position.set(this.player.x, 0.04, this.player.z);

        if (moving) {
          const swing = Math.sin(this.bobTime);
          const curSign = swing >= 0 ? 1 : -1;
          if (curSign !== this.stepSign) {
            this.stepSign = curSign;
            const side = curSign * 0.18;
            const fx = this.player.x + Math.cos(this.player.yaw) * side;
            const fz = this.player.z - Math.sin(this.player.yaw) * side;
            const inPuddle = Boolean(this.findPuddleAt(fx, fz));
            if (inPuddle) {
              for (let k = 0; k < 4; k++) {
                this.spawnBurst(
                  fx,
                  0.1,
                  fz,
                  (Math.random() - 0.5) * 2.1,
                  1.5 + Math.random() * 1.4,
                  (Math.random() - 0.5) * 2.1,
                  'splash',
                  0.65,
                  0.36
                );
              }
              this.spawnRipple(fx, fz, 0.35, 1.9, 0.5);
            } else {
              for (let k = 0; k < 2; k++) {
                this.spawnBurst(
                  fx + (Math.random() - 0.5) * 0.16,
                  0.1,
                  fz + (Math.random() - 0.5) * 0.16,
                  (Math.random() - 0.5) * 0.55,
                  0.45 + Math.random() * 0.35,
                  (Math.random() - 0.5) * 0.55,
                  'dust',
                  0.65,
                  0.42
                );
              }
            }
            this.audio.playStep(inPuddle);
          }

          const legSwing = swing * 0.42;
          this.mLeftLeg.rotation.x = legSwing;
          this.mRightLeg.rotation.x = -legSwing;
          this.mLeftArm.rotation.x = -legSwing * 0.7;
          this.mRightArm.rotation.x = legSwing * 0.4;
          this.thirdPersonThaila.rotation.z = Math.sin(this.bobTime * 0.5) * 0.14;
          this.fpThaila.position.set(
            0.46 + Math.cos(this.bobTime * 0.5) * 0.02,
            -0.38 + Math.abs(Math.sin(this.bobTime)) * 0.032,
            -0.78
          );
          this.fpThaila.rotation.z = 0.06 + Math.sin(this.bobTime * 0.5) * 0.08;
        } else {
          this.mLeftLeg.rotation.x = this.mRightLeg.rotation.x = this.mLeftArm.rotation.x = this.mRightArm.rotation.x = 0;
          this.thirdPersonThaila.rotation.z *= 0.85;
          this.fpThaila.position.set(0.46, -0.38, -0.78);
          this.fpThaila.rotation.z = 0.06;
        }

        if (Math.abs(this.camera.fov - 62) > 0.1) {
          this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 62, 6, dt);
          this.camera.updateProjectionMatrix();
        }

        if (this.thirdPerson) {
          const inShop = this.insideShopId !== null;
          const camDist = inShop ? 2.45 : 4.6;
          const camHeight = inShop ? 2.15 : 2.65 - Math.sin(this.player.pitch) * 1.4;
          _camDesired.set(
            this.player.x + Math.sin(this.player.yaw) * camDist,
            Math.max(1.2, camHeight),
            this.player.z + Math.cos(this.player.yaw) * camDist
          );
          if (inShop) {
            const shop = VENDORS.find((v) => v.id === this.insideShopId);
            if (shop) {
              // Keep 3rd-person camera tucked cleanly inside the shop walls
              _camDesired.z = THREE.MathUtils.clamp(_camDesired.z, shop.z - 2.1, shop.z + 2.1);
            }
          }
          this.camera.position.lerp(_camDesired, 1 - Math.exp(-11 * dt));
          _lookTarget.set(this.player.x, inShop ? 1.42 : 1.38, this.player.z);
          this.camera.lookAt(_lookTarget);
        } else {
          const inShop = this.insideShopId !== null;
          this.camera.position.set(this.player.x, (inShop ? this.player.eyeY + 0.08 : this.player.eyeY) + bob, this.player.z);
          this.camera.rotation.set(this.player.pitch, this.player.yaw, 0);
        }
      }
    }

    // Move non-driven traffic vehicles along the extended market + colony lane
    const doTrafficSplash = this.fxSplashAccum >= 0.14;
    if (doTrafficSplash) this.fxSplashAccum = 0;

    for (const mv of this.movingVehicles) {
      if (mv === this.drivingVehicle || mv === this.rideProp || mv.speed === 0) continue;
      // Only ease slightly when Mummy stands right next to that vehicle's lane
      const dz = Math.abs(this.player.z - mv.group.position.z);
      const dx = Math.abs(this.player.x - mv.group.position.x);
      const nearMummy = !this.drivingVehicle && dz < 4.5 && dx < 2.2;
      const step = mv.speed * (nearMummy ? 0.6 : 1) * dt;
      mv.group.position.z += step;
      if (mv.speed > 0 && mv.group.position.z > 98) mv.group.position.z = -24;
      if (mv.speed < 0 && mv.group.position.z < -26) mv.group.position.z = 96;
      for (const w of mv.wheels) w.rotation.x += step * 2.2;

      if (doTrafficSplash && this.findPuddleAt(mv.group.position.x, mv.group.position.z)) {
        this.emitVehicleSplash(
          mv.group.position.x,
          mv.group.position.z,
          mv.speed >= 0 ? 0 : Math.PI,
          mv.speed,
          mv.type === 'car' ? 1.7 : 1.05,
          false
        );
      }
    }

    // Animate subtle buzzing flies around the 3 overflowing trash bins
    for (let i = 0; i < this.flyActors.length; i++) {
      const f = this.flyActors[i];
      const t = now * 0.001 * f.speed + f.phase;
      f.group.position.set(
        f.cx + Math.cos(t) * f.rx,
        f.cy + Math.sin(t * 2.3) * 0.16,
        f.cz + Math.sin(t * 1.4) * f.rz
      );
      f.group.rotation.y = Math.atan2(-Math.sin(t) * f.rx, Math.cos(t * 1.4) * f.rz * 1.4);
      const flap = Math.sin(now * 0.07 + f.phase) * 0.55;
      f.leftWing.rotation.z = flap;
      f.rightWing.rotation.z = -flap;
    }

    // Update pooled dust/splash particles & puddle ripple rings
    for (let i = 0; i < this.burstPool.length; i++) {
      const p = this.burstPool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const k = p.life / p.maxLife;
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.03, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(THREE.MathUtils.lerp(p.startScale, p.endScale, k));
      p.mat.opacity = p.baseOpacity * (1 - k);
    }

    for (let i = 0; i < this.ripplePool.length; i++) {
      const r = this.ripplePool[i];
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const k = r.life / r.maxLife;
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, k));
      r.mat.opacity = r.baseOpacity * (1 - k);
    }

    // Periodic ambient chatter from nearby stall vendor
    if (this.chatterTimeout > 0) {
      this.chatterTimeout -= dt;
      if (this.chatterTimeout <= 0) {
        this.chatterText = null;
      }
    }
    this.chatterTimer += dt;
    const nearV = this.nearestVendor();
    if (this.chatterTimer > 6.5 && nearV && !this.modalOpen && !this.drivingVehicle && !this.boughtItems.has(nearV.id)) {
      this.chatterTimer = 0;
      this.showChatter(`${nearV.emoji} ${nearV.name}: "${nearV.callout}"`);
    }

    // Emit HUD snapshot ~8 times per second for crisp UI without React churn
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.12) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.clearTimeout(this.flashTimeoutId);

    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    this.texturesToDispose.forEach((t) => t.dispose());
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.rainGeo?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
