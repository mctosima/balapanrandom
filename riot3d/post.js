// Final pass: depth of field like a long broadcast lens, light vignette, tone mapping.
import * as T from 'three';
let rt, q, cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new T.Scene();
export const lens = { focus: 6, blur: 0 };                 // blur: 0 = everything sharp
export function resizePost(w, h) {
  rt?.dispose(); rt?.depthTexture?.dispose(); const d = new T.DepthTexture(w, h, T.UnsignedIntType); rt = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: 4, depthTexture: d, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  if (!q) {
    q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { c: { value: null }, d: { value: null }, n: { value: 0.1 }, f: { value: 200 }, z: { value: 6 }, b: { value: 0 }, px: { value: new T.Vector2() } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 u;uniform sampler2D c;uniform highp sampler2D d;uniform float n,f,z,b;uniform vec2 px;
        float vz(vec2 p){float t=texture2D(d,p).x;return n*f/(f-t*(f-n));}
        float coc(float v){return clamp(abs(1.-z/v)*1.5-.06,0.,1.);}
        void main(){ vec3 col=min(texture2D(c,u).rgb,vec3(12.)); float v=vz(u);
          if(b>.01){ float r0=coc(v), w=1., lod=log2(max(1.,r0*b*.42)); vec3 s=col; for(int i=1;i<34;i++){ float a=float(i)*2.39996, r=sqrt(float(i)/33.); vec2 o=vec2(cos(a),sin(a))*r*b*px; float v2=vz(u+o), r2=coc(v2); r2=v2>v+.15?min(r2,r0):r2; float k=smoothstep(r-.12,r+.02,r2); s+=min(textureLod(c,u+o,min(lod,log2(max(1.,r2*b*.42)))).rgb,vec3(6.))*k; w+=k; } col=s/w; }
          vec2 e=(u-.5)*vec2(1.05,1.); col*=1.-dot(e,e)*.75; gl_FragColor=vec4(col,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); q.frustumCulled = false; sc.add(q);
  }
}
export function render(gl, scene, camera) {
  const u = q.material.uniforms; gl.setRenderTarget(rt); gl.render(scene, camera); gl.setRenderTarget(null);
  u.c.value = rt.texture; u.d.value = rt.depthTexture; u.n.value = camera.near; u.f.value = camera.far; u.z.value = lens.focus; u.b.value = lens.blur * rt.height * 0.016; u.px.value.set(1 / rt.width, 1 / rt.height); gl.render(sc, cam);
}
