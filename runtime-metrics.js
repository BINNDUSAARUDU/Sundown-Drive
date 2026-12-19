'use strict';
const RuntimeMetrics=(()=>{
  class FrameMetrics{
    constructor(period=1000){
      this.period=period;this.reset();
    }
    reset(){
      this.start=null;this.frames=0;this.updateMs=0;this.renderMs=0;
    }
    addUpdate(milliseconds){
      if(Number.isFinite(milliseconds)&&milliseconds>0)this.updateMs+=milliseconds;
    }
    sample(renderMs,now,heapBytes){
      if(this.start===null){this.start=now;this.frames=0;this.updateMs=0;this.renderMs=0;return null}
      if(Number.isFinite(renderMs)&&renderMs>0)this.renderMs+=renderMs;
      this.frames++;
      const elapsed=now-this.start;
      if(elapsed<this.period)return null;
      const frames=Math.max(1,this.frames);
      const result={fps:Math.round(frames*1000/elapsed),frameMs:elapsed/frames,
        updateMs:this.updateMs/frames,renderMs:this.renderMs/frames,
        heapMB:Number.isFinite(heapBytes)?heapBytes/1048576:null};
      this.start=now;this.frames=0;this.updateMs=0;this.renderMs=0;
      return result;
    }
  }
  function format(m){
    const values=[m.fps+' FPS',m.frameMs.toFixed(1)+' ms/frame',
      'sim '+m.updateMs.toFixed(1)+' ms','draw '+m.renderMs.toFixed(1)+' ms'];
    if(m.heapMB!==null)values.push('heap '+m.heapMB.toFixed(0)+' MB');
    return values.join(' · ');
  }
  return Object.freeze({FrameMetrics,format});
})();
