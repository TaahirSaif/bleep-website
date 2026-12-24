// The pin wall. 304 × 164 pins, one for each of the 49,856 bytes in a BLEEP signature.
// Plain WebGL2, no libraries. Per frame: scene → heights → springs → light → pins.
export const W = 304, H = 164, N = W * H;

const VS = `#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0,1);}`;
const HEAD = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;
uniform float uT;uniform vec4 uA;uniform vec3 uAt;uniform vec2 uPtr;uniform sampler2D uTex;
const vec2 G=vec2(304,164);
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float box2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float cap(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-mix(r1,r2,h);}
float ell(vec3 p,vec3 r){float k=length(p/r);return k*(k-1.)/length(p/r/r);}
`;
// Solid shapes are ray-marched straight down onto the wall, so the pins trace their surface.
const solid = (map, top, mark = '0.') => `${HEAD}${map}
void main(){vec2 w=gl_FragCoord.xy-G*.5;vec2 q=(w-uAt.xy)/uAt.z;float z=${top},d=0.;
for(int i=0;i<56;i++){d=map(vec3(q,z));if(d<.004||z<0.)break;z-=d*.86;}
float h=d<.02?max(z,0.):0.;o=vec4(h*uAt.z,h>.0?${mark}:0.,0,1);}`;
const flat = (body) => `${HEAD}${body}`;

const SCENES = {
  // An open palm. uA.x = how far it has pushed through, y/z = tilt
  hand: solid(`
  float map(vec3 p){p.z-=-.62+.62*uA.x;p.yz=rot(-.1+uA.z*.2)*p.yz;p.xz=rot(uA.y*.3)*p.xz;
   float s=sin(uT*.7)*.04;
   float d=box(p-vec3(0,-.08,.1),vec3(.4-.05*smoothstep(.2,-.6,p.y),.47,.13),.13);
   d=smin(d,ell(p-vec3(-.24,-.22,.2),vec3(.2,.32,.16)),.12);d=smin(d,ell(p-vec3(.25,-.2,.18),vec3(.15,.32,.13)),.12);
   d=smin(d,cap(p*vec3(1,1,1.25),vec3(0,-.5,.08),vec3(.02,-1.9,.02),.25,.3),.16);
   for(int i=0;i<4;i++){float f=float(i),a=(f-1.5)*.125+.02,L=i==0?.74:i==1?.86:i==2?.8:.6,r=i==3?.088:.106;
     float c=.05+.07*sin(uT*.9-f*.7);vec3 b=vec3((f-1.5)*.215,.36-.035*abs(f-1.3),.1);
     vec3 dir=vec3(sin(a),cos(a),0);vec3 m=b+dir*L*.52+vec3(0,0,c),e=m+dir*L*.46+vec3(0,0,c*1.5+.03);
     float g=smin(cap(p,b,m,r*1.04,r*.98),cap(p,m,e,r*.98,r*.86),.03);d=smin(d,g,.055);}
   vec3 t0=vec3(-.28,-.3,.17),t1=vec3(-.62,.06,.24+s),t2=vec3(-.76,.38,.24+s*2.);
   d=smin(d,smin(cap(p,t0,t1,.17,.125),cap(p,t1,t2,.125,.098),.04),.1);
   float cr=min(abs(length(p.xy-vec2(-.42,-.4))-.42),min(abs(p.y-.13-.1*p.x*p.x+.08*p.x),abs(p.y+.02-.22*p.x)+step(.3,p.x)));
   return d+.018*smoothstep(.03,.0,cr)*smoothstep(.36,.2,abs(p.x))*smoothstep(-.62,-.3,p.y);}`, '1.3'),

  // uA.x: 0 = only 64 pins stand, 1 = all 49,856 do. uA.y = how far the 64 have fallen
  bytes: flat(`void main(){vec2 c=floor(gl_FragCoord.xy);float b=texelFetch(uTex,ivec2(c.x,163.-c.y),0).r;
   vec2 q=c-floor(uAt.xy+G*.5-4.);bool few=q.x>=0.&&q.y>=0.&&q.x<8.&&q.y<8.;
   float d=length(c-uAt.xy-G*.5)/250.,g=clamp(uA.x*1.7-d,0.,1.);g=g*g*(3.-2.*g);
   float swell=.55+.45*sin(c.x*.045+uT*.3)*sin(c.y*.06-uT*.23);
   float h=(3.+b*b*30.)*swell*g;
   if(few)h=mix((26.+hash(c)*9.)*(1.-uA.y*.96),h,g);o=vec4(h,few&&g<.6?1.:0.,0,1);}`),

  // Raised lettering from a canvas. uA.x mixes letters into signature bytes
  word: flat(`void main(){vec2 c=floor(gl_FragCoord.xy);float v=texelFetch(uTex,ivec2(c.x,163.-c.y),0).g,b=texelFetch(uTex,ivec2(c.x,163.-c.y),0).r;
   float h=v*(uAt.z+2.2*sin(c.x*.05-uT*1.1+c.y*.03));o=vec4(h,0,0,1);}`),

  // Your signature. uA.x: 1 = valid, 0 = refused. uA.y = the pin that was changed
  sig: flat(`void main(){vec2 c=floor(gl_FragCoord.xy);float i=(163.-c.y)*304.+c.x;float b=texelFetch(uTex,ivec2(c.x,163.-c.y),0).b;
   float s=.62+.38*sin(c.x*.05+uT*.35)*cos(c.y*.07+uT*.2);float h=(2.+b*b*30.)*s*uA.x;
   vec2 k=vec2(mod(uA.y,304.),163.-floor(uA.y/304.));bool me=uA.y>=0.&&distance(c,k)<1.6;
   if(me)h=46.;o=vec4(h,me?1.:0.,0,1);}`),

  // Linked blocks. uA.x counts blocks and glides up one at a time; the newest is marked
  blocks: solid(`
  float bx(vec2 q){return (rot(-.62)*q).x-.35+fract(uA.x)*1.5;}
  float map(vec3 p){float x=bx(p.xy),f=fract(uA.x),i=floor(x/1.5+.5);p.y=(rot(-.62)*p.xy).y;
   float d=9.;for(float k=-1.;k<2.;k++){float j=i+k;if(j>1.)continue;float g=j>.5?smoothstep(0.,.5,f):1.;if(g<=0.)continue;
    vec3 r=vec3(x-j*1.5,p.y,p.z-.5+(1.-g)*1.4);r.xz=rot(.62)*r.xz;r.yz=rot(-.5)*r.yz;d=min(d,box(r,vec3(.44),.05));}
   return min(d,max(length(vec2(p.y,p.z-.3))-.085,x-1.5*f));}`, '1.5', '(bx(q)>(fract(uA.x)>.02?.75:-.75)?1.:0.)'),

  // A suspension bridge, side on, with crossings. uA.x moves them, uA.y picks a lane
  bridge: flat(`void main(){vec2 p=(gl_FragCoord.xy-G*.5-uAt.xy)/uAt.z;float h=0.,m=0.;
   float ax=abs(p.x),tw=.92;
   float cab=ax<tw?.09+.62*pow(ax/tw,2.):mix(.71,.02,(ax-tw)/.85);cab=ax>1.77?-9.:cab;
   float hang=step(abs(fract(p.x*9.2)-.5),.12)*step(-.12,p.y)*step(p.y,cab);h=max(h,hang*5.);
   h=max(h,14.*smoothstep(.034,.018,abs(p.y-cab)));
   float deck=box2(p-vec2(0,-.15),vec2(3.,.05),.01);h=max(h,deck<0.?17.:0.);
   float tower=min(box2(vec2(ax-tw,p.y-.05),vec2(.075,.75),.02),box2(vec2(ax-tw,p.y+.62),vec2(.15,.16),.02));
   h=max(h,tower<0.?28.:0.);
   h=max(h,p.y<-.44?2.6+2.4*sin(p.x*9.+uT*.9+sin(p.y*16.+uT)*1.4)*smoothstep(-.44,-.6,p.y):0.);
   for(float i=0.;i<5.;i++){float dir=mod(i,2.)<.5?1.:-1.,x=mod(uA.x*(.18+.05*i)*dir+i*.83,4.4)-2.2;vec2 q=p-vec2(x,-.005);
     if(box2(q,vec2(.085,.085),.02)<0.){h=33.;m=i<2.?1.:i<4.?2.:3.;}}
   o=vec4(h,m,0,1);}`),

  // Supply as columns. uA.x = the pool that is picked out
  bars: flat(`void main(){vec2 p=gl_FragCoord.xy-G*.5-uAt.xy;float h=0.,m=0.,x=p.x/uAt.z+50.;
   float w[6]=float[6](30.,25.,15.,15.,10.,5.);float a=0.;
   for(int i=0;i<6;i++){if(x>a+.45&&x<a+w[i]-.45){float top=w[i]*1.5-24.;if(p.y<top&&p.y>-44.){h=8.+w[i]*.72+1.2*sin(uT*.8+float(i));m=float(i+1);if(uA.x>=0.)h=abs(uA.x-float(i))<.5?44.:5.;}}a+=w[i];}
   o=vec4(h,m,0,1);}`),

  // Chain links, each turned through the next
  chain: solid(`
  float link(vec3 p){p.x-=clamp(p.x,-.3,.3);return length(vec2(length(p.xy)-.4,p.z))-.135;}
  float map(vec3 p){p.xy=rot(.42)*p.xy;p.z-=.42;p.yz=rot(.72+sin(uT*.35)*.16+uPtr.y*.2)*p.yz;float x=p.x+uT*.06,d=9.;
   float i=floor(x/.94);for(float k=-1.;k<2.;k++){float j=i+k;vec3 q=vec3(x-(j+.5)*.94,p.yz);if(mod(j,2.)<.5)q.yz=q.zy*vec2(1,-1);d=min(d,link(q));}return d;}`, '1.4'),

  // Four people
  heads: solid(`
  float bust(vec3 p,float n){p.xz=rot(uPtr.x*.5+sin(uT*.5+n*2.)*.22)*p.xz;float d=ell(p-vec3(0,.36,.12),vec3(.24,.31,.27));d=smin(d,ell(p-vec3(0,.27,.34),vec3(.045,.1,.06)),.05);
   d=smin(d,cap(p,vec3(0,.12,.05),vec3(0,-.2,0),.12,.14),.1);d=smin(d,ell(p-vec3(0,-.52,-.02),vec3(.52,.38,.24)),.12);
   float hair=n<.5?9.:n<1.5?ell(p-vec3(0,.42,.0),vec3(.31,.36,.27)):n<2.5?smin(ell(p-vec3(0,.36,.0),vec3(.33,.4,.24)),ell(p-vec3(0,-.02,-.03),vec3(.33,.38,.2)),.1):9.;
   return smin(d,hair,.03);}
  float map(vec3 p){float d=9.;for(int i=0;i<4;i++){float f=float(i);d=min(d,bust((p-vec3((f-1.5)*.98,mod(f,2.)*.16-.05,.15)),f));}return d;}`, '1.0'),

  // An open book with ruled lines
  book: solid(`
  float map(vec3 p){p.xy=rot(-.16)*p.xy;p.yz=rot(-.3)*p.yz;float a=abs(p.x),z=.17+.2*sin(min(a,1.1)*2.4)-.05*a;float t=max(max(a-1.06,abs(p.y)-.72),abs(p.z-z*.5)-z*.5);
   float ln=step(abs(fract((p.y)*8.)-.5),.2)*step(abs(a-.55),.38)*step(abs(p.y),.56)*step(hash(vec2(floor(p.y*8.),sign(p.x)))*.3,.96-a);
   float cover=box(p-vec3(0,0,.02),vec3(1.14,.8,.05),.02);return min(t-ln*.05,cover)*.8;}`, '1.0'),

  // A phone, with a coin coming out of it
  phone: solid(`
  vec3 tn(vec3 p){p.xy=rot(.2)*p.xy;p.xz=rot(-.26+uPtr.x*.15)*p.xz;return p;}
  float map(vec3 p){vec3 q=tn(p-vec3(0,0,.12));float d=box(q,vec3(.52,1.02,.1),.1);d=max(d,-box(q-vec3(0,0,.12),vec3(.45,.94,.06),.05));
   vec2 g=vec2((fract((q.x+.42)/.28)-.5)*.28,(fract((q.y+.86)/.2)-.5)*.2);if(abs(q.x)<.42&&q.y<-.06&&q.y>-.86)d=min(d,box(vec3(g,q.z-.09),vec3(.11,.07,.05),.03));
   vec3 c=q-vec3(.0,.42,.5+.05*sin(uT*1.1));c.xz=rot(uT*.5)*c.xz;d=min(d,max(length(c.xy)-.36,abs(c.z)-.07));
   return d;}`, '1.3'),

  flat: flat(`void main(){vec2 c=gl_FragCoord.xy;o=vec4(max(0.,sin(length(c-G*.5-uAt.xy)*.16-uT*1.6))*3.*exp(-length(c-G*.5-uAt.xy)*.02),0,0,1);}`),
};

const SIM = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;
uniform sampler2D uS,uX,uY;uniform float uM,uDt,uSnap,uMark,uMarkY;uniform vec3 uP;uniform vec4 uQ;uniform mat4 uV;uniform vec2 uPx;uniform vec3 uR[4];
const vec2 G=vec2(304,164);
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec2 w=gl_FragCoord.xy-G*.5;float r=hash(vec2(c));
 vec4 s=texelFetch(uS,c,0),a=texelFetch(uX,c,0),b=texelFetch(uY,c,0);
 float dl=.55*(.5+.5*sin(w.x*.021+1.)*cos(w.y*.03))+.2*r,m=clamp(uM*1.75-dl,0.,1.);m=m*m*(3.-2.*m);
 float h=mix(a.r,b.r,m);
 // pins lie flat under the words
 vec4 e4=uV*vec4(w,0,1);vec2 sp=(e4.xy/e4.w*vec2(.5,-.5)+.5)*uPx,q=max(uQ.xy-sp,sp-uQ.zw);float hu=smoothstep(uPx.y*.012,uPx.y*.12,length(max(q,0.)));h*=hu;
 float pd=length(w-uP.xy);h+=uP.z*9.*exp(-pd*pd*.012);
 for(int i=0;i<4;i++){float t=uR[i].z;if(t>0.){float e=length(w-uR[i].xy)-t*120.;h+=13.*exp(-e*e*.02)*exp(-t*1.6);}}
 float mk=m<.5?(a.g>0.?a.g+uMark:0.):(b.g>0.?b.g+uMarkY:0.);if(hu<.35)mk=0.;
 float v=s.g,y=s.r,id=mk>0.?mk:s.b,wt=clamp(s.a+(mk>0.?1.:-1.)*uDt*7.,0.,1.);
 if(uSnap>.5){y=h;v=0.;wt=mk>0.?1.:0.;}
 else for(int i=0;i<2;i++){float k=(120.+90.*r),dt=uDt*.5;v+=((h-y)*k-v*(12.+4.*r))*dt;y+=v*dt;}
 o=vec4(max(y,-2.),v,id,wt);}`;

