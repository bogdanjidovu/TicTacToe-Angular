import { CORNER_RADIUS, HALF_EDGE, Pose } from './dice-physics';
import {
  add,
  cross,
  dot,
  normalize,
  rotate,
  scale,
  subtract,
  Vec3,
} from './vector';

/** Linear RGB, each channel 0 to 1. */
export interface DieColors {
  body: Vec3;
  pips: Vec3;
}

export const DICE_COUNT = 4;

/** Half the width of the table that always fits in the view. */
const VIEW_HALF_WIDTH = 4.1;
const FIELD_OF_VIEW = (26 * Math.PI) / 180;
const ELEVATION = (52 * Math.PI) / 180;
const LOOK_AT: Vec3 = [0, 0.8, -0.1];

const COMMON = `#version 300 es
precision highp float;

const float CORE = ${(HALF_EDGE - CORNER_RADIUS).toFixed(4)};
const float RADIUS = ${CORNER_RADIUS.toFixed(4)};
const vec3 LIGHT = normalize(vec3(-0.5, 1.0, 0.28));

uniform vec3 uPositions[${DICE_COUNT}];
uniform mat3 uRotations[${DICE_COUNT}];

// Distance from p to the nearest die, ignoring die number "skip".
float nearestDie(vec3 p, int skip) {
  float nearest = 1e3;
  for (int i = 0; i < ${DICE_COUNT}; i++) {
    if (i == skip) continue;
    vec3 q = abs((p - uPositions[i]) * uRotations[i]) - CORE;
    float d = length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - RADIUS;
    nearest = min(nearest, d);
  }
  return nearest;
}

// Walks towards the light. The closer it passes a die, the darker the result,
// and the further away that die is, the softer the shadow's edge.
float lightReaching(vec3 p, int skip) {
  float light = 1.0;
  float t = 0.02;
  for (int i = 0; i < 28 && t < 7.0; i++) {
    float d = nearestDie(p + LIGHT * t, skip);
    light = min(light, d / (0.16 * t));
    if (light < -1.0) break;
    t += clamp(d, 0.03, 0.5);
  }
  light = max(light, -1.0);
  return 0.25 * (1.0 + light) * (1.0 + light) * (2.0 - light);
}
`;

const TABLE_VERTEX = `#version 300 es
uniform mat4 uView;
in vec3 aPosition;
out vec3 vPosition;
void main() {
  vPosition = aPosition;
  gl_Position = uView * vec4(aPosition, 1.0);
}`;

// The table itself is the page's own background; only the shadows are drawn.
const TABLE_FRAGMENT = `${COMMON}
uniform vec3 uShadow;
in vec3 vPosition;
out vec4 color;
void main() {
  float contact = 0.55 * exp(-4.5 * max(nearestDie(vPosition, -1), 0.0));
  float light = lightReaching(vPosition, -1) * (1.0 - contact);
  float alpha = 0.55 * (1.0 - light);
  color = vec4(uShadow * alpha, alpha);
}`;

const DIE_VERTEX = `#version 300 es
uniform mat4 uView;
uniform mat3 uRotation;
uniform vec3 uPosition;
in vec3 aPosition;
in vec3 aNormal;
out vec3 vPosition;
out vec3 vLocal;
out vec3 vNormal;
void main() {
  vLocal = aPosition;
  vNormal = aNormal;
  vPosition = uRotation * aPosition + uPosition;
  gl_Position = uView * vec4(vPosition, 1.0);
}`;

