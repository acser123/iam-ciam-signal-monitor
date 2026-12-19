export async function GET(req:Request){return Response.json({canEdit:req.headers.get('oai-authenticated-user-email')==='acser@yahoo.com'},{headers:{'Cache-Control':'private, no-store'}})}
