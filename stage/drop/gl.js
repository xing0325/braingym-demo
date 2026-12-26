// 薄薄一层 WebGL2：程序、纹理、双缓冲。纹理一律 y 朝下（v = 0 是顶），只有最后画到屏幕时翻一次。
const vertex = (flip) => `#version 300 es
precision highp float; layout(location=0) in vec2 a; out vec2 uv;
void main(){ uv = a*.5+.5; gl_Position = vec4(a.x, a.y*${flip ? '-1.' : '1.'}, 0., 1.); }`;

export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, stencil: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('这个浏览器没有 WebGL2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('显卡不能往浮点纹理上画');
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const programs = new Set(), textures = new Set(), frames = new Set();   // 借了显卡什么，都记着，走的时候一样样还

  const compile = (type, source) => {
    const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const toTexture = compile(gl.VERTEX_SHADER, vertex(false)), toScreen = compile(gl.VERTEX_SHADER, vertex(true));
  const triangle = gl.createBuffer(), vao = gl.createVertexArray();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

  /** 返回 draw(画到哪, 参数, 只画哪几排)。画到哪是 null 就是屏幕 */
  function program(source, screen = false) {
    const p = gl.createProgram(), fs = compile(gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float; precision highp sampler2D; in vec2 uv;\n${source}`);
    gl.attachShader(p, screen ? toScreen : toTexture); gl.attachShader(p, fs); gl.linkProgram(p); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    programs.add(p);
    const slots = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); slots[a.name.replace('[0]', '')] = { at: gl.getUniformLocation(p, a.name), type: a.type, many: a.size > 1 }; }
    return (dst, values, band) => {
      gl.useProgram(p); let unit = 0;
      for (const k in values) {
        const u = slots[k], v = values[k]; if (!u) continue;
        if (u.type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(u.at, unit++); }
        else if (u.type === gl.FLOAT) gl.uniform1f(u.at, v);
        else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.at, v);
        else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.at, v);
        else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.at, v);
        else gl.uniform1i(u.at, v);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst?.fbo ?? null);
      gl.viewport(0, 0, dst?.w ?? gl.drawingBufferWidth, dst?.h ?? gl.drawingBufferHeight);
      if (band) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, band[0], dst.w, band[1]); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (band) gl.disable(gl.SCISSOR_TEST);
    };
  }

  const texture = (filter, wrapX, wrapY, mag = filter) => {
    const tex = gl.createTexture(); textures.add(tex); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, wrapX], [gl.TEXTURE_WRAP_T, wrapY]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return tex;
  };
  const drop = (tex) => { gl.deleteTexture(tex); textures.delete(tex); };

  /** 能往上画的一张。kind：r、rg 是浮点，rg8 是 0–1 */
  const KIND = { r: [gl.R16F, gl.RED, gl.HALF_FLOAT], rg: [gl.RG16F, gl.RG, gl.HALF_FLOAT], rg8: [gl.RG8, gl.RG, gl.UNSIGNED_BYTE] };
  function target(w, h, kind, { filter = gl.LINEAR, wrapY = gl.CLAMP_TO_EDGE } = {}) {
    const tex = texture(filter, gl.CLAMP_TO_EDGE, wrapY), fbo = gl.createFramebuffer(), [inner, format, type] = KIND[kind];
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, null);
    frames.add(fbo); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const t = {
      tex, fbo, w, h,
      clear(r = 0, g = 0) { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.clearColor(r, g, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); },
      free() { drop(tex); gl.deleteFramebuffer(fbo); frames.delete(fbo); },
    };
    t.clear(); return t;
  }
  function pair(...a) {
    let x = target(...a), y = target(...a);
    return { get read() { return x; }, get write() { return y; }, swap() { [x, y] = [y, x]; }, clear(...c) { x.clear(...c); y.clear(...c); }, free() { x.free(); y.free(); } };
  }

  /** 从画布或一串数来的一张，带缩小版。put 换掉其中一块，换完了再 mip() */
  const SHEET = { r8: [gl.R8, gl.RED], rg8: [gl.RG8, gl.RG], rgba8: [gl.RGBA8, gl.RGBA] };
  function sheet(w, h, kind, { wrapX = gl.CLAMP_TO_EDGE, wrapY = gl.CLAMP_TO_EDGE, mips = true } = {}) {
    const tex = texture(mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, wrapX, wrapY, gl.LINEAR), [inner, format] = SHEET[kind];
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, inner, w, h);
    if (mips && aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    const bind = () => gl.bindTexture(gl.TEXTURE_2D, tex);
    return {
      tex, w, h,
      put(source, y = 0, rows = h) { bind(); source.getContext ? gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, rows, format, gl.UNSIGNED_BYTE, source) : gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, rows, format, gl.UNSIGNED_BYTE, source, 0); },
      mip() { bind(); gl.generateMipmap(gl.TEXTURE_2D); },
      free() { drop(tex); },
    };
  }

  return {
    gl, program, target, pair, sheet, maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096,
    /** 全还回去。上下文本身留着，同一张 canvas 还能再用 */
    destroy() {
      programs.forEach((p) => gl.deleteProgram(p)); textures.forEach((t) => gl.deleteTexture(t)); frames.forEach((f) => gl.deleteFramebuffer(f));
      gl.deleteShader(toTexture); gl.deleteShader(toScreen); gl.deleteBuffer(triangle); gl.deleteVertexArray(vao);
      canvas.width = canvas.height = 1;
    },
  };
}
