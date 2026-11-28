// Identifica el código servido sin publicar configuración ni datos de la clínica.
export const dynamic = "force-dynamic";

export async function GET() {
    const commit = process.env.VERCEL_GIT_COMMIT_SHA;
    return Response.json({
        revision: commit && /^[a-f0-9]{40}$/i.test(commit) ? commit : null,
    }, { headers: { "Cache-Control": "no-store" } });
}
