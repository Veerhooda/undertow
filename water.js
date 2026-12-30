import {
  Scene,
  Mesh,
  PlaneGeometry,
  OrthographicCamera,
  WebGLRenderTarget,
  ShaderMaterial,
  Texture,
  CanvasTexture,
  LinearFilter,
} from "three";
import { diver } from "./diver.js";

// The swimmer and fish share a depth buffer. A single final pass refracts
// their edges, the water plate, the portal, and the suspended particles.
export function water(renderer, scene, field, portal) {
  const target = new WebGLRenderTarget(1, 1, { samples: 0 });
  const cover = document.querySelector(".art"),
    plate = document.querySelector("#waterPlate");
  const photo = new Texture(cover),
    background = new Texture(plate);
  photo.flipY = background.flipY = false;
  let moon = new CanvasTexture(portal);
  moon.flipY = false;
  moon.generateMipmaps = false;
  moon.minFilter = LinearFilter;
  const swimmer = diver(photo, field);
  scene.add(swimmer.mesh);
  let ready = false;
  Promise.all([cover.decode(), plate.decode()])
    .then(() => {
      photo.needsUpdate = background.needsUpdate = true;
      ready = true;
    })
    .catch(() => {
      console.warn("Using still cover fallback");
    });
  const post = new Scene(),
    camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const uniforms = {
    film: { value: target.texture },
    openWater: { value: background },
    swell: { value: field.texture },
    portal: { value: moon },
    ratio: { value: 1 },
    time: { value: 0 },
    depth: { value: 0 },
    energy: { value: 0 },
    sleeve: { value: 0 },
    pixel: { value: [1, 1] },
    focus: { value: 0.7 },
  };
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec2 v;
 void main(){v=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `precision highp float;
 varying vec2 v;
 uniform sampler2D film,openWater,swell,portal;
 uniform float ratio,time,depth,energy,sleeve,focus;
 uniform vec2 pixel;
 float grain(vec2 p){
  vec3 a=fract(p.xyx*vec3(.11369,.13787,.11987));a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);
 }
 float particles(vec2 p,float z){
  p=p*(10.+z*13.)+vec2(.41*sin(time*.42+p.y*4.+z),time*(.29+z*.18)+z*23.);
  vec2 cell=floor(p);float a=grain(cell);
  vec2 local=fract(p)-.2-.6*vec2(a,grain(cell+15.));
  return (1.-smoothstep(.0,.012+.043*a*a,length(local)))*(.52+.34*sin(6.*a+time))*a;
 }
 void main(){
  vec2 aspect=vec2(ratio,1.);
  vec2 q=v*aspect;
  vec2 wave=texture2D(swell,v).rg-vec2(128./255.);
  float n=sin(q.y*19.+time*.82+sin(q.x*12.-time*.57));
  vec2 flow=vec2(n,cos(q.x*16.-time*.66+sin(q.y*9.+time*.62)));
  vec2 bend=(.021*wave+(.00085+.00072*energy)*flow)/aspect;
  vec2 uv=clamp(v+bend,vec2(.001),vec2(.999));
  float k=ratio/(1672./941.);
  vec2 crop=vec2(min(1.,k),min(1.,1./k))/(1.024+.08*depth);
  vec2 back=(1.-crop)*vec2(focus,.5)+crop*(uv+.0025*flow+vec2(.005*sin(time*.29),.004*cos(time*.47)));
  vec3 water=texture2D(openWater,back).rgb;
  float deep=smoothstep(.055,.95,depth);
  float ray=atan(back.x-.78,back.y+.24);
  float beam=pow(.5+.5*sin(38.*ray+sin(12.*ray+time*.52)+time*.24),5.)*(1.-v.y);
  float glow=exp(-length((v-vec2(.49,-.24))*vec2(1.8,3.)));
  vec3 dark=mix(vec3(.003,.075,.132),vec3(.002,.012,.05),v.y)+vec3(.015,.4,.53)*glow*(1.+beam*1.8);
  water=mix(water,dark,deep);
  if(depth>.42){
   vec4 sky=texture2D(portal,uv);
   water=mix(water,sky.rgb,sky.a);
  }
  vec2 st=vec2(uv.x,1.-uv.y);
  vec2 dx=pixel*.62;
  vec4 actor=texture2D(film,st)*.48;
  actor+=.13*(texture2D(film,st+dx)+texture2D(film,st-dx)+texture2D(film,st+vec2(dx.x,-dx.y))+texture2D(film,st+vec2(-dx.x,dx.y)));
  vec3 col=water*(1.-actor.a)+actor.rgb;
  // Gold light scattered from nearby scales onto the dark cloth.
  vec2 spill=vec2(.009/ratio,.009);
  vec3 nearby=texture2D(film,st+spill).rgb+texture2D(film,st-spill).rgb+
              texture2D(film,st+vec2(spill.x,-spill.y)).rgb+texture2D(film,st+vec2(-spill.x,spill.y)).rgb;
  float warm=max(0.,nearby.r-nearby.g*1.25);
  col+=warm*vec3(.035,.016,.004)*actor.a;
  float flicker=sin(q.y*31.+time*.53+3.*n+sin(34.*q.x+time*.77));
  col*=1.+.054*flicker*(1.-v.y)+.022*energy+.22*wave.x;
  vec2 dust=q+bend*aspect*2.+vec2(0.,depth*.36);
  float speck=particles(dust,0.)+.67*particles(dust,1.)+.46*particles(dust,2.);
  col+=vec3(.32,.85,.98)*(.49*speck+.052*beam+.053*length(wave));
  col*=1.-.24*sleeve-.14*dot(v-.5,v-.5);
  col+=(grain(gl_FragCoord.xy+floor(time*16.))-.5)*.026;
  gl_FragColor=vec4(col,1.);
 }`,
  });
  const plane = new Mesh(new PlaneGeometry(2, 2), material);
  plane.frustumCulled = false;
  post.add(plane);
  let energy = 0;
  return {
    swimmer,
    background,
    resize(w, h, d) {
      moon.dispose();
      moon = new CanvasTexture(portal);
      moon.flipY = false;
      moon.generateMipmaps = false;
      moon.minFilter = LinearFilter;
      uniforms.portal.value = moon;
      target.setSize(
        Math.max(1, Math.floor(w * d)),
        Math.max(1, Math.floor(h * d)),
      );
      uniforms.ratio.value = w / h;
      uniforms.pixel.value = [1 / target.width, 1 / target.height];
    },
    render(camera3, t, state) {
      const { depth, sleeve, level, dt } = state;
      if (!ready) {
        swimmer.mesh.visible = false;
        renderer.render(scene, camera3);
        return;
      }
      swimmer.mesh.visible = depth < 0.79;
      swimmer.mesh.material.uniforms.descent.value = depth;
      energy += (level - energy) * (1 - Math.exp(-dt * 6));
      if (depth > 0.42) moon.needsUpdate = true;
      uniforms.focus.value = sleeve
        ? 0.87
        : uniforms.ratio.value <= 1
          ? 0.79
          : 0.7;
      uniforms.sleeve.value = Number(sleeve);
      uniforms.time.value = t;
      uniforms.energy.value = energy;
      uniforms.depth.value = depth;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera3);
      renderer.setRenderTarget(null);
      renderer.render(post, camera);
    },
  };
}
