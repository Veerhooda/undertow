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
    uniform vec2 crop,offset,cursor;
    uniform float time,energy,age,ratio;
    void main(){
      vec2 aspect=vec2(ratio,1.);
      vec2 delta=(uv-cursor)*aspect;
      float r=length(delta);
      float ring=r-age*.31;
      float wake=sin(70.*ring)*exp(-45.*ring*ring-1.6*age);
      vec2 p=uv*aspect;
      vec2 drift=vec2(sin(p.y*24.+time+sin(p.x*13.-time)),
                      cos(p.x*19.-time+sin(p.y*8.+time)));
      vec2 q=uv+(.012*wake*delta/(r+.001)+energy*.004*drift)/aspect;
      vec3 col=texture2D(cover,offset+q*crop).rgb;
      gl_FragColor=vec4(col*(1.+.08*wake+energy*.055),1.);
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
    ["crop", "offset", "cursor", "ratio", "time", "age", "energy"].map((k) => [
      k,
      loc(k),
    ]),
  );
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
    const age = (now - last) / 1000;
    const level = (peaks[Math.floor(audio.currentTime * 12)] || 0) / peak;
    energy +=
      ((audio.paused
        ? 0
        : (0.18 + level) *
          (document.body.classList.contains("deep") ? 2.4 : 1)) -
        energy) *
      0.18;
    if (age > 3 && audio.paused && energy < 0.005) {
      canvas.style.opacity = 0;
      return;
    }
    canvas.style.opacity = 1;
    gl.uniform1f(u.time, now * 0.001);
    gl.uniform1f(u.age, Math.max(age, 0));
    gl.uniform1f(u.energy, energy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    start();
  }
  function ripple(e) {
    if (
      e.target.closest("button,a,input,dialog") ||
      e.clientY > canvas.clientHeight
    )
      return;
    if (e.type === "pointermove" && performance.now() - last < 550) return;
    last = performance.now();
    gl.uniform2f(
      u.cursor,
      e.clientX / canvas.clientWidth,
      e.clientY / canvas.clientHeight,
    );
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
