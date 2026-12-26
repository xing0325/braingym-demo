// 三支笔：字、水面那条线、圆点。坐标是 CSS 像素，原点在圆心，y 向下，z 朝着眼睛。
// 画布是透明的，纸是页面自己的颜色，所以换幕时两张画布叠着也看得见彼此。
import { ROOM, SIDE, typecase } from './atlas.js';

const EYE = 1200;             // 眼睛离纸多远。z = 0 的地方 1 单位正好 1 像素
export const STRIDE = 16;     // x y z 大小 | 三个方向的转 第一格 | 速度 xyz 墨 | 朱 虚 第二格 第二格占几成
export const POINT = 6;       // x y 离中线多远 半宽 | 朱 浓淡
const SMALL = 72;             // 小字的字模多大
/** 一个字最多从两格里印，换的时候一格淡进另一格。格子怎么记：小字盒从 0 往上，大字盒从 -1 往下，照屏幕大小刻的再多半格 */
const inBig = (n) => -1 - n, asSeen = (n) => -1.5 - n;

const COMMON = `#version 300 es
precision highp float; precision highp sampler2DArray;`;
const SEE = `uniform float uDpr,uTall; uniform vec3 uBand;
float seen(){float y=uTall-gl_FragCoord.y/uDpr; return smoothstep(uBand.x-16.,uBand.x+6.+uBand.z,y)*(1.-smoothstep(uBand.y-2.-uBand.z,uBand.y+10.,y));}`;   // 标题和按钮的地方，字要淡掉
const WORD_V = `${COMMON}
layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 c; layout(location=4) in vec4 d;
uniform vec2 uHalf,uAt; uniform float uDpr,uShut;
out vec2 vUv; flat out vec2 vSlot,vSt; flat out vec4 vI;   // vI：墨 朱 虚 第二格占几成
const float D=${EYE}.,S=${ROOM};
void main(){
 float w=(D-a.z)/D;
 if(w<.03||c.w<.004){gl_Position=vec4(2,2,2,1);return;}
 vec3 was=a.xyz-c.xyz*uShut; vec2 st=a.xy/w-was.xy/max(.03,(D-was.z)/D);   // 快门开着的这一会儿，字走过的路
 float L=length(st); if(L>320.)st*=320./L;
 float s=a.w/w*S, cz=cos(b.z),sz=sin(b.z);
 vSt=L*uDpr>1.5?vec2(cz*st.x+sz*st.y,-sz*st.x+cz*st.y)/s:vec2(0);
 float soft=d.y/s; vec2 e=abs(vSt)*.5+soft; vUv=mix(-e,1.+e,q);
 vec3 p=vec3((vUv-.5)*S*a.w,0);
 float cx=cos(b.x),sx=sin(b.x),cy=cos(b.y),sy=sin(b.y);
 p=vec3(p.x*cy,p.y,-p.x*sy); p=vec3(p.x,p.y*cx-p.z*sx,p.y*sx+p.z*cx); p=vec3(p.x*cz-p.y*sz,p.x*sz+p.y*cz,p.z);
 vec3 P=a.xyz+p; float W=max(.02,(D-P.z)/D);
 gl_Position=vec4((P.xy+uAt*W)/uHalf*vec2(1,-1),0,W);
 vSlot=vec2(b.w,d.z); vI=vec4(c.w*smoothstep(.03,.16,w),d.x,soft,d.w);
}`;
const WORD_F = `${COMMON}
uniform sampler2DArray uSmall,uBig; uniform vec4 uCase; uniform float uSeen; uniform vec3 uInk,uZhu; in vec2 vUv; flat in vec2 vSlot,vSt; flat in vec4 vI; out vec4 o; ${SEE}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float print(sampler2DArray t,vec2 box,float slot,vec2 uv,float px){
 float per=box.y*box.y,k=mod(slot,per);
 vec3 at=vec3((vec2(mod(k,box.y),floor(k/box.y))+uv)*box.x/${SIDE}.,floor(slot/per));
 float g=textureLod(t,at,clamp(log2(px)-.35,0.,4.)).r;
 return px<1.?clamp((g-.5)/max(px,.3)+.5,0.,1.):mix(g,pow(g,.82),smoothstep(2.4,3.6,px)); }   // 放大时把边收紧，缩小时把细笔画提一点
float from(float n,vec2 uv,float w){
 if(n>=0.)return print(uSmall,uCase.xy,n,uv,w*uCase.x);
 n=-n-1.; float k=fract(n)>.2?uSeen:1.; return print(uBig,uCase.zw,floor(n),(uv-.5)*k+.5,w*uCase.z*k); }
float one(vec2 uv,float w){
 if(any(lessThan(uv,vec2(.02)))||any(greaterThan(uv,vec2(.98))))return 0.;
 return mix(vI.w<1.?from(vSlot.x,uv,w):0.,vI.w>0.?from(vSlot.y,uv,w):0.,vI.w); }
void main(){
 float w=max(1e-4,.5*(length(dFdx(vUv))+length(dFdy(vUv)))),L=length(vSt)/w,B=vI.z/w,a=0.;
 if(L<1.&&B<.8)a=one(vUv,w);
 else{ int N=int(clamp(max(L*.4,B*1.3),8.,28.)); float h=hash(gl_FragCoord.xy),n=float(N),sp=max(w,max(L,B*1.6)*w/n*.6);
  for(int i=0;i<N;i++){ float f=(float(i)+h)/n,th=f*n*2.39996+h*6.283; a+=one(vUv+vSt*(f-.5)+vec2(cos(th),sin(th))*sqrt(f)*vI.z,sp); }
  a/=n; }
 a*=vI.x*seen(); if(a<.003)discard;
 o=vec4(mix(uInk,uZhu,vI.y)*a,a);}`;
