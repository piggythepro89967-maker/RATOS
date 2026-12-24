// Live backgrounds of the owner's Terminal.
//   eye(canvas)    a red eye drawn out of text characters (WebGL). It looks at the cursor, blinks, and its pupil opens while code runs
//   hands(canvas)  the two hands of Michelangelo's Creation of Adam (public domain): Adam's made of dots, the other as painted
// Both return {draw(time, look, mood), size()}. look = {x, y} in the canvas's CSS pixels.
const TermBG = (() => {
  const VS = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  const FS = `precision highp float;
uniform vec2 res,cell,look;uniform float t,open,dil,scl,nch,glow;uniform sampler2D font;
float h(vec2 p){p=fract(p*vec2(127.31,311.77));p+=dot(p,p+34.23);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return n(p)*.55+n(p*2.1+7.)*.3+n(p*4.3+3.)*.15;}
vec4 eye(vec2 p){                                   // rgb colour, a brightness
  float x=clamp(p.x,-1.,1.),k=1.-x*x;
  float slant=.07*p.x;
  float top=.50*pow(k,.72)*(1.+.12*x)+slant,low=-.36*pow(k,.95)*(1.-.10*x)+slant;
  float up=mix(low+.015,top,open);
  vec3 red=vec3(1.,.17,.11),cream=vec3(1.,.80,.50),c=red;float v=0.;
  bool in_=abs(p.x)<1.&&p.y<up&&p.y>low;
  if(in_){
    float side=abs(p.x-look.x)+.05*(n(p*9.)-.5);
    v=.50+.16*fb(p*7.);
    float w=smoothstep(.36,.66,side)*smoothstep(.95,.66,abs(p.x))*smoothstep(.0,.16,p.y-low+.03);
    w*=.45+.8*fb(vec2(p.x*3.+4.,p.y*9.));
    c=mix(red,cream,clamp(w*1.25,0.,1.));v+=w*.55;
    float vein=abs(n(vec2(p.x*6.,p.y*13.+3.*n(p*5.)))-.5);v*=1.-.45*smoothstep(.05,.0,vein)*step(.45,side);
    vec2 d=p-look;d.x/=1.-.22*abs(look.x);d.y/=1.-.25*abs(look.y);
    float r=length(d),a=atan(d.y,d.x),R=.415;
    if(r<R){
      float f=n(vec2(a*16.,r*5.))*.6+n(vec2(a*37.,r*9.+4.))*.4;
      v=.52+.48*f;v*=mix(1.,.55,smoothstep(.13,.0,r-dil));
      v*=1.-.75*smoothstep(R-.055,R,r);c=mix(red,vec3(1.,.30,.16),f*.6);
      if(f<.30&&r>R*.72)v*=.3;
      if(r<dil+.012*n(vec2(a*9.,1.))){v=0.;float m=length((d-vec2(.02,-.035))*vec2(1.,1.1));v=.42*smoothstep(.085,.03,m)*(.4+n(d*60.));c=red;}
      vec2 q=(p-look*.72-vec2(-.105,.145))*mat2(.99,.12,-.12,.99);
      if(abs(q.x)<.078&&abs(q.y)<.062){float bar=step(.007,abs(q.x-.012))*step(.006,abs(q.y+.004));v=.35+.65*bar;c=vec3(1.,.88,.62);}
    }
    v*=.35+.65*smoothstep(.0,.15,up-p.y);v*=.55+.45*smoothstep(.0,.05,p.y-low);
  }else{
    float o=p.y>.0+slant?p.y-(abs(p.x)<1.?up:slant):(abs(p.x)<1.?low:slant)-p.y;
    float ed=length(vec2(max(abs(p.x)-.80,0.)*1.35,o));
    float rag=fb(vec2(p.x*5.,p.y*22.))*.30;
    bool above=p.y>slant+(abs(p.x)<1.?(up+low)*.5-slant:0.);
    float reach=above?.40:.44;reach*=1.-.42*pow(min(abs(p.x)/1.25,1.),2.);
    v=.62*smoothstep(reach+.03,reach-.12,ed+rag*.8);v*=.72+.5*fb(p*vec2(8.,26.));
    if(above){float cr=abs(o-(.105+.03*sin(p.x*2.4+1.)));v*=smoothstep(.0,.05,cr)*.9+.05;
      float lash=n(vec2(p.x*34.+o*18.*sign(p.x),1.));v*=1.-smoothstep(.075,.0,o)*step(.42,lash);}
    v*=smoothstep(.0,.035,o);if(abs(p.x)>1.)v*=.8;c=mix(red,vec3(1.,.27,.14),fb(p*4.));
  }
  return vec4(c,clamp(v,0.,1.));
}
void main(){
  vec2 px=gl_FragCoord.xy,id=floor(px/cell),mid=(id+.5)*cell;
  vec2 p=(mid-res*.5)/scl;p.y-=.07;
  vec4 e=eye(p);
  float v=e.a*(.93+.07*sin(t*1.7+id.y*.35))*(.9+.2*h(id+floor(t*7.)));
  float ch=floor(clamp(v,0.,.999)*nch);
  vec2 u=fract(px/cell);
  float g=texture2D(font,vec2((ch+u.x)/nch,1.-u.y)).r;
  vec3 col=e.rgb*(g*(.35+.85*v)+v*v*.16*glow);
  vec3 halo=vec3(.10,.012,.01)*exp(-dot(p,p)*.9)*glow;
  gl_FragColor=vec4(col+halo+vec3(.020,.014,.014),1.);
}`;
  function eye(cv) {
    const gl = cv.getContext("webgl", { antialias: false, alpha: false }); if (!gl) return null;
    const sh = (k, s) => { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, "a"); gl.vertexAttribPointer(gl.getAttribLocation(pr, "a"), 2, gl.FLOAT, false, 0, 0);
    const U = {}; for (const k of ["res", "cell", "look", "t", "open", "dil", "scl", "nch", "glow"]) U[k] = gl.getUniformLocation(pr, k);
    const RAMP = " .:;-=+*cooxsaeXRAT8#%@", tex = gl.createTexture(); let W = 1, H = 1, D = 1, cw = 1, chh = 1, lx = 0, ly = 0, dil = .17, blink = 2500, last = 0;
    const size = () => {
      D = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = Math.max(1, Math.round(W * D)); cv.height = Math.max(1, Math.round(H * D));
      const c = Math.max(5, Math.min(8, W / 170)); cw = Math.round(c * D); chh = Math.round(c * 1.55 * D);
      const f = document.createElement("canvas"); f.width = cw * RAMP.length; f.height = chh; const g = f.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, f.width, f.height); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `700 ${Math.round(chh * .86)}px ui-monospace,Menlo,Consolas,monospace`;
      [...RAMP].forEach((c, i) => { g.save(); g.beginPath(); g.rect(i * cw, 0, cw, chh); g.clip(); g.fillText(c, (i + .5) * cw, chh * .53); g.restore(); });
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, f);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.viewport(0, 0, cv.width, cv.height);
    };
    const draw = (t, look, mood = {}) => {
      const dt = Math.min(60, t - last); last = t; const s = Math.min(W / 2.6, H / 1.72), dx = look.x - W / 2, dy = H / 2 - look.y, m = Math.hypot(dx, dy) || 1, far = 1 - Math.exp(-m / (s * .8)), k = 1 - Math.exp(-dt / 70);
      lx += (dx / m * far * .37 - lx) * k; ly += (dy / m * far * .19 - ly) * k; dil += ((mood.busy ? .245 : .17 + (1 - Math.min(1, m / s)) * .03) + (mood.still ? 0 : Math.sin(t / 900) * .004) - dil) * (1 - Math.exp(-dt / 180));
      if (mood.blink) { blink = t; mood.blink = false; } let o = 1; const b = t - blink; if (b >= 0 && b < 260) o = Math.abs(b - 120) / 140; else if (b >= 260) blink = mood.still ? Infinity : t + 2600 + Math.random() * 4200;
      gl.uniform2f(U.res, cv.width, cv.height); gl.uniform2f(U.cell, cw, chh); gl.uniform2f(U.look, lx, ly); gl.uniform1f(U.t, mood.still ? 0 : t / 1000); gl.uniform1f(U.open, Math.min(1, o) * (1 - .06 * Math.max(0, -ly / .19))); gl.uniform1f(U.dil, dil); gl.uniform1f(U.scl, s * D); gl.uniform1f(U.nch, RAMP.length); gl.uniform1f(U.glow, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3); cv._look = [lx, ly];
    };
    return { size, draw, stop() { const x = gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); } };
  }

  const pic = u => { const i = new Image(); i.src = u; return i; };
  function hands(cv) {
    const g = cv.getContext("2d"), A = pic("/shell/hand-adam.webp"), G = pic("/shell/hand-god.webp"); let W = 1, H = 1, D = 1, back = null, dots = [], near = 0, px = 0, py = 0, last = 0, cy = 0, wl = 1, wr = 1;
    const size = () => {
      D = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = Math.max(1, W * D); cv.height = Math.max(1, H * D); cy = H * .5; wl = Math.min(W * .34, H * 1.05); wr = Math.min(W * .46, H * 1.35);
      back = document.createElement("canvas"); back.width = cv.width; back.height = cv.height; const b = back.getContext("2d"); b.scale(D, D); b.fillStyle = "#070707"; b.fillRect(0, 0, W, H);
      // a big soft curve of light behind the hands
      const R = Math.max(W, H) * .95, ox = W * 1.28, oy = -H * .32; b.save(); b.beginPath(); b.rect(0, 0, W, H); b.arc(ox, oy, R, 0, 7, true); b.clip(); let l = b.createRadialGradient(ox, oy, R, ox, oy, R * 1.42); l.addColorStop(0, "#5d5d5d"); l.addColorStop(.25, "#3c3c3c"); l.addColorStop(.7, "#141414"); l.addColorStop(1, "#070707"); b.fillStyle = l; b.fillRect(0, 0, W, H); b.restore();
      b.save(); b.beginPath(); b.arc(ox, oy, R, 0, 7); b.clip(); l = b.createRadialGradient(ox, oy, R * .7, ox, oy, R); l.addColorStop(0, "#080808"); l.addColorStop(.72, "#0c0c0c"); l.addColorStop(.86, "#232323"); l.addColorStop(1, "#050505"); b.fillStyle = l; b.fillRect(0, 0, W, H); b.restore();
      const N = document.createElement("canvas"); N.width = N.height = 180; const n = N.getContext("2d"), d = n.createImageData(180, 180); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 13; } n.putImageData(d, 0, 0); b.fillStyle = b.createPattern(N, "repeat"); b.fillRect(0, 0, W, H);
      dots = []; if (A.naturalWidth) { const sp = Math.max(4, Math.min(7, wl / 62)), hh = wl * A.naturalHeight / A.naturalWidth, c = document.createElement("canvas"), nx = Math.floor(wl / sp), ny = Math.floor(hh / sp); c.width = nx; c.height = ny; const q = c.getContext("2d", { willReadFrequently: true }); q.imageSmoothingQuality = "high"; q.drawImage(A, 0, 0, nx, ny); const s = q.getImageData(0, 0, nx, ny).data;
        for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = (y * nx + x) * 4, a = s[i + 3] / 255; if (a < .45) continue; const v = s[i] / 255; dots.push(x * sp, y * sp - hh * .464, sp * (.30 + .48 * v), .28 + .72 * v); } }
    };
    A.onload = G.onload = () => size();
    const draw = (t, look, mood = {}) => {
      const dt = Math.min(60, t - last); last = t; const k = 1 - Math.exp(-dt / 160), mx = look.x, my = look.y, gap = (wl * .985 + (W - wr * .99)) / 2, c = Math.max(0, 1 - Math.hypot(mx - gap, (my - cy) * 1.3) / (W * .33));
      near += ((mood.busy ? 1 : c) - near) * k; px += ((mx / W - .5) * 14 - px) * k; py += ((my / H - .5) * 14 - py) * k;
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(back, 0, 0); g.setTransform(D, 0, 0, D, 0, 0);
      const reach = near * W * .022, fl = mood.still ? 0 : Math.sin(t / 1700) * 2.5;
      const X = -48 + reach + px * .5, Y = cy + py * .5 + fl; g.fillStyle = "#e9e9e9"; let la = -1;
      for (let i = 0; i < dots.length; i += 4) { let x = X + 14 + dots[i], y = Y + dots[i + 1], r = dots[i + 2], a = dots[i + 3]; const dx = x - mx, dy = y - my, d = dx * dx + dy * dy; if (d < 14400) { const m = Math.sqrt(d) || 1, f = (1 - m / 120) ** 2; x += dx / m * f * 26; y += dy / m * f * 26; a = Math.min(1, a + f); r *= 1 + f * .5; } a = Math.round(a * 12) / 12; if (a !== la) g.globalAlpha = la = a; g.fillRect(x - r / 2, y - r / 2, r, r); }
      g.globalAlpha = 1; if (G.naturalWidth) { const h = wr * G.naturalHeight / G.naturalWidth; g.imageSmoothingQuality = "high"; g.drawImage(G, W - wr + 36 - reach - px * .5, cy - h * .655 - py * .5 - fl, wr, h); }
      if (near > .55) { const x0 = X + 14 + wl * .985, x1 = W - wr + 36 - reach - px * .5 + wr * .01, l = g.createLinearGradient(x0, 0, x1, 0), a = (near - .55) * .5; l.addColorStop(0, `rgba(255,255,255,${a})`); l.addColorStop(.5, "rgba(255,255,255,0)"); l.addColorStop(1, `rgba(255,255,255,${a})`); g.strokeStyle = l; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Y); g.lineTo(x1, cy - py * .5 - fl); g.stroke(); }
      cv._dots = dots.length / 4; cv._near = near;
    };
    return { size, draw, stop() { A.onload = G.onload = null; } };
  }
  return { eye, hands };
})();
