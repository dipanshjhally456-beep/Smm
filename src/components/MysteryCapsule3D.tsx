import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type CapsuleStage = 'idle' | 'shaking' | 'revealed';

interface MysteryCapsule3DProps {
  stage: CapsuleStage;
  className?: string;
}

const _vec3 = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createMicroBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 2) {
      const shade = 122 + Math.round(Math.sin(y * 0.45) * 14);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 128, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(6, 78, 59, 0.28)');
    grad.addColorStop(0.6, 'rgba(6, 78, 59, 0.10)');
    grad.addColorStop(1, 'rgba(6, 78, 59, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Composite 8-part procedural Three.js Mystery GOD TOKEN Capsule:
 * - Studio PBR lighting (ACESFilmicToneMapping + RoomEnvironment PMREM + warm key / cool hemisphere)
 * - Software WebGL detection + afterDraw() frame pacing for smooth headless & VDI performance
 * - Stable ref container mount with full GPU resource disposal on unmount
 */
export const MysteryCapsule3D: React.FC<MysteryCapsule3DProps> = ({
  stage,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<CapsuleStage>(stage);

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(160, container.clientWidth || 240);
    const height = Math.max(140, container.clientHeight || 160);

    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0, 1.55, 5.45);
    camera.lookAt(0, 0.72, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.setClearColor(0x000000, 0);
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    // Warm key light + cool sky/ground HemisphereLight contrast
    const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0xe7e2d8, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.0);
    keyLight.position.set(3.2, 5.4, 3.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(512, 512);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -2.5;
      keyLight.shadow.camera.right = 2.5;
      keyLight.shadow.camera.top = 2.5;
      keyLight.shadow.camera.bottom = -2.5;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6ee7b7, 0.85);
    rimLight.position.set(-3.0, 2.2, -2.5);
    scene.add(rimLight);

    // Procedural materials with >= 0.25 roughness delta across adjacent parts
    const bumpTex = createMicroBumpTexture();
    const shadowTex = createContactShadowTexture();

    const emeraldLacquerMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#059669'),
      metalness: 0.15,
      roughness: 0.16,
      clearcoat: 0.95,
      clearcoatRoughness: 0.12,
    });
    const porcelainMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FDFCF9'),
      metalness: 0.04,
      roughness: 0.62,
      bumpMap: bumpTex,
      bumpScale: 0.008,
    });
    const brushedGoldMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#D99B26'),
      metalness: 0.92,
      roughness: 0.24,
      bumpMap: bumpTex,
      bumpScale: 0.012,
    });
    const coralSparkMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#EA580C'),
      metalness: 0.25,
      roughness: 0.3,
      emissive: new THREE.Color('#EA580C'),
      emissiveIntensity: 0.18,
    });

    // Grounded Contact Shadow Disc
    const contactGeo = new THREE.CircleGeometry(1.18, 32);
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    });
    const contactPlane = new THREE.Mesh(contactGeo, contactMat);
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.015;
    scene.add(contactPlane);

    // Composite 8-Part Procedural Mystery Capsule Assembly (bottom-center pivoted at y=0)
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Part 1: Stepped Porcelain Pedestal Plinth (LatheGeometry)
    const plinthPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.82, 0),
      new THREE.Vector2(0.82, 0.1),
      new THREE.Vector2(0.68, 0.18),
      new THREE.Vector2(0.56, 0.18),
      new THREE.Vector2(0.01, 0.18),
    ];
    const plinthGeo = new THREE.LatheGeometry(plinthPts, 32);
    const plinthMesh = new THREE.Mesh(plinthGeo, porcelainMat);
    plinthMesh.receiveShadow = !isSoftwareGl;
    rootGroup.add(plinthMesh);

    // Part 2: Brushed Gold Base Trim Ring
    const baseRingGeo = new THREE.TorusGeometry(0.69, 0.032, 12, 36);
    const baseRingMesh = new THREE.Mesh(baseRingGeo, brushedGoldMat);
    baseRingMesh.rotation.x = Math.PI / 2;
    baseRingMesh.position.y = 0.17;
    rootGroup.add(baseRingMesh);

    // Floating Capsule Assembly
    const capsuleGroup = new THREE.Group();
    capsuleGroup.position.y = 0.95;
    rootGroup.add(capsuleGroup);

    // Part 3: Lower Emerald Shell Hemisphere
    const lowerDomeGeo = new THREE.SphereGeometry(0.66, 28, 18, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    const lowerDomeMesh = new THREE.Mesh(lowerDomeGeo, emeraldLacquerMat);
    lowerDomeMesh.castShadow = !isSoftwareGl;
    capsuleGroup.add(lowerDomeMesh);

    // Part 4: Lower Porcelain Mid-Body Band
    const lowerBandGeo = new THREE.CylinderGeometry(0.66, 0.66, 0.2, 28, 1, false);
    const lowerBandMesh = new THREE.Mesh(lowerBandGeo, porcelainMat);
    lowerBandMesh.position.y = -0.02;
    capsuleGroup.add(lowerBandMesh);

    // Part 5: Brushed Gold Equatorial Lock Ring
    const lockRingGeo = new THREE.TorusGeometry(0.69, 0.055, 14, 40);
    const lockRingMesh = new THREE.Mesh(lockRingGeo, brushedGoldMat);
    lockRingMesh.rotation.x = Math.PI / 2;
    lockRingMesh.position.y = 0.08;
    capsuleGroup.add(lockRingMesh);

    // Part 6: Coral Spark Front Clasp Diamond (ExtrudeGeometry with bevels)
    const sparkShape = new THREE.Shape();
    sparkShape.moveTo(0, 0.17);
    sparkShape.quadraticCurveTo(0.035, 0.035, 0.17, 0);
    sparkShape.quadraticCurveTo(0.035, -0.035, 0, -0.17);
    sparkShape.quadraticCurveTo(-0.035, -0.035, -0.17, 0);
    sparkShape.quadraticCurveTo(-0.035, 0.035, 0, 0.17);
    const sparkGeo = new THREE.ExtrudeGeometry(sparkShape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.015,
      bevelThickness: 0.015,
    });
    sparkGeo.center();
    const sparkMesh = new THREE.Mesh(sparkGeo, coralSparkMat);
    sparkMesh.position.set(0, 0.08, 0.72);
    capsuleGroup.add(sparkMesh);

    // Part 7: Upper Emerald Lacquer Lid (separates smoothly on Stage 3 Reveal!)
    const upperLidGroup = new THREE.Group();
    upperLidGroup.position.y = 0.08;
    capsuleGroup.add(upperLidGroup);

    const upperDomeGeo = new THREE.SphereGeometry(0.66, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2);
    const upperDomeMesh = new THREE.Mesh(upperDomeGeo, emeraldLacquerMat);
    upperDomeMesh.castShadow = !isSoftwareGl;
    upperLidGroup.add(upperDomeMesh);

    const finialGeo = new THREE.CylinderGeometry(0.08, 0.16, 0.14, 20);
    const finialMesh = new THREE.Mesh(finialGeo, brushedGoldMat);
    finialMesh.position.y = 0.69;
    upperLidGroup.add(finialMesh);

    // Part 8: Inner Gleaming Gold GOD TOKEN Coin (rises out on Stage 3!)
    const coinGroup = new THREE.Group();
    coinGroup.position.y = 0.06;
    capsuleGroup.add(coinGroup);

    const coinGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.075, 28);
    const coinMesh = new THREE.Mesh(coinGeo, brushedGoldMat);
    coinMesh.rotation.x = Math.PI / 2;
    coinGroup.add(coinMesh);

    const coinCenterSpark = new THREE.Mesh(sparkGeo, coralSparkMat);
    coinCenterSpark.scale.setScalar(0.8);
    coinCenterSpark.position.z = 0.05;
    coinGroup.add(coinCenterSpark);

    const geometries: THREE.BufferGeometry[] = [
      contactGeo,
      plinthGeo,
      baseRingGeo,
      lowerDomeGeo,
      lowerBandGeo,
      lockRingGeo,
      sparkGeo,
      upperDomeGeo,
      finialGeo,
      coinGeo,
    ];
    const materials: THREE.Material[] = [
      emeraldLacquerMat,
      porcelainMat,
      brushedGoldMat,
      coralSparkMat,
      contactMat,
    ];

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const currentStage = stageRef.current;

      if (currentStage === 'shaking') {
        capsuleGroup.position.x = Math.sin(elapsed * 48) * 0.11;
        capsuleGroup.position.y = 0.98 + Math.cos(elapsed * 40) * 0.06;
        capsuleGroup.rotation.z = Math.sin(elapsed * 42) * 0.16;
        capsuleGroup.rotation.y += dt * 3.4;
      } else {
        capsuleGroup.position.x = THREE.MathUtils.damp(capsuleGroup.position.x, 0, 8, dt);
        capsuleGroup.position.y = THREE.MathUtils.damp(
          capsuleGroup.position.y,
          0.95 + Math.sin(elapsed * 2.1) * 0.06,
          6,
          dt,
        );
        capsuleGroup.rotation.z = THREE.MathUtils.damp(capsuleGroup.rotation.z, 0, 8, dt);
        capsuleGroup.rotation.y += dt * (currentStage === 'revealed' ? 1.1 : 0.65);
      }

      const targetLidY = currentStage === 'revealed' ? 0.64 : 0.08;
      const targetLidTilt = currentStage === 'revealed' ? -0.35 : 0;
      const targetCoinY = currentStage === 'revealed' ? 0.34 + Math.sin(elapsed * 3.2) * 0.04 : 0.02;
      const targetCoinScale = currentStage === 'revealed' ? 1.05 : 0.45;

      upperLidGroup.position.y = THREE.MathUtils.damp(upperLidGroup.position.y, targetLidY, 7, dt);
      upperLidGroup.rotation.x = THREE.MathUtils.damp(upperLidGroup.rotation.x, targetLidTilt, 7, dt);
      coinGroup.position.y = THREE.MathUtils.damp(coinGroup.position.y, targetCoinY, 7, dt);
      coinGroup.rotation.y += dt * (currentStage === 'revealed' ? 2.4 : 0.5);
      _vec3.set(targetCoinScale, targetCoinScale, targetCoinScale);
      coinGroup.scale.lerp(_vec3, 1 - Math.exp(-7 * dt));

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    const handleResize = () => {
      if (!container || disposed) return;
      const w = Math.max(160, container.clientWidth);
      const h = Math.max(140, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      bumpTex.dispose();
      shadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="mystery-capsule-3d"
      data-stage={stage}
      className={`w-full h-52 sm:h-56 rounded-2xl overflow-hidden bg-transparent ${className}`}
      aria-label="Interactive 3D Mystery GOD TOKEN Capsule"
    />
  );
};
