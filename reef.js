import {
  WebGLRenderer,
  Scene,
  OrthographicCamera,
  PlaneGeometry,
  InstancedMesh,
  ShaderMaterial,
  InstancedBufferAttribute,
  Texture,
  LinearFilter,
  LinearMipmapLinearFilter,
  DoubleSide,
} from "three";

// Each species uses a pair of curved flanks, meeting along the fins.
// x runs tail to nose. The travelling wave grows towards the tail.
const vertexShader = `
attribute vec4 pose;
attribute vec4 traits;
uniform float t;
uniform vec4 boxes[4];
varying vec2 vUv;
varying float light;
varying float opacity;
void main(){
  vec4 box=boxes[int(traits.x)];
  vUv=box.xy+vec2(uv.x,1.-uv.y)*box.zw;
  float x=uv.x-.5,y=(uv.y-.5)*box.w/box.z;
  float wave=sin(14.*t+traits.y+5.*x);
  float girth=.105*sqrt(max(0.,1.-pow(abs((x-.07)/.402),2.)-pow(abs(y/.197),2.)));
  float z=girth*traits.w + wave*.17*pow(1.-uv.x,2.);
  float yaw=.43*sin(t*1.8+traits.y)+.18*wave;
  float xx=x*cos(yaw)+z*sin(yaw);
  float zz=z*cos(yaw)-x*sin(yaw);
  float c=cos(pose.w),s=sin(pose.w);
  float side=c<0.?-1.:1.;
  vec2 position2=vec2(xx*c-y*side*s,xx*s+y*side*c);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(pose.xy+position2*pose.z,traits.z*250.+zz*pose.z,1.);
  light=.76+.28*traits.z+.22*max(0.,wave)*girth*8.+.13*sin(13.*y+2.*t+traits.y);
  opacity=traits.z;
}`;
const fragmentShader = `
uniform sampler2D atlas;
varying vec2 vUv;
varying float light;
varying float opacity;
void main(){
 vec4 pixel=texture2D(atlas,vUv);
 if(pixel.a<.18) discard;
 vec3 rgb=mix(vec3(.018,.14,.22),pixel.rgb*light, .44+.56*opacity);
 gl_FragColor=vec4(rgb,pixel.a);
}`;
export function reef(canvas, image, boxes, fish) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return null;
  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  const scene = new Scene(),
    camera = new OrthographicCamera(0, 1, 1, 0, 1, 2000);
  camera.position.z = 1000;
  const texture = new Texture(image);
  texture.flipY = false;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  const geo = new PlaneGeometry(1, 1, 26, 12);
  const count = fish.length * 2;
  const pose = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const traits = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  geo.setAttribute("pose", pose);
  geo.setAttribute("traits", traits);
  const mat = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: DoubleSide,
    transparent: true,
    uniforms: {
      atlas: { value: texture },
      t: { value: 0 },
      boxes: { value: boxes.flat() },
    },
  });
  mat.forceSinglePass = true;
  const mesh = new InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  scene.add(mesh);
  for (let i = 0; i < count; i++) {
    const f = fish[i >> 1];
    traits.setXYZW(i, f.type, f.phase, f.z, i % 2 ? 1 : -1);
  }
  return {
    resize(w, h, d) {
      renderer.setPixelRatio(d);
      renderer.setSize(w, h, false);
      camera.right = w;
      camera.top = h;
      camera.updateProjectionMatrix();
    },
    paint(t, h) {
      for (let i = 0; i < count; i++) {
        const f = fish[i >> 1];
        pose.setXYZW(i, f.x, h - f.y, f.len, -f.angle);
      }
      pose.needsUpdate = true;
      mat.uniforms.t.value = t;
      renderer.render(scene, camera);
    },
  };
}
