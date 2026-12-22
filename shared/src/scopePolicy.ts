// Review scope is exact-path only, never a URL, wildcard, query or encoded path.
export function approvedScopePaths(value:unknown):value is string[]{
 return Array.isArray(value)&&value.length>=1&&value.length<=20&&new Set(value).size===value.length&&value.every(path=>typeof path==='string'&&path.length<=512&&/^\/(?:[a-z0-9_-][a-z0-9._-]*(?:\/[a-z0-9_-][a-z0-9._-]*)*\/?)?$/i.test(path));
}
export function scopeId(value:unknown):value is string{
 return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