const DIE_FRAGMENT = `${COMMON}
uniform int uDie;
uniform mat3 uRotation;
uniform vec3 uCamera;
uniform vec3 uBody;
uniform vec3 uPips;
uniform vec3 uTable;
in vec3 vPosition;
in vec3 vLocal;
in vec3 vNormal;
out vec4 color;

const float PIP_RADIUS = 0.092;
const float PIP_SPREAD = 0.245;

vec2 closer(vec2 a, vec2 b) {
  return dot(a, a) < dot(b, b) ? a : b;
}

// From the centre of the nearest pip on a face with this value.
vec2 fromPip(vec2 p, int value) {
  vec2 nearest = vec2(9.0);
  if (value % 2 == 1) nearest = p;
  if (value > 1) nearest = closer(nearest, p - PIP_SPREAD * sign(p.x + p.y));
  if (value > 3) nearest = closer(nearest, p - vec2(PIP_SPREAD, -PIP_SPREAD) * sign(p.x - p.y));
  if (value == 6) nearest = closer(nearest, p - vec2(PIP_SPREAD * sign(p.x), 0.0));
  return nearest;
}

// A simple studio: light ceiling, the table below, one large softbox.
vec3 surroundings(vec3 direction) {
  vec3 sky = mix(uTable, vec3(1.0), smoothstep(-0.2, 0.7, direction.y));
  float softbox = smoothstep(0.86, 0.95, dot(direction, normalize(vec3(-0.35, 0.9, -0.5))));
  return sky * 0.75 + softbox * 2.4;
}

void main() {
  vec3 side = abs(vLocal);
  vec3 tangent;
  vec3 bitangent;
  int value;
  if (side.y > side.x && side.y > side.z) {
    value = vLocal.y > 0.0 ? 1 : 6;
    tangent = vec3(1, 0, 0);
    bitangent = vec3(0, 0, 1);
  } else if (side.z > side.x) {
    value = vLocal.z > 0.0 ? 2 : 5;
    tangent = vec3(1, 0, 0);
    bitangent = vec3(0, 1, 0);
  } else {
    value = vLocal.x > 0.0 ? 3 : 4;
    tangent = vec3(0, 0, 1);
    bitangent = vec3(0, 1, 0);
  }

  vec2 offset = fromPip(vec2(dot(vLocal, tangent), dot(vLocal, bitangent)), value) / PIP_RADIUS;
  float distance = length(offset);
  // Measured on the die itself: "distance" jumps where two faces meet.
  float blur = length(fwidth(vLocal)) / PIP_RADIUS;
  float pip = 1.0 - smoothstep(1.0 - blur, 1.0 + blur, distance);

  // Pips are hollows, so their surface tilts in towards the middle.
  vec3 local = normalize(vNormal);
  local = normalize(local - pip * 0.85 * (tangent * offset.x + bitangent * offset.y));

  vec3 normal = uRotation * local;
  vec3 toCamera = normalize(uCamera - vPosition);
  vec3 halfway = normalize(LIGHT + toCamera);
  vec3 base = mix(uBody, uPips, pip);

  float light = max(dot(normal, LIGHT), 0.0);
  light *= lightReaching(vPosition + normal * 0.02, uDie);

  // Less light gets in between the dice and near the table.
  float open = clamp(0.45 + 0.55 * nearestDie(vPosition + normal * 0.5, uDie) / 0.5, 0.45, 1.0);
  open *= mix(0.62, 1.0, smoothstep(0.0, 0.9, vPosition.y + normal.y * 0.4));

  vec3 ambient = mix(uTable * 0.55, vec3(0.62), 0.5 + 0.5 * normal.y) * open;
  vec3 result = base * (ambient + light * vec3(0.62, 0.6, 0.57));

  float facing = max(dot(normal, toCamera), 0.0);
  float fresnel = 0.045 + 0.955 * pow(1.0 - facing, 5.0);
  result += surroundings(reflect(-toCamera, normal)) * fresnel * open;
  result += light * 0.35 * pow(max(dot(normal, halfway), 0.0), 90.0);

  color = vec4(pow(min(result, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

/** Draws the dice with WebGL. The canvas stays transparent around them. */
export class DiceRenderer {
  private readonly table: Program;
  private readonly die: Program;
  private readonly indexCount: number;
  private readonly tableVertices: WebGLVertexArrayObject;
  private readonly dieVertices: WebGLVertexArrayObject;
  private view = new Float32Array(16);
  private camera: Vec3 = [0, 0, 0];

  shadowColor: Vec3 = [0, 0, 0];
  tableColor: Vec3 = [1, 1, 1];

  /** Returns null when the browser can't do WebGL 2. */
  static create(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true });
    return gl && new DiceRenderer(canvas, gl);
  }

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext
  ) {
    this.table = new Program(gl, TABLE_VERTEX, TABLE_FRAGMENT);
    this.die = new Program(gl, DIE_VERTEX, DIE_FRAGMENT);

    const size = 14;
    this.tableVertices = this.upload(
      this.table,
      new Float32Array(
        [[-1, -1], [-1, 1], [1, -1], [1, 1]].flatMap(([x, z]) => [
          x * size,
          0,
          z * size,
        ])
      ),
      ['aPosition']
    );

    const { vertices, indices } = roundedCube();
    this.dieVertices = this.upload(this.die, vertices, ['aPosition', 'aNormal']);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    this.indexCount = indices.length;

    gl.enable(gl.CULL_FACE);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Matches the canvas to its size on the page. */
  resize() {
    const ratio = Math.min(devicePixelRatio, 2);
    const width = Math.round(this.canvas.clientWidth * ratio);
    const height = Math.round(this.canvas.clientHeight * ratio);
    if (!width || !height) {
      return;
    }

    this.canvas.width = width;
    this.canvas.height = height;
    this.gl.viewport(0, 0, width, height);

    const focal = 1 / Math.tan(FIELD_OF_VIEW / 2);
    const distance = (VIEW_HALF_WIDTH * focal * height) / width;
    const back: Vec3 = [0, Math.sin(ELEVATION), Math.cos(ELEVATION)];
    this.camera = add(LOOK_AT, scale(back, distance));
    this.view = viewMatrix(this.camera, back, focal, width / height);
  }

  draw(poses: Pose[], colors: DieColors[]) {
    const { gl, table, die } = this;
    const rotations = poses.map(({ rotation }) => [
      ...rotate(rotation, [1, 0, 0]),
      ...rotate(rotation, [0, 1, 0]),
      ...rotate(rotation, [0, 0, 1]),
    ]);

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    for (const program of [table, die]) {
      gl.useProgram(program.handle);
      gl.uniformMatrix4fv(program.uniform('uView'), false, this.view);
      gl.uniform3fv(
        program.uniform('uPositions'),
        poses.flatMap(({ position }) => position)
      );
      gl.uniformMatrix3fv(
        program.uniform('uRotations'),
        false,
        rotations.flat()
      );
    }

    gl.useProgram(table.handle);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.uniform3fv(table.uniform('uShadow'), this.shadowColor);
    gl.bindVertexArray(this.tableVertices);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.useProgram(die.handle);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.uniform3fv(die.uniform('uCamera'), this.camera);
    gl.uniform3fv(die.uniform('uTable'), this.tableColor);
    gl.bindVertexArray(this.dieVertices);
    poses.forEach(({ position }, i) => {
      gl.uniform1i(die.uniform('uDie'), i);
      gl.uniform3fv(die.uniform('uPosition'), position);
      gl.uniformMatrix3fv(die.uniform('uRotation'), false, rotations[i]);
      gl.uniform3fv(die.uniform('uBody'), colors[i].body);
      gl.uniform3fv(die.uniform('uPips'), colors[i].pips);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    });
  }

  /** Frees the graphics memory right away instead of waiting for cleanup. */
  destroy() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private upload(program: Program, data: Float32Array, attributes: string[]) {
    const { gl } = this;
    const vertices = gl.createVertexArray();
    gl.bindVertexArray(vertices);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    attributes.forEach((name, i) => {
      const location = gl.getAttribLocation(program.handle, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        3,
        gl.FLOAT,
        false,
        attributes.length * 12,
        i * 12
      );
    });
    return vertices;
  }
}

class Program {
  readonly handle: WebGLProgram;
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    vertex: string,
    fragment: string
  ) {
    this.handle = gl.createProgram();
    this.attach(gl.VERTEX_SHADER, vertex);
    this.attach(gl.FRAGMENT_SHADER, fragment);
    gl.linkProgram(this.handle);
    if (!gl.getProgramParameter(this.handle, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(this.handle) ?? 'Shader error');
    }
  }

  uniform(name: string) {
    let location = this.uniforms.get(name);
    if (location === undefined) {
      location = this.gl.getUniformLocation(this.handle, name);
      this.uniforms.set(name, location);
    }
    return location;
  }

  private attach(type: GLenum, source: string) {
    const { gl } = this;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader error');
    }
    gl.attachShader(this.handle, shader);
  }
}

function viewMatrix(
  camera: Vec3,
  back: Vec3,
  focal: number,
  aspect: number
): Float32Array<ArrayBuffer> {
  const right = normalize(cross([0, 1, 0], back));
  const up = cross(back, right);
  const near = 1;
  const far = 60;
  const depth = (near + far) / (near - far);

  const row = (axis: Vec3, size: number) => [
    ...scale(axis, size),
    -dot(axis, camera) * size,
  ];
  const x = row(right, focal / aspect);
  const y = row(up, focal);
  const w = row(back, -1);
  const z = row(back, depth);
  z[3] += (2 * near * far) / (near - far);

  // WebGL wants the matrix column by column.
  return new Float32Array([0, 1, 2, 3].flatMap((i) => [x[i], y[i], z[i], w[i]]));
}

/** A cube with properly rounded edges, not just a cube with smooth shading. */
function roundedCube() {
  const core = HALF_EDGE - CORNER_RADIUS;
  const bend = 6;
  const steps: number[] = [];
  for (let i = 0; i <= bend; i++) {
    steps.push(core + CORNER_RADIUS * Math.tan((i / bend) * (Math.PI / 4)));
  }
  const grid = [...steps.map((v) => -v).reverse(), ...steps];
  const vertices: number[] = [];
  const indices: number[] = [];

  const faces: [Vec3, Vec3][] = [
    [[0, 1, 0], [0, 0, 1]],
    [[0, 0, 1], [0, 1, 0]],
    [[0, 0, 1], [1, 0, 0]],
    [[1, 0, 0], [0, 0, 1]],
    [[1, 0, 0], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0]],
  ];
  for (const [u, v] of faces) {
    const outward = cross(u, v);
    const first = vertices.length / 6;
    for (const b of grid) {
      for (const a of grid) {
        const onCube = add(
          scale(outward, HALF_EDGE),
          add(scale(u, a), scale(v, b))
        );
        const center = onCube.map((c) =>
          Math.max(-core, Math.min(core, c))
        ) as Vec3;
        const normal = normalize(subtract(onCube, center));
        vertices.push(...add(center, scale(normal, CORNER_RADIUS)), ...normal);
      }
    }
    const n = grid.length;
    for (let b = 0; b < n - 1; b++) {
      for (let a = 0; a < n - 1; a++) {
        const i = first + b * n + a;
        indices.push(i, i + 1, i + n, i + n, i + 1, i + n + 1);
      }
    }
  }

  return {
    vertices: new Float32Array(vertices),
    indices: new Uint16Array(indices),
  };
}