const LIGHT = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;uniform sampler2D uS;uniform vec3 uL;
void main(){ivec2 c=ivec2(gl_FragCoord.xy);float h=texelFetch(uS,c,0).r,s=1.,ao=0.;vec2 d=uL.xy;
 for(int i=1;i<=30;i++){float t=float(i)*1.35;vec2 p=(vec2(c)+.5+d*t)/vec2(304,164);if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)break;s=min(s,1.-clamp((texture(uS,p).r-h-t*uL.z)/(1.2+t*.16),0.,1.));}
 for(int i=0;i<16;i++){float a=float(i)*2.4,r=1.2+float(i)*.62;vec2 p=clamp((vec2(c)+.5+vec2(cos(a),sin(a))*r)/vec2(304,164),0.,1.);ao+=clamp((texture(uS,p).r-h)/(r*1.6+2.),0.,1.);}
 o=vec4(s,1.-ao/16.,clamp(h/64.,0.,1.),1);}`;

const PINV = `#version 300 es
precision highp float;precision highp sampler2D;uniform sampler2D uS;uniform mat4 uV;uniform vec3 uEye;
flat out ivec2 vC;flat out float vF,vH,vHn;flat out vec2 vK;out vec3 vP;out vec2 vU;
const vec2 Q[6]=vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));
void main(){ivec2 c=ivec2(gl_InstanceID%304,gl_InstanceID/304);int f=gl_VertexID/6;vec2 q=Q[gl_VertexID%6];vec4 s=texelFetch(uS,c,0);
 vec2 m=vec2(c)+.5-vec2(152,82);vec3 p;vHn=0.;
 if(f==0)p=vec3(m+q-.5,s.r);
 else{ // only the two sides that face the viewer
  f=f==1?(uEye.x>m.x?1:2):(uEye.y>m.y?3:4);ivec2 d=f==1?ivec2(1,0):f==2?ivec2(-1,0):f==3?ivec2(0,1):ivec2(0,-1);ivec2 n=c+d;
  vHn=(n.x<0||n.y<0||n.x>303||n.y>163)?-3.:texelFetch(uS,n,0).r;vHn=min(vHn,s.r);vec2 D=vec2(d),P=vec2(-D.y,D.x);
  p=vec3(m+D*.5+P*(q.x-.5),mix(vHn,s.r,q.y));}
 vC=c;vF=float(f);vH=s.r;vK=s.ba;vP=p;vU=q;gl_Position=uV*vec4(p,1);}`;
const PINF = `#version 300 es
precision highp float;precision highp sampler2D;uniform sampler2D uLt;uniform vec3 uCap,uHot,uMid,uDeep,uShade,uMk[10];uniform vec3 uEye;uniform float uHov;
flat in ivec2 vC;flat in float vF,vH,vHn;flat in vec2 vK;in vec3 vP;in vec2 vU;out vec4 o;
vec3 ramp(float z){float t=clamp(z/44.,0.,1.);return t<.4?mix(uDeep,uMid,t/.4):mix(uMid,uHot,(t-.4)/.6);}
void main(){vec4 L=texelFetch(uLt,vC,0);vec3 mk=uMk[int(clamp(vK.x+.5,0.,9.))];float w=vK.y;vec3 col;
 vec2 fw=fwidth(vU);float px=max(fw.x,fw.y),det=clamp(1.25-px*2.,0.,1.);
 vec3 E=normalize(uEye-vP);
 if(vF<.5){vec2 u=vU*2.-1.;float r=length(u);vec3 base=mix(mix(uCap,vec3(1),clamp(vH/50.,0.,1.)*.2),mk,w);
  vec3 sh=mix(uShade,mk*uShade,w);col=mix(sh,base,clamp(L.r*.8+.2,0.,1.)*mix(.55,1.,L.g));
  vec3 n=normalize(vec3(u*.55*step(r,1.),1.));float sp=pow(max(dot(n,normalize(E+normalize(vec3(-.5,.62,.7)))),0.),26.);
  float disc=1.-smoothstep(.9-px*1.5,.9+px*1.5,r);
  float dome=dot(n.xy,vec2(-.5,.62))*.2;
  vec3 cd=col*(1.+dome)+sp*.1*L.r;vec3 gap=mix(col,col*uShade,.5);
  col=mix(col*.975,mix(gap,cd,disc),det);
 }else{float x=vU.x*2.-1.,z=vP.z;vec3 c=ramp(z);c=mix(c,mix(mk*.42,mk*.8,clamp(z/40.,0.,1.)),w);
  float cy=sqrt(max(0.,1.-x*x));float face=vF<1.5?.74:vF<2.5?1.08:vF<3.5?1.12:.86;
  float up=clamp((z-vHn)/9.,0.,1.);c*=face*mix(.52,1.,up);
  c*=mix(.86,mix(.5,1.08,cy)+.22*pow(max(0.,1.-abs(x+.35)*2.2),2.),det);
  float rim=smoothstep(1.1,.2,vH-z);c=mix(c,mix(uCap,mk,w),rim*.55*det);col=c;}
 o=vec4(col,1);}`;
const BACKV = `#version 300 es
uniform mat4 uV;out vec2 p;void main(){vec2 q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:-1.,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.:-1.);p=q*1400.;gl_Position=uV*vec4(p,-3.,1);}`;
const BACKF = `#version 300 es
precision highp float;in vec2 p;out vec4 o;uniform vec3 uCap,uShade;void main(){vec2 q=abs(p)-vec2(152,82);float d=length(max(q,0.));float s=exp(-max(0.,d)*.09);o=vec4(mix(uCap*.985,mix(uCap,uShade,.75),s*.6),1);}`;

/* ── small matrix helpers ── */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const mixA = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

export async function createWall(canvas, { shots, palettes, bytes, still = false, onFrame, maxDpr = 2 }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) throw new Error('WebGL2 is not available');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('this device can’t render to float textures');
  gl.getExtension('OES_texture_float_linear');
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const program = (v, f) => {
    const p = gl.createProgram(), a = mk(gl.VERTEX_SHADER, v), b = mk(gl.FRAGMENT_SHADER, f); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    let u = null; return { get u() { if (!u) { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(b) || gl.getShaderInfoLog(a) || gl.getProgramInfoLog(p)); u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k.replace('[0]', '')] = gl.getUniformLocation(p, k); } } return u; }, p };
  };
  const sim = program(VS, SIM), light = program(VS, LIGHT), pins = program(PINV, PINF), back = program(BACKV, BACKF), progs = {};
  for (const s of shots) progs[s.scene] ||= program(VS, SCENES[s.scene]); // compile up front; the browser can do these in parallel
  gl.bindVertexArray(gl.createVertexArray());

  const tex = (int, fmt, type, data, filter = gl.NEAREST) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, int, W, H, 0, fmt, type, data); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; };
  const target = (int, fmt, type, filter) => { const t = tex(int, fmt, type, null, filter), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; };
  const half = () => target(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
  const A = half(), B = half(), S = [half(), half()], Lt = target(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);

  // one data texture: r = the site's sample signature, g = lettering, b = the visitor's signature
  const data = new Uint8Array(N * 4); for (let i = 0; i < N; i++) { data[i * 4] = data[i * 4 + 2] = bytes[i]; data[i * 4 + 3] = 255; }
  const dataTex = tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, data);
  const put = () => { gl.bindTexture(gl.TEXTURE_2D, dataTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, data); };

  const pal = Object.fromEntries(Object.entries(palettes).map(([k, p]) => [k, { ...Object.fromEntries(['cap', 'hot', 'mid', 'deep', 'shade'].map((c) => [c, rgb(p[c])])), marks: Array.from({ length: 10 }, (_, i) => rgb((p.marks || ['#FF3D14'])[(i - 1 + (p.marks || [0]).length) % (p.marks || [0]).length] || '#FF3D14')) }]));
  const api = { shots, bytes, at: 0, goal: 0, uA: shots.map((s) => [...(s.a || [0, 0, 0, 0]), 0, 0, 0, 0].slice(0, 4)), offs: shots.map((s) => s.markBase || 0) };
  let eye = [0, 0, 300], V = new Float32Array(16), inv, cam, w = 1, h = 1, tall = false, dpr = 1, cur = 0, raf = 0, last = 0, T = still ? 3 : 0, snap = true, slow = 0, dirty = true;
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, w: [0, 0], on: 0, want: 0 }, rings = []; let quiet = [-9e3, -9e3, -9e3, -9e3];

  api.resize = () => { w = canvas.clientWidth || 1; h = canvas.clientHeight || 1; tall = w / h < .85; const d = Math.min(devicePixelRatio || 1, maxDpr) * (1 - slow * .22); dpr = d; const cw = Math.round(w * d), ch = Math.round(h * d); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; } dirty = true; };
  const shotAt = (i) => { const s = shots[clamp(i, 0, shots.length - 1)]; return tall ? { ...s, ...s.tall } : s; };
  function look(k) {
    const i = Math.min(Math.floor(k), shots.length - 1), f = k - i, a = shotAt(i), b = shotAt(i + 1), g = (key, d) => mix(a[key] ?? d, b[key] ?? d, f);
    const t = [mix(a.t[0], b.t[0], f), mix(a.t[1], b.t[1], f), 6], fov = 30 * Math.PI / 180, tan = Math.tan(fov / 2);
    const lift = Math.sin(f * Math.PI) * .12, dist = g('w', 220) * (1 + lift) / 2 / tan / (w / h);
    const az = (g('az', 0) + ptr.x * 5) * Math.PI / 180, el = (g('el', 0) + ptr.y * 4) * Math.PI / 180;
    eye = [t[0] + Math.sin(az) * Math.cos(el) * dist, t[1] + Math.sin(el) * dist, t[2] + Math.cos(az) * Math.cos(el) * dist];
    const ro = g('roll', 0) * Math.PI / 180, z = norm(sub(eye, t)), x0 = norm(cross([Math.sin(ro), Math.cos(ro), 0], z)), y0 = cross(z, x0), n = 8, far = 3000, c = 1 / tan, asp = w / h;
    const e = [-dot(x0, eye), -dot(y0, eye), -dot(z, eye)], p = [c / asp, c, (far + n) / (n - far), 2 * far * n / (n - far)];
    // sx/sy slide the picture so the subject can sit beside the words
    const sx = g('x', 0) * 2, sy = g('y', 0) * 2;
    for (let j = 0; j < 4; j++) { const r = j < 3 ? [x0[j], y0[j], z[j]] : e; V[j * 4] = p[0] * r[0] - sx * r[2]; V[j * 4 + 1] = p[1] * r[1] - sy * r[2]; V[j * 4 + 2] = p[2] * r[2] + (j === 3 ? p[3] : 0); V[j * 4 + 3] = -r[2]; }
    cam = { x: x0, y: y0, z, tan, asp, sx, sy };
  }
  api.project = (p) => { const q = [0, 1, 2, 3].map((r) => V[r] * p[0] + V[4 + r] * p[1] + V[8 + r] * p[2] + V[12 + r]); return [(q[0] / q[3] + 1) / 2 * w, (1 - q[1] / q[3]) / 2 * h]; };
  // where a screen point lands on the wall, at height z
  api.under = (sx, sy, zz = 0) => {
    const nx = (sx / w * 2 - 1 - cam.sx) * cam.tan * cam.asp, ny = (1 - sy / h * 2 - cam.sy) * cam.tan;
    const d = [0, 1, 2].map((i) => cam.x[i] * nx + cam.y[i] * ny - cam.z[i]); if (d[2] > -.02) return [9999, 9999];
    const t = (zz - eye[2]) / d[2]; return [eye[0] + d[0] * t, eye[1] + d[1] * t];
  };
  // march the view ray across a height readback
  const hbuf = new Float32Array(N * 4); let hAge = -1;
  api.pick = (sx, sy) => {
    if (hAge !== api.frame) { gl.bindFramebuffer(gl.FRAMEBUFFER, S[cur].f); gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, hbuf); hAge = api.frame; }
    for (let z = 60; z >= -1; z -= .6) { const [x, y] = api.under(sx, sy, z), cx = Math.floor(x + W / 2), cy = Math.floor(y + H / 2); if (cx >= 0 && cy >= 0 && cx < W && cy < H && hbuf[(cy * W + cx) * 4] >= z) return (H - 1 - cy) * W + cx; }
    return -1;
  };
  // keep pins down beneath a rectangle on screen
  api.hush = (r) => { quiet = r || [-9e3, -9e3, -9e3, -9e3]; };
  api.point = (x, y, on = 1) => { ptr.tx = x / w * 2 - 1; ptr.ty = 1 - y / h * 2; ptr.sx = x; ptr.sy = y; ptr.want = on; };
  api.leave = () => { ptr.want = 0; ptr.tx *= .3; ptr.ty *= .3; };
  api.ring = (x = 0, y = 0) => { rings.unshift([x, y, .001]); rings.length = Math.min(4, rings.length); dirty = true; };
  api.set = (k, now) => { api.goal = clamp(k, 0, shots.length - 1); if (now) { api.at = api.goal; snap = true; } dirty = true; };
  api.sign = (sig) => { for (let i = 0; i < N; i++) data[i * 4 + 2] = sig[i]; put(); dirty = true; };
  const pad = document.createElement('canvas'); pad.width = W; pad.height = H; const cx = pad.getContext('2d', { willReadFrequently: true });
  api.write = (lines, { x = 0, y = 0, max = 150, tallest = 70, font = '"Special Gothic Wide"', weight = 700 } = {}) => {
    lines = [].concat(lines); cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H); cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = `${weight} 100px ${font},Arial,sans-serif`;
    const s = Math.min(tallest / 74, 118 / lines.length / 92, ...lines.map((l) => max / Math.max(20, cx.measureText(l).width))) * 100, lh = s * .92; cx.font = `${weight} ${s}px ${font},Arial,sans-serif`; cx.filter = 'blur(.35px)';
    lines.forEach((l, i) => cx.fillText(l, W / 2 + x, H / 2 - y + (i - (lines.length - 1) / 2) * lh)); cx.filter = 'none';
    const d = cx.getImageData(0, 0, W, H).data; for (let i = 0; i < N; i++) data[i * 4 + 1] = d[i * 4]; put(); dirty = true;
  };

  const pass = (P, f) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.useProgram(P.p); return P.u; };
  const bind = (u, unit, t) => { if (u == null) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, unit); };
  function scene(i, dst) {
    const s = shotAt(i), u = pass(progs[s.scene], dst.f), a = api.uA[clamp(i, 0, shots.length - 1)], o = s.o || [0, 0, 1];
    gl.uniform1f(u.uT, T); gl.uniform4fv(u.uA, a); gl.uniform3fv(u.uAt, o); gl.uniform2f(u.uPtr, ptr.x, ptr.y); bind(u.uTex, 0, dataTex); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function step(dt) {
    api.frame = (api.frame || 0) + 1;
    gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, W, H);
    const i = Math.min(Math.floor(api.at), shots.length - 1), f = api.at - i; scene(i, A); if (f > 0) scene(i + 1, B);
    const u = pass(sim, S[1 - cur].f); bind(u.uS, 0, S[cur].t); bind(u.uX, 1, A.t); bind(u.uY, 2, f > 0 ? B.t : A.t);
    gl.uniform1f(u.uM, f); gl.uniform1f(u.uDt, dt); gl.uniform1f(u.uSnap, snap ? 1 : 0); gl.uniform4fv(u.uQ, quiet); gl.uniformMatrix4fv(u.uV, false, V); gl.uniform2f(u.uPx, w, h); gl.uniform1f(u.uMark, api.offs[i]); gl.uniform1f(u.uMarkY, api.offs[Math.min(i + 1, shots.length - 1)]);
    const wp = ptr.sx == null ? [0, 0] : api.under(ptr.sx, ptr.sy, 4); gl.uniform3f(u.uP, wp[0], wp[1], ptr.on);
    const rr = new Float32Array(12); rings.forEach((r, j) => rr.set(r, j * 3)); gl.uniform3fv(u.uR, rr);
    gl.drawArrays(gl.TRIANGLES, 0, 3); cur = 1 - cur; snap = false;
    const l = pass(light, Lt.f); bind(l.uS, 0, S[cur].t); gl.uniform3f(l.uL, -.63, .777, .92); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function draw() {
    const i = Math.min(Math.floor(api.at), shots.length - 1), f = api.at - i, a = pal[shotAt(i).pal], b = pal[shotAt(i + 1).pal], e = clamp(f * 1.6 - .3), c = Object.fromEntries(['cap', 'hot', 'mid', 'deep', 'shade'].map((k) => [k, mixA(a[k], b[k], e)]));
    api.cap = c.cap;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(...c.cap, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(back.p); let u = back.u; gl.uniformMatrix4fv(u.uV, false, V); gl.uniform3fv(u.uCap, c.cap); gl.uniform3fv(u.uShade, c.shade); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.useProgram(pins.p); u = pins.u; bind(u.uS, 0, S[cur].t); bind(u.uLt, 1, Lt.t); gl.uniformMatrix4fv(u.uV, false, V); gl.uniform3fv(u.uEye, eye);
    for (const [k, v] of [['uCap', 'cap'], ['uHot', 'hot'], ['uMid', 'mid'], ['uDeep', 'deep'], ['uShade', 'shade']]) gl.uniform3fv(u[k], c[v]);
    gl.uniform3fv(u.uMk, (f < .5 ? a : b).marks.flat()); gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, N);
  }
  let slowFor = 0, seen = 0;
  function tick(now) {
    raf = requestAnimationFrame(tick); const raw = (now - last) / 1000, dt = Math.min(1 / 30, raw || 1 / 60); last = now;
    // step the resolution down on devices that can't keep up
    if (++seen > 40 && raw < .5 && slow < 3) { slowFor = raw > 1 / 38 ? slowFor + 1 : Math.max(0, slowFor - .5); if (slowFor > 40) { slow++; slowFor = 0; seen = 0; api.resize(); } }
    if (still && !dirty) return;
    api.advance(dt); dirty = false;
  }
  api.advance = (dt) => {
    if (!still) { T += dt; api.at += (api.goal - api.at) * (1 - Math.exp(-dt * 7)); if (Math.abs(api.goal - api.at) < .0004) api.at = api.goal; } else { api.at = api.goal; snap = true; }
    const e = 1 - Math.exp(-dt * 5); ptr.x += (ptr.tx - ptr.x) * e; ptr.y += (ptr.ty - ptr.y) * e; ptr.on += (ptr.want - ptr.on) * e; if (still) ptr.on = 0;
    for (const r of rings) r[2] += dt; while (rings.length && rings.at(-1)[2] > 3) rings.pop(); if (still) rings.length = 0;
    look(api.at); onFrame?.(api, dt); step(dt); draw();
  };
  api.settle = (t) => { if (t != null) T = t; api.at = api.goal; ptr.x = ptr.tx; ptr.y = ptr.ty; look(api.at); onFrame?.(api, 0); snap = true; step(0); draw(); };
  api.start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  api.stop = () => { cancelAnimationFrame(raf); raf = 0; };
  api.running = () => !!raf;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); api.stop(); document.documentElement.classList.remove('live'); document.documentElement.classList.add('no-gl'); });
  new ResizeObserver(() => { api.resize(); if (!raf) { look(api.at); draw(); } }).observe(canvas);
  api.resize(); look(0);
  return api;
}
