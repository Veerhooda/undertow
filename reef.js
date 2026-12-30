import {
  WebGLRenderer,
  Scene,
  OrthographicCamera,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  DoubleSide,
} from "three";

// Body stations from caudal peduncle to snout: x, vertical radius, width, centre.
function anatomy() {
  const geo = new InstancedBufferGeometry(),
    vertices = [],
    indices = [];
  // Rounded fantail with a narrow caudal peduncle and full cheeks.
  const stations = [
    [-0.216, 0.042, 0.027, 0.004],
    [-0.17, 0.063, 0.045, 0.005],
    [-0.118, 0.112, 0.075, 0.01],
    [-0.06, 0.165, 0.113, 0.015],
    [0.025, 0.202, 0.146, 0.014],
    [0.116, 0.212, 0.158, 0.012],
    [0.192, 0.196, 0.151, 0.008],
    [0.264, 0.164, 0.131, 0.003],
    [0.33, 0.132, 0.108, 0.005],
    [0.386, 0.099, 0.079, 0.006],
    [0.425, 0.054, 0.049, 0],
    [0.451, 0.021, 0.021, -0.008],
    [0.455, 0.001, 0.001, -0.01],
  ];
  const sides = 24;
  stations.forEach(([x, h, w, mid], i) => {
    for (let j = 0; j < sides; j++) {
      const a = (Math.PI * 2 * j) / sides;
      vertices.push(x, mid + h * Math.sin(a), w * Math.cos(a), 0);
      if (i) {
        const k = i * sides + j,
          l = i * sides + ((j + 1) % sides);
        indices.push(k - sides, l - sides, k, l - sides, l, k);
      }
    }
  });
  // A fin is a curved membrane swept along diverging rays.
  function fan(kind, point) {
    const start = vertices.length / 4;
    for (let i = 0; i <= 14; i++)
      for (let j = 0; j <= 6; j++) {
        vertices.push(...point(i / 14, j / 6), kind);
        if (i && j) {
          const k = start + i * 7 + j;
          indices.push(k - 8, k - 7, k, k - 8, k, k - 1);
        }
      }
  }
  for (const sign of [-1, 1]) {
    fan(1, (u, v) => {
      const a = (u - 0.5) * 1.45;
      const len =
        (0.255 +
          0.14 * Math.pow(Math.sin(u * Math.PI), 0.7) -
          0.08 * Math.exp(-Math.pow((u - 0.52) * 8, 2))) *
        v;
      return [
        -0.174 - len * Math.cos(a),
        0.013 + (u - 0.5) * 0.088 + len * Math.sin(a),
        sign * (0.012 + v * v * 0.113) + 0.024 * Math.sin(4 * u) * v,
      ];
    });
    fan(3, (u, v) => [
      0.25 - 0.183 * v + 0.042 * v * u,
      -0.018 - 0.162 * v * u,
      0.115 * sign + sign * (0.074 * v + 0.045 * Math.sin(u * Math.PI) * v),
    ]);
    fan(3, (u, v) => [
      0.112 - v * (0.125 - 0.098 * u),
      -0.134 - v * (0.09 + 0.099 * Math.sin(Math.PI * u)),
      sign * (0.043 + 0.043 * v),
    ]);
  }
  fan(2, (u, v) => [
    -0.143 + 0.32 * u - 0.08 * v,
    0.091 + 0.11 * u + v * (0.045 + 0.172 * Math.sin(Math.PI * u)),
    0.013 * Math.sin(u * 4) * v,
  ]);
  fan(3, (u, v) => [
    -0.046 - 0.12 * v,
    -0.106 + u * 0.055 - v * 0.115 * (0.45 + Math.sin(Math.PI * u)),
    0,
  ]);
  geo.setAttribute("shape", new Float32BufferAttribute(vertices, 4));
  geo.setAttribute(
    "position",
    new Float32BufferAttribute(
      vertices.filter((_, i) => i % 4 !== 3),
      3,
    ),
  );
  geo.setIndex(indices);
  return geo;
}
const vertexShader = `
attribute vec4 shape;
attribute vec4 pose;
attribute vec4 course;
attribute vec4 motion;
varying vec4 body;
varying vec3 world;
varying float clarity;
varying float luster;
varying float poseSize;
void main(){
 vec3 f=normalize(course.xyz);
 vec3 side=normalize(cross(f,vec3(.001,1.,.002)));
 vec3 up=cross(side,f);
 float bank=motion.z;
 vec3 top=up*cos(bank)+side*sin(bank);
 vec3 flank=side*cos(bank)-up*sin(bank);
 float x=shape.x;
 float flex=sin(motion.x+6.4*x)*motion.y;
 float bend=flex*pow(max(.0,.29-x),2.);
 if(shape.w>.5) bend+=.025*sin(motion.x*.73+shape.y*13.+shape.z*12.)*smoothstep(.1,.52,abs(x)+abs(shape.y));
 vec3 p=vec3(x+.48*abs(bend)*abs(flex),shape.y,shape.z+bend);
 world=pose.xyz+(f*p.x+top*p.y+flank*p.z)*pose.w;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
 body=shape;
 clarity=course.w;
 luster=motion.w;poseSize=pose.w*.001;
}`;
const fragmentShader = `
uniform float t;
varying vec4 body;
varying vec3 world;
varying float clarity;
varying float luster;
varying float poseSize;
void main(){
 vec3 n=normalize(cross(dFdx(world),dFdy(world)));
 if(n.z<0.)n=-n;
 float x=body.x,y=body.y;
 float h=y/max(.07,.208-.98*(x-.116)*(x-.116));
 float sun=sin(world.x*.019+sin(world.y*.039+t*.8)+t*.64);
 vec3 lamp=normalize(vec3(-.3+.32*sun,.91,.48));
 float diffuse=max(0.,dot(n,lamp));
 float spec=pow(max(0.,dot(n,normalize(lamp+vec3(0.,0.,1.)))),17.);
 vec3 base=mix(vec3(1.,.64,.22),vec3(1.,.29,.019),smoothstep(-.93,.12,h));
 base=mix(base,vec3(.95,.115,.014),smoothstep(.09,.96,h));
 float row=floor(y*34.);
 vec2 tile=fract(vec2(x*29.+.5*mod(row,2.),y*34.))-.5;
 float arc=1.-smoothstep(.018,.16,abs(length(tile+vec2(.16,0.))-.49));
 float scales=arc*smoothstep(.025,.052,poseSize)*(1.-smoothstep(.19,.25,x));
 vec3 lit=base*(.78+.34*diffuse+.12*sun)*luster+vec3(1.,.71,.32)*(.31*spec+scales*(.13+.25*spec));
 float alpha=1.;
 if(body.w>.5){
  float edge=body.w<1.5?smoothstep(.19,.50,-x):smoothstep(.135,.341,abs(y));
  float rays=body.w<1.5?atan(y+.001,-x-.105):x-y*.47;
  float rib=.5+.5*cos(rays*(body.w<1.5?58.:240.));
  lit=mix(vec3(1.,.33,.065),vec3(.98,.82,.62),edge)*(.71+.26*rib+.16*diffuse);
  alpha=.89-.51*edge+.11*rib;
 }else{
  float eye=length(vec2(x-.354,y-.026));
  lit*=1.-.32*(1.-smoothstep(.003,.012,abs(x-.265+2.2*y*y)))*(1.-smoothstep(.072,.13,abs(y)));
  lit=mix(lit,vec3(.96,.62,.17),1.-smoothstep(.038,.047,eye));
  lit=mix(lit,vec3(.049,.024,.016),1.-smoothstep(.027,.036,eye));
  lit+=vec3(.98)*(1.-smoothstep(.004,.011,length(vec2(x-.363,y-.039))));
 }
 vec3 water=vec3(.014,.11,.168);
 gl_FragColor=vec4(mix(water,lit,clarity),alpha);
}`;
export function reef(canvas, fish) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return null;
  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  const scene = new Scene(),
    camera = new OrthographicCamera(0, 1, 1, 0, 1, 3000);
  camera.position.z = 1500;
  const geo = anatomy();
  geo.instanceCount = fish.length;
  function attribute(name) {
    const a = new InstancedBufferAttribute(
      new Float32Array(fish.length * 4),
      4,
    );
    geo.setAttribute(name, a);
    return a;
  }
  const pose = attribute("pose"),
    course = attribute("course"),
    motion = attribute("motion");
  const mat = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: DoubleSide,
    transparent: true,
    uniforms: { t: { value: 0 } },
  });
  mat.forceSinglePass = true;
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    resize(w, h, d) {
      renderer.setPixelRatio(d);
      renderer.setSize(w, h, false);
      camera.right = w;
      camera.top = h;
      camera.updateProjectionMatrix();
    },
    paint(t, h) {
      fish.forEach((f, i) => {
        pose.setXYZW(i, f.x, h - f.y, f.z * 310, f.len);
        course.setXYZW(
          i,
          Math.cos(f.pitch) * Math.cos(f.yaw),
          -Math.sin(f.pitch),
          Math.cos(f.pitch) * Math.sin(f.yaw),
          f.clarity,
        );
        motion.setXYZW(i, f.tail, 0.23 + 0.26 * f.effort, f.bank, f.luster);
      });
      pose.needsUpdate = course.needsUpdate = motion.needsUpdate = true;
      mat.uniforms.t.value = t;
      renderer.render(scene, camera);
    },
  };
}
