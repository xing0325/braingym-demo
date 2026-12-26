/*
流体的骨架（速度自平流、涡旋约束、雅可比迭代压力、减梯度）改写自 WebGL-Fluid-Simulation
https://github.com/PavelDoGreat/WebGL-Fluid-Simulation

MIT License

Copyright (c) 2017 Pavel Dobryakov

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// 水里的墨、水里的朱，和最后画到屏幕上的那一张。单位一律是 CSS 像素和秒，y 朝下。
// 染料用 MacCormack 平流，边才锋利。字不是染料，是一张“这里的墨原来在哪”的位移图，所以能散开，也能原路凝回来。

const NOISE = `
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float cloud(vec2 p){ float v=0.,a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+17.3; a*=.5; } return v; }
`;
// 滴进来的体积把四周推开：|P'-C|² = |P-C|² + r²（Aubrey Jaffer 的浮墨公式）。这里要的是半径在变时的流速
const PUSH = `
uniform vec2 uC, uR;   // uR = 半径, 半径变化率
vec2 push(vec2 p){ vec2 d=p-uC; float q=dot(d,d); return d*(q>uR.x*uR.x ? uR.x*uR.y/max(q,1.) : uR.y/max(uR.x,1.)); }`;
// 顺着流往回找：这里的水，刚才在哪
const TRACE = PUSH + `
uniform sampler2D uT,uV; uniform vec2 uRes; uniform float uDt;
vec2 flow(vec2 p){ return texture(uV,p/uRes).xy+push(p); }
vec2 back(vec2 p){ return (p-uDt*flow(p-.5*uDt*flow(p)))/uRes; }`;

export const FS = {
  copy: `uniform sampler2D uT; uniform float uK; out vec4 o; void main(){ o=texture(uT,uv)*uK; }`,

  // 靠近纸边的水慢下来，纸外的水不动
  advect: `uniform sampler2D uV; uniform vec2 uRes; uniform float uDt,uDamp; out vec4 o;
void main(){
  vec2 c=uv-uDt*texture(uV,uv).xy/uRes, b=smoothstep(vec2(0.),vec2(.09),min(uv,1.-uv));
  float inside=step(0.,min(min(c.x,1.-c.x),min(c.y,1.-c.y)));
  o=vec4(texture(uV,c).xy*uDamp*mix(.90,1.,b.x*b.y)*inside,0,1);
}`,

  curl: `uniform sampler2D uV; out vec4 o;
void main(){ vec2 t=1./vec2(textureSize(uV,0));
  o=vec4(.5*(texture(uV,uv+vec2(t.x,0)).y-texture(uV,uv-vec2(t.x,0)).y-texture(uV,uv+vec2(0,t.y)).x+texture(uV,uv-vec2(0,t.y)).x),0,0,1); }`,

  force: NOISE + `uniform sampler2D uV,uCurl; uniform vec2 uRes,uC; uniform float uDt,uVort,uTime,uStir,uEdge,uScroll;
uniform vec4 uJet[24]; uniform vec3 uJetV[24]; uniform int uJets; out vec4 o;
void main(){
  vec2 t=1./vec2(textureSize(uV,0)), v=texture(uV,uv).xy, p=uv*uRes;
  float c=texture(uCurl,uv).x;
  vec2 g=vec2(abs(texture(uCurl,uv+vec2(t.x,0)).x)-abs(texture(uCurl,uv-vec2(t.x,0)).x), abs(texture(uCurl,uv+vec2(0,t.y)).x)-abs(texture(uCurl,uv-vec2(0,t.y)).x));
  g/=length(g)+1e-3; v+=uDt*uVort*c*vec2(g.y,-g.x);
  // 水自己的慢流
  vec2 q=p/210.+uTime*.045; float e=.05, n=noise(q);
  v+=uDt*uStir*vec2(noise(q+vec2(0,e))-n,n-noise(q+vec2(e,0)))/e;
  // 翻动时间时，书从圆边上流过，带着水一起走
  float ring=exp(-pow((length(p-uC)-uEdge*1.05)/70.,2.))*uDt*uScroll;
  v+=ring*vec2((noise(p/47.+31.)-.5)*1.6,.35+1.3*noise(p/58.+uTime));
  for(int i=0;i<uJets;i++){ vec4 j=uJet[i]; vec2 z=p-j.xy; v+=uJetV[i].xy*exp(-dot(z,z)/(j.z*j.z)); }
  o=vec4(clamp(v,-4000.,4000.),0,1);
}`,

  divergence: `uniform sampler2D uV; uniform float uH; out vec4 o; void main(){ vec2 t=1./vec2(textureSize(uV,0));
  o=vec4(.5*uH*(texture(uV,uv+vec2(t.x,0)).x-texture(uV,uv-vec2(t.x,0)).x+texture(uV,uv+vec2(0,t.y)).y-texture(uV,uv-vec2(0,t.y)).y),0,0,1); }`,

  pressure: `uniform sampler2D uP,uD; out vec4 o; void main(){ vec2 t=1./vec2(textureSize(uP,0));
  o=vec4((texture(uP,uv+vec2(t.x,0)).x+texture(uP,uv-vec2(t.x,0)).x+texture(uP,uv+vec2(0,t.y)).x+texture(uP,uv-vec2(0,t.y)).x-texture(uD,uv).x)*.25,0,0,1); }`,

  gradient: `uniform sampler2D uP,uV; uniform float uH; out vec4 o; void main(){ vec2 t=1./vec2(textureSize(uP,0));
  o=vec4(texture(uV,uv).xy-.5/uH*vec2(texture(uP,uv+vec2(t.x,0)).x-texture(uP,uv-vec2(t.x,0)).x,texture(uP,uv+vec2(0,t.y)).x-texture(uP,uv-vec2(0,t.y)).x),0,1); }`,

  // 染料：r = 朱，g = 湿（1 是一潭墨，0 是干透的字）
  carry: TRACE + `out vec4 o; void main(){ o=texture(uT,back(uv*uRes)); }`,

  correct: NOISE + TRACE + `uniform sampler2D uForth,uBack; uniform float uFade,uDry,uDilute,uClear,uShore,uTime;
uniform vec4 uJet[24]; uniform vec3 uJetV[24]; uniform int uJets; out vec4 o;
void main(){
  vec2 p=uv*uRes, s=back(p), t=1./vec2(textureSize(uT,0)); float r=length(p-uC);
  vec2 v=texture(uForth,uv).xy+.5*(texture(uT,uv).xy-texture(uBack,uv).xy), g=(floor(s/t-.5)+.5)*t;
  vec2 a=texture(uT,g).xy,b=texture(uT,g+vec2(t.x,0)).xy,c=texture(uT,g+vec2(0,t.y)).xy,d=texture(uT,g+t).xy;
  v=clamp(v,min(min(a,b),min(c,d)),max(max(a,b),max(c,d)));
  // 从纸外流回来的：没有朱，只有还没干的墨
  vec2 q=max(max(-s,s-1.),0.)*uRes; float outside=max(q.x,q.y);
  if(outside>0.) v=mix(v,vec2(0.,uShore*smoothstep(.30,.62,cloud(vec2(p.x+p.y,p.y-p.x)/95.+uTime*vec2(.35,.22)))),min(1.,.25+outside/3.));
  // 圆撑大，里面的朱就摊薄
  if(r<uR.x) v.x*=exp(-uDt*(uR.y>0.?uDilute:.75)*uR.y/max(uR.x,1.));
  if(uClear>0.){ vec2 n=(p-uC)/max(r,1.); v.y*=smoothstep(uClear*.6,uClear,r*(.8+.9*noise(n*2.6+9.)*noise(n*7.+3.)+.2*noise(n*19.))); }   // 炸开的边不是圆规画的
  v.x*=mix(uFade*uFade,uFade,smoothstep(1.25,.8,r/max(uR.x,1.))); v.y*=uDry;
  for(int i=0;i<uJets;i++){ vec4 j=uJet[i]; if(j.w<=0.) continue; vec2 z=p-j.xy; v.x+=uJetV[i].z*exp(-dot(z,z)/(j.w*j.w))*smoothstep(.6,.2,v.y); }   // 朱只进得了让开的水，不会凭空落在墨上
  o=vec4(max(v,0.),0,1);
}`,

  // 位移图：散开靠流，凝回来靠 uKeep
  shift: `uniform sampler2D uT,uV; uniform vec2 uRes; uniform float uDt,uKeep,uSoft; out vec4 o;
void main(){
  vec2 p=uv*uRes, v=texture(uV,(p-.5*uDt*texture(uV,uv).xy)/uRes).xy, s=(p-uDt*v)/uRes, t=1.5/vec2(textureSize(uT,0));
  vec2 n=(texture(uT,s+vec2(t.x,0)).xy+texture(uT,s-vec2(t.x,0)).xy+texture(uT,s+vec2(0,t.y)).xy+texture(uT,s-vec2(0,t.y)).xy)*.25;
  o=vec4((mix(texture(uT,s).xy,n,uSoft)-uDt*v)*uKeep,0,1);
}`,

  // 字的两层晕：r 窄，g 宽
  blur: `uniform sampler2D uT; uniform vec2 uStep,uSigma; uniform float uFirst; out vec4 o;
void main(){ vec2 a=vec2(0),w=vec2(0);
  for(int i=-14;i<=14;i++){ float x=float(i); vec2 g=exp(-x*x/(2.*uSigma*uSigma)), s=texture(uT,uv+uStep*x).xy; if(uFirst>.5) s=s.xx; a+=s*g; w+=g; }
  o=vec4(a/w,0,1); }`,

  show: NOISE + `
uniform sampler2D uDyeT,uShift,uWall,uWallSoft,uInfo,uSay,uSaySoft,uOld,uOldSoft,uGrain;
uniform vec2 uRes,uC,uWallSize; uniform vec3 uPaper,uInk,uZhu,uDeep;
uniform float uDpr,uR,uNarrow,uKeepIn,uWallX,uLine,uRow,uFs;      // 墙：行高、眼睛在第几行、字号
uniform float uSoak,uTime,uAllInk,uFoot,uHead,uPale,uLoose,uNight,uPool,uToe,uWarm;
uniform vec4 uBeat[4]; uniform float uGone,uFront;   // uGone：书散掉了多少；uFront：字从圆心露出来，露到了多远
uniform vec4 uSayBox,uOldBox; uniform vec2 uSayRow; uniform vec2 uSayW[8]; uniform float uOldW,uSayFree;
uniform vec4 uDrop,uRipple; uniform float uDropKind,uGlow;
out vec4 o;

// 一个字从干到湿。w 是 0 就是清清楚楚的字；往上，笔画先洇开，再连成一片；往下，笔画收成细丝，直到没有
float type(sampler2D T,sampler2D B,vec2 q,vec2 gx,vec2 gy,float w){
  float s=textureGrad(T,q,gx,gy).x, wet=max(w,0.), dry=max(-w,0.); vec2 b=texture(B,q).xy;
  float f=w<0. ? mix(s,b.x,min(1.,dry*3.)) : w<.42 ? mix(s,b.x,smoothstep(0.,.42,wet)) : mix(b.x,b.y,smoothstep(.42,.95,wet));
  float soft=.8*length(vec2(dFdx(f),dFdy(f)));                                       // 差分要在分岔之前算，不然边上那一圈是乱的
  if(w<0.){ float th=mix(.5,1.02,dry), e=max(.03,soft); return mix(s,smoothstep(th-e,th+e,f),min(1.,dry*8.)); }
  float th=mix(mix(.5,.0,smoothstep(.02,1.,wet)),.17,smoothstep(0.,.5,wet)*(1.-smoothstep(.5,1.,wet))*.8), e=max(mix(.5,.012,smoothstep(0.,.35,wet)),soft);
  return mix(s,smoothstep(th-e,th+e,f),smoothstep(0.,.14,wet));
}
float dropShape(vec2 p,vec2 c,float r,float tail){ p-=c; float k=p.y<0.?clamp(1.+p.y/(r+tail),0.,1.):1., w=r*(p.y<0.?pow(k,1.7):1.); return p.y<-(r+tail)?1e3:p.y<0.?abs(p.x)-w:length(p)-r; }

// 圆把书推开之后，这里的字原来在哪。index.js 里的 unwarp 是同一条，点字的时候用，改一处要改两处
vec2 unwarp(vec2 p,float R){
  vec2 d=p-uC; float rho=length(d);
  vec2 round_=uC+d/max(rho,1e-3)*sqrt(max(rho*rho-R*R,0.));
  float into=clamp((abs(d.x)-R)/max(uRes.x*.5-R,1.),0.,1.);
  round_.x=mix(round_.x,p.x,into*into*(3.-2.*into)*uKeepIn);                       // 越靠纸边推得越少，字不会被挤出纸外
  vec2 over=vec2(p.x,uC.y+sign(d.y)*sqrt(max(d.y*d.y-max(R*R-d.x*d.x,0.),0.)));      // 窄屏两边没有地方，只往上下让
  return mix(round_,over,uNarrow);
}

vec2 swirl(vec2 p){ return vec2(noise(p/64.+3.),noise(p/64.+41.))-.5; }
// 这一处的字有多浓。wet：水湿不湿；press：心跳压过来多少
float bookInk(vec2 p,vec2 sh,vec2 off,vec2 n,float rho,float wet,float press,out float w){
  if(rho<uR*.9&&uGone<=0.) return 0.;
  float ang=atan(n.y,n.x), R=uR*(1.+.045*smoothstep(3.1415,2.6,abs(ang))*(noise(vec2(ang*1.9+7.,uTime*.10))+noise(vec2(-ang*3.1+3.,uTime*.13+9.))-1.));
  vec2 S=unwarp(p,R)+sh+off; float gone=0., left=1e3, front=1e3, damp=0.;
  if(uGone>0.){   // 换幕：整本书被一股一股地往外甩，圆边上的先走，走过的地方只剩纸。倒着放就是从外面流进来
    float fingers=noise(n*3.1+5.)*.5+noise(n*8.+11.)*.3+noise(p/60.)*.2; gone=clamp(uGone*1.5-.5*(1.-fingers),0.,1.);
    vec2 from=S-uC; float len=length(from); left=len*(1.-.3*gone)-gone*gone*length(uRes)*(.25+.75*fingers);
    S=uC+from*max(left,0.)/max(len,1e-3)+gone*120.*swirl(p);
  }
  if(uFront<1e4){ front=uFront-rho-160.*(noise(p/95.)*.6+noise(p/31.)*.4-.5); damp=1.-smoothstep(0.,430.,front); S+=damp*70.*swirl(p); }   // 回来看：从圆心往外洇，刚洇到的地方还湿着
  vec2 wp=vec2(S.x-uWallX,S.y-uC.y+uRow*uLine), wq=wp/uWallSize;
  vec2 gx=dFdx(wp)/uWallSize, gy=dFdy(wp)/uWallSize; float g=max(length(gx*uWallSize),length(gy*uWallSize))*uDpr; if(g>40.){ gx*=40./g; gy*=40./g; }
  float row=floor(wp.y/uLine); vec2 info=texture(uInfo,vec2(wq.x,(row+.5)*uLine/uWallSize.y)).xy;
  float now=smoothstep(1.6*uFs,-1.6*uFs,(row-floor(uRow))*uWallSize.x+wp.x-fract(uRow)*uWallSize.x);   // 读过的是浓墨，没读到的是淡的
  float near=exp(-pow(max(rho-uR,0.)/210.,2.));
  w=clamp(wet+press*.19*near+info.x*uLoose*near*now,0.,1.);                 // 离此刻近的地方，书里越紧张，墨越拿不住
  w=max(w,max(.72*smoothstep(0.,.35,gone),.62*damp));
  if(wq.x<-.02||wq.x>1.02||rho<R-4.||front<-9.||(gone>0.&&left<-40.)) return 0.;           // 边上多算几个像素，字边的差分才对
  float A=type(uWall,uWallSoft,wq,gx,gy,info.y<1.?-(1.-info.y):min(w,.93));
  float tone=mix(mix(uPale,1.,now),1.,max(uAllInk,smoothstep(.35,.8,w)));
  float edge=mix(smoothstep(uFoot+6.,uFoot-74.,p.y)*smoothstep(uHead-6.,uHead+58.,p.y),1.,smoothstep(.1,.7,wet));   // 换幕时散开的墨也不越过标题和按钮
  float thin=(1.-smoothstep(.45,1.,gone))*(gone>0.?smoothstep(0.,24.,left):1.);           // 甩开的墨越来越薄，最后只剩纸
  return A*tone*edge*thin*smoothstep(0.,60.,front)*smoothstep(.2,2.6,rho-R)*step(0.,wq.x)*step(wq.x,1.);
}

// 一潭墨：边是水冲出来的，不是圆规画的
float poolInk(vec2 p,vec2 sh,float wet){
  if(wet<=.02) return 0.;
  vec2 m=(p+sh*.8)/120.; m+=.9*vec2(cloud(m*1.3+3.),cloud(m*1.3+11.));
  float th=mix(mix(.16,.82,smoothstep(.22,.78,cloud(m*1.6))),.55,smoothstep(.8,1.,uPool)), aa=max(.05,fwidth(wet-th));
  return smoothstep(th-aa,th+aa,wet)*smoothstep(.05,.1,wet);
}

float inBox(vec2 q){ return step(0.,min(min(q.x,1.-q.x),min(q.y,1.-q.y))); }
// 正读到的那句，和刚换下去的那句
float sayInk(vec2 p,vec2 sh,vec2 off){
  vec2 sp=p+(sh*.2/(1.+length(sh)/30.)+off*.2)*uSayFree, a=(sp-uSayBox.xy)/uSayBox.zw, b=(sp-uOldBox.xy)/uOldBox.zw, gx=dFdx(p), gy=dFdy(p);
  vec2 k=uSayW[clamp(int(floor((sp.y-uSayRow.x)/uSayRow.y)),0,7)];
  float now=type(uSay,uSaySoft,a,gx/uSayBox.zw,gy/uSayBox.zw,k.x<0.?clamp(k.x*(1.+.9*(noise(p/26.)-.5)),-1.,0.):k.x)*k.y;
  float was=uOldW>-1. ? type(uOld,uOldSoft,b,gx/uOldBox.zw,gy/uOldBox.zw,uOldW) : 0.;
  return max(now*inBox(a),was*inBox(b));
}

void main(){
  vec2 p=uv*uRes, d=p-uC; float rho=length(d); vec2 n=d/max(rho,1e-3);
  vec2 dye=texture(uDyeT,uv).xy, sh=texture(uShift,uv).xy; float wet=dye.y;
  if(uSoak<1.) wet*=clamp(uSoak*2.1-1.1*(1.-rho/(.5*length(uRes))),0.,1.);             // 墨从四边往中间淹

  // 心跳：一圈压力波走过墨
  float wave=0.,press=0.;
  for(int i=0;i<4;i++){ vec4 b=uBeat[i]; if(b.y<=0.) continue; float z=b.x, fr=uR*.9+520.*z*exp(-.28*z), x=(rho-fr)/(30.+52.*z), g=exp(-x*x-1.5*z)*b.y; wave+=-x*g*1.7; press+=g; }
  vec2 off=n*wave*13.;

  float w, book=bookInk(p,sh,off,n,rho,wet,press,w), pool=poolInk(p,sh,wet), ink=max(book,pool), say=sayInk(p,sh,off);

  vec3 grain=texture(uGrain,p/512.).xyz; float broad=texture(uGrain,p/1024.).z;
  vec3 paper=uPaper*(1.-(grain.x-.5)*.030-(grain.y-.5)*.030-(broad-.5)*.028);

  // 朱：矿物，盖得住墨。薄了是一层水色，厚了是一块颜料
  vec2 t=1.5/vec2(textureSize(uDyeT,0));
  float rim=length(vec2(texture(uDyeT,uv+vec2(t.x,0)).x-texture(uDyeT,uv-vec2(t.x,0)).x,texture(uDyeT,uv+vec2(0,t.y)).x-texture(uDyeT,uv-vec2(0,t.y)).x));
  float R=(dye.x*(1.+(grain.x-.5)*.22)+rim*.35)*uWarm;
  float drop=uDrop.z>0.?smoothstep(.8,-.8,dropShape(p,uDrop.xy,uDrop.z,uDrop.w)):0.;
  if(uDropKind<.5) R=max(R,2.2*drop);
  R*=smoothstep(-.02,uToe,R);
  float cover=1.-exp(-1.5*R), thin=1.-exp(-1.35*R*mix(.75,1.25,smoothstep(.2,.9,R))), deep=smoothstep(1.2,4.5,R);
  vec3 dry=mix(paper,mix(uInk,uDeep,smoothstep(0.,.12,pool)),ink*(1.-cover*.96)*mix(.955+.045*grain.x,1.,pool));
  vec3 zhu=uZhu*(1.-.42*deep)*(1.+(grain.x-.5)*.05);
  vec3 col=mix(dry*mix(vec3(1.),uZhu/uPaper,thin*(1.-uNight)),zhu,mix(thin*cover,thin,uNight));
  if(uDropKind>.5) col=mix(col,uDropKind>1.5?uInk:paper,drop);                       // 没有心率，落下来的就不是朱：黑里是一滴清水，纸上是一滴墨
  // 墨就是这本书：那一滴照亮它旁边的字，落下去的水纹走到哪儿，照见哪儿的字
  if(uRipple.w+uGlow>0.){
    float x=rho-uRipple.z*560., crest=sin(x*.085)*exp(-pow(x/(60.+uRipple.z*120.),2.))*step(1e-4,uRipple.w), lit=x>0.?exp(-x*x/700.):exp(x/230.), away=length(p-uDrop.xy)/190.;
    vec2 s=p+n*crest*10., q=vec2(s.x-uWallX,s.y-uC.y+uRow*uLine)/uWallSize; float word=texture(uWall,q).x*step(0.,q.x)*step(q.x,1.);
    col+=(vec3(.95,1.,.98)*(max(crest,0.)*.07+word*lit*.5)*uRipple.w+(uDropKind>.5?vec3(.95,1.,.98):uZhu)*(word*.85+.05)*uGlow*exp(-away*away))*smoothstep(.6,1.,wet)*(1.-cover);
  }
  col=mix(col,uInk,say);
  o=vec4(col+(hash(gl_FragCoord.xy)-.5)/255.,1);
}`,
};
