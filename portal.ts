import * as T from 'three'

// Black vortex with motion defined by opacity alone.
export function portal(){
  const material=new T.ShaderMaterial({
    uniforms:{time:{value:0},fade:{value:1}},
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      varying vec2 p;
      void main(){
        p=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float time,fade;
      void main(){
        float r=length(p);
        float a=atan(p.y,p.x);
        float swirl=smoothstep(-.55,.78,cos(3.*a+12.*r-5.*time));
        float core=1.-smoothstep(.32,.63,r);
        float edge=1.-smoothstep(.63,.99,r);
        float fill=mix(.26+.74*swirl,1.,core)*edge;
        gl_FragColor=vec4(0.,0.,0.,fill*fade);
        #include <colorspace_fragment>
      }`
  })
  const disc=new T.Mesh(new T.CircleGeometry(3.2,64),material)
  disc.visible=false
  function show(position:T.Vector3,yaw:number,time:number,size:number,fade:number){
    disc.visible=true
    disc.position.copy(position)
    disc.position.y=1.5
    disc.rotation.set(-.24,yaw,0,'YXZ')
    disc.scale.setScalar(size)
    material.uniforms.time.value=time
    material.uniforms.fade.value=fade
  }
  return {disc,show}
}
