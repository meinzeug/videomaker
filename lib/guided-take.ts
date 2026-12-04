export const guidedCountdownMs=3_000;

export function guidedTakeStep(end:number,now:number,visible:boolean){
 if(!visible)return {type:'cancel'} as const;
 const remaining=end-now;
 if(remaining<=0)return {type:'start'} as const;
 return {type:'count',seconds:Math.ceil(remaining/1000)} as const;
}
