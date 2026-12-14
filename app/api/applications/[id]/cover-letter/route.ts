import { NextResponse, type NextRequest } from "next/server";
import { ApiError, errorResponse, handle, notFound, requireApiUser } from "@/lib/api/respond";
import { loadApplication } from "@/lib/applications/service";
import { assertCanWriteCoverLetter } from "@/lib/billing/limits";
import { buildRequirementViews } from "@/lib/matching/view";
import { currentYearMonth } from "@/lib/dates/parse";
import { letterRequest } from "@/lib/ai/tasks/cover-letter";
import { STREAM_ERROR_MARK } from "@/lib/letters/text";
import { startTextStream } from "@/lib/ai/run";
import { createClient } from "@/lib/supabase/server";
import { loadLatestLetter, saveGeneratedLetter } from "@/lib/letters/service";

export const maxDuration = 90;

// The latest saved letter (the browser asks for it after a stream finishes).
export const GET = handle(async (_request: NextRequest, ctx: RouteContext<"/api/applications/[id]/cover-letter">) => {
  await requireApiUser();
  const { id } = await ctx.params;
  const letter = await loadLatestLetter(id);
  if (!letter) throw notFound("That cover letter");
  return NextResponse.json(letter);
});

// Streams the letter as plain text, then saves it as a new cover-letter version.
export const POST = handle(async (request: NextRequest, ctx: RouteContext<"/api/applications/[id]/cover-letter">) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("plan, full_name").eq("user_id", user.id).single();
  assertCanWriteCoverLetter(profile?.plan ?? "free");

  const data = await loadApplication(id);
  if (!data) throw notFound("That application");
  const views = buildRequirementViews(data.requirements, data.facts, data.jobs, currentYearMonth());

  let stream: Awaited<ReturnType<typeof startTextStream>>;
  try {
    stream = await startTextStream(
      user.id,
      letterRequest(
        { name: profile?.full_name?.trim() || "", title: data.application.title, employer: data.application.employer, views },
        request.signal,
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let text = "";
      try {
        for await (const chunk of stream.chunks) {
          text += chunk;
          controller.enqueue(encoder.encode(chunk));
        }
        await stream.done;
        await saveGeneratedLetter(user.id, id, text);
      } catch (error) {
        if (!request.signal.aborted) {
          const message = error instanceof ApiError ? error.message : "The letter stopped partway. Please try again.";
          controller.enqueue(encoder.encode(`${STREAM_ERROR_MARK}${message}`));
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
});
