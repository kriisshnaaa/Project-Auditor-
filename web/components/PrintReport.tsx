'use client';
export function PrintReport(){
 return <button className="button secondary no-print" type="button" onClick={()=>window.print()}>Print / Save as PDF</button>;
}
