// SI metres, kilograms, seconds. Body axes are right (+X), up (+Y), rear (+Z).
// Orientation q maps chassis-local vectors into world space. Angular momentum
// is integrated in body coordinates so a non-diagonal inertia tensor works.
const VehicleBody=(()=>{
  function inverse(a){
    const [xx,xy,xz,,yy,yz,,,zz]=a;
    const c00=yy*zz-yz*yz,c01=xz*yz-xy*zz,c02=xy*yz-xz*yy;
    const c11=xx*zz-xz*xz,c12=xy*xz-xx*yz,c22=xx*yy-xy*xy;
    const det=xx*c00+xy*c01+xz*c02;
    if(!(xx>0&&xx*yy>xy*xy&&det>0))throw Error('Chassis inertia must be positive definite.');
    return [c00,c01,c02,c01,c11,c12,c02,c12,c22].map(v=>v/det);
  }
  function mv(m,x,y,z){return [m[0]*x+m[1]*y+m[2]*z,m[3]*x+m[4]*y+m[5]*z,m[6]*x+m[7]*y+m[8]*z]}
  function create(s,yaw,surfaceLocation){
    const I=s.preset.inertia,inv=inverse(I),omega=[0,0,0],R=Array(9).fill(0);
    const q=[0,Math.sin(yaw/2),0,Math.cos(yaw/2)],W=[0,0,0];
    const F=[0,0,0],T=[0,0,0]; // net world force and moment about actual COM
    function refresh(){
      const [x,y,z,w]=q;
      R[0]=1-2*(y*y+z*z);R[1]=2*(x*y-w*z);R[2]=2*(x*z+w*y);
      R[3]=2*(x*y+w*z);R[4]=1-2*(x*x+z*z);R[5]=2*(y*z-w*x);
      R[6]=2*(x*z-w*y);R[7]=2*(y*z+w*x);R[8]=1-2*(x*x+y*y);
      for(let i=0;i<3;i++)W[i]=R[i*3]*omega[0]+R[i*3+1]*omega[1]+R[i*3+2]*omega[2];
    }
    const local=(x,y,z)=>[R[0]*x+R[3]*y+R[6]*z,R[1]*x+R[4]*y+R[7]*z,R[2]*x+R[5]*y+R[8]*z];
    const vector=(x,y,z)=>mv(R,x,y,z);
    function point(x,y,z){const a=vector(x,y,z);a[0]+=s.x;a[1]+=s.y;a[2]+=s.z;return a}
    function velocity(X,Y,Z){
      const x=X-s.x,y=Y-s.y,z=Z-s.z;
      return [s.vx+W[1]*z-W[2]*y,s.vy+W[2]*x-W[0]*z,s.vz+W[0]*y-W[1]*x];
    }
    function force(fx,fy,fz,X,Y,Z){
      const x=X-s.x,y=Y-s.y,z=Z-s.z;
      F[0]+=fx;F[1]+=fy;F[2]+=fz;
      T[0]+=y*fz-z*fy;T[1]+=z*fx-x*fz;T[2]+=x*fy-y*fx;
    }
    function begin(){F[0]=F[2]=0;F[1]=-s.preset.mass*9.80665;T.fill(0)}
    function integrate(dt){
      const mass=s.preset.mass,scale=dt/mass;
      s.vx+=F[0]*scale;s.vy+=F[1]*scale;s.vz+=F[2]*scale;
      s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;
      const t=local(...T),[x,y,z]=omega,[hx,hy,hz]=mv(I,x,y,z);
      // Euler rigid-body equation: I*dω/dt = τ − ω × (Iω).
      const a=mv(inv,t[0]-y*hz+z*hy,t[1]-z*hx+x*hz,t[2]-x*hy+y*hx);
      for(let i=0;i<3;i++)omega[i]+=a[i]*dt;
      const [p,b,r]=omega,[qx,qy,qz,qw]=q,k=.5*dt;
      q[0]+=k*(qw*p+qy*r-qz*b);q[1]+=k*(qw*b+qz*p-qx*r);
      q[2]+=k*(qw*r+qx*b-qy*p);q[3]-=k*(qx*p+qy*b+qz*r);
      const n=Math.hypot(...q);for(let i=0;i<4;i++)q[i]/=n;
      refresh();
    }
    // Effective mass at a contact uses the full rotated inverse inertia.
    function impulseDenom(r,n){
      const cross=local(r[1]*n[2]-r[2]*n[1],r[2]*n[0]-r[0]*n[2],r[0]*n[1]-r[1]*n[0]);
      const a=mv(inv,...cross);return 1/s.preset.mass+Vec.dot(cross,a);
    }
    function impulse(r,j){
      const m=s.preset.mass;s.vx+=j[0]/m;s.vy+=j[1]/m;s.vz+=j[2]/m;
      const tau=local(r[1]*j[2]-r[2]*j[1],r[2]*j[0]-r[0]*j[2],r[0]*j[1]-r[1]*j[0]);
      const dw=mv(inv,...tau);for(let i=0;i<3;i++)omega[i]+=dw[i];
      refresh();
    }
    refresh();
    return {q,R,omega,W,F,T,vector,local,point,velocity,force,surfaceLocation,begin,integrate,impulseDenom,impulse};
  }
  return {create};
})();
