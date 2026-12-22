import type { APIRoute } from "astro";
import { RECAPTCHA_SECRET_KEY, RESEND_API_KEY } from "astro:env/server";
import { Resend } from "resend";
import { notificationEmail } from "../../emails/notification";
import { autoReplyEmail } from "../../emails/autoreply";
import { contactSchema, escapeHtml } from "../../services/contactValidate";

export const prerender = false;

type ContactErrorCode = "VALIDATION" | "SPAM" | "SEND_FAILED";

type ContactResponse =
  | { ok: true; code: "SENT" }
  | { ok: false; code: ContactErrorCode };

interface RecaptchaVerification {
  success?: boolean;
  action?: string;
  score?: number;
}

const RECAPTCHA_MIN_SCORE = 0.5;

// El cliente se crea en el primer envío: `new Resend()` tira error si falta la
// clave y, creado al importar el módulo, tumbaba toda la ruta (validación incluida).
let resend: Resend | undefined;
function getResend(): Resend | undefined {
  if (!RESEND_API_KEY) return undefined;
  resend ??= new Resend(RESEND_API_KEY);
  return resend;
}

// Registro mínimo para poder diagnosticar los envíos fallidos: sólo la etapa, el
// código y el estado HTTP del proveedor. Nunca datos del visitante, payloads ni claves.
function logSendFailure(
  stage: "config" | "notification" | "auto-reply",
  reason: string,
  statusCode?: number | null,
): void {
  console.error(
    `[contact] fallo de envío: etapa=${stage} motivo=${reason} http=${statusCode ?? "-"}`,
  );
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

function json(body: ContactResponse, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

async function verifyRecaptcha(token: string): Promise<boolean> {
  if (import.meta.env.DEV) return true;

  const secret = RECAPTCHA_SECRET_KEY;
  if (!token || !secret) return false;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);

  try {
    const response = await fetch(
      "https://www.google.com/recaptcha/api/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret, response: token }),
        signal: controller.signal,
      },
    );

    if (!response.ok) return false;

    const result = (await response.json()) as RecaptchaVerification;
    return (
      result.success === true &&
      result.action === "contact" &&
      typeof result.score === "number" &&
      result.score >= RECAPTCHA_MIN_SCORE
    );
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export const POST: APIRoute = async ({ request }) => {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return json({ ok: false, code: "VALIDATION" }, 400);
  }

  // Fuente de verdad de la validación: el schema de Zod (src/services/contactValidate.ts).
  const parsed = contactSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    subject: formData.get("subject"),
    message: formData.get("message"),
  });
  if (!parsed.success) {
    return json({ ok: false, code: "VALIDATION" }, 400);
  }

  // Único anti-spam: reCAPTCHA v3. En desarrollo verifyRecaptcha() devuelve true.
  const token = formData.get("recaptcha_token");
  if (!(await verifyRecaptcha(typeof token === "string" ? token : ""))) {
    return json({ ok: false, code: "SPAM" }, 400);
  }

  const resend = getResend();
  if (!resend) {
    logSendFailure("config", "missing_api_key");
    return json({ ok: false, code: "SEND_FAILED" }, 502);
  }

  const lang = formData.get("lang") === "en" ? "en" : "es";
  const data = parsed.data;
  const safe = {
    name: escapeHtml(data.name),
    email: escapeHtml(data.email),
    subject: escapeHtml(data.subject),
    message: escapeHtml(data.message),
  };

  try {
    const notification = await resend.emails.send({
      from: "Portfolio Contact <hola@rodrigorey.info>",
      to: ["rodrigorey2005@gmail.com"],
      replyTo: data.email,
      subject: `[Portfolio] ${data.subject}`,
      html: notificationEmail({ ...safe, lang }),
    });

    if (notification.error) {
      logSendFailure(
        "notification",
        notification.error.name,
        notification.error.statusCode,
      );
      return json({ ok: false, code: "SEND_FAILED" }, 502);
    }
  } catch (error) {
    logSendFailure("notification", errorName(error));
    return json({ ok: false, code: "SEND_FAILED" }, 502);
  }

  // La respuesta de cortesía es best-effort: si falla, no cambia el éxito.
  try {
    const autoReply = await resend.emails.send({
      from: "Rodrigo Rey <rodrigo@rodrigorey.info>",
      to: [data.email],
      subject: `Re: ${data.subject}`,
      html: autoReplyEmail({ name: safe.name, subject: safe.subject, lang }),
    });

    if (autoReply.error) {
      logSendFailure(
        "auto-reply",
        autoReply.error.name,
        autoReply.error.statusCode,
      );
    }
  } catch (error) {
    logSendFailure("auto-reply", errorName(error));
  }

  return json({ ok: true, code: "SENT" }, 200);
};
