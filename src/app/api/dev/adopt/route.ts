import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { env } from "@/env";
import { prisma } from "@/lib/db/prisma";

/**
 * Development-only: adopt an existing user id so a browser can see data created by a script.
 *
 *   http://localhost:3000/api/dev/adopt?user=<id>&to=/taste
 *
 * The identity cookie is httpOnly, which is correct but means it cannot be set from the console, so
 * without this there is no way to view an imported library in a browser. Refuses outright outside
 * development: handing out an arbitrary identity is exactly the capability an attacker wants, and a
 * route like this must not be one environment variable away from being live.
 */
export async function GET(request: Request) {
  if (env.NODE_ENV === "production") {
    return new Response("Not found", { status: 404 });
  }

  const url = new URL(request.url);
  const userId = url.searchParams.get("user");
  const destination = url.searchParams.get("to") ?? "/taste";

  if (!userId) {
    return new Response("Pass ?user=<id>. Find one with: npm run import:run\n", {
      status: 400,
      headers: { "Content-Type": "text/plain" },
    });
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });

  if (!user) {
    return new Response(`No user ${userId}\n`, {
      status: 404,
      headers: { "Content-Type": "text/plain" },
    });
  }

  const store = await cookies();
  store.set("cinesense_uid", user.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    secure: false,
  });

  // Only ever redirect within this app, so the parameter cannot be used as an open redirect.
  redirect(destination.startsWith("/") ? destination : "/taste");
}
