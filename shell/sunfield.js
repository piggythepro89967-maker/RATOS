/* "Sunflower Dusk" moving wallpaper: a real sunflower field and real honeybees under an evening sky drawn by the graphics card.
   Photos from Wikimedia Commons: sunflowers by Bruce Fritz, USDA (public domain); bees by Devcore and by Bernard Spragg (both CC0).
   The field sways because every pixel of the photo is moved a little by the wind; without WebGL it simply stands still. */
async function sunfieldScene() {
  const pic = async n => { const i = new Image(); i.src = `/shell/${n}.webp` + (V ? "?v=" + V : ""); await i.decode(); return i; }, [field, side, back] = await Promise.all(["sunfield", "bee-side", "bee-back"].map(pic));
  const AR = field.width / field.height, HZ = .4; let K = 1, S = 1, gv, gl, U, flat, bees = [], away = [], dust = [], puffs = [], last = 0, px = 0, wing, spark;
  const mk = (w, h, f) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); f(c.getContext("2d"), c.width, c.height); return c; };
  const FS = `#version 300 es
precision highp float;uniform sampler2D f;uniform vec2 r,m;uniform float t,k,px,push;uniform vec4 v;out vec4 o;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),q=fract(p);q=q*q*(3.-2.*q);return mix(mix(h(i),h(i+vec2(1,0)),q.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),q.x),q.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
void main(){vec2 p=vec2(gl_FragCoord.x,r.y*k-gl_FragCoord.y)/k;float hy=v.x,sx=r.x*.3-px*10.,y=p.y/hy;vec2 sun=vec2(sx,hy-r.y*.035);float d=length(p-sun)/r.y;
vec3 c=mix(vec3(.10,.09,.25),vec3(.33,.22,.48),smoothstep(0.,.42,y));c=mix(c,vec3(.78,.42,.55),smoothstep(.34,.74,y));c=mix(c,vec3(.98,.70,.46),smoothstep(.66,.93,y));c=mix(c,vec3(1.,.87,.60),smoothstep(.88,1.02,y));
vec2 cell=floor(p/26.);float hs=h(cell+3.);if(hs>.72){vec2 at=(cell+.2+.6*vec2(h(cell+9.),h(cell+17.)))*26.;c+=vec3(1.,.95,.9)*smoothstep(1.25,.2,length(p-at))*(hs-.62)*2.4*(.65+.35*sin(t*(1.+hs)+hs*90.))*smoothstep(.55,.05,y);}
float w=fb(vec2(p.x/r.y*1.7+t*.006-px*.05,p.y/r.y*13.+fb(p/r.y*3.)*1.6));float cl=smoothstep(.42,.66,w)*smoothstep(.12,.5,y)*(1.-smoothstep(.9,1.02,y));c=mix(c,mix(vec3(.50,.30,.55),vec3(1.,.72,.55),smoothstep(.45,.95,y)+.25*exp(-d*3.)),cl*.62);
c=1.-(1.-min(c,1.))*(1.-min(vec3(1.),vec3(1.,.58,.26)*exp(-d*5.)*.62+vec3(1.,.80,.45)*exp(-d*15.)*.55));c=mix(c,vec3(1.,.98,.88),smoothstep(.041,.0385,d));
float s=(p.y-hy)/(r.y-hy);if(s>-.06){float q=max(s,0.),a=2.+10.*q;vec2 e=vec2(sin(t*1.25+p.x*.0062+p.y*.011)*.62+sin(t*2.2-p.x*.012+p.y*.004)*.3+sin(t*.5+p.x*.002)*.5,sin(t*1.7+p.x*.0085)*.22)*a;vec2 g=p-m;e-=g/(length(g)+1.)*exp(-dot(g,g)/16900.)*push*26.*q;vec2 z=p+e;float sz=(z.y-hy)/(r.y-hy);
vec2 uv=vec2(.5+(z.x-r.x*.5+px*(8.+46.*q))/v.y,.004+v.z*sz*(1.+v.w-v.w*sz));if(uv.y>0.){vec4 x=texture(f,uv);vec3 b=x.a>0.?x.rgb/x.a:vec3(0);float l=dot(b,vec3(.3,.59,.11)),gw=exp(-abs(p.x-sx)/(r.x*.42))*exp(-q*2.);
vec3 co=b*vec3(.98,.80,.72)+vec3(.055,.030,.115)*(1.-l),wa=b*vec3(1.28,1.02,.62)+vec3(.24,.12,.045);co=mix(co,wa,min(1.,gw*1.15));co=mix(co,vec3(1.,.72,.45),exp(-q*13.)*.5*(.45+.75*exp(-abs(p.x-sx)/(r.x*.3))));co*=1.-.30*smoothstep(.55,1.,q);c=mix(c,co,x.a*smoothstep(.003,.009,uv.y));}}
vec2 e2=p/r-.5;c*=1.-dot(e2,e2)*.34;c+=(h(p+fract(t))-.5)/170.;o=vec4(c,1);}`;
  function setup() {
    gv = document.createElement("canvas"); gl = gv.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" }); if (!gl) return; gv.addEventListener("webglcontextlost", () => { gl = null; });
    const P = gl.createProgram(); for (const [ty, s] of [[gl.VERTEX_SHADER, "#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}"], [gl.FRAGMENT_SHADER, FS]]) { const x = gl.createShader(ty); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(P, x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.warn("Sunflower Dusk:", gl.getShaderInfoLog(x)); }
    gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) { gl = null; return; } gl.useProgram(P); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(P, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, field); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    U = Object.fromEntries(["r", "m", "t", "k", "px", "push", "v"].map(n => [n, gl.getUniformLocation(P, n)]));
  }
  /* the bees get the evening light once: gold from the sun, violet from the sky */
  const lit = (im, w) => { let c = mk(im.width, im.height, g => { g.drawImage(im, 0, 0); g.globalCompositeOperation = "source-atop"; const q = g.createLinearGradient(0, 0, 0, im.height); q.addColorStop(0, "#ffc27a55"); q.addColorStop(.5, "#ff9a4a22"); q.addColorStop(1, "#3a1f5c55"); g.fillStyle = q; g.fillRect(0, 0, im.width, im.height); }); const tw = w * K; while (c.width / 2 > tw) { const o = c; c = mk(o.width / 2, o.height / 2, (g, a, b) => { g.imageSmoothingQuality = "high"; g.drawImage(o, 0, 0, a, b); }); } return c; };
  const aim = b => { b.tx = rnd(.05, .95) * W; b.ty = rnd(.12, .86) * H; b.till = last + rnd(3500, 8500); };
  const leave = (b, now, first) => { b.t0 = now - (first ? rnd(0, 9000) : 0); b.ms = rnd(10000, 15000); b.x0 = rnd(.08, .9) * W; b.x1 = b.x0 + b.dir * rnd(.08, .3) * W; b.dx = b.dy = 0; };
  function init() {
    K = Math.min(2, Math.max(1, devicePixelRatio || 1)); S = Math.max(.5, Math.min(1.7, Math.min(H / 900, W / 1000))); last = 0; px = 0; if (!gl) setup();
    if (gl) { gv.width = Math.round(W * K); gv.height = Math.round(H * K); gl.viewport(0, 0, gv.width, gv.height); const fh = H * (1 - HZ), fw = Math.max(W * 1.07, fh * 1.12 * AR), q = fh * AR / fw, k = Math.max(0, Math.min(.32, 1 - q)); gl.uniform2f(U.r, W, H); gl.uniform1f(U.k, K); gl.uniform4f(U.v, H * HZ, fw, Math.min(.99, q / (1 - k)), k); }
    else flat = mk(W, H, g => { const q = g.createLinearGradient(0, 0, 0, H * HZ); [[0, "#1a1740"], [.45, "#573b7c"], [.75, "#c76b8c"], [1, "#ffd896"]].forEach(([p, c]) => q.addColorStop(p, c)); g.fillStyle = q; g.fillRect(0, 0, W, H); const w = Math.max(W, H * (1 - HZ) * AR); g.drawImage(field, (W - w) / 2, H * HZ - 4, w, w / AR); g.fillStyle = "#3a1f5c33"; g.fillRect(0, H * HZ, W, H); });
    wing = mk(220, 90, (g, w, h) => { g.translate(w, h / 2); for (let i = 0; i < 26; i++) { const a = (i / 25 - .5) * .62, L = w * (.93 - Math.abs(i / 25 - .45) * .42), q = g.createLinearGradient(0, 0, -L, 0); q.addColorStop(0, "#fff0"); q.addColorStop(.25, "#ffeed830"); q.addColorStop(.8, "#fff6ea48"); q.addColorStop(1, "#fff0"); g.save(); g.rotate(a); g.fillStyle = q; g.beginPath(); g.ellipse(-L / 2, 0, L / 2, 6.5, 0, 0, TAU); g.fill(); g.restore(); } });
    spark = mk(32, 32, g => { const q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, "#fff0b8"); q.addColorStop(.3, "#ffd98088"); q.addColorStop(1, "#ffd98000"); g.fillStyle = q; g.fillRect(0, 0, 32, 32); });
    const sizes = [215, 128, 92, 64, 46, 34, 27, 22].slice(0, W < 700 ? 5 : 8); bees = sizes.map((w, i) => { w *= S; const b = { w, h: w * side.height / side.width, c: lit(side, w), x: rnd(.1, .9) * W, y: rnd(.15, .8) * H, vx: 0, vy: 0, face: i % 2 ? -1 : 1, dir: i % 2 ? -1 : 1, tilt: 0, p: rnd(0, 99) }; aim(b); return b; }); Object.assign(bees[0], { x: W * .6, y: H * .3, tx: W * .7, ty: H * .34, face: -1, dir: -1 }); bees.reverse();
    const bc = lit(back, 150 * S); away = Array.from({ length: W < 700 ? 1 : 3 }, (_, i) => { const b = { c: bc, dir: i % 2 ? -1 : 1, p: rnd(0, 99) }; b.fresh = true; return b; });
    dust = Array.from({ length: Math.min(80, W / 16 | 0) }, () => ({ x: rnd(0, W), y: rnd(HZ, 1) * H, z: rnd(.4, 1.4), p: rnd(0, 9) })); puffs = [];
  }
  function fan(t, x, y, L, angs, al, p) { const g = cx; for (let i = 0; i < angs.length; i++) { g.save(); g.translate(x, y); g.rotate(angs[i] + Math.sin(t * (.085 + i * .013) + p + i) * .2); g.globalAlpha = al; g.drawImage(wing, -L, -L * .2, L, L * .41); g.restore(); } g.globalAlpha = 1; }
  function fly(b, t, dt) {
    const v = (.6 + b.w / 160) * S; let dx = b.tx - b.x, dy = b.ty - b.y; const d = Math.hypot(dx, dy) || 1, m = Math.hypot(b.x - mx, b.y - my), sp = Math.min(1, d / (170 * S)) * 2.7 * v; if (d < 45 * S || t > b.till) aim(b);
    b.vx += (dx / d * sp - b.vx) * .03 * dt + Math.sin(t * .0029 + b.p * 3) * .05 * v * dt; b.vy += (dy / d * sp - b.vy) * .04 * dt + Math.cos(t * .0043 + b.p * 5) * .07 * v * dt; if (m < 90 * S + b.w * .4 && m > 1) { b.vx += (b.x - mx) / m * dt; b.vy += (b.y - my) / m * dt; }
    for (const o of bees) if (o !== b) { const ex = b.x - o.x, ey = b.y - o.y, e = Math.hypot(ex, ey) || 1, room = (b.w + o.w) * .55; if (e < room) { b.vx += ex / e * (1 - e / room) * .4 * dt; b.vy += ey / e * (1 - e / room) * .4 * dt; } }
    b.x += b.vx * dt; b.y += b.vy * dt; if (Math.abs(b.vx) > .3) b.dir = Math.sign(b.vx); b.face += (b.dir - b.face) * Math.min(1, .22 * dt); b.tilt += (Math.max(-.35, Math.min(.35, b.vy * .08)) - b.tilt) * .08 * dt; const fc = Math.abs(b.face) < .55 ? .55 * (b.face < 0 ? -1 : 1) : b.face, w = b.w, h = b.h, g = cx;
    g.save(); g.translate(b.x, b.y + Math.sin(t * .007 + b.p) * w * .02); g.scale(-fc, 1); g.rotate(-b.tilt); fan(t, w * .02, -h * .33, w * .56, [2.2, 1.75], .5, b.p + 2); g.drawImage(b.c, -w / 2, -h / 2, w, h); fan(t, w * .02, -h * .3, w * .62, [2.65, 2.3, 1.95], .8, b.p); g.restore();
  }
  function goAway(b, t, dt) { // seen from behind: flies over the field towards the horizon and gets small
    if (b.fresh) { b.fresh = false; leave(b, t, true); } let u = (t - b.t0) / b.ms; if (u > 1 || u < 0) { leave(b, t); u = 0; } const z = 1 / (1 + u * 9), y = H * HZ + (H * .8) * z - H * .06 * u + b.dy, x = b.x0 + (b.x1 - b.x0) * u + Math.sin(t * .0021 + b.p) * 42 * S * z + b.dx, w = 150 * S * z, h = w * back.height / back.width, m = Math.hypot(x - mx, y - my); if (m < 100 * S && m > 1) { b.dx += (x - mx) / m * 3 * dt; b.dy += (y - my) / m * 2 * dt; } b.dx *= .985; b.dy *= .985;
    const g = cx; g.save(); g.globalAlpha = Math.min(1, (1 - u) * 6); g.translate(x, y + Math.sin(t * .006 + b.p) * 6 * z); g.scale(b.dir, 1); g.rotate(-.12 + Math.sin(t * .0021 + b.p) * .12); const al = Math.min(.8, (1 - u) * 5); fan(t, -w * .2, -h * .2, w * .95, [.05, .4], al, b.p); g.save(); g.translate(w * .22, -h * .12); g.scale(-1, 1); fan(t, 0, 0, w * .9, [-.25, .12], al, b.p + 1); g.restore(); g.globalAlpha = Math.min(1, (1 - u) * 6); g.drawImage(b.c, -w / 2, -h / 2, w, h); g.restore();
  }
  function draw(t) {
    const dt = last ? Math.min(3, Math.max(.2, (t - last) / 16.67)) : 1, g = cx; last = t; px += ((mx / W - .5) - px) * .04 * dt;
    if (gl) { gl.uniform1f(U.t, t / 1000 % 5000); gl.uniform1f(U.px, px); gl.uniform2f(U.m, mx, my); gl.uniform1f(U.push, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); g.drawImage(gv, 0, 0, W, H); } else if (flat) g.drawImage(flat, 0, 0, W, H); else init();
    for (const b of away.slice().sort((a, b) => a.t0 - b.t0)) goAway(b, t, dt); for (const b of bees) fly(b, t, dt);
    g.globalCompositeOperation = "lighter"; for (const q of dust) { q.x += (.25 + Math.sin(t * .0008 + q.p) * .3) * q.z * S * dt; q.y -= .14 * q.z * S * dt; if (q.y < H * (HZ - .06)) { q.y = H; q.x = Math.random() * W; } if (q.x > W + 9) q.x = -9; const r = 5 * q.z * S; g.globalAlpha = .3 + .3 * Math.sin(t * .002 + q.p * 4); g.drawImage(spark, q.x - r, q.y - r, r * 2, r * 2); }
    puffs = puffs.filter(q => { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= .96; q.vy = q.vy * .96 + .012 * dt; q.l -= .011 * dt; if (q.l <= 0) return false; g.globalAlpha = q.l; g.drawImage(spark, q.x - q.r, q.y - q.r, q.r * 2, q.r * 2); return true; }); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  }
  function click(x, y) { for (let i = 0; i < 34; i++) { const a = rnd(0, TAU), v = rnd(0, 3.6); puffs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - .5, r: rnd(3, 9) * S, l: rnd(.5, 1) }); } puffs = puffs.slice(-240); for (const b of bees) { const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy) + 1; if (d < 320 * S) { aim(b); b.vx += dx / d * 7 * S; b.vy += dy / d * 6 * S; } } }
  return { init, draw, click };
}
