declare module 'dxf' {
  export const config: { verbose: boolean };
  export function parseString(s: string): any;
  export function toPolylines(p: any): { polylines: { layer?: { name: string }; vertices: number[][] }[] };
}
declare const __DWG__: string;
declare const __VERSION__: string;
