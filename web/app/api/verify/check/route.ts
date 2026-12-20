import {handleVerification} from '../../../../lib/verify';
import {getDomainVerifier} from '../../../../lib/db';
export const runtime='nodejs';
export async function POST(request:Request){
 // Fail closed until Task 18 supplies a trusted authenticated account.
 return handleVerification(request,'check',undefined,getDomainVerifier);
}
