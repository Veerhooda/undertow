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
  const stations = [
    [-0.32, 0.022, 0.013, 0],
    [-0.24, 0.037, 0.021, 0.002],
    [-0.14, 0.076, 0.043, 0.004],
    [-0.02, 0.106, 0.06, 0.006],
    [0.12, 0.122, 0.073, 0.008],
    [0.23, 0.114, 0.072, 0.005],
    [0.32, 0.087, 0.057, 0.003],
    [0.38, 0.05, 0.038, -0.007],
    [0.436, 0.006, 0.004, -0.014],
  ];
  const sides = 12;
  stations.forEach(([x, height, width, mid], i) => {
    for (let j = 0; j < sides; j++) {
      const a = (2 * Math.PI * j) / sides;
      vertices.push(x, mid + height * Math.sin(a), width * Math.cos(a), 0);
      if (!i) continue;
      const k = i * sides + j,
        l = i * sides + ((j + 1) % sides);
      indices.push(k - sides, l - sides, k, l - sides, l, k);
    }
  });
  function fin(...points) {
    const start = vertices.length / 4;
    points.forEach(([x, y, z = 0], i) => {
      vertices.push(x, y, z, 1);
      if (i >= 2) indices.push(start, start + i - 1, start + i);
    });
  }
  for (const side of [-1, 1]) {
    fin(
      [-0.3, 0],
      [-0.33, 0.026 * side],
      [-0.565, 0.127 * side],
      [-0.526, 0.079 * side],
      [-0.424, 0],
    );
    fin(
      [0.2, 0, 0.06 * side],
      [0.19, -0.03, 0.07 * side],
      [0.015, -0.057, 0.117 * side],
      [0.06, -0.02, 0.093 * side],
    );
  }
  fin([0.096, 0.11], [-0.035, 0.183], [-0.099, 0.143], [-0.16, 0.066]);
  fin([-0.07, -0.079], [-0.18, -0.111], [-0.17, -0.043]);
  fin([0.07, -0.095], [-0.043, -0.15], [-0.021, -0.086]);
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
varying float silver;
void main(){
 vec3 f=normalize(course.xyz);
 vec3 side=normalize(cross(f,vec3(.001,1.,.002)));
 vec3 up=cross(side,f);
 float bank=motion.z;
 vec3 top=up*cos(bank)+side*sin(bank);
 vec3 flank=side*cos(bank)-up*sin(bank);
 float x=shape.x;
 float flex=sin(motion.x+6.4*x)*motion.y;
 float bend=flex*pow(max(.0,.31-x),2.);
 vec3 p=vec3(x+.48*abs(bend)*abs(flex),shape.y,shape.z+bend);
 world=pose.xyz+(f*p.x+top*p.y+flank*p.z)*pose.w;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
 body=shape;
 clarity=course.w;
 silver=motion.w;
}`;
const fragmentShader = `
uniform float t;
varying vec4 body;
varying vec3 world;
varying float clarity;
varying float silver;
void main(){
 vec3 n=normalize(cross(dFdx(world),dFdy(world)));
 if(n.z<0.)n=-n;
 float x=body.x,y=body.y;
 float h=y/max(.03,.12-.46*(x-.10)*(x-.10));
 vec3 base=mix(vec3(.65,.80,.83),vec3(.095,.39,.46),smoothstep(-.45,.55,h));
 base=mix(base,vec3(.018,.12,.19),smoothstep(.30,.93,h));
 float stripe=(1.-smoothstep(.008,.024,abs(y-.006-.015*x)))*(1.-smoothstep(.23,.285,x));
 base+=vec3(.21,.32,.34)*stripe;
 float shimmer=sin(world.x*.032+sin(world.y*.024+t)+t*.8);
 vec3 lamp=normalize(vec3(-.25+.25*shimmer,.85,.55));
 float spec=pow(max(0.,dot(n,normalize(lamp+vec3(0.,0.,1.)))),13.);
 vec3 lit=base*(.56+.46*max(0.,dot(n,lamp))+.16*shimmer)+vec3(.56,.83,.89)*spec;
 lit*=silver;
 float alpha=1.;
 if(body.w>.5){
  lit=mix(vec3(.19,.46,.51),vec3(.59,.76,.73),.5+.5*sin(155.*y+62.*x));
  alpha=.50+.22*abs(n.z);
 }else{
  float eye=length(vec2(x-.327,y-.014));
  lit*=1.-.35*(1.-smoothstep(.002,.009,abs(x-.24+.36*y*y*8.)));
  lit=mix(lit,vec3(.76,.85,.72),1.-smoothstep(.023,.031,eye));
  lit=mix(lit,vec3(.006,.025,.034),1.-smoothstep(.015,.023,eye));
  lit+=vec3(.96)*(1.-smoothstep(.002,.007,length(vec2(x-.333,y-.021))));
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
          0.26 + 0.74 * f.z,
        );
        motion.setXYZW(i, f.tail, 0.13 + 0.17 * f.effort, f.bank, f.silver);
      });
      pose.needsUpdate = course.needsUpdate = motion.needsUpdate = true;
      mat.uniforms.t.value = t;
      renderer.render(scene, camera);
    },
  };
}
