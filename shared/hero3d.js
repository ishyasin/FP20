// FP10 Manager 4 by ED&G™ — 3D backdrop for the sign-in and sign-up pages.
// Teal and green crystals orbit a glowing core. Uses three.js r128.
(function () {
  if (typeof THREE === 'undefined') return;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.getElementById('scene');
  if (!canvas) return;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { renderer = null; }
  if (renderer) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0b1630, 0.045);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 0, 14);
    const group = new THREE.Group();
    scene.add(group);

    scene.add(new THREE.AmbientLight(0x6f8fb8, 0.55));
    const key = new THREE.PointLight(0x7fd6de, 2.2, 40); key.position.set(4, 3, 6); scene.add(key);
    const rim = new THREE.PointLight(0x4caf50, 1.6, 40); rim.position.set(-6, -4, 2); scene.add(rim);

    // Core: wireframe icosahedron with a softly glowing heart
    const core = new THREE.Group(); group.add(core);
    const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9, 1), new THREE.MeshBasicMaterial({ color: 0x7fd6de, wireframe: true, transparent: true, opacity: 0.55 }));
    const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 0), new THREE.MeshStandardMaterial({ color: 0x12a0ad, emissive: 0x0a6f7a, emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.25, flatShading: true }));
    core.add(ico, inner);
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(127,214,222,.9)'); r.addColorStop(.4, 'rgba(18,160,173,.35)'); r.addColorStop(1, 'rgba(18,160,173,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    halo.scale.set(9, 9, 1); core.add(halo);

    // Crystals: instanced tetrahedra in ED&G colours on tilted orbits
    const N = innerWidth < 700 ? 220 : 520;
    const shard = new THREE.TetrahedronGeometry(0.28, 0);
    const mat = new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.35, flatShading: true, vertexColors: false });
    const mesh = new THREE.InstancedMesh(shard, mat, N);
    group.add(mesh);
    const palette = [new THREE.Color(0x12a0ad), new THREE.Color(0x4caf50), new THREE.Color(0x7fd6de), new THREE.Color(0x2b6a2e), new THREE.Color(0xe6f6f8)];
    const P = [];
    for (let i = 0; i < N; i++) {
      const ring = Math.random();
      P.push({
        r: 3.2 + ring * 7.5 + Math.random() * 0.8,
        a: Math.random() * Math.PI * 2,
        y: (Math.random() - 0.5) * (1.5 + ring * 5),
        s: (0.25 + Math.random() * 0.6) * (1.3 - ring * 0.6),
        sp: (0.04 + Math.random() * 0.08) * (1.2 - ring * 0.6),
        rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rs: 0.3 + Math.random() * 1.2,
        tw: Math.random() * Math.PI * 2,
        c: palette[(Math.random() * palette.length) | 0],
      });
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), col = new THREE.Color();
    group.rotation.x = 0.35; group.rotation.z = -0.18;

    // Dust: drifting points
    const D = innerWidth < 700 ? 500 : 1400;
    const dg = new THREE.BufferGeometry(), dp = new Float32Array(D * 3);
    for (let i = 0; i < D; i++) { dp[i * 3] = (Math.random() - 0.5) * 40; dp[i * 3 + 1] = (Math.random() - 0.5) * 24; dp[i * 3 + 2] = (Math.random() - 0.5) * 30; }
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0x7fd6de, size: 0.05, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(dust);

    // Layout: core sits behind the left half on wide screens
    function size() {
      const w = innerWidth, h = innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      group.position.x = w > 900 ? 1.6 : 2.2;
      group.position.y = w > 900 ? 0.3 : 4.2;
    }
    const ro = new ResizeObserver(size); ro.observe(document.body); size();

    let mx = 0, my = 0;
    addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });

    const clock = new THREE.Clock();
    function frame() {
      const t = clock.getElapsedTime();
      core.rotation.y = t * 0.25; core.rotation.x = t * 0.12;
      inner.rotation.y = -t * 0.5;
      halo.material.opacity = 0.75 + Math.sin(t * 1.6) * 0.2;
      for (let i = 0; i < N; i++) {
        const p = P[i];
        const a = p.a + t * p.sp;
        pos.set(Math.cos(a) * p.r, p.y + Math.sin(t * 0.6 + p.tw) * 0.25, Math.sin(a) * p.r);
        p.rot.x += 0.004 * p.rs; p.rot.y += 0.006 * p.rs;
        q.setFromEuler(p.rot);
        scl.setScalar(p.s);
        m4.compose(pos, q, scl);
        mesh.setMatrixAt(i, m4);
        const shine = 0.55 + 0.45 * Math.max(0, Math.sin(t * 1.3 + p.tw)) ** 6 * 2.2;
        col.copy(p.c).multiplyScalar(shine);
        mesh.setColorAt(i, col);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      dust.rotation.y = t * 0.015; dust.position.y = Math.sin(t * 0.2) * 0.4;
      camera.position.x += (mx * 2.4 - camera.position.x) * 0.04;
      camera.position.y += (-my * 1.6 - camera.position.y) * 0.04;
      camera.lookAt(group.position.x * 0.3, group.position.y * 0.2, 0);
      key.position.x = Math.cos(t * 0.4) * 6; key.position.z = Math.sin(t * 0.4) * 6;
      renderer.render(scene, camera);
    }
    if (reduce) frame();
    else renderer.setAnimationLoop(() => { if (!document.hidden) frame(); });
  }
})();
