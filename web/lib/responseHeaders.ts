/** Own-application privacy controls; not a website inspection feature. */
export const baselineHeaders=[
 {key:'X-Content-Type-Options',value:'nosniff'},
 {key:'X-Frame-Options',value:'DENY'},
 {key:'Referrer-Policy',value:'no-referrer'},
 {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},
 {key:'Content-Security-Policy',value:"frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'"},
];
export const privateHeaders=[
 {key:'Cache-Control',value:'private, no-store, max-age=0'},
 {key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'},
];
export function applicationHeaders(){
 return [{source:'/:path*',headers:baselineHeaders},...['/dashboard','/scan/:path*','/api/:path*'].map(source=>({source,headers:privateHeaders}))];
}
