/* ════════════════════════════════════════════════════════════════════
   FIELDS — the backdrops. One WebGL2 canvas behind every page.
   Every field listens to the harp:
     u_str[25]  energy of each string (0…1)   u_level  overall level
   Kinds
     kaleidoscope  the Cargo kaleidoscope, faithfully (24 slices of the quarry)
     ripple        LIQUID — the Cargo ripple (a picture melted through a
                   drifting flow map, the mouse steers the current) plus a
                   real wave simulation for touches and Faraday waves: the
                   standing patterns a liquid makes when sound drives it,
                   one for every string that rings
     parallax      the Cargo parallax: the picture tiled in layers, each
                   with a shape knocked out of it, drifting at its own depth
     cymatics      NEW · sand on a round plate. Every string is a mode of
                   the plate; the grains settle on the nodal lines of the
                   chord you are holding (Chladni figures, live)
     field         NEW · 25 electromagnets drawn as field lines
     shader        your own GLSL (Shadertoy style)
   Parameters live in data/site.json → page.backdrop and drive the
   studio's sliders automatically.
   ════════════════════════════════════════════════════════════════════ */

import { HARP, STRINGS } from './harp.js?v=20261215205832';

const HEAD = `#version 300 es
precision highp float;
uniform vec2 u_res; uniform float u_time; uniform vec2 u_mouse; uniform float u_down; uniform float u_dpr;
uniform sampler2D u_tex; uniform vec2 u_texRes; uniform float u_hasTex;
uniform float u_str[25]; uniform float u_level; uniform float u_scroll; uniform float u_fade;
uniform sampler2D u_tex2; uniform vec2 u_tex2Res; uniform float u_mix;   // a second picture poured in
out vec4 outColor;
#define PI 3.14159265
vec2 cover(vec2 uv){ // uv 0..1 of screen -> texture uv, like CSS background-size:cover
  float rs=u_res.x/u_res.y, rt=u_texRes.x/max(1.,u_texRes.y);
  vec2 s = rs>rt ? vec2(1., rt/rs) : vec2(rs/rt, 1.);
  return (uv-.5)*s+.5;
}
float str(int i){ return u_str[i]; }
vec2 coverR(vec2 uv, vec2 R){ float rs=u_res.x/u_res.y, rt=R.x/max(1.,R.y); vec2 s = rs>rt ? vec2(1., rt/rs) : vec2(rs/rt, 1.); return (uv-.5)*s+.5; }
// the page picture, with whatever is being poured in mixed over it (screen uv, cover-fitted)
vec3 pic(vec2 uv){
  vec3 a = texture(u_tex, coverR(uv, u_texRes)).rgb;
  if (u_mix <= 0.) return a;
  return mix(a, texture(u_tex2, coverR(uv, u_tex2Res)).rgb, u_mix);
}
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
`;

const SHAPES = [['triangle', 'Triangle'], ['square', 'Square'], ['circle', 'Circle'], ['rectangle', 'Rectangle'], ['none', 'No knockout']];

