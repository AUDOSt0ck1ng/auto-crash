import * as T from 'three'

// At full blur the edge samples reach this far back towards the centre.
export const reach=.11
const taps=10

// Draws the scene as usual, then copies the finished picture and draws it back over the canvas with
// a radial (zoom) blur that grows towards the edges, and a faint dark vignette. The copy holds the
// colours exactly as the canvas showed them (already in the output colour space, antialiased,
// transparent things blended as always) and the pass writes them back untouched, so the sharp
// centre is the same picture, pixel for pixel, as renderer.render alone. clear is the share of the way
// from the centre to a corner that stays sharp (see clearRadius in speedFeel.ts).
export function speedBlurPass(renderer:T.WebGLRenderer){
  let picture=new T.FramebufferTexture(1,1)
  const material=new T.ShaderMaterial({
    uniforms:{
      picture:{value:picture},
      strength:{value:0},
      clear:{value:.3},
      vignette:{value:0},
      aspect:{value:1}
    },
    vertexShader:`varying vec2 vUv;
void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D picture;
uniform float strength,clear,vignette,aspect;
varying vec2 vUv;
void main(){
  vec2 d=vUv-.5;
  float far=length(d*vec2(aspect,1.))/length(vec2(aspect,1.)*.5);
  float amount=strength*smoothstep(clear,1.,far)*${reach.toFixed(4)};
  // A little noise per pixel turns the steps between samples into grain.
  float jitter=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  vec4 sum=vec4(0.);
  for(int i=0;i<${taps};i++){
    float t=(float(i)+jitter)/${taps}.;
    sum+=texture2D(picture,.5+d*(1.-amount*t));
  }
  gl_FragColor=vec4(sum.rgb/${taps}.*(1.-vignette*smoothstep(.45,1.1,far)),1.);
}`,
    depthTest:false,
    depthWrite:false,
    toneMapped:false
  })
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material)
  quad.frustumCulled=false
  const flat=new T.Scene(),flatCamera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  flat.add(quad)
  const size=new T.Vector2()
  return (scene:T.Scene,camera:T.Camera,strength:number,vignette:number,clear:number)=>{
    renderer.render(scene,camera)
    // Follows resizes and pixel ratio changes.
    renderer.getDrawingBufferSize(size)
    if(picture.image.width!==size.x||picture.image.height!==size.y){
      picture.dispose()
      picture=new T.FramebufferTexture(size.x,size.y)
      material.uniforms.picture.value=picture
    }
    picture.minFilter=picture.magFilter=T.LinearFilter
    renderer.copyFramebufferToTexture(picture)
    material.uniforms.strength.value=strength
    material.uniforms.vignette.value=vignette
    material.uniforms.clear.value=clear
    material.uniforms.aspect.value=size.x/Math.max(1,size.y)
    renderer.render(flat,flatCamera)
  }
}
