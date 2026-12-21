import {authService,authUnavailable} from '../../../../auth';
export const runtime='nodejs';
export async function GET(){return authService()?.start()??authUnavailable();}
