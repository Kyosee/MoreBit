export type SamoyedScene={angle:(degrees:number,snap?:boolean)=>void;pet:()=>void;outfit:(value:{head:string;neck:string})=>void;still:(value:boolean)=>void;active:(value:boolean)=>void;dispose:()=>void}
export function mountSamoyed(host:HTMLElement,outfit:{head:string;neck:string},still:boolean,onReady?:()=>void):SamoyedScene