/* Parameter specs drive both the shaders and the studio's sliders. */
export const BACKDROPS = {
  none: { label: 'None (plain colour)', params: {} },

  kaleidoscope: {
    label: 'Kaleidoscope (Cargo, exact)',
    params: {
      slices:        { min: 2, max: 64, step: 1, def: 24, label: 'Slices' },
      zoom:          { min: 20, max: 600, step: 1, def: 217, label: 'Zoom %' },
      baseRotation1: { min: -180, max: 180, step: 1, def: 0, label: 'Rotation A' },
      rotationSpeed1:{ min: -100, max: 100, step: 0.5, def: -3, label: 'Speed A' },
      baseRotation2: { min: -180, max: 180, step: 1, def: -148, label: 'Rotation B' },
      rotationSpeed2:{ min: -100, max: 100, step: 0.5, def: 3, label: 'Speed B' },
      rotationCenterX:{ min: 0, max: 100, step: 1, def: 21, label: 'Centre X %' },
      rotationCenterY:{ min: 0, max: 100, step: 1, def: 66, label: 'Centre Y %' },
      mirrorSlices:  { type: 'bool', def: true, label: 'Mirror slices' },
      hasMouseInteraction: { type: 'bool', def: true, label: 'Follows the mouse' },
      mouseAmount:   { min: 0, max: 300, step: 1, def: 100, label: 'Mouse strength %' },
      listen:        { min: 0, max: 1, step: 0.01, def: 0.3, label: 'Listens to the harp' },
    },
    // This is Cargo's own kaleidoscope maths, line for line: the mouse slides
    // the picture through the mirrors by 0.005 × the cursor position in pixels,
    // so a sweep across the screen moves it several whole tiles — radical.
    frag: `
uniform float slices, zoom, baseRotation1, rotationSpeed1, baseRotation2, rotationSpeed2,
  rotationCenterX, rotationCenterY, mirrorSlices, hasMouseInteraction, mouseAmount, listen;
uniform vec2 u_kmouse; uniform float u_cshift;   // device px: the visible screen's centre is this far above the canvas's
uniform sampler2D u_tex3; uniform vec2 u_tex3Res; uniform float u_swap;   // the name giving way
uniform float u_over;   // 1: names are laid OVER the page's own mirrors (letters only), not poured in on black
vec3 kpic(sampler2D t, vec2 uv, vec2 R){
  vec2 zm = vec2(1.5/(zoom/100.) * (R.y/max(1.,R.x)), 1.5/(zoom/100.));
  vec2 q = uv*zm + u_kmouse*mouseAmount/100.*hasMouseInteraction;
  vec2 w = vec2(q.x, -q.y);                         // our pictures are stored upside down
  return textureGrad(t, fract(w), dFdx(w), dFdy(w)).rgb;
}
// the mirror map; twist turns the wedges, rs scales the reach (for the swap)
vec2 kuv(vec2 position, float twist, float rs){
  float radius = length(position)*rs;
  float sliceAngle = 2.*PI/(2.*max(1., floor(slices)));
  float angle = atan(position.y, position.x) + radians(baseRotation1) + twist;
  float slice = mod(angle + u_time*rotationSpeed1/1e4*50., sliceAngle*2.);
  if (mirrorSlices*slice > sliceAngle) slice = 2.*sliceAngle - slice;
  float rot2 = radians(baseRotation2) + u_time*rotationSpeed2/1e4*50.;
  vec2 rv = vec2(sin(rot2), cos(rot2));
  vec2 pos = vec2(cos(slice), sin(slice))*radius + vec2(rotationCenterX, rotationCenterY)/100.;
  return vec2(pos.x*rv.y + pos.y*rv.x, pos.y*rv.y - pos.x*rv.x);
}
void main(){
  vec2 aspect = vec2(u_res.x/u_res.y, 1.);
  vec2 position = -aspect + 2.*(gl_FragCoord.xy - vec2(0., u_cshift))/u_res*aspect;
  float radius = length(position);
  float sliceAngle = 2.*PI/(2.*max(1., floor(slices)));
  float angle = atan(position.y, position.x) + radians(baseRotation1);
  vec3 col = kpic(u_tex, kuv(position, 0., 1.), u_texRes);
  if (u_mix > 0.) {
    // SWAP: one name gives way to the next without the picture coming back.
    // The new name opens from the centre, unwinding as it grows; the old one
    // turns the other way and spreads out past the edge; a thin light rides
    // the seam between them.
    float e = u_swap;
    vec3 tc = kpic(u_tex2, kuv(position, (1.-e)*-.6, mix(1.7, 1., e)), u_tex2Res);
    if (e < 1.) {
      vec3 oc = kpic(u_tex3, kuv(position, e*.6, 1. - e*.45), u_tex3Res);
      float front = e*2.6;
      tc = mix(oc, tc, smoothstep(front, front - .45, radius));
      tc += vec3(.88,.94,1.)*.22*exp(-pow((radius - front + .2)/.07, 2.))*sin(e*PI);
    }
    if (u_over > .5) {
      // the picture stays; it sinks a little and the letters' light lies on it
      float ink = clamp(max(tc.r, max(tc.g, tc.b)) * 1.15, 0., 1.);
      col = mix(col, col * .55, u_mix);
      col = mix(col, tc, u_mix * ink);
    } else col = mix(col, tc, u_mix);
  }
  // the harp, if it rings, lights its wedges
  float k = floor((angle + u_time*rotationSpeed1/1e4*50.)/sliceAngle);
  int si = int(mod(mod(k, 25.) + 25., 25.));
  col *= 1. + listen*(u_str[si]*.6 + u_level*.3);
  outColor = vec4(col, u_fade);
}` },

  ripple: {
    label: 'Liquid (ripple + waves + Faraday)',
    kind: 'liquid',
    params: {
      scaleX:   { min: 0, max: 300, step: 1, def: 100, label: 'Melt X' },
      scaleY:   { min: 0, max: 300, step: 1, def: 100, label: 'Melt Y' },
      target_speed: { min: 0, max: 20, step: 0.1, def: 2, label: 'Current speed' },
      direction:{ min: 0, max: 360, step: 1, def: 102, label: 'Current direction°' },
      grain:    { min: 30, max: 400, step: 1, def: 100, label: 'Flow size %' },
      mouse_interaction: { type: 'bool', def: true, label: 'Mouse steers the current' },
      mouse_sensitivity: { min: 0, max: 100, step: 1, def: 30, label: 'Mouse strength' },
      waves:    { min: 0, max: 3, step: 0.01, def: 1, label: 'Touch waves' },
      faraday:  { min: 0, max: 3, step: 0.01, def: 1, label: 'Faraday waves (strings)' },
      beams:    { min: 0, max: 2, step: 0.01, def: 0, label: 'Beams from the harp (strings)' },
      shine:    { min: 0, max: 1.5, step: 0.01, def: 0.5, label: 'Shine on the surface' },
      tint:     { type: 'color', def: '#000000', label: 'Tint' },
      tintAlpha:{ min: 0, max: 1, step: 0.01, def: 0, label: 'Tint amount' },
      listen:   { min: 0, max: 1, step: 0.01, def: 0.7, label: 'Listens to the harp' },
    },
    frag: `
uniform float u_beamY;   // device px: how far the harp is above the canvas's centre
uniform float scaleX, scaleY, grain, waves, faraday, beams, shine, tintAlpha, listen;
uniform vec3 tint;
uniform sampler2D u_flow; uniform sampler2D u_wave; uniform float u_hasWave;
uniform vec2 u_flowOff; uniform vec4 u_far[8]; uniform float u_farPhase[8];
void main(){
  vec2 css = u_res/u_dpr;
  vec2 px = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y)/u_dpr;      // CSS px, y down (as Cargo)
  // 1 · Cargo's melt: the picture displaced through a drifting flow map
  vec2 m = texture(u_flow, (px - u_flowOff)/(512.*grain/100.)).rg - .5;
  vec2 off = m * vec2(scaleX, scaleY) * 2. * (1. + u_level*listen*.5);
  vec3 light = vec3(0.);
  // 2 · Faraday waves: one standing pattern per ringing string
  vec2 c = px - css*.5;
  float crest = 0.;
  for (int i=0;i<8;i++){
    vec4 f = u_far[i]; if (f.w <= 0.) continue;
    float k = f.x, n = f.y;
    vec2 g = vec2(0.); float P = 0.;
    for (int j=0;j<8;j++){
      if (float(j) >= n) break;
      float a = f.z + float(j)*PI/n;
      vec2 d = vec2(cos(a), sin(a));
      float ph = k*dot(c,d);
      P += cos(ph); g -= d*sin(ph);
    }
    float amp = f.w * u_farPhase[i];
    off += g/n * amp * 20. * faraday;
    crest += P/n * amp;
  }
  // 3 · the touch waves (a real wave equation, simulated)
  vec3 nrm = vec3(0.,0.,1.);
  if (u_hasWave > .5){
    vec2 uv = gl_FragCoord.xy/u_res;
    vec2 t = 1./vec2(textureSize(u_wave,0));
    float hx = texture(u_wave, uv+vec2(t.x,0.)).r - texture(u_wave, uv-vec2(t.x,0.)).r;
    float hy = texture(u_wave, uv+vec2(0.,t.y)).r - texture(u_wave, uv-vec2(0.,t.y)).r;
    off += vec2(hx, -hy) * 60. * waves;
    nrm = normalize(vec3(-hx*7.*waves, -hy*7.*waves, 1.));
  }
  vec2 uvd = (px + off)/css;
  vec3 col = pic(vec2(uvd.x, 1.-uvd.y));
  float sp = pow(max(dot(nrm, normalize(vec3(-.45,.55,1.))), 0.), 70.);
  col += shine * sp * .9 * vec3(.9,.96,1.);
  // Faraday crests catch the light: the chord drawn as a lattice on the surface
  float cr = max(crest, 0.);
  col += faraday * (cr*cr*1.1 + cr*.12) * vec3(.85,.93,1.) * (.6 + .4*dot(col, vec3(.33)));
  // the front page's beams: every string lights its own two wedges round the harp,
  // seen through the moving surface, so their edges bend with it
  if (beams > 0.) {
    vec2 b = c + off*.14; b.y += u_beamY/u_dpr;
    float wedge = PI/24., k = floor((atan(-b.y, b.x) - u_time*.015)/wedge);
    float e = pow(u_str[int(mod(mod(k, 25.) + 25., 25.))], .65) * beams;   // (.65: the light stays a little longer on a dark picture)
    col = mix(col, pow(col, vec3(.55)) * vec3(1.12,1.2,1.28), min(e, 1.2)) + vec3(.8,.9,1.) * e * .05;   // the light brings out the picture
  }
  col = mix(col, tint, tintAlpha);
  outColor = vec4(col, u_fade);
}` },

  parallax: {
    label: 'Parallax (layers with knockouts)',
    kind: 'parallax',
    params: {
      knockout_shape:   { type: 'select', options: SHAPES, def: 'triangle', label: 'Knockout shape' },
      knockout:         { min: 0, max: 100, step: 1, def: 85, label: 'Knockout size' },
      knockout_rotation:{ min: 0, max: 360, step: 1, def: 171, label: 'Knockout rotation°' },
      knockout_blur:    { min: 0, max: 100, step: 1, def: 0, label: 'Knockout blur' },
      layers:           { min: 2, max: 8, step: 1, def: 3, label: 'Layers' },
      depth:            { min: 0, max: 100, step: 1, def: 35, label: 'Depth' },
      base_rotation:    { min: -180, max: 180, step: 1, def: 50, label: 'Rotation°' },
      skew:             { min: -180, max: 180, step: 1, def: -50, label: 'Twist between layers°' },
      speed:            { min: 0, max: 100, step: 1, def: 30, label: 'Speed' },
      xy_direction:     { min: 0, max: 360, step: 1, def: 285, label: 'Direction°' },
      tile:             { min: 10, max: 300, step: 1, def: 100, label: 'Tile size %' },
      mouse_interaction:{ type: 'bool', def: true, label: 'Mouse moves it' },
      mouse_speed:      { min: 0, max: 100, step: 1, def: 68, label: 'Mouse speed' },
      dim:              { min: 0, max: 1, step: 0.01, def: 0, label: 'Darken' },
      listen:           { min: 0, max: 1, step: 0.01, def: 0.6, label: 'Listens to the harp' },
    },
    frag: `
uniform float knockout_shape, knockout, knockout_rotation, knockout_blur, layers, depth, base_rotation, skew, tile, dim, listen;
uniform vec2 u_move;
// is texture-pixel q (y down) inside the knocked-out shape?
float hole(vec2 q, vec2 T, float ko){
  if (knockout_shape > 3.5 || ko <= 0.) return 0.;
  vec2 c = T*.5;
  q = rot(radians(knockout_rotation)) * (q - c) + c;       // shape is rotated about the tile centre
  float i = 100. - ko, v = i/200.*T.x, y = i/200.*T.y, b = 0., w = 0.;
  float soft = 1. + knockout_blur*.004*min(T.x,T.y);
  if (knockout_shape < .5 || knockout_shape > .5 && knockout_shape < 1.5){       // triangle / square: square box
    if (T.x > T.y){ v = y; b = (T.x-T.y)*.5; } else { y = v; w = (T.y-T.x)*.5; }
  }
  if (knockout_shape < .5){
    float z = .067*(.5*T.y - (w+y));
    vec2 A = vec2(T.x*.5, y+w+z), B = vec2(T.x-(v+b), T.y-(y+w+z)), C = vec2(v+b, T.y-(y+w+z));
    // signed distance to triangle (inside < 0)
    vec2 e0=B-A, e1=C-B, e2=A-C, v0=q-A, v1=q-B, v2=q-C;
    vec2 pq0=v0-e0*clamp(dot(v0,e0)/dot(e0,e0),0.,1.), pq1=v1-e1*clamp(dot(v1,e1)/dot(e1,e1),0.,1.), pq2=v2-e2*clamp(dot(v2,e2)/dot(e2,e2),0.,1.);
    float s = sign(e0.x*e2.y-e0.y*e2.x);
    vec2 d = min(min(vec2(dot(pq0,pq0), s*(v0.x*e0.y-v0.y*e0.x)), vec2(dot(pq1,pq1), s*(v1.x*e1.y-v1.y*e1.x))), vec2(dot(pq2,pq2), s*(v2.x*e2.y-v2.y*e2.x)));
    float sd = -sqrt(d.x)*sign(d.y);
    return smoothstep(soft, -soft, sd);
  }
  if (knockout_shape < 2.5 && knockout_shape > 1.5){       // circle
    float r = (T.x > T.y) ? T.y*.5 - y : T.x*.5 - v;
    return smoothstep(soft, -soft, length(q-c) - r);
  }
  vec2 hb = (knockout_shape < 1.5) ? vec2(T.x*.5-(v+b), T.y*.5-(y+w)) : vec2(T.x*.5-v, T.y*.5-y);
  vec2 dd = abs(q-c) - hb;
  return smoothstep(soft, -soft, max(dd.x, dd.y));
}
void main(){
  vec2 css = u_res/u_dpr;
  vec2 P = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y)/u_dpr;      // CSS px, y down
  float L = max(1., floor(layers) - 1.);
  float dep = depth/80. * (1. + u_level*listen*.35);
  float box = 1.475*max(css.x, css.y);
  vec2 T = u_texRes * tile/100. * (max(css.x,css.y)/1400.);           // one tile of the picture
  float ko = knockout + u_level*listen*9.;
  vec3 col = vec3(0.); float got = 0.;
  for (int ai = 7; ai >= -1; ai--){
    float a = float(ai);
    if (a > L-1.) continue;
    bool bg = ai < 0;
    float la = bg ? 0. : a;
    float e = (L-(la+1.))/L;
    float o = 1./pow(e*dep + 1., 2.);
    float r = radians(bg ? base_rotation + skew : skew*e + base_rotation);
    vec2 local = rot(r) * (P - css*.5) + box*.5;
    vec2 tp = .5*box*(1.-o) + .5*(box - T)*o + u_move*o;
    vec2 q = mod((local - tp)/o, T);
    float h = bg ? 0. : hole(q, T, ko);
    vec2 uv = q/T; uv.y = 1.-uv.y;
    vec3 c = texture(u_tex, uv).rgb;
    // a ringing string brightens the edge of the windows
    float rim = bg ? 0. : smoothstep(.0,.5,h)*smoothstep(1.,.5,h);
    c += rim * u_level * listen * .6;
    col += (1.-got) * (1.-h) * c;
    got += (1.-got) * (1.-h);
    if (got > .999) break;
  }
  outColor = vec4(col*(1.-dim), u_fade);
}` },

  cymatics: {
    label: 'Cymatics (sand on a plate) — new',
    kind: 'sand',
    params: {
      grains:   { min: 8, max: 128, step: 1, def: 64, label: 'Grains (thousands)' },
      size:     { min: 0.5, max: 4, step: 0.1, def: 1.4, label: 'Grain size' },
      plate:    { min: 0.3, max: 1.6, step: 0.01, def: 0.92, label: 'Plate size' },
      plateX:   { min: -1, max: 1, step: 0.01, def: 0, label: 'Plate left / right' },
      plateY:   { min: -1, max: 1, step: 0.01, def: 0, label: 'Plate down / up' },
      bright:   { min: 0.05, max: 1.5, step: 0.01, def: 0.7, label: 'Sand brightness' },
      settle:   { min: 0, max: 3, step: 0.01, def: 1, label: 'How fast it settles' },
      bounce:   { min: 0, max: 3, step: 0.01, def: 1, label: 'How much it jumps' },
      rest:     { min: 0, max: 0.6, step: 0.01, def: 0.12, label: 'Figure at rest' },
      restMode: { min: 0, max: 24, step: 1, def: 6, label: 'Which figure at rest' },
      sand:     { type: 'color', def: '#f2e6cf', label: 'Sand' },
      bg:       { type: 'color', def: '#07070b', label: 'Plate' },
      image:    { min: 0, max: 1, step: 0.01, def: 0.18, label: 'Picture under the plate' },
      hands:    { type: 'bool', def: true, label: 'Hands push the sand' },
    },
    frag: `
uniform vec3 sand, bg; uniform float image, plate, plateX, plateY;
void main(){
  vec2 p = (gl_FragCoord.xy - .5*u_res - vec2(plateX,plateY)*.5*u_res)/(min(u_res.x,u_res.y)*.5*plate);
  float r = length(p);
  vec3 col = bg;
  if (u_hasTex > .5) col = mix(col, texture(u_tex, cover(gl_FragCoord.xy/u_res)).rgb, image*smoothstep(1.02,.6,r));
  col *= .55 + .45*smoothstep(1.3, .2, r);
  col += sand * .06 * smoothstep(.012, 0., abs(r-1.)) ;
  // the 25 sensors at the rim, lit by their strings
  float a = atan(p.x, -p.y); a = mod(a + 2.*PI, 2.*PI);
  float k = floor(a/(2.*PI)*25. + .5);
  float ak = k/25.*2.*PI;
  vec2 sp = 1.06*vec2(sin(ak), -cos(ak));
  int ki = int(mod(k, 25.));
  float d = length(p - sp);
  col += sand * (smoothstep(.016,.0,d)*.35 + smoothstep(.09,.0,d)*u_str[ki]*.7);
  outColor = vec4(col, u_fade);
}` },

  field: {
    label: 'Magnetic field',
    params: {
      lines:   { min: 4, max: 80, step: 1, def: 26, label: 'Field lines' },
      radius:  { min: 0.05, max: 1.2, step: 0.01, def: 0.42, label: 'Ring size' },
      thickness:{ min: 0.2, max: 4, step: 0.05, def: 1.1, label: 'Line weight' },
      idle:    { min: 0, max: 1, step: 0.01, def: 0.18, label: 'Strength at rest' },
      drift:   { min: 0, max: 2, step: 0.01, def: 0.3, label: 'Drift' },
      color:   { type: 'color', def: '#dff3ff', label: 'Line colour' },
      bg:      { type: 'color', def: '#05060a', label: 'Ground' },
      image:   { min: 0, max: 1, step: 0.01, def: 0.25, label: 'Image showing through' },
    },
    frag: `
uniform float lines, radius, thickness, idle, drift, image;
uniform vec3 color, bg;
uniform vec4 u_sA, u_sB; uniform float u_st;   // the ring's shape: petals, depth, turn, squash
vec2 ringAt(float a, vec4 s){ return vec2(cos(a)*(1.+s.w), sin(a)*(1.-s.w)) * (1. + s.y*cos(s.x*a + s.z)); }
void main(){
  vec2 p = (gl_FragCoord.xy - .5*u_res)/min(u_res.x,u_res.y);
  p += (u_mouse-.5)*.06;
  float psi = 0.;   // stream function of 25 electromagnets: contours = field lines
  float pot = 0.;
  for (int i=0;i<25;i++){
    float a = float(i)/25.*2.*PI + u_time*.03*drift;
    vec2 dir = vec2(cos(a), sin(a));
    vec2 c = radius*mix(ringAt(a, u_sA), ringAt(a, u_sB), u_st);
    float q = idle + u_str[i]*1.6;
    vec2 v1 = p - (c + dir*.035), v2 = p - (c - dir*.035);
    psi += q*atan(v1.x*v2.y - v1.y*v2.x, dot(v1,v2));
    pot += q*(log(length(v1)+1e-3) - log(length(v2)+1e-3));
  }
  float f = psi*lines/(2.*PI) + u_time*drift*.2;
  float w = fwidth(f)*thickness;
  float line = smoothstep(1.-w*2., 1., 1.-abs(fract(f)-.5)*2.);
  float glow = clamp(.015/abs(pot+1e-3),0.,1.)*u_level;
  vec3 base = bg;
  if (u_hasTex>.5) base = mix(bg, texture(u_tex, cover(gl_FragCoord.xy/u_res)).rgb*.8, image);
  vec3 col = base + color*line*(.35+u_level*.9) + color*glow*.3;
  outColor = vec4(col, u_fade);
}` },

  shader: {
    label: 'Your own shader (GLSL)',
    params: {},
    // Shadertoy-compatible: write mainImage(); iTime, iResolution, iMouse, iChannel0
    wrap: code => `
#define iTime u_time
#define iResolution vec3(u_res,1.)
#define iMouse vec4(u_mouse*u_res, u_down, 0.)
#define iChannel0 u_tex
#define iLevel u_level
#define iString(i) u_str[i]
${code}
void main(){ vec4 c=vec4(0.); mainImage(c, gl_FragCoord.xy); outColor=vec4(c.rgb, u_fade); }`,
  },
};

