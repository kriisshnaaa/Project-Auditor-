// Synthetic owner-scoped fixture; never executed.
export async function GET(req: Request, {params}: {params: Promise<{id:string}>}) {
 const {id}=await params;
 const item=await db.invoice.findUnique({where:{id,ownerId:session.user.id}});
 return Response.json(item);
}
