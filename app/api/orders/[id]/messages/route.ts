import { NextResponse, type NextRequest } from "next/server";

import { getServerSession } from "@/lib/auth-session";
import { listNewMessagesAfter } from "@/lib/orders/messages-server";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession();
  if (!session?.user) {
    return new NextResponse(null, { status: 401 });
  }

  const { id } = await context.params;
  const afterId = request.nextUrl.searchParams.get("afterId");

  const { authorized, messages } = await listNewMessagesAfter(
    id,
    session.user.id,
    afterId,
  );

  if (!authorized) {
    return new NextResponse(null, { status: 404 });
  }

  if (messages.length === 0) {
    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.json(
    { messages },
    { headers: { "Cache-Control": "no-store" } },
  );
}
