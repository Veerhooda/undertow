// Refract the original photograph. Keep the CSS image underneath for WebGL loss.
export async function water(canvas, image, audio, peaks, peak, reduced) {
  await image.decode();
  const gl = canvas.getContext("webgl", { antialias: false });
  if (!gl) return;
  const program = gl.createProgram();
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  shader(
    gl.VERTEX_SHADER,
    `attribute vec2 point;
    varying vec2 uv;
    void main(){uv=vec2(point.x,-point.y)*.5+.5;gl_Position=vec4(point,0.,1.);}`,
  );
  shader(
    gl.FRAGMENT_SHADER,
    `precision highp float;
    varying vec2 uv;
    uniform sampler2D cover;
    uniform vec2 crop,offset;
    uniform vec3 rings[6];
    uniform float time,energy,ratio,depth;
    float grain(vec2 p){
      vec3 a=fract(p.xyx*vec3(.11369,.13787,.11987));
      a+=dot(a,a.yzx+19.19);
      return fract((a.x+a.y)*a.z);
    }
    float plankton(vec2 p,float z){
      p=p*(9.+z*11.)+vec2(.38*sin(time*.45+p.y*4.+z),time*(.31+z*.17)+z*23.);
      vec2 cell=floor(p);
      float a=grain(cell);
      vec2 local=fract(p)-.2-.6*vec2(a,grain(cell+15.));
      float d=length(local);
      float size=.013+.046*a*a;
      return (1.-smoothstep(.0,size,d))*(.55+.35*sin(6.*a+time))*a;
    }
    void main(){
      vec2 aspect=vec2(ratio,1.);
      vec2 bend=vec2(0.);
      float shine=0.;
      for(int i=0;i<6;i++){
        vec2 delta=(uv-rings[i].xy)*aspect;
        float age=max(0.,time-rings[i].z);
        float r=length(delta);
        float ring=r-age*.29;
        float wake=sin(92.*ring)*exp(-180.*ring*ring-1.45*age);
        bend+=.014*wake*delta/(r+.001);
        shine+=wake*.13;
      }
      vec2 p=uv*aspect;
      vec2 drift=vec2(sin(p.y*24.+time+sin(p.x*13.-time)),
                      cos(p.x*19.-time+sin(p.y*8.+time)));
      vec2 q=uv+(bend+(.001+energy*.0025+depth*.003)*drift)/aspect;
      q=.5+(q-.5)/(1.025+depth*.19+energy*.006);
      q.y+=depth*.065;
      vec3 col=texture2D(cover,offset+q*crop).rgb;
      p+=bend*2.;
      p=(p-.5*aspect)/(1.+depth*.22)+vec2(0.,depth*.24);
      float specks=plankton(p,0.)+.7*plankton(p,1.)+.5*plankton(p,2.);
      float ray=atan(uv.x-.79,uv.y+.3);
      float beams=pow(.5+.5*sin(ray*27.+sin(ray*10.+time*.48)+time*.28),5.)*(1.-uv.y);
      col*=1.+shine+energy*.07;
      col+=vec3(.48,.93,1.)*(specks*(.64+energy*.28)+beams*.12+max(0.,shine)*.22);
      float deep=smoothstep(.08,1.,depth);
      vec3 abyss=mix(vec3(.003,.079,.142),vec3(.002,.012,.055),uv.y);
      float glow=exp(-length((uv-vec2(.49,-.24))*vec2(1.8,3.)));
      abyss+=vec3(.01,.39,.52)*glow*(1.+beams*1.8);
      abyss+=vec3(.13,.6,.74)*(specks*.55+max(0.,shine)*.22);
      col=mix(col,abyss,deep*.97);
      gl_FragColor=vec4(col,1.);
    }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const point = gl.getAttribLocation(program, "point");
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const param of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D, param, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  const loc = (name) => gl.getUniformLocation(program, name);
  const u = Object.fromEntries(
    ["crop", "offset", "rings[0]", "ratio", "time", "depth", "energy"].map(
      (k) => [k, loc(k)],
    ),
  );
  const rings = new Float32Array(18).fill(-1000);
  const ocean = document.querySelector(".ocean");
  let index = 0;
  let last = -5000,
    frame = 0,
    energy = 0,
    prev = 0;
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    const d = Math.min(devicePixelRatio, 2048 / Math.max(w, h));
    canvas.width = w * d;
    canvas.height = h * d;
    gl.viewport(0, 0, canvas.width, canvas.height);
    const k = w / h / (image.naturalWidth / image.naturalHeight);
    const x = Math.min(1, k),
      y = Math.min(1, 1 / k);
    gl.uniform2f(u.crop, x, y);
    gl.uniform2f(
      u.offset,
      (1 - x) * (matchMedia("(max-aspect-ratio:1/1)").matches ? 0.89 : 0.7),
      (1 - y) * 0.5,
    );
    gl.uniform1f(u.ratio, w / h);
    start();
  }
  function start() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function render(now) {
    if (!document.body.classList.contains("deep")) {
      frame = 0;
      return;
    }
    frame = 0;
    if (reduced.matches || gl.isContextLost()) {
      canvas.style.opacity = 0;
      return;
    }
    if (now - prev < 30) {
      start();
      return;
    }
    prev = now;

    const level = (peaks[Math.floor(audio.currentTime * 12)] || 0) / peak;
    energy +=
      ((audio.paused
        ? 0
        : (0.18 + level) *
          (document.body.classList.contains("deep") ? 2.4 : 1)) -
        energy) *
      0.18;
    canvas.style.opacity = 1;
    gl.uniform1f(u.time, now * 0.001);
    gl.uniform3fv(u["rings[0]"], rings);
    gl.uniform1f(u.depth, Number(ocean.dataset.depth || 0));
    gl.uniform1f(u.energy, energy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    start();
  }
  function ripple(e) {
    if (!document.body.classList.contains("deep") || !ocean.contains(e.target))
      return;
    if (e.type === "pointermove" && performance.now() - last < 100) return;
    last = performance.now();
    rings.set(
      [
        e.clientX / canvas.clientWidth,
        e.clientY / canvas.clientHeight,
        last * 0.001,
      ],
      index * 3,
    );
    index = (index + 1) % 6;
    start();
  }
  new ResizeObserver(resize).observe(image);
  window.addEventListener("pointermove", ripple);
  window.addEventListener("pointerdown", ripple);
  audio.addEventListener("play", start);
  new MutationObserver(start).observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  reduced.addEventListener("change", start);
}