export const SHADER_TEMPLATE = `// Shadertoy-style. Available:
//   iTime  iResolution  iMouse  iChannel0 (the page image)
//   iLevel (0..1 how loud the harp is)  iString(i) (0..1 energy of string i, 0..24)
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 uv = fragCoord/iResolution.xy;
  vec2 p = (fragCoord-.5*iResolution.xy)/iResolution.y;
  float a = atan(p.y,p.x), r = length(p);
  int s = int(mod(floor((a+3.14159)/6.28318*25.), 25.));
  float e = iString(s);
  vec3 img = texture(iChannel0, uv).rgb;
  float ring = smoothstep(.006,.0, abs(r-.3-e*.08));
  fragColor = vec4(img*.35 + ring*(.25+e), 1.);
}`;

/* ── extra programs ───────────────────────────────────────────────── */
const QUAD_VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;

/* a tileable flow map (our own, made on the GPU): smooth swells with fine crinkle */
const FLOW_FS = `#version 300 es
precision highp float; out vec4 o;
vec2 h2(vec2 p, float P){ p = mod(p, P); p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453)*2.-1.; }
float gn(vec2 x, float P){
  vec2 i = floor(x), f = fract(x), u = f*f*(3.-2.*f);
  return mix(mix(dot(h2(i,P),f), dot(h2(i+vec2(1,0),P),f-vec2(1,0)),u.x),
             mix(dot(h2(i+vec2(0,1),P),f-vec2(0,1)), dot(h2(i+vec2(1,1),P),f-vec2(1,1)),u.x),u.y);
}
float fbm(vec2 x, float P, float seed){ float v=0., a=.62; for(int i=0;i<7;i++){ v += a*gn(x + seed, P); x *= 2.; P *= 2.; a *= .52; } return v; }
void main(){
  vec2 uv = gl_FragCoord.xy/512.;
  float P = 4.;
  vec2 x = uv*P;
  vec2 w = vec2(fbm(x, P, 3.1), fbm(x, P, 17.7));
  vec2 y = x + w*1.6;
  vec2 v = vec2(fbm(y, P, 7.3), fbm(y, P, 29.1));
  o = vec4(clamp(.5 + v*.95, 0., 1.), 0., 1.);
}`;

