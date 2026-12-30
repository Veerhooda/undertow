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

// The swimmer, fish, sheer chiffon layers, hair ribbons, and bubbles share one depth buffer.
// A single cinematic final pass handles water refraction, chromatic dispersion, optical light-wrap,
// volumetric god-ray veiling scatter, warm fish bounce onto cloth, and filmic tone mapping.
export function water(renderer, scene, field, portal) {
  const target = new WebGLRenderTarget(1, 1, { samples: 0 });
  const plate = document.querySelector("#waterPlate");
  const background = new Texture(plate);
  background.flipY = false;
  let glints = new CanvasTexture(portal);
  glints.flipY = false;
  glints.generateMipmaps = false;
  glints.minFilter = LinearFilter;
  const swimmer = diver(field);
  scene.add(swimmer.mesh);
  let ready = false;
  plate
    .decode()
    .then(() => {
      background.needsUpdate = true;
      ready = true;
    })
    .catch(() => {
      console.warn("Using still cover fallback");
    });
  const post = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const uniforms = {
    film: { value: target.texture },
    openWater: { value: background },
    swell: { value: field.texture },
    portal: { value: glints },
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
uniform sampler2D film, openWater, swell, portal;
uniform float ratio, time, depth, energy, sleeve, focus;
uniform vec2 pixel;

float grain(vec2 p){
  vec3 a = fract(p.xyx * vec3(.11369, .13787, .11987));
  a += dot(a, a.yzx + 19.19);
  return fract((a.x + a.y) * a.z);
}

float particles(vec2 p, float z){
  p = p * (10. + z * 14.) + vec2(.42 * sin(time * .38 + p.y * 4. + z), time * (.26 + z * .16) + z * 23.);
  vec2 cell = floor(p);
  float a = grain(cell);
  vec2 local = fract(p) - .2 - .6 * vec2(a, grain(cell + 15.));
  return (1. - smoothstep(.0, .011 + .046 * a * a, length(local))) * (.52 + .36 * sin(5.6 * a + time)) * a;
}

vec3 filmic(vec3 x){
  // Subtle ACES-inspired rolloff keeps bright cyan shafts luminous without hard clipping.
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main(){
  vec2 aspect = vec2(ratio, 1.);
  vec2 q = v * aspect;
  vec2 wave = texture2D(swell, v).rg - vec2(128. / 255.);
  float n = sin(q.y * 19. + time * .78 + sin(q.x * 12. - time * .54));
  vec2 flow = vec2(n, cos(q.x * 16. - time * .62 + sin(q.y * 9. + time * .58)));
  vec2 bend = (.019 * wave + (.0008 + .00068 * energy) * flow) / aspect;
  vec2 uv = clamp(v + bend, vec2(.001), vec2(.999));

  float k = ratio / (1672. / 941.);
  vec2 crop = vec2(min(1., k), min(1., 1. / k)) / (1.022 + .075 * depth);
  vec2 back = (1. - crop) * vec2(focus, .5) + crop * (uv + .0022 * flow + vec2(.004 * sin(time * .27), .003 * cos(time * .43)));

  // Subtle chromatic dispersion across water ripples for realistic underwater lens optics.
  vec2 ca = wave * 0.0045 / aspect;
  vec3 water = vec3(
    texture2D(openWater, clamp(back + ca, 0.001, 0.999)).r,
    texture2D(openWater, back).g,
    texture2D(openWater, clamp(back - ca, 0.001, 0.999)).b
  );

  float deep = smoothstep(.055, .95, depth);
  float ray = atan(back.x - .78, back.y + .24);
  float beam = pow(.5 + .5 * sin(34. * ray + sin(11. * ray + time * .48) + time * .22), 5.) * (1. - v.y);
  float glow = exp(-length((v - vec2(.52, -.22)) * vec2(1.75, 2.8)));
  vec3 dark = mix(vec3(.003, .072, .128), vec3(.002, .011, .048), v.y) + vec3(.016, .38, .50) * glow * (1. + beam * 1.65);
  water = mix(water, dark * vec3(.72, 1.24, .90), deep * .86);
  if (depth > .42) {
    vec4 sky = texture2D(portal, uv);
    water = mix(water, sky.rgb, sky.a);
  }

  // Smoothly anti-aliased multi-tap foreground actor composite.
  vec2 st = vec2(uv.x, 1. - uv.y);
  vec2 dx = pixel * .60;
  vec4 actor = texture2D(film, st) * .48;
  actor += .13 * (
    texture2D(film, st + dx) +
    texture2D(film, st - dx) +
    texture2D(film, st + vec2(dx.x, -dx.y)) +
    texture2D(film, st + vec2(-dx.x, dx.y))
  );

  // Subtle optical light-wrap (halation): sample a tight 3.5px neighborhood around the edge
  // using a soft blurred water average so bright cyan rays kiss backlit hair/fingers/chiffon
  // WITHOUT stamping sharp white bubble dots across the swimmer's dark silhouette!
  vec2 r1 = vec2(.0038 / ratio, .0038);
  vec2 r2 = r1 * 1.9;
  float haloA = 1.0 - (
    texture2D(film, st + r1).a + texture2D(film, st - r1).a +
    texture2D(film, st + vec2(r1.x, -r1.y)).a + texture2D(film, st + vec2(-r1.x, r1.y)).a +
    texture2D(film, st + r2).a + texture2D(film, st - r2).a +
    texture2D(film, st + vec2(r2.x, -r2.y)).a + texture2D(film, st + vec2(-r2.x, r2.y)).a
  ) * 0.125;
  float wrapMask = smoothstep(0.08, 0.72, haloA) * actor.a;
  vec2 wb = vec2(0.012 / ratio, 0.012);
  vec3 softWater = (
    texture2D(openWater, clamp(back + wb, 0.001, 0.999)).rgb +
    texture2D(openWater, clamp(back - wb, 0.001, 0.999)).rgb +
    texture2D(openWater, clamp(back + vec2(wb.x, -wb.y), 0.001, 0.999)).rgb +
    texture2D(openWater, clamp(back + vec2(-wb.x, wb.y), 0.001, 0.999)).rgb
  ) * 0.25;
  vec3 wrapTint = mix(softWater, dark * vec3(.72, 1.24, .90), deep * .86);
  vec3 lightWrap = wrapTint * wrapMask * mix(0.18, 0.08, depth);

  vec3 col = water * (1. - actor.a) + actor.rgb + lightWrap;

  // Warm gold light scattered from nearby orange scales onto dark cloth & palms.
  vec2 spill = vec2(.011 / ratio, .011);
  vec3 nearby =
    texture2D(film, st + spill).rgb + texture2D(film, st - spill).rgb +
    texture2D(film, st + vec2(spill.x, -spill.y)).rgb + texture2D(film, st + vec2(-spill.x, spill.y)).rgb;
  float warm = max(0., nearby.r - nearby.g * 1.18);
  col += warm * vec3(.042, .019, .004) * actor.a;

  // Soft foreground atmospheric god-ray veil sits BETWEEN camera & swimmer for true depth immersion!
  float veil = beam * (0.042 + 0.028 * glow) * (1.0 - 0.38 * depth);
  col += mix(vec3(.24, .88, .92), vec3(.14, .62, .72), depth) * veil;

  float flicker = sin(q.y * 30. + time * .49 + 3. * n + sin(33. * q.x + time * .72));
  col *= 1. + .042 * flicker * (1. - v.y) + .018 * energy + .16 * wave.x;

  // Attenuate dust specks over the opaque silhouette so her body never looks speckled!
  vec2 dust = q + bend * aspect * 2. + vec2(0., depth * .34);
  float speck = particles(dust, 0.) + .67 * particles(dust, 1.) + .46 * particles(dust, 2.);
  float speckVis = mix(1.0, 0.22, clamp(actor.a, 0.0, 1.0));
  col += vec3(.34, .88, .99) * (.44 * speck * speckVis + .028 * beam + .042 * length(wave));

  col *= 1. - .20 * sleeve - .16 * dot(v - .5, v - .5);
  col = mix(col, filmic(col * 1.06), 0.35);
  col += (grain(gl_FragCoord.xy + floor(time * 16.)) - .5) * .022;
  gl_FragColor = vec4(col, 1.);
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
      glints.dispose();
      glints = new CanvasTexture(portal);
      glints.flipY = false;
      glints.generateMipmaps = false;
      glints.minFilter = LinearFilter;
      uniforms.portal.value = glints;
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
      swimmer.mesh.visible = true;

      energy += (level - energy) * (1 - Math.exp(-dt * 6));
      if (depth > 0.42) glints.needsUpdate = true;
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