const LINE_V = `${COMMON}
layout(location=0) in vec4 p; layout(location=1) in vec2 k; uniform vec2 uHalf,uAt; out vec4 v;
void main(){v=vec4(p.zw,k);gl_Position=vec4((p.xy+uAt)/uHalf*vec2(1,-1),0,1);}`;
const LINE_F = `${COMMON}
uniform vec3 uInk,uZhu; in vec4 v; out vec4 o; ${SEE}
void main(){float a=clamp((v.y-abs(v.x))/fwidth(v.x)+.5,0.,1.)*v.w*seen();o=vec4(mix(uInk,uZhu,v.z)*a,a);}`;
const DOT_V = `${COMMON}
uniform vec4 uR; uniform vec2 uHalf,uAt; out vec2 v;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;v=q*(uR.z+uR.w+3.);gl_Position=vec4((uR.xy+v+uAt)/uHalf*vec2(1,-1),0,1);}`;
const DOT_F = `${COMMON}
uniform vec4 uR,uCol; in vec2 v; out vec4 o; ${SEE}
void main(){float d=abs(length(v)-uR.z)-uR.w,a=clamp(.5-d/fwidth(length(v)),0.,1.)*uCol.a*seen();o=vec4(uCol.rgb*a,a);}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`河的着色器没编过：${gl.getProgramInfoLog(p) || gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('')}`);
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}
const attribute = (gl, at, size, stride, offset, each) => { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4); gl.vertexAttribDivisor(at, each); };

export function pens(canvas, { letters, bigEm }) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
  if (!gl) throw new Error('这台机器画不了 WebGL2');
  let G = null, frame = null, colors = null, haze = 0;

  function build() {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const word = program(gl, WORD_V, WORD_F), line = program(gl, LINE_V, LINE_F), dot = program(gl, DOT_V, DOT_F);
    const quad = gl.createBuffer(), words = gl.createBuffer(), points = gl.createBuffer(), wordVao = gl.createVertexArray(), lineVao = gl.createVertexArray(), none = gl.createVertexArray();
    gl.bindVertexArray(wordVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); attribute(gl, 0, 2, 0, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, words); for (let i = 0; i < 4; i++) attribute(gl, i + 1, 4, STRIDE, i * 4, 1);
    gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, points); attribute(gl, 0, 4, POINT, 0, 0); attribute(gl, 1, 2, POINT, 4, 0);
    const cell = Math.round(SMALL * ROOM), per = Math.floor(SIDE / cell) ** 2;
    G = { word, line, dot, quad, words, points, wordVao, lineVao, none, small: typecase(gl, { em: SMALL, layers: Math.ceil((letters + 80) / per) }), big: bigCase(bigEm) };
  }
  const bigCase = (em) => { const per = Math.floor(SIDE / (Math.round(em * ROOM / 2) * 2)) ** 2; return typecase(gl, { em, layers: Math.ceil(180 / per), fixed: true }); };
  build();

  const use = (P) => {
    gl.useProgram(P.p);
    gl.uniform2f(P.u.uHalf, frame.w / 2, frame.h / 2); gl.uniform2f(P.u.uAt, frame.cx - frame.w / 2, frame.cy - frame.h / 2);
    gl.uniform1f(P.u.uDpr, frame.dpr); gl.uniform1f(P.u.uTall, frame.h); gl.uniform3f(P.u.uBand, frame.top, frame.foot, P === G.word ? haze : 0);
    if (P.u.uInk) { gl.uniform3fv(P.u.uInk, colors.ink); gl.uniform3fv(P.u.uZhu, colors.zhu); }
  };
  return {
    small: (ch, face) => G.small.slot(ch, face), big: (ch, face) => inBig(G.big.slot(ch, face)), seen: (ch, face, as) => asSeen(G.big.slot(ch, face, as)),
    /** 屏幕换了密度或者圆变大了，大字要重刻才不糊 */
    recut(em) { bigEm = em; G.big.free(); G.big = bigCase(em); },
    size(f) { frame = f; canvas.width = Math.round(f.w * f.dpr); canvas.height = Math.round(f.h * f.dpr); gl.viewport(0, 0, canvas.width, canvas.height); },
    paint(c) { colors = c; },
    /** bent：水弯了几成。弯着的时候字是满屏的，上下淡得要慢，不能像切了一刀 */
    clear(bent) { haze = 50 * bent; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); },
    /** seen：照屏幕大小刻的那些字，刻的时候是多大（CSS 像素） */
    words(data, n, shutter, seen) {
      if (!n) return;
      use(G.word); G.small.bind(0); G.big.bind(1);
      gl.uniform1i(G.word.u.uSmall, 0); gl.uniform1i(G.word.u.uBig, 1); gl.uniform1f(G.word.u.uShut, shutter);
      gl.uniform4f(G.word.u.uCase, G.small.cell, G.small.cols, G.big.cell, G.big.cols); gl.uniform1f(G.word.u.uSeen, seen * frame.dpr * ROOM / G.big.cell);
      gl.bindVertexArray(G.wordVao); gl.bindBuffer(gl.ARRAY_BUFFER, G.words); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW, 0, n * STRIDE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    },
    /** pts：每两个点是线的两边 */
    line(pts, n) {
      if (n < 4) return;
      use(G.line); gl.bindVertexArray(G.lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, G.points); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.DYNAMIC_DRAW, 0, n * POINT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, n);
    },
    /** r = 0 是实心点，否则是一圈 */
    dot(x, y, r, half, color, alpha) {
      use(G.dot); gl.uniform4f(G.dot.u.uR, x, y, r, half); gl.uniform4f(G.dot.u.uCol, ...color, alpha); gl.bindVertexArray(G.none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    free() {
      if (gl.isContextLost()) return;
      G.small.free(); G.big.free();
      for (const P of [G.word, G.line, G.dot]) gl.deleteProgram(P.p);
      for (const b of [G.quad, G.words, G.points]) gl.deleteBuffer(b);
      for (const v of [G.wordVao, G.lineVao, G.none]) gl.deleteVertexArray(v);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
