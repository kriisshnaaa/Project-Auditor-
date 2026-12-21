import {authService,authUnavailable} from '../../../../../auth';
export const runtime='nodejs';
export async function GET(request:Request){return authService()?.callback(request)??authUnavailable();}
