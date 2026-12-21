(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' }) || canvas.getContext('experimental-webgl');
  const byId = id => document.getElementById(id);
  const hud = byId('hud');
  const menu = byId('menu');
  const story = byId('story');
  const complete = byId('mission-complete');
  const gameOver = byId('game-over');
  const toast = byId('toast');
  const keys = { accelerate: false, brake: false, left: false, right: false, drift: false, wheelie: false };
  const VIEW_WIDTH = 960;
  const VIEW_HEIGHT = 540;
  const missions = [
    {
      title: 'Accident sur l’autoroute',
      story: 'Une voiture a heurte une barrière sur l’autoroute. Une personne est blessée. Malik doit arriver rapidement, la récupérer et l’emmener au point de secours.',
      victim: { x: 0, z: 260 },
      dropoff: { x: 0, z: 650 },
      pursuers: 0,
      timeLimit: 0,
      reward: 500
    },
    {
      title: 'La poursuite',
      story: 'Après avoir secouru un témoin, des individus veulent l’empêcher de partir. Malik doit transporter le témoin jusqu’aux secours tout en évitant les poursuivants.',
      victim: { x: -4, z: 320 },
      dropoff: { x: 4, z: 760 },
      pursuers: 3,
      timeLimit: 0,
      reward: 700
    },
    {
      title: 'Sauvetage sous pression',
      story: 'Une personne est retenue dans une zone dangereuse. Malik doit atteindre la victime, la récupérer et s’échapper avec les poursuivants sur ses traces.',
      victim: { x: 5, z: 380 },
      dropoff: { x: -5, z: 850 },
      pursuers: 4,
      timeLimit: 0,
      reward: 900
    },
    {
      title: 'Course contre la montre',
      story: 'Un blessé doit rejoindre un centre médical avant la fin du compte à rebours. Chaque seconde compte pour Malik.',
      victim: { x: 0, z: 300 },
      dropoff: { x: 0, z: 700 },
      pursuers: 2,
      timeLimit: 75,
      reward: 1200
    }
  ];
  let state = 'menu';
  let missionIndex = 0;
  let mission = missions[0];
  let missionStage = 'toVictim';
  let storyMissionIndex = 0;
  let missionTime = 0;
  let visualTime = 0;
  let timeLeft = 0;
  let toastUntil = 0;
  let lastFrame = 0;
  let player = null;
  let traffic = [];
  let pursuers = [];
  let profile = loadProfile();
  let renderer = null;
  let audio = null;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;

  function seededRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  const fxRandom = seededRandom(99);

  function hash(value) {
    const result = Math.sin(value * 127.1) * 43758.5453;
    return result - Math.floor(result);
  }

  function defaultProfile() {
    return { money: 0, engine: 0, armor: 0, bike: 'DR300' };
  }

  function loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem('last-rider-profile'));
      if (saved && typeof saved === 'object') return Object.assign(defaultProfile(), saved);
    } catch {}
    return defaultProfile();
  }

  function saveProfile() {
    try { localStorage.setItem('last-rider-profile', JSON.stringify(profile)); } catch {}
  }

  function maxHealth() {
    return 100 + profile.armor * 25;
  }

  function maxSpeed() {
    return 42 + profile.engine * 4 + (profile.bike === 'DR500' ? 6 : 0);
  }

  function createPlayer() {
    return { x: 0, z: 0, vx: 0, vz: 0, heading: 0, speed: 0, health: maxHealth(), invulnerable: 0, wheelie: false };
  }

  function createTraffic() {
    const random = seededRandom(31);
    const colors = [[0.65, 0.12, 0.12], [0.15, 0.35, 0.65], [0.75, 0.65, 0.2], [0.25, 0.45, 0.3], [0.5, 0.5, 0.55]];
    return Array.from({ length: 9 }, () => ({
      x: [-6, 0, 6][Math.floor(random() * 3)],
      z: 60 + random() * 260,
      speed: 10 + random() * 10,
      color: colors[Math.floor(random() * colors.length)]
    }));
  }

  function mat4Identity() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let column = 0; column < 4; column++) {
      for (let row = 0; row < 4; row++) {
        out[column * 4 + row] = a[row] * b[column * 4] + a[4 + row] * b[column * 4 + 1] + a[8 + row] * b[column * 4 + 2] + a[12 + row] * b[column * 4 + 3];
      }
    }
    return out;
  }

  function mat3Multiply(a, b) {
    const out = new Float32Array(9);
    for (let column = 0; column < 3; column++) {
      for (let row = 0; row < 3; row++) {
        out[column * 3 + row] = a[row] * b[column * 3] + a[3 + row] * b[column * 3 + 1] + a[6 + row] * b[column * 3 + 2];
      }
    }
    return out;
  }

  function mat4Translation(x, y, z) {
    const out = mat4Identity();
    out[12] = x;
    out[13] = y;
    out[14] = z;
    return out;
  }

  function mat4Scaling(x, y, z) {
    const out = mat4Identity();
    out[0] = x;
    out[5] = y;
    out[10] = z;
    return out;
  }

  function mat4RotationX(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
  }

  function mat4RotationY(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  }

  function mat4RotationZ(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }

  function compose(position, rotation, scale) {
    const sx = Math.max(0.0001, scale[0]);
    const sy = Math.max(0.0001, scale[1]);
    const sz = Math.max(0.0001, scale[2]);
    const rotationY = mat4RotationY(rotation[1] || 0);
    const rotationX = mat4RotationX(rotation[0] || 0);
    const rotationZ = mat4RotationZ(rotation[2] || 0);
    const rotationMatrix = mat4Multiply(rotationY, mat4Multiply(rotationX, rotationZ));
    const model = mat4Multiply(mat4Translation(position[0], position[1], position[2]), mat4Multiply(rotationMatrix, mat4Scaling(sx, sy, sz)));
    const normal = new Float32Array(9);
    const scales = [sx, sy, sz];
    for (let column = 0; column < 3; column++) {
      for (let row = 0; row < 3; row++) normal[column * 3 + row] = rotationMatrix[row + column * 4] / scales[column];
    }
    return { model, normal };
  }

  function mat4Perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  function mat4LookAt(eye, center, up) {
    const zx = eye[0] - center[0];
    const zy = eye[1] - center[1];
    const zz = eye[2] - center[2];
    const zLength = Math.hypot(zx, zy, zz) || 1;
    const z = [zx / zLength, zy / zLength, zz / zLength];
    const xRaw = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]];
    const xLength = Math.hypot(xRaw[0], xRaw[1], xRaw[2]) || 1;
    const x = [xRaw[0] / xLength, xRaw[1] / xLength, xRaw[2] / xLength];
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
      -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
      -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]), 1
    ]);
  }

  function cubeData() {
    const faces = [
      { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
      { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
      { n: [-1, 0, 0], v: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
      { n: [1, 0, 0], v: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
      { n: [0, 1, 0], v: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
      { n: [0, -1, 0], v: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] }
    ];
    const vertices = [];
    const indices = [];
    faces.forEach((face, faceIndex) => {
      face.v.forEach(vertex => vertices.push(...vertex, ...face.n));
      const offset = faceIndex * 4;
      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    });
    return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
  }

  function cylinderData(segments = 12) {
    const vertices = [];
    const indices = [];
    for (let i = 0; i < segments; i++) {
      const a = i / segments * Math.PI * 2;
      const b = (i + 1) / segments * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const cb = Math.cos(b);
      const sb = Math.sin(b);
      const base = vertices.length / 6;
      vertices.push(ca, -0.5, sa, ca, 0, sa, cb, -0.5, sb, cb, 0, sb, ca, 0.5, sa, ca, 0, sa, cb, 0.5, sb, cb, 0, sb);
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3, base + 1, base + 3, base + 4, base + 4, base + 3, base + 5);
    }
    for (const top of [false, true]) {
      const y = top ? 0.5 : -0.5;
      const ny = top ? 1 : -1;
      const center = vertices.length / 6;
      vertices.push(0, y, 0, 0, ny, 0);
      const start = vertices.length / 6;
      for (let i = 0; i < segments; i++) {
        const angle = i / segments * Math.PI * 2;
        vertices.push(Math.cos(angle), y, Math.sin(angle), 0, ny, 0);
      }
      for (let i = 0; i < segments; i++) {
        const next = (i + 1) % segments;
        if (top) indices.push(center, start + i, start + next);
        else indices.push(center, start + next, start + i);
      }
    }
    return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
  }

  function sphereData(segments = 8, rings = 6) {
    const vertices = [];
    const indices = [];
    for (let y = 0; y <= rings; y++) {
      const phi = y / rings * Math.PI;
      for (let x = 0; x <= segments; x++) {
        const theta = x / segments * Math.PI * 2;
        const px = Math.sin(phi) * Math.cos(theta);
        const py = Math.cos(phi);
        const pz = Math.sin(phi) * Math.sin(theta);
        vertices.push(px, py, pz, px, py, pz);
      }
    }
    for (let y = 0; y < rings; y++) {
      for (let x = 0; x < segments; x++) {
        const a = y * (segments + 1) + x;
        const b = a + segments + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
  }

  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    uniform mat4 uProjection;
    uniform mat4 uView;
    uniform mat4 uModel;
    uniform mat3 uNormalMatrix;
    varying vec3 vNormal;
    varying vec3 vWorld;
    void main() {
      vec4 world = uModel * vec4(aPosition, 1.0);
      vWorld = world.xyz;
      vNormal = normalize(uNormalMatrix * aNormal);
      gl_Position = uProjection * uView * world;
    }
  `;

  const fragmentSource = `
    precision mediump float;
    varying vec3 vNormal;
    varying vec3 vWorld;
    uniform vec3 uColor;
    uniform vec3 uLightDir;
    uniform vec3 uCameraPos;
    uniform float uAlpha;
    uniform float uUnlit;
    void main() {
      if (uUnlit > 0.5) {
        gl_FragColor = vec4(uColor, uAlpha);
        return;
      }
      vec3 normal = normalize(vNormal);
      vec3 light = normalize(-uLightDir);
      float diffuse = max(dot(normal, light), 0.0);
      vec3 viewDirection = normalize(uCameraPos - vWorld);
      vec3 halfDirection = normalize(light + viewDirection);
      float specular = pow(max(dot(normal, halfDirection), 0.0), 28.0) * 0.22;
      vec3 color = uColor * (0.52 + 0.48 * diffuse) + vec3(specular);
      float fog = smoothstep(70.0, 190.0, length(uCameraPos - vWorld));
      color = mix(color, vec3(0.12, 0.16, 0.24), fog * 0.65);
      gl_FragColor = vec4(color, uAlpha);
    }
  `;

  function compileShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(shader));
      return null;
    }
    return shader;
  }

  function createGLMesh(data) {
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);
    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    return { vbo, ebo, count: data.indices.length };
  }

  function initGL() {
    if (!gl) return;
    const vertexShader = compileShader(gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertexShader || !fragmentShader) return;
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program));
      return;
    }
    const locations = {
      aPosition: gl.getAttribLocation(program, 'aPosition'),
      aNormal: gl.getAttribLocation(program, 'aNormal'),
      uProjection: gl.getUniformLocation(program, 'uProjection'),
      uView: gl.getUniformLocation(program, 'uView'),
      uModel: gl.getUniformLocation(program, 'uModel'),
      uNormalMatrix: gl.getUniformLocation(program, 'uNormalMatrix'),
      uColor: gl.getUniformLocation(program, 'uColor'),
      uLightDir: gl.getUniformLocation(program, 'uLightDir'),
      uCameraPos: gl.getUniformLocation(program, 'uCameraPos'),
      uAlpha: gl.getUniformLocation(program, 'uAlpha'),
      uUnlit: gl.getUniformLocation(program, 'uUnlit')
    };
    renderer = {
      program,
      locations,
      meshes: {
        cube: createGLMesh(cubeData()),
        cylinder: createGLMesh(cylinderData()),
        sphere: createGLMesh(sphereData())
      }
    };
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
  }

  function beginFrame(projection, view, cameraPosition) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.12, 0.16, 0.24, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(renderer.program);
    gl.uniformMatrix4fv(renderer.locations.uProjection, false, projection);
    gl.uniformMatrix4fv(renderer.locations.uView, false, view);
    gl.uniform3fv(renderer.locations.uLightDir, [Math.sin(visualTime * 0.05) * 0.4, -1, 0.3]);
    gl.uniform3fv(renderer.locations.uCameraPos, cameraPosition);
  }

  function drawMesh(mesh, transform, color, alpha = 1, unlit = 0) {
    if (!renderer) return;
    const locations = renderer.locations;
    gl.useProgram(renderer.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.enableVertexAttribArray(locations.aPosition);
    gl.vertexAttribPointer(locations.aPosition, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(locations.aNormal);
    gl.vertexAttribPointer(locations.aNormal, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ebo);
    gl.uniformMatrix4fv(locations.uModel, false, transform.model);
    gl.uniformMatrix3fv(locations.uNormalMatrix, false, transform.normal);
    gl.uniform3fv(locations.uColor, color);
    gl.uniform1f(locations.uAlpha, alpha);
    gl.uniform1f(locations.uUnlit, unlit);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  function drawStatic(position, rotation, scale, mesh, color, alpha = 1, unlit = 0) {
    drawMesh(renderer.meshes[mesh], compose(position, rotation, scale), color, alpha, unlit);
  }

  function drawPart(parent, position, rotation, scale, mesh, color, alpha = 1, unlit = 0) {
    const local = compose(position, rotation, scale);
    drawMesh(renderer.meshes[mesh], {
      model: mat4Multiply(parent.model, local.model),
      normal: mat3Multiply(parent.normal, local.normal)
    }, color, alpha, unlit);
  }

  function drawShadow(x, z, radius, alpha = 0.25) {
    drawStatic([x, 0.03, z], [0, 0, 0], [radius, 0.02, radius], 'cylinder', [0, 0, 0], alpha, 1);
  }

  function drawMarker(x, z, color) {
    if (!renderer) return;
    const pulse = 1 + Math.sin(visualTime * 4) * 0.15;
    gl.depthMask(false);
    drawStatic([x, 2, z], [0, visualTime, 0], [1.2 * pulse, 4, 1.2 * pulse], 'cylinder', color, 0.18, 1);
    drawStatic([x, 0.06, z], [0, 0, 0], [2.2, 0.03, 2.2], 'cylinder', color, 0.5, 1);
    gl.depthMask(true);
  }

  function drawEnvironment() {
    drawStatic([0, -0.2, player.z + 60], [0, 0, 0], [240, 0.3, 420], 'cube', [0.18, 0.16, 0.14]);
    drawStatic([0, -0.05, player.z + 60], [0, 0, 0], [20, 0.1, 420], 'cube', [0.24, 0.25, 0.28]);
    drawStatic([-10.5, 0.05, player.z + 60], [0, 0, 0], [0.5, 0.2, 420], 'cube', [0.35, 0.35, 0.36]);
    drawStatic([10.5, 0.05, player.z + 60], [0, 0, 0], [0.5, 0.2, 420], 'cube', [0.35, 0.35, 0.36]);
    const markingStart = Math.floor((player.z - 120) / 20) * 20;
    for (let z = markingStart; z < player.z + 320; z += 20) {
      for (const x of [-3, 3]) drawStatic([x, 0.03, z], [0, 0, 0], [0.16, 0.03, 8], 'cube', [0.85, 0.85, 0.75], 1, 1);
    }
    const buildingStart = Math.floor((player.z - 120) / 40) * 40;
    for (let z = buildingStart; z < player.z + 320; z += 40) {
      const index = Math.round(z / 40);
      for (const side of [-1, 1]) {
        const h = hash(index * 2 + (side > 0 ? 1 : 0));
        const x = side * (20 + h * 18);
        const height = 6 + h * 18;
        const width = 8 + h * 8;
        const depth = 24 + h * 8;
        const color = side < 0 ? [0.26 + h * 0.05, 0.27, 0.32] : [0.32, 0.26 + h * 0.04, 0.22];
        drawStatic([x, height / 2, z], [0, 0, 0], [width, height, depth], 'cube', color);
        if (h > 0.55) drawStatic([x - side * width / 2, height * 0.65, z], [0, 0, 0], [0.05, 1.2, depth * 0.6], 'cube', [0.95, 0.65, 0.25], 1, 1);
      }
    }
    const lightStart = Math.floor((player.z - 100) / 60) * 60;
    for (let z = lightStart; z < player.z + 300; z += 60) {
      for (const side of [-1, 1]) {
        const x = side * 11;
        drawStatic([x, 3, z], [0, 0, 0], [0.12, 6, 0.12], 'cube', [0.25, 0.27, 0.3]);
        drawStatic([x - side * 0.5, 6, z], [0, 0, 0], [1.2, 0.12, 0.12], 'cube', [0.25, 0.27, 0.3]);
        drawStatic([x - side, 5.9, z], [0, 0, 0], [0.35, 0.15, 0.35], 'cube', [1, 0.85, 0.45], 1, 1);
      }
    }
  }

  function drawCar(car) {
    drawShadow(car.x, car.z, 1.2, 0.16);
    const base = compose([car.x, 0, car.z], [0, 0, 0], [1, 1, 1]);
    drawPart(base, [0, 0.65, 0], [0, 0, 0], [1.8, 0.7, 4], 'cube', car.color);
    drawPart(base, [0, 1.25, -0.3], [0, 0, 0], [1.5, 0.6, 2], 'cube', [0.12, 0.14, 0.18]);
    drawPart(base, [0, 0.25, 0], [0, 0, 0], [1.9, 0.25, 3.6], 'cube', [0.05, 0.05, 0.06]);
  }

  function drawCharacter(x, z, shirt, role) {
    const bob = role === 'civilian' ? Math.sin(visualTime * 4 + x) * 0.05 : 0;
    drawShadow(x, z, 0.45, 0.14);
    const base = compose([x, bob, z], [0, 0, 0], [1, 1, 1]);
    drawPart(base, [-0.16, 0.45, 0], [0, 0, 0], [0.14, 0.9, 0.14], 'cylinder', [0.12, 0.12, 0.15]);
    drawPart(base, [0.16, 0.45, 0], [0, 0, 0], [0.14, 0.9, 0.14], 'cylinder', [0.12, 0.12, 0.15]);
    drawPart(base, [0, 1.25, 0], [0, 0, 0], [0.55, 0.7, 0.32], 'cube', shirt);
    drawPart(base, [0, 1.85, 0], [0, 0, 0], [0.23, 0.23, 0.23], 'sphere', [0.72, 0.52, 0.38]);
    drawPart(base, [-0.38, 1.25, 0], [0, 0, 0.25], [0.1, 0.65, 0.1], 'cylinder', shirt);
    drawPart(base, [0.38, 1.25, 0], [0, 0, -0.25], [0.1, 0.65, 0.1], 'cylinder', shirt);
    if (role === 'police') drawPart(base, [0, 2.05, 0], [0, 0, 0], [0.28, 0.12, 0.28], 'cube', [0.05, 0.1, 0.25]);
    if (role === 'victim') drawPart(base, [0, 1.3, 0.18], [0, 0, 0], [0.18, 0.18, 0.05], 'cube', [0.9, 0.1, 0.1], 1, 1);
    if (role === 'pursuer') drawPart(base, [0, 1.85, 0.2], [0, 0, 0], [0.3, 0.08, 0.08], 'cube', [0.8, 0.1, 0.1], 1, 1);
  }

  function drawBike() {
    drawShadow(player.x, player.z, 1, 0.18);
    const base = compose([player.x, 0, player.z], [player.wheelie ? -0.35 : 0, player.heading, 0], [1, 1, 1]);
    const red = profile.bike === 'DR500' ? [0.85, 0.25, 0.12] : [0.72, 0.08, 0.12];
    const black = [0.05, 0.05, 0.06];
    const gray = [0.35, 0.37, 0.4];
    for (const z of [-0.85, 0.85]) drawPart(base, [0, 0.45, z], [0, 0, Math.PI / 2], [0.45, 0.25, 0.45], 'cylinder', black);
    drawPart(base, [0, 0.65, 0], [0, 0, 0], [0.5, 0.5, 1.2], 'cube', [0.12, 0.12, 0.14]);
    drawPart(base, [0, 0.95, 0.1], [0, 0, 0], [0.65, 0.45, 0.9], 'cube', red);
    drawPart(base, [0, 1.05, -0.45], [0, 0, 0], [0.45, 0.18, 0.7], 'cube', black);
    drawPart(base, [0, 0.78, -0.85], [0, 0, 0], [0.5, 0.35, 0.5], 'cube', red);
    for (const x of [-0.25, 0.25]) drawPart(base, [x, 0.85, 0.72], [0.25, 0, 0], [0.08, 0.8, 0.08], 'cube', gray);
    drawPart(base, [0, 1.25, 0.72], [0, 0, 0], [0.9, 0.08, 0.08], 'cube', black);
    drawPart(base, [0, 1, 1], [0, 0, 0], [0.35, 0.25, 0.1], 'cube', [1, 0.9, 0.55], 1, 1);
    drawPart(base, [0.35, 0.45, -0.55], [Math.PI / 2, 0, 0], [0.08, 0.8, 0.08], 'cylinder', gray);
    drawPart(base, [0, 1.55, -0.25], [-0.35, 0, 0], [0.55, 0.75, 0.35], 'cube', [0.12, 0.13, 0.16]);
    drawPart(base, [0, 1.55, -0.05], [-0.35, 0, 0], [0.58, 0.35, 0.36], 'cube', [0.55, 0.08, 0.12]);
    drawPart(base, [0, 1.55, -0.43], [-0.35, 0, 0], [0.5, 0.5, 0.08], 'cube', [0.55, 0.08, 0.12]);
    drawPart(base, [0, 2.05, 0.05], [0, 0, 0], [0.24, 0.24, 0.24], 'sphere', [0.04, 0.04, 0.05]);
    drawPart(base, [0, 2.05, 0.25], [0, 0, 0], [0.32, 0.12, 0.08], 'cube', [0.2, 0.3, 0.4], 1, 1);
    for (const x of [-0.35, 0.35]) {
      drawPart(base, [x, 1.65, 0.35], [-0.8, 0, 0], [0.1, 0.7, 0.1], 'cylinder', [0.12, 0.13, 0.16]);
      drawPart(base, [x, 1.3, 0.72], [0, 0, 0], [0.1, 0.1, 0.1], 'sphere', black);
      drawPart(base, [x * 0.8, 1, -0.25], [0.5, 0, 0], [0.13, 0.7, 0.13], 'cylinder', [0.12, 0.13, 0.16]);
      drawPart(base, [x * 0.85, 0.65, -0.1], [0, 0, 0], [0.18, 0.2, 0.35], 'cube', black);
    }
    if (missionStage === 'toDropoff') {
      drawPart(base, [0, 1.25, -0.85], [0.4, 0, 0], [0.45, 0.55, 0.3], 'cube', [0.85, 0.85, 0.8]);
      drawPart(base, [0, 1.75, -0.85], [0, 0, 0], [0.2, 0.2, 0.2], 'sphere', [0.72, 0.52, 0.38]);
    }
  }

  function drawMissionMarkers() {
    if (!mission) return;
    if (missionStage === 'toVictim') drawMarker(mission.victim.x, mission.victim.z, [1, 0.8, 0.2]);
    if (missionStage === 'toDropoff') drawMarker(mission.dropoff.x, mission.dropoff.z, [0.2, 1, 0.5]);
  }

  function drawCharacters() {
    if (missionStage === 'toVictim') drawCharacter(mission.victim.x, mission.victim.z, [0.85, 0.85, 0.8], 'victim');
    if (missionStage === 'toDropoff') {
      drawCharacter(mission.dropoff.x - 1.2, mission.dropoff.z + 1, [0.15, 0.25, 0.55], 'police');
      drawCharacter(mission.dropoff.x + 1.2, mission.dropoff.z + 1, [0.15, 0.25, 0.55], 'police');
    }
    const start = Math.floor((player.z - 100) / 80) * 80;
    for (let z = start; z < player.z + 250; z += 80) {
      const h = hash(z);
      const side = h > 0.5 ? 1 : -1;
      const colors = [[0.65, 0.35, 0.2], [0.25, 0.5, 0.35], [0.45, 0.3, 0.55]];
      drawCharacter(side * (13 + h * 3), z + h * 20, colors[Math.floor(h * colors.length)], 'civilian');
    }
    for (const pursuer of pursuers) drawCharacter(pursuer.x, pursuer.z, [0.15, 0.15, 0.18], 'pursuer');
  }

  function render() {
    if (!renderer || !player || !mission) return;
    const forwardX = Math.sin(player.heading);
    const forwardZ = Math.cos(player.heading);
    const cameraPosition = [player.x - forwardX * 8, 4.2, player.z - forwardZ * 8];
    const target = [player.x + forwardX * 6, 2, player.z + forwardZ * 6];
    const projection = mat4Perspective(Math.PI / 3, VIEW_WIDTH / VIEW_HEIGHT, 0.1, 260);
    const view = mat4LookAt(cameraPosition, target, [0, 1, 0]);
    beginFrame(projection, view, cameraPosition);
    drawEnvironment();
    for (const car of traffic) drawCar(car);
    drawMissionMarkers();
    drawCharacters();
    drawBike();
  }

  function distanceTo(point) {
    return Math.hypot(player.x - point.x, player.z - point.z);
  }

  function showToast(text) {
    toast.textContent = text;
    toast.classList.remove('hidden');
    toastUntil = visualTime + 3;
  }

  function updateToast() {
    if (visualTime > toastUntil) toast.classList.add('hidden');
  }

  function updateMenuProfile() {
    byId('menu-profile').textContent = `Argent : $${profile.money} · Moteur Mk ${profile.engine + 1} · Armure Mk ${profile.armor + 1} · Moto ${profile.bike}`;
  }

  function updateHud() {
    if (!mission || !player) return;
    byId('hud-mission').textContent = `Mission ${missionIndex + 1}/4 · ${mission.title}`;
    if (missionStage === 'toVictim') byId('hud-objective').textContent = `Rejoins la victime (${Math.round(distanceTo(mission.victim))} m) puis appuie sur E`;
    else byId('hud-objective').textContent = `Transporte la victime au point de secours (${Math.round(distanceTo(mission.dropoff))} m) puis E`;
    byId('hud-health').style.width = `${clamp(player.health / maxHealth() * 100, 0, 100)}%`;
    byId('hud-health-text').textContent = `${Math.ceil(player.health)} / ${maxHealth()}`;
    byId('hud-speed').textContent = `${Math.round(player.speed * 3.6)} km/h`;
    byId('hud-timer').textContent = mission.timeLimit ? `Temps : ${Math.max(0, Math.ceil(timeLeft))} s` : '';
    byId('hud-money').textContent = `$${profile.money}`;
  }

  function updateUpgradeButtons() {
    const engineCost = 500 * (profile.engine + 1);
    const armorCost = 400 * (profile.armor + 1);
    const engineButton = byId('upgrade-engine');
    const armorButton = byId('upgrade-armor');
    const bikeButton = byId('upgrade-bike');
    engineButton.textContent = profile.engine >= 3 ? 'Moteur au maximum' : `Moteur Mk ${profile.engine + 1} — $${engineCost}`;
    engineButton.disabled = profile.engine >= 3 || profile.money < engineCost;
    armorButton.textContent = profile.armor >= 3 ? 'Armure au maximum' : `Armure Mk ${profile.armor + 1} — $${armorCost}`;
    armorButton.disabled = profile.armor >= 3 || profile.money < armorCost;
    bikeButton.textContent = profile.bike === 'DR500' ? 'DR500 possédée' : 'Acheter la DR500 — $1500';
    bikeButton.disabled = profile.bike === 'DR500' || profile.money < 1500;
  }

  function buyUpgrade(type) {
    if (type === 'engine' && profile.engine < 3) {
      const cost = 500 * (profile.engine + 1);
      if (profile.money >= cost) {
        profile.money -= cost;
        profile.engine++;
      }
    }
    if (type === 'armor' && profile.armor < 3) {
      const cost = 400 * (profile.armor + 1);
      if (profile.money >= cost) {
        profile.money -= cost;
        profile.armor++;
      }
    }
    if (type === 'bike' && profile.bike === 'DR300' && profile.money >= 1500) {
      profile.money -= 1500;
      profile.bike = 'DR500';
    }
    saveProfile();
    updateUpgradeButtons();
    updateMenuProfile();
    updateHud();
  }

  function spawnPursuers() {
    pursuers = Array.from({ length: mission.pursuers }, (_, index) => ({
      x: mission.victim.x + (index - 1) * 2,
      z: mission.victim.z - 8 - index * 2,
      speed: 20 + missionIndex * 2 + index
    }));
  }

  function startMission(index) {
    missionIndex = index;
    mission = missions[index];
    missionStage = 'toVictim';
    missionTime = 0;
    timeLeft = mission.timeLimit || 0;
    player = createPlayer();
    traffic = createTraffic();
    pursuers = [];
    Object.keys(keys).forEach(key => { keys[key] = false; });
    state = 'playing';
    menu.classList.add('hidden');
    story.classList.add('hidden');
    complete.classList.add('hidden');
    gameOver.classList.add('hidden');
    hud.classList.remove('hidden');
    toast.classList.add('hidden');
    initAudio();
    updateHud();
  }

  function showStory(index) {
    storyMissionIndex = index;
    state = 'story';
    byId('story-kicker').textContent = `Mission ${index + 1}/4`;
    byId('story-title').textContent = missions[index].title;
    byId('story-text').textContent = missions[index].story;
    story.classList.remove('hidden');
    menu.classList.add('hidden');
    complete.classList.add('hidden');
    gameOver.classList.add('hidden');
    hud.classList.add('hidden');
  }

  function completeMission() {
    const reward = mission.reward;
    profile.money += reward;
    saveProfile();
    pursuers = [];
    state = 'missionComplete';
    byId('complete-title').textContent = `Mission ${missionIndex + 1} : ${mission.title}`;
    byId('complete-reward').textContent = `+$${reward} · Argent total : $${profile.money}`;
    updateUpgradeButtons();
    updateMenuProfile();
    complete.classList.remove('hidden');
    hud.classList.add('hidden');
  }

  function failMission(reason) {
    state = 'gameOver';
    byId('game-over-title').textContent = 'DÉFAITE';
    byId('game-over-reason').textContent = reason;
    byId('retry').textContent = 'Réessayer la mission';
    gameOver.classList.remove('hidden');
    hud.classList.add('hidden');
  }

  function showCampaignComplete() {
    state = 'campaignComplete';
    byId('game-over-title').textContent = 'CAMPAGNE TERMINÉE';
    byId('game-over-reason').textContent = `Les quatre missions sont terminées. Malik a sauvé quatre vies. Argent total : $${profile.money}.`;
    byId('retry').textContent = 'Rejouer la campagne';
    gameOver.classList.remove('hidden');
    hud.classList.add('hidden');
  }

  function showMenu() {
    state = 'menu';
    player = createPlayer();
    mission = missions[0];
    missionIndex = 0;
    missionStage = 'toVictim';
    pursuers = [];
    traffic = createTraffic();
    menu.classList.remove('hidden');
    story.classList.add('hidden');
    complete.classList.add('hidden');
    gameOver.classList.add('hidden');
    hud.classList.add('hidden');
    updateMenuProfile();
  }

  function interact() {
    if (state !== 'playing' || !mission) return;
    if (missionStage === 'toVictim' && distanceTo(mission.victim) < 3.5) {
      missionStage = 'toDropoff';
      if (mission.pursuers > 0) spawnPursuers();
      showToast('Victime récupérée ! Rejoins le point de secours.');
      updateHud();
      return;
    }
    if (missionStage === 'toDropoff' && distanceTo(mission.dropoff) < 4) {
      completeMission();
      return;
    }
    showToast('Rapproche-toi du marqueur puis appuie sur E.');
  }

  function updateDriving(dt) {
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    const maximumSpeed = maxSpeed();
    const acceleration = 18 + profile.engine * 2;
    if (keys.accelerate) player.speed += acceleration * dt;
    if (keys.brake) player.speed -= 28 * dt;
    if (!keys.accelerate && !keys.brake) player.speed *= Math.max(0, 1 - 0.35 * dt);
    player.speed = clamp(player.speed, 0, maximumSpeed);
    const steering = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
    const drifting = keys.drift && player.speed > 8;
    const speedFactor = clamp(player.speed / 8, 0, 1);
    player.heading += steering * (drifting ? 2.2 : 1.4) * speedFactor * dt;
    player.wheelie = keys.wheelie && player.speed > 12;
    const forwardX = Math.sin(player.heading);
    const forwardZ = Math.cos(player.heading);
    const grip = drifting ? 1.8 : 7;
    const blend = 1 - Math.exp(-grip * dt);
    player.vx = lerp(player.vx, forwardX * player.speed, blend);
    player.vz = lerp(player.vz, forwardZ * player.speed, blend);
    player.x += player.vx * dt;
    player.z += player.vz * dt;
    if (Math.abs(player.x) > 11) {
      player.speed *= Math.max(0, 1 - 1.5 * dt);
      player.x = clamp(player.x, -14, 14);
    }
  }

  function updateTraffic(dt) {
    for (const car of traffic) {
      car.z += car.speed * dt;
      if (car.z > player.z + 280 || car.z < player.z - 180) {
        car.z = player.z + 180 + fxRandom() * 120;
        car.x = [-6, 0, 6][Math.floor(fxRandom() * 3)];
      }
      if (Math.abs(car.z - player.z) < 3 && Math.abs(car.x - player.x) < 1.7 && player.invulnerable <= 0) {
        player.health -= 10;
        player.speed *= 0.5;
        player.invulnerable = 1;
        showToast('Collision avec un véhicule !');
      }
    }
  }

  function updatePursuers(dt) {
    for (const pursuer of pursuers) {
      const dx = player.x - pursuer.x;
      const dz = player.z - pursuer.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.1) {
        pursuer.x += dx / distance * pursuer.speed * dt;
        pursuer.z += dz / distance * pursuer.speed * dt;
      }
      if (distance < 1.6 && player.invulnerable <= 0) {
        player.health -= 10;
        player.speed *= 0.75;
        player.invulnerable = 1;
        showToast('Les poursuivants te rattrapent !');
      }
    }
  }

  function update(dt) {
    if (state !== 'playing') return;
    missionTime += dt;
    if (mission.timeLimit) {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        failMission('Le compte à rebours est terminé. Le blessé n’a pas pu être transporté à temps.');
        return;
      }
    }
    updateDriving(dt);
    updateTraffic(dt);
    updatePursuers(dt);
    if (player.health <= 0) {
      failMission('Malik est hors service. La victime n’a pas pu être secourue.');
      return;
    }
    updateHud();
    updateToast();
  }

  function initAudio() {
    if (audio) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const engine = context.createOscillator();
    engine.type = 'sawtooth';
    const engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 500;
    const engineGain = context.createGain();
    engineGain.gain.value = 0;
    engine.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(context.destination);
    engine.start();
    const siren = context.createOscillator();
    siren.type = 'square';
    siren.frequency.value = 700;
    const sirenGain = context.createGain();
    sirenGain.gain.value = 0;
    const lfo = context.createOscillator();
    lfo.frequency.value = 5;
    const lfoGain = context.createGain();
    lfoGain.gain.value = 250;
    lfo.connect(lfoGain);
    lfoGain.connect(siren.frequency);
    lfo.start();
    siren.connect(sirenGain);
    sirenGain.connect(context.destination);
    siren.start();
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = context.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const noiseFilter = context.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 350;
    const noiseGain = context.createGain();
    noiseGain.gain.value = 0;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(context.destination);
    noise.start();
    audio = { context, engine, engineGain, sirenGain, noiseGain };
  }

  function updateAudio() {
    if (!audio || !player) return;
    const now = audio.context.currentTime;
    const playing = state === 'playing';
    audio.engine.frequency.setTargetAtTime(55 + player.speed * 3.2, now, 0.05);
    audio.engineGain.gain.setTargetAtTime(playing ? 0.035 : 0, now, 0.08);
    audio.sirenGain.gain.setTargetAtTime(playing && pursuers.length > 0 ? 0.018 : 0, now, 0.1);
    audio.noiseGain.gain.setTargetAtTime(playing ? 0.012 : 0, now, 0.1);
    if (audio.context.state === 'suspended') audio.context.resume();
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      showToast('Pause — appuie sur P pour reprendre.');
    } else if (state === 'paused') {
      state = 'playing';
      toast.classList.add('hidden');
    }
  }

  const keyMap = {
    KeyW: 'accelerate', ArrowUp: 'accelerate',
    KeyS: 'brake', ArrowDown: 'brake',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    Space: 'drift',
    ShiftLeft: 'wheelie', ShiftRight: 'wheelie'
  };

  window.addEventListener('keydown', event => {
    const control = keyMap[event.code];
    if (control) {
      keys[control] = true;
      event.preventDefault();
    }
    if (event.code === 'KeyE') interact();
    if ((event.code === 'KeyP' || event.code === 'Escape') && (state === 'playing' || state === 'paused')) togglePause();
    if (event.code === 'Enter' && state === 'menu') showStory(0);
  });
  window.addEventListener('keyup', event => {
    const control = keyMap[event.code];
    if (control) keys[control] = false;
  });
  window.addEventListener('blur', () => Object.keys(keys).forEach(key => { keys[key] = false; }));
  byId('start').addEventListener('click', () => showStory(0));
  byId('story-start').addEventListener('click', () => startMission(storyMissionIndex));
  byId('next-mission').addEventListener('click', () => {
    if (missionIndex + 1 < missions.length) showStory(missionIndex + 1);
    else showCampaignComplete();
  });
  byId('upgrade-engine').addEventListener('click', () => buyUpgrade('engine'));
  byId('upgrade-armor').addEventListener('click', () => buyUpgrade('armor'));
  byId('upgrade-bike').addEventListener('click', () => buyUpgrade('bike'));
  byId('retry').addEventListener('click', () => {
    if (state === 'campaignComplete') showStory(0);
    else startMission(missionIndex);
  });
  byId('back-menu').addEventListener('click', showMenu);
  document.querySelectorAll('[data-control]').forEach(button => {
    const control = button.dataset.control;
    if (control === 'interact') {
      button.addEventListener('pointerdown', event => {
        interact();
        if (event.cancelable) event.preventDefault();
      });
      return;
    }
    const setControl = active => event => {
      keys[control] = active;
      button.classList.toggle('active', active);
      if (event.cancelable) event.preventDefault();
    };
    button.addEventListener('pointerdown', setControl(true));
    button.addEventListener('pointerup', setControl(false));
    button.addEventListener('pointercancel', setControl(false));
    button.addEventListener('pointerleave', setControl(false));
  });

  function frame(timestamp) {
    const dt = Math.min(lastFrame ? (timestamp - lastFrame) / 1000 : 0, 0.05);
    lastFrame = timestamp;
    visualTime += dt;
    if (state === 'playing') update(dt);
    render();
    updateAudio();
    requestAnimationFrame(frame);
  }

  function resetWorld() {
    player = createPlayer();
    mission = missions[0];
    missionIndex = 0;
    missionStage = 'toVictim';
    pursuers = [];
    traffic = createTraffic();
    Object.keys(keys).forEach(key => { keys[key] = false; });
  }

  function init() {
    initGL();
    resetWorld();
    updateMenuProfile();
    requestAnimationFrame(frame);
  }

  init();
})();
