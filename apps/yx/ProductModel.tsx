import {useEffect,useRef,useState} from 'react'

// The viewer reads only the portable GLB exported by the local renderer.
export function ProductModel({url,split}:{url:string,split:boolean}){
 const host=useRef<HTMLDivElement>(null)
 const [hint,status]=useState('读取三维模型…')
 const [amount,setAmount]=useState(0)
 const lift=useRef<(n:number)=>void>(()=>{})
 const rotate=useRef<(key:string)=>void>(()=>{})
 const reset=useRef<()=>void>(()=>{})
 useEffect(()=>{
  const pane=host.current!
  const controller=new AbortController()
  let release=()=>{}
  async function load(){
   const T=await import('./vendor/three-view.mjs')
   const r=await fetch(url,{signal:controller.signal})
   if(!r.ok)throw Error()
   const doc=await new T.GLTFLoader().parseAsync(await r.arrayBuffer(),'')
   const obj=doc.scene
   const dispose=()=>obj.traverse((o:any)=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}})
   if(controller.signal.aborted){dispose();return}
   release=dispose
   const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
   renderer.setPixelRatio(Math.min(devicePixelRatio,2))
   pane.appendChild(renderer.domElement)
   const scene=new T.Scene(),camera=new T.PerspectiveCamera(28,1,.01,32)
   const ctrl=new T.OrbitControls(camera,renderer.domElement)
   ctrl.enablePan=false;ctrl.minDistance=.8;ctrl.maxDistance=6
   const paint=()=>renderer.render(scene,camera)
   ctrl.addEventListener('change',paint)
   const observer=new ResizeObserver(()=>{
    const side=pane.clientWidth
    renderer.setSize(side,side)
    paint()
   })
   observer.observe(pane)
   release=()=>{
    observer.disconnect();ctrl.dispose();dispose()
    renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()
   }
   const bounds=new T.Box3().setFromObject(obj),size=bounds.getSize(new T.Vector3())
   const scale=1/Math.max(size.x,size.y,size.z)
   obj.scale.multiplyScalar(scale)
   obj.position.sub(bounds.getCenter(new T.Vector3()).multiplyScalar(scale))
   scene.add(obj,new T.HemisphereLight(0xfffbf5,0xaba8ae,1.48))
   function light(x:number,y:number,z:number,color:number,energy:number){
    const a=new T.DirectionalLight(color,energy)
    a.position.set(x,y,z);scene.add(a)
   }
   light(-2.7,4,3,0xfff5ea,2.15);light(2,2,-3,0xf3f5ff,1.2);light(3,0,2,0xdceaff,.25)
   const lid=split&&obj.getObjectByName('Lid')
   if(lid){
    const home=lid.position.clone()
    lift.current=(n)=>{
     lid.position.copy(home)
     lid.position.y+=lid.userData.lift_m*n/100
     paint()
    }
   }
   rotate.current=(key)=>{
    const relative=camera.position.clone().sub(ctrl.target)
    if(key==='ArrowRight'||key==='ArrowLeft')relative.applyAxisAngle(new T.Vector3(0,1,0),key==='ArrowLeft'?-.28:.28)
    else relative.multiplyScalar(key==='ArrowUp'?.88:1.14)
    camera.position.copy(relative.add(ctrl.target))
    ctrl.update();paint()
   }
   reset.current=()=>{
    camera.position.set(.85,1.12,2.38)
    ctrl.target.set(0,lid?.userData?.lift_m?0.062:0,0)
    ctrl.update();paint()
   }
   reset.current()
   status('拖动旋转，滚轮或双指缩放。模型展示基础色，完整材质见渲染图。')
  }
  load().catch(()=>{if(!controller.signal.aborted)status('无法在此浏览器预览，请下载修整模型 GLB 查看。')})
  return ()=>{controller.abort();release()}
 },[url,split])
 return <div className="hy-model">
  <div ref={host} tabIndex={0} aria-label="三维模型，左右键旋转，上下键缩放" onKeyDown={e=>{if(e.key.startsWith('Arrow')){e.preventDefault();rotate.current(e.key)}}}/>
  <div className="hy-list">
  {split&&<label>提盖<input type="range" aria-label="提盖" min={0} max={100} value={amount} onChange={e=>{setAmount(+e.target.value);lift.current(+e.target.value)}}/>{amount}%</label>}
  <button onClick={()=>{reset.current();lift.current(0);setAmount(0)}}>复位</button>
  </div><p>{hint}</p>
 </div>
}
