import { NextResponse } from 'next/server';

// Clientes antigos e agendadores externos não podem iniciar ou reativar a rotina.
export function GET(_request: Request) {
  return NextResponse.json({ error: 'Rotina automática removida. Use a consulta manual em Situação Fiscal.' }, { status: 410 });
}

export const POST = GET;
