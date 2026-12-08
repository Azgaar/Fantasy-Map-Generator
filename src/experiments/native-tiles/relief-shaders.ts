export function reliefVertex(storage: "array" | "atlas") {
  return `#version 300 es
      precision highp float;
      layout(location=0) in vec2 corner;
      layout(location=1) in vec3 sprite;
      layout(location=2) in ${storage === "array" ? "float layer" : "vec4 atlas"};
      uniform vec3 camera;
      uniform vec2 screen;
      uniform float size;
      out vec2 uv;
      ${storage === "array" ? "flat out float slice;" : ""}
      void main() {
        vec2 world = sprite.xy + sprite.z * .5 + (corner - .5) * sprite.z * size;
        vec2 p = (world * camera.z + camera.xy) / screen;
        gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0, 1);
        ${storage === "array" ? "uv = corner; slice = layer;" : "uv = atlas.xy + corner * atlas.zw;"}
      }`;
}

export function reliefFragment(storage: "array" | "atlas", lodBias: number) {
  return `#version 300 es
      precision highp float;
      uniform ${storage === "array" ? "highp sampler2DArray" : "sampler2D"} artwork;
      in vec2 uv;
      ${storage === "array" ? "flat in float slice;" : ""}
      out vec4 color;
      void main() { color = texture(artwork, ${storage === "array" ? "vec3(uv, slice)" : "uv"}, ${lodBias.toFixed(2)}); }`;
}
