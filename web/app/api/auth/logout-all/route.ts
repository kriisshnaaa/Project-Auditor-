import {authService,authUnavailable} from '../../../../auth';
export const runtime='nodejs';
export async function POST(request:Request){return authService()?.logoutAll(request)??authUnavailable();}