/* wave equation on a grid: r = height now, g = height before */
const WAVE_FS = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D u_prev; uniform vec4 u_nd[8]; uniform int u_nn; uniform float u_damp; uniform float u_aspect;
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy), S = textureSize(u_prev, 0);
  vec2 h = texelFetch(u_prev, c, 0).rg;
  float s = texelFetch(u_prev, clamp(c+ivec2(1,0),ivec2(0),S-1), 0).r + texelFetch(u_prev, clamp(c-ivec2(1,0),ivec2(0),S-1), 0).r
          + texelFetch(u_prev, clamp(c+ivec2(0,1),ivec2(0),S-1), 0).r + texelFetch(u_prev, clamp(c-ivec2(0,1),ivec2(0),S-1), 0).r;
  float n = (s*.5 - h.g) * u_damp;
  vec2 uv = gl_FragCoord.xy/vec2(S);
  for (int i=0;i<8;i++){ if (i >= u_nn) break; vec4 d = u_nd[i];
    vec2 v = (uv - d.xy)*vec2(u_aspect,1.); n += d.w*exp(-dot(v,v)/(d.z*d.z)); }
  o = vec4(n, h.r, 0., 1.);
}`;

/* sand: each grain is a texel (x, y, vx, vy) */
const SAND_FS = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D u_state; uniform vec4 u_modes[25]; uniform float u_t, u_settle, u_bounce, u_hands;
uniform vec3 u_hand[4];
#define PI 3.14159265
float psi(vec2 p, vec4 md){
  float r = length(p), th = atan(p.y,p.x);
  float R = cos((md.y - .5 + md.x*.27)*PI*r);
  if (md.x > .5) R *= smoothstep(0., .22 + .03*md.x, r);
  return cos(md.x*th + md.z)*R;
}
float V(vec2 p){ float v = 0.; for (int i=0;i<25;i++){ vec4 m = u_modes[i]; if (m.w < .002) continue; float q = psi(p, m); v += m.w*q*q; } return v; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 st = texelFetch(u_state, c, 0);
  vec2 x = st.xy, v = st.zw;
  float e = .006;
  float v0 = V(x);
  vec2 g = vec2(V(x+vec2(e,0.)) - V(x-vec2(e,0.)), V(x+vec2(0.,e)) - V(x-vec2(0.,e))) / (2.*e);
  vec2 id = vec2(c) + fract(u_t*13.1);
  float ang = hash(id)*6.2832, mag = hash(id+7.3);
  v += vec2(cos(ang), sin(ang)) * mag * sqrt(v0) * .0045 * u_bounce;   // grains jump where the plate moves
  v -= g * .00045 * u_settle;                                          // …and drift to where it is still
  for (int i=0;i<4;i++){ vec3 hd = u_hand[i]; if (hd.z <= 0.) continue;
    vec2 d = x - hd.xy; float l = length(d); v += d/(l+1e-3) * .0016 * hd.z * u_hands * smoothstep(.2, .0, l); }
  v *= .86;
  float sp = length(v); if (sp > .02) v *= .02/sp;
  x += v;
  float r = length(x);
  if (r > .99){ x *= .99/r; v = reflect(v, x/r) * .3; }
  o = vec4(x, v);
}`;
const SAND_VS = `#version 300 es
precision highp float;
uniform sampler2D u_state; uniform vec2 u_res, u_off; uniform float u_size, u_plate; uniform int u_w;
out float vs;
void main(){
  ivec2 c = ivec2(gl_VertexID % u_w, gl_VertexID / u_w);
  vec4 st = texelFetch(u_state, c, 0);
  gl_Position = vec4(st.xy * u_plate * min(u_res.x,u_res.y) / u_res + u_off, 0., 1.);
  gl_PointSize = u_size;
  vs = length(st.zw);
}`;
const SAND_PS = `#version 300 es
precision highp float; out vec4 o; in float vs;
uniform vec3 u_col; uniform float u_bright;
void main(){
  vec2 q = gl_PointCoord - .5; float d = dot(q,q);
  if (d > .25) discard;
  float a = (.55 - vs*30.) * smoothstep(.25,.05,d);
  o = vec4(u_col * max(a, .12) * u_bright, 1.);
}`;

/* the reading strip: the one place the field holds still — frosted glass with a
   refracting bevel and a hairline of light at each edge */
const GLASS_FS = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D u_scene; uniform vec2 u_res; uniform vec4 u_slit; uniform float u_blur, u_dark, u_amt, u_dpr;
uniform vec4 u_b[6]; uniform int u_nb; uniform int u_fx;
const float TAU = 6.2831853;
vec2 hash2(vec2 q){ q = vec2(dot(q, vec2(127.1, 311.7)), dot(q, vec2(269.5, 183.3))); return fract(sin(q)*43758.5453); }
/* SHATTER: the picture cracks into shards around the click. They slide
   outward and turn a little, light leaks from the cracks, and they settle
   back slowly into one picture. */
vec2 shatter(vec2 p, vec4 b, inout float ring, inout float glow){
  vec2 c = b.xy; float age = b.z, seed = b.w;
  float life = exp(-age*.95) * smoothstep(0., .05, age);
  float S = (54. + 40.*fract(seed*4.7)) * u_dpr;
  vec2 ip = floor(p/S); float d1 = 1e9, d2 = 1e9; vec2 site = p;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    vec2 sp = (ip + o + .1 + .8*hash2(ip + o + seed*31.))*S;
    float d = length(p - sp);
    if (d < d1) { d2 = d1; d1 = d; site = sp; } else if (d < d2) d2 = d;
  }
  vec2 v = site - c; float r = length(v), D = length(u_res);
  float reach = D * (.18 + .55*(1. - exp(-age*3.2)));            // the fracture spreads
  float k = smoothstep(reach, reach*.25, r) * life;
  float h = fract(sin(dot(site, vec2(12.9898, 78.233)))*43758.5453);
  vec2 push = normalize(v + 1e-3) * k * (22. + 80.*h) * u_dpr * (1.15 - r/D);
  float ang = (h - .5) * 1.3 * k;
  vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * (p - site);
  float crack = smoothstep(2.2*u_dpr, 0., d2 - d1) * k;
  ring += crack * .9; glow += crack * .7 + k * .05;
  return site + q - push;
}
/* a SINGULARITY: where you click, the picture is folded into a kaleidoscope
   that spins out from that point on a chromatic shock front, then heals. */
