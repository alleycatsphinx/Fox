// FOX Pocket: tiny independent WebGPU scene; no voxels, fluid, capture, or splats.
struct Pocket {
  rotation: vec4f,    // yaw, pitch, elapsed, wave amplitude
  viewport: vec4f,    // physical width, height, unused, unused
  touch: vec4f,       // NDC x/y, age in seconds, unused
  settings: vec4f,    // particle count, point radius pixels, opacity, unused
}
@group(0) @binding(0) var<uniform> pocket: Pocket;

fn hash(v: f32) -> f32 { return fract(sin(v * 127.1 + 311.7) * 43758.5453); }
fn rotatePoint(p: vec3f) -> vec3f {
  let cy = cos(pocket.rotation.x);
  let sy = sin(pocket.rotation.x);
  let py = vec3f(cy*p.x + sy*p.z, p.y, -sy*p.x + cy*p.z);
  let cx = cos(pocket.rotation.y);
  let sx = sin(pocket.rotation.y);
  return vec3f(py.x, cx*py.y - sx*py.z, sx*py.y + cx*py.z);
}
struct Fullscreen {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
}
@vertex fn backgroundVertex(@builtin(vertex_index) id: u32) -> Fullscreen {
  let xy = array<vec2f,3>(vec2f(-1.,-1.),vec2f(3.,-1.),vec2f(-1.,3.));
  var out: Fullscreen;
  out.clip = vec4f(xy[id],0.,1.);
  out.uv = xy[id] * .5 + .5;
  return out;
}
@fragment fn backgroundFragment(input: Fullscreen) -> @location(0) vec4f {
  let uv = input.uv * 2. - 1.;
  let aspect = pocket.viewport.x / max(pocket.viewport.y, 1.);
  let xy = uv * vec2f(aspect, 1.);
  // Fit the same perspective-projected sphere within narrow phone screens.
  let focal = 2.2 * min(aspect, 1.);
  let ray = normalize(vec3f(xy, -focal));
  let origin = vec3f(0.,0.,3.25);
  let b = dot(origin,ray);
  let disc = b*b - (dot(origin,origin)-1.);
  let d = length(xy);
  let stars = select(0., .16 + .23*hash(floor(xy.x*100.)+floor(xy.y*125.)*53.),
    hash(floor(xy.x*130.)*141.+floor(xy.y*130.)) > .997);
  var color = vec3f(.011,.020,.030) + vec3f(.008,.016,.022)*max(0.,1.-d) + stars;
  if (disc > 0.) {
    let t = -b - sqrt(disc);
    let n = normalize(origin + ray*t);
    let lit = max(dot(n, normalize(vec3f(-.52,.84,.6))),0.);
    let rim = pow(1.-max(dot(n,-ray),0.),3.);
    let body = vec3f(.018,.080,.104) + vec3f(.035,.168,.164)*lit;
    let wrapped = rotatePoint(n);
    let meridian = abs(sin(atan2(wrapped.z,wrapped.x)*14.));
    let parallel = abs(sin(asin(clamp(wrapped.y,-1.,1.))*16.));
    let lines = pow(max(meridian,parallel),30.)*.085;
    color = body + vec3f(.035,.12,.13)*lines +
      rim*vec3f(.14,.53,.49);
  } else {
    let silhouette = smoothstep(.98,1.20,d);
    color += (1.-silhouette)*vec3f(.012,.045,.042);
  }
  if (pocket.touch.z < 1.5) {
    let age = max(0.,pocket.touch.z);
    let radius = age*.75;
    let distance = length(uv-pocket.touch.xy);
    let wave = exp(-pow((distance-radius)*22.,2.))*(1.-age/1.5)*.17;
    color += wave*vec3f(.22,.77,.67);
  }
  return vec4f(color,1.);
}

fn pointOnSphere(index: u32) -> vec3f {
  let count = max(pocket.settings.x,1.);
  let i = f32(index);
  let y = 1. - 2.*(i+.5)/count;
  let r = sqrt(max(0.,1.-y*y));
  let theta = i*2.39996323 + pocket.rotation.z*.16 +
    .24*sin(y*5. + pocket.rotation.z*.45);
  let base = vec3f(cos(theta)*r,y,sin(theta)*r);
  let flutter = .013*sin(i*.31 + pocket.rotation.z*2.1);
  return base*(1.018+flutter);
}
struct ParticleVertex {
  @builtin(position) clip: vec4f,
  @location(0) pointUv: vec2f,
  @location(1) tint: vec3f,
  @location(2) alpha: f32,
}
@vertex fn particleVertex(@builtin(vertex_index) id: u32) -> ParticleVertex {
  let corners = array<vec2f,6>(
    vec2f(-1.,-1.), vec2f(1.,-1.), vec2f(-1.,1.),
    vec2f(-1.,1.), vec2f(1.,-1.), vec2f(1.,1.)
  );
  let index = id/6u;
  let p = rotatePoint(pointOnSphere(index));
  let depth = 3.25-p.z;
  let aspect = pocket.viewport.x/max(pocket.viewport.y,1.);
  let focal = 2.2 * min(aspect, 1.);
  let projected = vec2f(p.x/max(aspect,.01),p.y)*focal/depth;
  let pixelRadius = pocket.settings.y*(3.25/depth);
  let pos = projected + corners[id%6u]*pixelRadius*
    vec2f(2./max(pocket.viewport.x,1.),2./max(pocket.viewport.y,1.));
  let hue = hash(f32(index)*.081);
  var out: ParticleVertex;
  out.clip = vec4f(pos,0.,1.);
  out.pointUv = corners[id%6u];
  out.tint = mix(vec3f(.30,.90,.83),vec3f(1.,.73,.34),hue*.82);
  let visible = smoothstep(-.30,.65,p.z);
  out.alpha = visible*pocket.settings.z;
  return out;
}
@fragment fn particleFragment(input: ParticleVertex) -> @location(0) vec4f {
  let d = length(input.pointUv);
  if (d>1.) { discard; }
  let fade = pow(1.-d*d,2.2);
  return vec4f(input.tint, fade*input.alpha);
}
