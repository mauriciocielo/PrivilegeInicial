import { executarVencimento } from '../../../../lib/certidoes/agendar-cnd';
export const maxDuration = 90;
export async function POST(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || req.headers.get('authorization') !== 'Bearer ' + segredo)
    return new Response(null, { status: 401 });
  if (!process.env.SERPRO_CND_CONSUMER_KEY || !process.env.SERPRO_CND_CONSUMER_SECRET)
    return new Response(null, { status: 503 });
  return Response.json(await executarVencimento());
}