vec2 burst(vec2 p, vec4 b, inout float ring, inout float glow){
  vec2 c = b.xy; float age = b.z, seed = b.w;
  vec2 v = p - c; float r = length(v);
  float Rmax = length(u_res) * (.55 + .35*fract(seed*7.13));
  float R = Rmax * (1. - exp(-age*2.4));              // the front races out, then slows
  float life = exp(-age*1.15) * smoothstep(0., .05, age);
  float w = (40. + 160.*age) * u_dpr;
  float inside = smoothstep(R + w, R - w, r) * life;
  float N = 3. + floor(fract(seed*3.71)*7.);          // 3…9 mirrors
  float seg = TAU / (2.*N);
  float a = atan(v.y, v.x) + (1. - r/max(R,1.)) * life * (2.5 + 4.*fract(seed*1.9)) * (fract(seed*5.3) > .5 ? 1. : -1.);
  a = mod(a, 2.*seg); a = abs(a - seg);
  float rr = r * (1. - .35*inside) + sin(r*.035/u_dpr - age*14.)*18.*u_dpr*inside;
  vec2 folded = c + vec2(cos(a), sin(a)) * rr;
  float front = exp(-pow((r - R)/(w*.5), 2.)) * life;
  ring += front;
  glow += inside * .12 + front * .35;
  vec2 q = mix(p, folded, inside);
  return q + normalize(v + 1e-4) * front * 46. * u_dpr;  // the shock pushes the picture outward
}
void main(){
  vec2 p = gl_FragCoord.xy; float ring = 0., glow = 0.;
  for (int i = 0; i < 6; i++) { if (i >= u_nb) break; p = u_fx == 1 ? shatter(p, u_b[i], ring, glow) : burst(p, u_b[i], ring, glow); }
  vec2 uv = p/u_res;
  uv = abs(mod(uv + 1., 2.) - 1.);                    // mirror at the screen's edge, never smear
  float x = gl_FragCoord.x, x0 = u_slit.x, x1 = u_slit.y, B = u_slit.z;
  vec2 ca = (gl_FragCoord.xy/u_res - .5) * ring * .035;
  vec3 col = vec3(texture(u_scene, uv + ca).r, texture(u_scene, uv).g, texture(u_scene, uv - ca).b);
  col += glow * col + ring * vec3(.25, .32, .4) * .5;
  float inside = smoothstep(x0-1., x0+1., x) * (1. - smoothstep(x1-1., x1+1., x));
  if (inside > 0. && u_amt > 0.){
    float d = min(x - x0, x1 - x);                    // distance into the glass
    float bev = pow(clamp(1. - d/B, 0., 1.), 2.);     // the bevel bends light outward
    float dir = (x - x0 < x1 - x) ? -1. : 1.;
    vec2 off = vec2(dir*bev*34.*u_dpr/u_res.x, 0.);
    vec3 g = vec3(0.);
    for (int i=0;i<5;i++){
      vec2 j = vec2(float(i-2)*1.7, float((i*3)%5-2)*1.7)*u_dpr/u_res*exp2(u_blur)*.5;
      g.r += textureLod(u_scene, uv + off*1.06 + j, u_blur).r;
      g.g += textureLod(u_scene, uv + off + j, u_blur).g;
      g.b += textureLod(u_scene, uv + off*.94 + j, u_blur).b;
    }
    g /= 5.;
    float l = dot(g, vec3(.299,.587,.114));
    g = mix(vec3(l), g, .75) * (1. - u_dark);
    g += bev*.05;
    col = mix(col, g, inside*u_amt);
  }
  float edge = smoothstep(1.5*u_dpr, 0., abs(x - x0)) + smoothstep(1.5*u_dpr, 0., abs(x - x1));
  col += edge * .22 * u_amt;
  o = vec4(col, 1.);
}`;

/* ── renderer ─────────────────────────────────────────────────────── */
export class Fields {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
    this.ok = !!this.gl;
    this.mouse = [0.5, 0.5]; this.mouseT = [0.5, 0.5]; this.down = 0;
    this.scroll = 0; this.quality = 1;
    this.t0 = performance.now();
    this.prev = new Float32Array(STRINGS);
    this.texCache = new Map();
    this.onError = null;
    this.flowOff = [0, 0]; this.flowDir = null; this.mCum = [0, 0]; this.mSmooth = [0, 0]; this.mDelta = [0, 0];
    this.move = [0, 0]; this.pMouse = null;
    this.newDrops = []; this.hands = new Map(); this.spin = 0; this.farPh = new Float32Array(8);
    this.kmouse = [-1, -1]; this.kmouseT = [0, 0];
    // phones: no mouse, so the picture drifts by itself, slides under a finger
    // and turns as the page scrolls; following the phone's tilt is a choice
    // the visitor makes with the tilt button (see tiltOn)
    this.touchy = matchMedia('(hover: none)').matches;
    this.kdrag = [0, 0]; this.tilt = null; this.cshift = 0; this.pushY = 0; this.pushTw = null;
    this._tps = new Map(); this._pinch = null; this.kvel = [0, 0];   // fingers on the glass
    this.tw = {}; this.cur = {}; this.live = {};                 // animated overrides of any parameter
    this.mix = 0; this.mixT = 0; this.tex2 = null;  // a second picture poured in
    this.slit = null; this.glassAmt = 0;         // the reading strip, {x0, x1} css px

    if (!this.ok) return;
    const gl = this.gl;
    this.floatOK = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.f32 = !!gl.getExtension('EXT_color_buffer_float');
    this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vs = this._sh(gl.VERTEX_SHADER, QUAD_VS);
    this.blank = this._blankTex();
    this.vao = gl.createVertexArray();          // empty VAO for gl_VertexID points
    const pt = e => [e.clientX / innerWidth, 1 - e.clientY / innerHeight];
    addEventListener('pointermove', e => {
      this.mouseT = pt(e);
      // Cargo: mouse in px, scaled by a factor that depends on zoom, smoothed later
      const z = (this.P('zoom') ?? 217) / 100 / 5, r = 0.35 * z + (1 - z);
      if (e.pointerType === 'mouse') this.kmouseT = [r * e.clientX * r, r * e.clientY * r];
      else if (this._tps.has(e.pointerId)) this._touchMove(e, r);
      if (e.pointerType === 'mouse') this._mouseFlow(e);             // fingers push the field in _touchMove
      if (this.type === 'ripple' && !this.touchy) this._trail(e);   // phones: no water under the finger
      if (this.hands.has(e.pointerId)) this.hands.set(e.pointerId, pt(e));
      else if (e.pointerType === 'mouse') this.hands.set('hover', pt(e));
    }, { passive: true });
    addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') {
        this._tps.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.kvel = [0, 0];
        if (this._tps.size === 2) this._pinch = this._twoFingers();
      }
      this.down = 1; const p = pt(e);
      this.hands.set(e.pointerId, p);
      if (this.touchy) return;                                       // phones: fingers steer, they never splash or burst
      if (this.fx === 'none' || e.target.closest?.('a,button,input,label,select,textarea,iframe,.float,.face,.surface,#drop,#sound,.filings .w')) return;
      if (this.fx === 'shape') this.reshape(); else if (this.fx === 'drop' && this.type === 'ripple') this.splash(e.clientX, e.clientY); else this.burst(e.clientX, e.clientY);
    });
    const up = e => { this.down = 0; this.hands.delete(e.pointerId); this._tps.delete(e.pointerId); if (this._tps.size < 2) this._pinch = null; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    document.addEventListener('pointerleave', () => this.hands.delete('hover'));
    this._frame = this._frame.bind(this);
    requestAnimationFrame(this._frame);
  }

  /* ── fingers (phones) ──
     one finger slides the picture through the mirrors and, let go mid-swipe,
     it glides on; two fingers pinch to zoom and twist to turn the mirrors.
     On the flowing fields a finger pushes the current. */
  _twoFingers() {
    const [a, b] = [...this._tps.values()];
    return { d: Math.hypot(b.x - a.x, b.y - a.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x), zoom: +this.P('zoom') || 217, rot: +this.P('baseRotation1') || 0 };
  }
  _touchMove(e, r) {
    const p = this._tps.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (this._tps.size === 1) {
      const k = r * r * 1.4;
      this.kdrag[0] += dx * k; this.kdrag[1] += dy * k;
      this.kvel = [dx * k * 0.7, dy * k * 0.7];                               // what it glides on with
      if ((this.type === 'parallax' || this.type === 'ripple') && !this.tilt) { const g = this.type === 'parallax' ? 1.6 : 0.8; this.mDelta[0] += dx * g; this.mDelta[1] += dy * g; }
      if (this.type === 'parallax') this._kspin = (this._kspin || 0) + dx * 0.35;   // a sideways swipe turns the knockouts
    } else if (this._tps.size === 2 && this._pinch && this.type === 'kaleidoscope') {
      const q = this._twoFingers(), P = this._pinch;
      this.cur.zoom = Math.max(40, Math.min(600, P.zoom * q.d / P.d));
      this.cur.baseRotation1 = P.rot + (q.a - P.a) * 180 / Math.PI;
    }
  }

  /** Can this device follow its tilt at all? */
  get tiltable() { return this.touchy && typeof DeviceOrientationEvent !== 'undefined'; }
  /** Follow the phone's tilt. iOS asks the visitor first, so call this from a tap.
      Resolves true when the mirrors now follow the tilt. */
  async tiltOn() {
    if (this._onTilt) return true;
    if (!this.tiltable) return false;
    if (DeviceOrientationEvent.requestPermission) {
      try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return false; } catch { return false; }
    }
    let zero = null;
    this._onTilt = e => {
      if (e.gamma == null) return;
      const v = [e.gamma, e.beta];
      zero = zero || v;                                    // however it is held at first is level
      zero[0] += (v[0] - zero[0]) * 0.002; zero[1] += (v[1] - zero[1]) * 0.002;   // and slowly becomes level again
      this.tilt = [Math.max(-45, Math.min(45, v[0] - zero[0])), Math.max(-45, Math.min(45, v[1] - zero[1]))];
    };
    addEventListener('deviceorientation', this._onTilt);
    return true;
  }
  /** Stop following the tilt; the mirrors go back to the scroll. */
  tiltOff() {
    if (this._onTilt) removeEventListener('deviceorientation', this._onTilt);
    this._onTilt = null; this.tilt = null;
  }
  /** Animate a parameter to a value (ms); pass null to let it return to the page's own. */
  tween(k, to, ms = 700) {
    const from = this.cur[k] ?? this.P(k);
    if (to === null) to = (this.params || {})[k] ?? (BACKDROPS[this.type]?.params?.[k]?.def);
    this.tw[k] = { from: +from, to: +to, t0: performance.now(), ms, release: arguments[1] === null };
  }
  _fam(f) { return /[,"']/.test(f) ? f : `"${f}"`; }
  /** move the mirrors' centre down by px (the phone menu's push), animated */
  push(px, open) { this.pushTw = { from: this.pushY || 0, to: px, t0: performance.now(), wait: open ? 0 : 150, ms: open ? 600 : 900, open }; }
  /** Pour a picture (url, or a texture from typeTexture) into the field; null drains it. */
  async preview(src, ms = 500) {
    this._pv = src;
    if (!src) { this.mixT = 0; this.mixMs = ms; return; }
    const tex = typeof src === 'string' ? await this._tex(src) : src;
    if (this._pv !== src || !tex) return;
    if (this.tex2 !== tex && this.mix > 0.05) { this.mix = 0; }
    this.tex2 = tex; this.mixT = 1; this.mixMs = ms; this.tex3 = null;
  }
  /** One name gives way to the next: if a name is showing, the new one opens
      out of the centre over it (kaleidoscope); otherwise it is poured in. */
  swapText(tex, ms = 1100) {
    this._pv = tex;
    if (!(this.tex2?.type && this.mixT === 1 && this.mix > 0.25 && this.type === 'kaleidoscope')) return this.preview(tex, 260);
    this.tex3 = this.tex2; this.tex2 = tex; this.swapT0 = performance.now(); this.swapMs = ms;
  }
  /** Draw words into a texture so they can be seen through the mirrors. */
  typeTexture(main, sub = '', opts = {}) {
    const S = 1024;
    const c = this._typeCanvas = this._typeCanvas || Object.assign(document.createElement('canvas'), { width: S, height: S });
    const g = c.getContext('2d');
    g.fillStyle = opts.ground || '#000'; g.fillRect(0, 0, S, S);
    if (opts.image) { g.globalAlpha = 0.45; g.drawImage(opts.image, 0, 0, S, S); g.globalAlpha = 1; }
    g.fillStyle = opts.ink || '#fff'; g.textBaseline = 'alphabetic';
    const words = String(main).toUpperCase().split(/\s+/);
    let size = 230; g.font = `700 ${size}px ${this._fam(this.font || 'Karla')}, sans-serif`;
    const widest = Math.max(...words.map(w => g.measureText(w).width));
    size = Math.min(260, size * (S * 0.9) / Math.max(1, widest)); g.font = `700 ${size}px ${this._fam(this.font || 'Karla')}, sans-serif`;
    words.forEach((w, i) => g.fillText(w, S * 0.05, S * 0.18 + (i + 1) * size * 0.86));
    if (sub) { g.font = `400 54px ${this._fam(this.monoFont || 'Space Mono')}, monospace`; g.fillText(String(sub), S * 0.05, S * 0.12); }
    const gl = this.gl;
    // two slots for names passing each other, plus one for a page's own ground
    this._tt = this._tt || {};
    const slot = opts.slot || (this.tex2?.slot === 'a' ? 'b' : 'a');
    const t = this._tt[slot] = this._tt[slot] || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    // a fresh object each time so preview() sees a change
    return { t, w: S, h: S, id: Math.random(), type: true, slot };
  }

  _sh(type, src) {
    const gl = this.gl, s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(log); }
    return s;
  }
  _prog(fsSrc, vsSrc) {
    const gl = this.gl;
    const fs = this._sh(gl.FRAGMENT_SHADER, fsSrc);
    const vs = vsSrc ? this._sh(gl.VERTEX_SHADER, vsSrc) : this.vs;
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const loc = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); loc[u.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, u.name); }
    return { p, loc };
  }

  /** Compile a backdrop. Returns null on success or the error text. */
  compile(type, code) {
    if (!this.ok) return 'WebGL2 not available';
    const def = BACKDROPS[type] || BACKDROPS.none;
    let body = def.frag;
    if (type === 'shader') body = def.wrap(code || SHADER_TEMPLATE);
    if (!body) body = `void main(){ outColor = vec4(0.,0.,0.,u_fade); }`;
    try {
      // compiled once and kept: going back to a page reuses its program (no stall)
      this.progCache = this.progCache || new Map();
      const src = HEAD + body;
      let pr = this.progCache.get(src);
      if (!pr) { pr = this._prog(src); if (type !== 'shader') this.progCache.set(src, pr); }
      if (this.prog && ![...this.progCache.values()].some(x => x.p === this.prog)) this.gl.deleteProgram(this.prog);
      this.prog = pr.p; this.loc = pr.loc; this.type = type;
      return null;
    } catch (e) {
      const msg = String(e.message || e).replace(/ERROR: 0:(\d+):/g, (_, l) => `line ${l - HEAD.split('\n').length - (type === 'shader' ? 6 : 0)}:`);
      this.onError && this.onError(msg);
      return msg;
    }
  }

  /** Get a backdrop ready without showing it: its program compiled, its picture
      decoded and uploaded. Done one at a time in idle moments, so that the
      page change itself has nothing heavy left to do. */
  async warm(bd) {
    if (!this.ok || !bd) return;
    const def = BACKDROPS[bd.type]; 
    if (def?.frag && bd.type !== 'shader') {
      const src = HEAD + def.frag;
      this.progCache = this.progCache || new Map();
      if (!this.progCache.has(src)) try { this.progCache.set(src, this._prog(src)); } catch { }
    }
    if (bd.image && !bd.text) await this._tex(bd.image);
  }

  /** Show a backdrop: {type, image, params, code}. */
  async set(bd = {}) {
    if (!this.ok) { this._cssFallback(bd); return null; }
    const key = JSON.stringify([bd.type, bd.code]);
    let err = null;
    if (key !== this._key) {
      err = this.compile(bd.type || 'none', bd.code);
      if (!err) this._key = key;
    }
    this.params = bd.params || {};
    // what a click on the empty field does: a singularity (default), a
    // shatter, a new shape for the magnet ring (field), or nothing (sand)
    this.fx = bd.click || { cymatics: 'none', field: 'shape', parallax: 'shatter' }[bd.type] || 'singularity';
    this.bgColor = bd.color || '#05060a';
    const img = bd.text ? 'text:' + bd.text + '|' + (bd.sub || '') : bd.image || '';
    if (img !== this._img) {
      this._img = img;
      this.tex = bd.text ? this.typeTexture(bd.text, bd.sub || '', { slot: 'page', ink: bd.ink || '#9aa3ad' })
        : img ? await this._tex(img) : null;
    }
    return err;
  }
  P(k) { if (k in this.cur) return this.cur[k]; const s = (BACKDROPS[this.type]?.params || {})[k]; return this.params?.[k] ?? s?.def; }

  _cssFallback(bd) {
    document.documentElement.style.background = bd.image ? `#000 url(${bd.image}) center/cover fixed` : '#05060a';
  }

  _blankTex() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 9, 14, 255]));
    return { t, w: 1, h: 1 };
  }

  _tex(src) {
    if (this.texCache.has(src)) return this.texCache.get(src);
    const p = new Promise(res => {
      const im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = () => {
        const gl = this.gl, t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
        res({ t, w: im.naturalWidth, h: im.naturalHeight });
      };
      im.onerror = () => res(null);
      im.src = src;
    });
    this.texCache.set(src, p);
    return p;
  }

  /* ── render targets ── */
  _target(w, h, fmt) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    const [ifmt, type] = fmt === 'f32' ? [gl.RGBA32F, gl.FLOAT] : fmt === 'f16' ? [gl.RGBA16F, gl.HALF_FLOAT] : [gl.RGBA8, gl.UNSIGNED_BYTE];
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, gl.RGBA, type, null);
    const filt = fmt === 'f32' ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
    const wrap = fmt === 'rgba8' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ok ? { t, fb, w, h } : null;
  }
  _quad() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _flowMap() {
    if (this.flow) return this.flow;
    const gl = this.gl;
    const tg = this._target(512, 512, 'rgba8');
    const pr = this._prog(FLOW_FS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, tg.fb); gl.viewport(0, 0, 512, 512);
    gl.useProgram(pr.p); this._quad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, tg.t); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return (this.flow = tg);
  }

  /* ── input that moves the fields ── */
  // Cargo's rule: the mouse's smoothed movement pushes the current, and if you
  // move faster than the current flows, the current turns to follow you.
  _mouseFlow(e) {
    const t = this.type; if (t !== 'ripple' && t !== 'parallax') return;
    if (!this.P('mouse_interaction')) return;
    const k = t === 'ripple' ? this.P('mouse_sensitivity') / 100 : this.P('mouse_speed') / 100;
    if (this.pMouse) {
      let dx = (e.clientX - this.pMouse[0]), dy = (e.clientY - this.pMouse[1]);
      if (Math.abs(dx) < 200 && Math.abs(dy) < 200) {
        if (t === 'parallax') { const a = -this.P('base_rotation') * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); [dx, dy] = [dx * c - dy * s, dx * s + dy * c]; }
        this.mDelta = [dx * k, dy * k];
        const sp = t === 'ripple' ? 0.15 * this.P('target_speed') : this.P('speed') / 10;
        if (Math.hypot(dx * k, dy * k) > sp * 1.4) this.flowDir = Math.atan2(dy, dx);
      }
    }
    this.pMouse = [e.clientX, e.clientY];
  }
  _trail(e) {
    const s = this.P('mouse_sensitivity') / 100 * this.P('waves');
    if (!s) return;
    const now = performance.now();
    if (now - (this._lastTrail || 0) < 24) return;
    this._lastTrail = now;
    this.drop(e.clientX / innerWidth, 1 - e.clientY / innerHeight, 0.12 + s * 0.25, 0.012);
  }
  /** A singularity at (x, y) css px. */
  /** a stone dropped into the liquid: one ring goes out, two small ones follow it */
  splash(x, y) {
    const X = x / innerWidth, Y = 1 - y / innerHeight, j = () => (Math.random() - 0.5) * 0.035;
    this.drop(X, Y, 2.6, 0.05);
    setTimeout(() => this.drop(X + j(), Y + j(), 1.2, 0.028), 230);
    setTimeout(() => this.drop(X + j(), Y + j(), 0.7, 0.02), 520);
  }
  burst(x, y) {
    this.bursts = (this.bursts || []).filter(b => performance.now() - b.t0 < 4200);
    if (this.bursts.length >= 6) this.bursts.shift();
    this.bursts.push({ x, y, t0: performance.now(), seed: Math.random() });
  }
  /** The magnet ring takes a new shape: a flower, a polygon-ish star, an
      ellipse, and now and then the circle again. */
  reshape() {
    const now = performance.now(), sh = this.shape || { a: [0, 0, 0, 0], b: [0, 0, 0, 0], t0: 0 };
    const t = Math.min(1, (now - sh.t0) / 1600);
    const a = sh.b.map((v, i) => t >= 1 ? v : sh.a[i] + (v - sh.a[i]) * t);
    const r = Math.random();
    const b = r < 0.14 ? [a[0] || 3, 0, a[2], 0]                         // back to the circle
      : [2 + Math.floor(Math.random() * 6), 0.24 + Math.random() * 0.36, Math.random() * 6.28, (Math.random() - 0.5) * 0.8];
    if (b[1] === 0) a[0] = b[0];                                        // fade the petals out on the same count
    if (a[1] === 0) a[0] = b[0];                                        // grow them in from the circle
    this.shape = { a, b, t0: now };
  }
  /** A drop in the liquid at (x, y) 0…1, y up. */
  drop(x, y, amt = 1, r = 0.02) { if (this.newDrops.length < 8) this.newDrops.push([x, y, r, amt]); }

  /* ── frame ── */
  _frame(now) {
    requestAnimationFrame(this._frame);
    if (document.hidden || !this.prog) return;
    const gl = this.gl, c = this.canvas;
    const heavy = this.type === 'field' || this.type === 'shader' || this.type === 'ripple' || this.type === 'parallax';
    const dpr = Math.min(devicePixelRatio || 1, heavy ? 1.5 : 2) * (this.quality || 1);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const dt = Math.min(0.05, (now - (this._lastF || now)) / 1000); this._lastF = now;
    const f60 = dt * 60;
    this.mouse[0] += (this.mouseT[0] - this.mouse[0]) * 0.06;
    this.mouse[1] += (this.mouseT[1] - this.mouse[1]) * 0.06;
    const t = (now - this.t0) / 1000;
    const g = HARP.glow;
    this.spin += dt * HARP.level * 0.6;

    // Cargo-style smoothed mouse push
    this.mSmooth[0] = this.mDelta[0] * 0.1 + this.mSmooth[0] * 0.9;
    this.mSmooth[1] = this.mDelta[1] * 0.1 + this.mSmooth[1] * 0.9;
    this.mDelta = [0, 0];
    this.mCum[0] += this.mSmooth[0] * f60; this.mCum[1] += this.mSmooth[1] * f60;

    // Cargo kaleidoscope mouse: 20 % of the way each frame
    if (this.touchy) {
      const tl = this.tilt || [0, 0];
      // a swipe glides on after the finger lifts, slowing down
      if (!this._tps.size && (this.kvel[0] || this.kvel[1])) {
        this.kdrag[0] += this.kvel[0] * f60; this.kdrag[1] += this.kvel[1] * f60;
        const d = Math.pow(0.92, f60); this.kvel = [this.kvel[0] * d, this.kvel[1] * d];
        if (Math.hypot(...this.kvel) < 0.02) this.kvel = [0, 0];
      }
      const ds = this.scroll - (this._ps ?? this.scroll); this._ps = this.scroll;
      const flows = this.type === 'parallax' || this.type === 'ripple';
      if (this.tilt && flows) { this.mDelta[0] += tl[0] * 0.08; this.mDelta[1] += tl[1] * 0.08; }   // tilt: the field slides downhill
      else if (!this.tilt && flows && ds) this.mDelta[1] += ds * (this.type === 'parallax' ? 1.3 : 0.6);   // no tilt: scrolling carries the field
      // phones, parallax (Information): the layers answer every move. How fast it is
      // being moved is an energy that swells the holes, deepens and twists the
      // layers; scrolling (or tilting) turns the knockouts, and they drift on alone
      if (this.type === 'parallax') {
        const v = Math.hypot(this.mSmooth[0], this.mSmooth[1]), k = 1 - Math.pow(0.95, f60);
        this._pe = (this._pe || 0) + (Math.min(1, v / 22) - (this._pe || 0)) * k;
        this._kspin = (this._kspin || 0) + ds * 0.22 + ((this.tilt ? tl[0] * 0.02 : 0) + 0.1) * f60;
        const e = this._pe;
        this.live = { knockout_rotation: this._kspin, skew: Math.sin(t * 0.19) * 16 + e * 46,
          knockout: Math.sin(t * 0.27) * 7 + e * 24, depth: 14 + e * 34 };
      } else this.live = {};
      // without tilt, scrolling the page turns the mirrors (with tilt, the phone does)
      const sc = this.tilt ? 0 : this.scroll;
      // (bounded: it swings round the middle instead of drifting off it, so on a long
      // page like Works the name typed into the field stays in the mirrors)
      const sx = Math.sin(sc * 0.004) * 160, sy = Math.sin(sc * 0.0035) * 260;
      this.kmouseT = [this.kdrag[0] + tl[0] * 9 + sx + Math.sin(t * 0.045) * 140, this.kdrag[1] + tl[1] * 9 + sy + Math.cos(t * 0.031) * 110];
      if (this.tilt) {
        this.mouseT = [0.5 + Math.max(-0.5, Math.min(0.5, tl[0] / 50)), 0.5 - Math.max(-0.5, Math.min(0.5, tl[1] / 50))];   // parallax leans with the phone
        if (this.type === 'ripple' && Math.hypot(tl[0], tl[1]) > 8) this.flowDir = Math.atan2(tl[1], tl[0]);                 // the liquid pours downhill
      }
    }
    // the canvas is as tall as the screen with the browser's bars hidden; centre
    // the mirrors on what is visible now (where the harp is)
    this.cshift += (Math.max(0, c.clientHeight - innerHeight) / 2 * dpr - this.cshift) * Math.min(1, 0.12 * f60);
    // the phone menu pushes the front page down: the mirrors' centre goes down with
    // the harp, on the same curves as the page (out: .6 s ease-out; back: .15 s wait, .9 s ease-in-out)
    const pw = this.pushTw;
    if (pw) {
      const q = Math.max(0, Math.min(1, (now - pw.t0 - pw.wait) / pw.ms));
      const e = pw.open ? 1 - Math.pow(1 - q, 3) : (q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2);
      this.pushY = pw.from + (pw.to - pw.from) * e;
      if (q >= 1) this.pushTw = null;
    }
    if (this.kmouse[0] === -1) this.kmouse = [...this.kmouseT];
    else { const k = 1 - Math.pow(0.8, f60); this.kmouse[0] += (this.kmouseT[0] - this.kmouse[0]) * k; this.kmouse[1] += (this.kmouseT[1] - this.kmouse[1]) * k; }
    // tweens
    for (const [k, tw] of Object.entries(this.tw)) {
      const p = Math.min(1, (now - tw.t0) / tw.ms), e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      this.cur[k] = tw.from + (tw.to - tw.from) * e;
      if (p >= 1) { delete this.tw[k]; if (tw.release) delete this.cur[k]; }
    }
    this.glassAmt += ((this.slit ? (this.glassT ?? 1) : 0) - this.glassAmt) * (1 - Math.exp(-dt * 5));
    // pouring
    this.mix += (this.mixT - this.mix) * (1 - Math.exp(-dt * 3000 / (this.mixMs || 500)));
    if (this.mix < 0.002 && this.mixT === 0) this.mix = 0;

    if (this.type === 'ripple') this._liquidStep(f60, t, g);
    if (this.type === 'parallax') {
      const sp = this.P('speed') / 10 * (1 + HARP.level * this.P('listen') * 2) * (this.touchy ? 1.7 + (this._pe || 0) * 4 : 1);
      const a = this.flowDir ?? (this.P('xy_direction') - this.P('base_rotation')) * Math.PI / 180;
      this.move[0] += Math.cos(a) * sp * f60; this.move[1] += Math.sin(a) * sp * f60;
    }
    this.prev.set(g);

    // with a reading strip, draw the field off-screen first, then lay the glass on it
    this.bursts = (this.bursts || []).filter(b => now - b.t0 < 4200);
    const glass = ((this.slit && this.glassAmt > 0.001) || this.bursts.length) && this._sceneTarget(w, h);
    this.outFB = glass ? this.scene.fb : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFB);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.prog);
    const L = this.loc, u1 = (n, v) => L[n] && gl.uniform1f(L[n], v);
    gl.uniform2f(L.u_res, w, h);
    u1('u_time', t); u1('u_dpr', dpr);
    L.u_mouse && gl.uniform2f(L.u_mouse, this.mouse[0], this.mouse[1]);
    u1('u_down', this.down);
    u1('u_level', HARP.level);
    u1('u_scroll', this.scroll * dpr);
    u1('u_fade', 1);
    u1('u_spin', this.spin);
    L.u_str && gl.uniform1fv(L.u_str, g);
    const tex = this.tex || this.blank;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.t);
    L.u_tex && gl.uniform1i(L.u_tex, 0);
    L.u_texRes && gl.uniform2f(L.u_texRes, tex.w, tex.h);
    u1('u_hasTex', this.tex ? 1 : 0);
    if (this.type === 'parallax') L.u_move && gl.uniform2f(L.u_move, this.move[0] + this.mCum[0], this.move[1] + this.mCum[1]);
    if (this.type === 'ripple') this._liquidUniforms(L);
    if (L.u_sA) {
      const sh = this.shape || { a: [0, 0, 0, 0], b: [0, 0, 0, 0], t0: 0 };
      const x = Math.min(1, (performance.now() - sh.t0) / 1600);
      const e = 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;             // ease out with a soft overshoot
      gl.uniform4f(L.u_sA, ...sh.a); gl.uniform4f(L.u_sB, ...sh.b); gl.uniform1f(L.u_st, e);
    }
    L.u_kmouse && gl.uniform2f(L.u_kmouse, 0.005 * this.kmouse[0], 0.005 * this.kmouse[1]);
    // the harp rides up with the page; its beams go with it, but never so far that they leave the screen
    L.u_beamY && gl.uniform1f(L.u_beamY, this.cshift + Math.min(this.scroll, innerHeight * 0.85) * dpr);
    L.u_cshift && gl.uniform1f(L.u_cshift, this.cshift - (this.pushY || 0) * dpr);
    const t2 = this.tex2 || this.blank;
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, t2.t); L.u_tex2 && gl.uniform1i(L.u_tex2, 3);
    L.u_tex2Res && gl.uniform2f(L.u_tex2Res, t2.w, t2.h);
    u1('u_mix', this.tex2 ? this.mix : 0);
    u1('u_over', this.tex2?.type ? 1 : 0);
    if (L.u_swap) {
      let e = 1;
      if (this.tex3) {
        const x = Math.min(1, (performance.now() - this.swapT0) / this.swapMs);
        e = x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
        if (x >= 1) this.tex3 = null;
      }
      const t3 = this.tex3 || this.blank;
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, t3.t); L.u_tex3 && gl.uniform1i(L.u_tex3, 4);
      L.u_tex3Res && gl.uniform2f(L.u_tex3Res, t3.w, t3.h);
      u1('u_swap', e);
    }
    gl.activeTexture(gl.TEXTURE0);
    const spec = (BACKDROPS[this.type] || {}).params || {};
    for (const [k, s] of Object.entries(spec)) {
      if (!L[k]) continue;
      let v = this.cur[k] ?? this.params[k] ?? s.def;
      if (!s.type && this.live[k]) v = /rotation/.test(k) ? ((+v + this.live[k]) % 360 + 360) % 360 : Math.max(s.min, Math.min(s.max, +v + this.live[k]));
      if (s.type === 'color') { const [r, gg, b] = hex(v); gl.uniform3f(L[k], r, gg, b); }
      else if (s.type === 'select') gl.uniform1f(L[k], Math.max(0, s.options.findIndex(o => o[0] === v)));
      else gl.uniform1f(L[k], s.type === 'bool' ? (v ? 1 : 0) : +v);
    }
    if (this.type === 'none') { const [r, gg, b] = hex(this.bgColor); gl.clearColor(r, gg, b, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    else { this._quad(); if (this.type === 'cymatics') this._sand(t, w, h, dpr); }
    if (glass) this._glass(w, h, dpr, dt);
  }

  _sceneTarget(w, h) {
    if (this.scene && this.scene.w === w && this.scene.h === h) return true;
    const gl = this.gl;
    if (this.scene) { gl.deleteTexture(this.scene.t); gl.deleteFramebuffer(this.scene.fb); }
    this.scene = this._target(w, h, 'rgba8');
    if (!this.scene) return false;
    gl.bindTexture(gl.TEXTURE_2D, this.scene.t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.glassProg = this.glassProg || this._prog(GLASS_FS);
    return true;
  }
  _glass(w, h, dpr) {
    const gl = this.gl, P = this.glassProg, sl = this.slit;
    gl.bindTexture(gl.TEXTURE_2D, this.scene.t); gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.scene.t); gl.uniform1i(P.loc.u_scene, 0);
    gl.uniform2f(P.loc.u_res, w, h);
    gl.uniform4f(P.loc.u_slit, (sl?.x0 ?? -9) * dpr, (sl?.x1 ?? -9) * dpr, (sl?.bevel ?? 26) * dpr, 0);
    gl.uniform1f(P.loc.u_blur, (sl?.blur ?? 4.2) + Math.log2(dpr));
    gl.uniform1f(P.loc.u_dark, sl?.dark ?? 0.42);
    gl.uniform1f(P.loc.u_amt, this.slit ? this.glassAmt : 0);
    const bb = new Float32Array(24), H = this.canvas.height;
    this.bursts.forEach((b, i) => bb.set([b.x * dpr, H - b.y * dpr, (performance.now() - b.t0) / 1000, b.seed], i * 4));
    gl.uniform4fv(P.loc.u_b, bb); gl.uniform1i(P.loc.u_nb, this.bursts.length);
    P.loc.u_fx && gl.uniform1i(P.loc.u_fx, this.fx === 'shatter' ? 1 : 0);
    gl.uniform1f(P.loc.u_dpr, dpr);
    this._quad();
  }

  /* ── liquid ── */
  _liquidStep(f60, t, g) {
    const gl = this.gl;
    this._flowMap();
    // the current (Cargo: 0.15 × speed px per frame, mouse can turn it)
    const sp = 0.15 * this.P('target_speed') * (1 + HARP.level * this.P('listen'));
    const a = this.flowDir ?? -this.P('direction') * Math.PI / 180;
    this.flowOff[0] += Math.cos(a) * sp * f60; this.flowOff[1] += Math.sin(a) * sp * f60;
    // strings that rise drop into the water around a ring
    for (let s = 0; s < STRINGS; s++) if (g[s] - this.prev[s] > 0.06) {
      const an = Math.PI / 2 + s / STRINGS * Math.PI * 2;
      const R = 0.3;
      this.drop(0.5 + Math.cos(an) * R * innerHeight / innerWidth, 0.5 - Math.sin(an) * R, 0.5 + g[s], 0.03);
    }
    // Faraday patterns: the 8 loudest strings. Pitch sets the wavelength, the string sets the symmetry.
    const act = [...g].map((e, s) => [e, s]).filter(([e]) => e > 0.02).sort((x, y) => y[0] - x[0]).slice(0, 8);
    this.far = new Float32Array(32);
    const f0 = HARP.freqs[0] || 100;
    act.forEach(([e, s], i) => {
      const lam = Math.max(16, 170 / Math.sqrt(HARP.freqs[s] / f0) / Math.sqrt(HARP.harm[s] || 1));
      const n = [4, 6, 5, 3, 8, 7][s % 6];
      this.far.set([2 * Math.PI / lam, n, s * 0.37, Math.min(1, e) * this.P('listen')], i * 4);
      this.farPh[i] = 0.55 + 0.45 * Math.sin(t * (1.3 + (s % 5) * 0.4) + s);
    });
    // the wave simulation
    if (!this.floatOK) return;
    const W = Math.min(320, Math.round(innerWidth / 4)), H = Math.max(2, Math.round(W * innerHeight / innerWidth));
    if (!this.wave || this.wave.w !== W || this.wave.h !== H) {
      const A = this._target(W, H, 'f16'), B = this._target(W, H, 'f16');
      if (!A || !B) { this.floatOK = false; return; }
      for (const tg of [A, B]) { gl.bindFramebuffer(gl.FRAMEBUFFER, tg.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      this.wave = { a: A, b: B, w: W, h: H };
      this.waveProg = this.waveProg || this._prog(WAVE_FS);
    }
    const P = this.waveProg; gl.useProgram(P.p);
    gl.viewport(0, 0, W, H);
    gl.uniform1f(P.loc.u_damp, 0.988); gl.uniform1f(P.loc.u_aspect, innerWidth / innerHeight);
    for (let step = 0; step < 2; step++) {
      const nd = new Float32Array(32);
      const drops = step === 0 ? this.newDrops.splice(0) : [];
      drops.forEach((d, i) => nd.set([d[0], d[1], d[2], d[3] * 0.6 * this.P('waves')], i * 4));
      gl.uniform4fv(P.loc.u_nd, nd); gl.uniform1i(P.loc.u_nn, drops.length);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.wave.a.t); gl.uniform1i(P.loc.u_prev, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.wave.b.fb);
      this._quad();
      [this.wave.a, this.wave.b] = [this.wave.b, this.wave.a];
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  _liquidUniforms(L) {
    const gl = this.gl;
    L.u_flowOff && gl.uniform2f(L.u_flowOff, (this.flowOff[0] + this.mCum[0]), (this.flowOff[1] + this.mCum[1]));
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.flow.t); L.u_flow && gl.uniform1i(L.u_flow, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.wave ? this.wave.a.t : this.blank.t); L.u_wave && gl.uniform1i(L.u_wave, 2);
    L.u_hasWave && gl.uniform1f(L.u_hasWave, this.wave && this.floatOK ? 1 : 0);
    L.u_far && gl.uniform4fv(L.u_far, this.far || new Float32Array(32));
    L.u_farPhase && gl.uniform1fv(L.u_farPhase, this.farPh);
    gl.activeTexture(gl.TEXTURE0);
  }

  /* ── sand ── */
  _sand(t, w, h, dpr) {
    const gl = this.gl;
    if (!this.floatOK) return;
    const N = Math.round(this.P('grains')) * 1024, SW = 256, SH = Math.ceil(N / SW);
    const fmt = this.f32 ? 'f32' : 'f16';
    if (!this.sand || this.sand.h !== SH) {
      const A = this._target(SW, SH, fmt), B = this._target(SW, SH, fmt);
      if (!A || !B) { this.floatOK = false; return; }
      const init = new Float32Array(SW * SH * 4);
      for (let i = 0; i < SW * SH; i++) { const r = Math.sqrt(Math.random()) * 0.98, a = Math.random() * 6.2832; init.set([Math.cos(a) * r, Math.sin(a) * r, 0, 0], i * 4); }
      for (const tg of [A, B]) { gl.bindTexture(gl.TEXTURE_2D, tg.t); gl.texImage2D(gl.TEXTURE_2D, 0, this.f32 ? gl.RGBA32F : gl.RGBA16F, SW, SH, 0, gl.RGBA, gl.FLOAT, init); }
      this.sand = { a: A, b: B, h: SH };
      this.sandProg = this.sandProg || this._prog(SAND_FS);
      this.sandDraw = this.sandDraw || this._prog(SAND_PS, SAND_VS);
      this.modes = plateModes();
    }
    // modes: each string is a figure on the plate; its energy is that figure's strength
    const md = new Float32Array(100), g = HARP.glow;
    let any = 0;
    for (let s = 0; s < STRINGS; s++) {
      const [n, m] = this.modes[(s + (HARP.harm[s] > 1 ? Math.min(24 - s, (HARP.harm[s] - 1) * 3) : 0)) % 25];
      const e = Math.min(1, g[s]); any += e;
      md.set([n, m, s * 0.7, e], s * 4);
    }
    const rest = this.P('rest') * Math.max(0, 1 - any * 1.5), rm = this.modes[Math.round(this.P('restMode')) % 25];
    // the figure at rest rides on a free slot (the quietest string)
    let q = 0; for (let s = 1; s < STRINGS; s++) if (md[s * 4 + 3] < md[q * 4 + 3]) q = s;
    if (rest > md[q * 4 + 3]) md.set([rm[0], rm[1], 0.3, rest], q * 4);
    const plate = this.P('plate');
    const hands = new Float32Array(12); let hi = 0;
    for (const [, p] of this.hands) {
      if (hi >= 4) break;
      const sx = ((p[0] - 0.5) * 2 - this.P('plateX')) * w / Math.min(w, h) / plate, sy = ((p[1] - 0.5) * 2 - this.P('plateY')) * h / Math.min(w, h) / plate;
      hands.set([sx, sy, 1], hi++ * 3);
    }
    const P = this.sandProg; gl.useProgram(P.p);
    gl.uniform4fv(P.loc.u_modes, md); gl.uniform1f(P.loc.u_t, t);
    gl.uniform1f(P.loc.u_settle, this.P('settle')); gl.uniform1f(P.loc.u_bounce, this.P('bounce'));
    gl.uniform1f(P.loc.u_hands, this.P('hands') ? 1 : 0); gl.uniform3fv(P.loc.u_hand, hands);
    gl.viewport(0, 0, 256, this.sand.h);
    for (let k = 0; k < 2; k++) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sand.a.t); gl.uniform1i(P.loc.u_state, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sand.b.fb); this._quad();
      [this.sand.a, this.sand.b] = [this.sand.b, this.sand.a];
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFB || null); gl.viewport(0, 0, w, h);
    const D = this.sandDraw; gl.useProgram(D.p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sand.a.t); gl.uniform1i(D.loc.u_state, 0);
    gl.uniform2f(D.loc.u_res, w, h); gl.uniform1f(D.loc.u_size, this.P('size') * dpr); gl.uniform1i(D.loc.u_w, 256);
    gl.uniform1f(D.loc.u_plate, plate); gl.uniform1f(D.loc.u_bright, this.P('bright')); gl.uniform2f(D.loc.u_off, this.P('plateX'), this.P('plateY'));
    const [r, gg, b] = hex(this.P('sand')); gl.uniform3f(D.loc.u_col, r, gg, b);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, N);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}

/* the first 25 figures of a round plate, ordered roughly by pitch:
   n nodal diameters, m nodal circles */
function plateModes() {
  const list = [];
  for (let n = 0; n <= 8; n++) for (let m = 1; m <= 6; m++) if (n + m > 1) list.push([n, m, (0.6 * n + 1.25 * m) ** 2]);
  return list.sort((a, b) => a[2] - b[2]).slice(0, 25).map(([n, m]) => [n, m]);
}

function hex(h = '#000') {
  const m = String(h).replace('#', '');
  const n = parseInt(m.length === 3 ? m.replace(/./g, c => c + c) : m, 16) || 0;
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}
