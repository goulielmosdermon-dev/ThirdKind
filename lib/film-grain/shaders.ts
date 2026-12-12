export const vertex = `#version 300 es
precision highp float;
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const colorSpace = `
vec3 linearize(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}`;

export const emulsion = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D image;
uniform vec2 resolution;
uniform vec3 radii;
uniform vec3 strength;
uniform vec3 response;
uniform uint seed;
uniform uint frame;
uniform bool monochrome;
uniform float gauge;
in vec2 uv;
out vec4 color;
${colorSpace}
uint hash(uint x) {
  x ^= x >> 16; x *= 0x7feb352du;
  x ^= x >> 15; x *= 0x846ca68bu;
  return x ^ (x >> 16);
}
float random(uint key) {
  return (float(hash(key) >> 8) + 0.5) / 16777216.0;
}
float gaussian(ivec2 cell, uint layer) {
  uint key = hash(uint(cell.x) * 73856093u ^ uint(cell.y) * 19349663u ^ layer * 83492791u ^ hash(frame) ^ seed);
  return sqrt(-2.0 * log(random(key))) * cos(6.28318530718 * random(key ^ 0x98ac37cdu));
}

// Reconstruct a correlated Gaussian field from independent normal samples.
// A smooth interpolation kernel suppresses high spatial frequencies. Each
// channel has its own rotation, seed, physical scale, and coverage variance.
float field(vec2 p, uint layer) {
  ivec2 cell = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec4 weights = vec4((1.0-f.x)*(1.0-f.y), f.x*(1.0-f.y), (1.0-f.x)*f.y, f.x*f.y);
  vec4 samples = vec4(gaussian(cell,layer), gaussian(cell+ivec2(1,0),layer), gaussian(cell+ivec2(0,1),layer), gaussian(cell+ivec2(1,1),layer));
  return dot(weights, samples) / sqrt(dot(weights, weights));
}
void main() {
  vec3 inputColor = linearize(texture(image, uv).rgb);
  if (monochrome) inputColor = vec3(dot(inputColor, vec3(0.2126, 0.7152, 0.0722)));
  vec3 result = inputColor;
  float micronPerPixel = gauge / resolution.x;
  float pixelArea = micronPerPixel * micronPerPixel;
  for (int channel = 0; channel < 3; ++channel) {
    if (monochrome && channel > 0) break;
    float transmission = inputColor[channel];
    if (transmission < 0.00001 || transmission > 0.99999) continue;
    float density = -log(transmission);
    float radius = radii[channel];
    // Gaussian approximation to many stochastic developed grains in a pixel.
    // The Boolean model has T = exp(-lambda * meanGrainArea). Its coverage
    // variance approaches T(1-T)/N for N effectively independent grain areas.
    // A clumping factor reduces N and introduces a spatial correlation length.
    float grains = max(1.0, pixelArea / (3.14159265359 * radius * radius * 2.0));
    float coverageVariance = transmission * (1.0-transmission) / grains;
    float shadowMix = smoothstep(0.7, 3.2, density);
    float highlightMix = 1.0-smoothstep(0.1, 0.8, density);
    float tonalStrength = mix(response.y, response.x, shadowMix);
    tonalStrength = mix(tonalStrength, response.z, highlightMix);
    float rolloff = pow(transmission, 0.45) * pow(1.0-transmission, 0.65);
    float sigma = strength[channel] * tonalStrength * rolloff * sqrt(coverageVariance) / max(transmission, 0.02);
    sigma = min(sigma, 0.35);
    float clumpPixels = sqrt(pow(6.0 * radius / micronPerPixel, 2.0) + 1.0/12.0);
    float angle = float(channel) * 1.04719755;
    mat2 rotation = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
    float sampleValue = field(rotation * uv * resolution / clumpPixels, uint(channel)+1u);
    // Positive density dims the transmission. The +sigma²/2 compensation
    // preserves expected transmission for a lognormal density perturbation.
    result[channel] = exp(-(density + sigma * sampleValue + 0.5*sigma*sigma));
  }
  if (monochrome) result = vec3(result.r);
  color = vec4(encode(result), 1.0);
}`;

export const scan = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform vec2 direction;
uniform float softness;
in vec2 uv;
out vec4 color;
${colorSpace}
void main() {
  if (softness < 0.01) { color = texture(image,uv); return; }
  vec3 total = vec3(0.0);
  float weights = 0.0;
  for (int i=-4; i<=4; ++i) {
    float d = float(i)*0.75;
    float weight = exp(-0.5*d*d);
    total += linearize(texture(image, uv+direction*d*softness).rgb)*weight;
    weights += weight;
  }
  color = vec4(encode(total/weights),1.0);
}`;
