import html
import logging
import smtplib
from email.message import EmailMessage
from typing import Optional
from urllib.parse import quote

from ..config import Settings, get_settings
from ..exceptions import BriefReadyError

logger = logging.getLogger("uvicorn.error")


def build_password_reset_email(
    *,
    recipient_email: str,
    recipient_name: str,
    from_email: str,
    reset_url: str,
    expires_minutes: int = 20,
) -> EmailMessage:
    """Build a multipart plain-text + HTML password reset email."""
    safe_name = html.escape((recipient_name or "there").strip() or "there")
    safe_url = html.escape(reset_url, quote=True)

    msg = EmailMessage()
    msg["Subject"] = "Reset your BriefReady password"
    msg["From"] = from_email
    msg["To"] = recipient_email

    text_body = (
        f"Hi {recipient_name or 'there'},\n\n"
        "We received a request to reset your BriefReady password.\n\n"
        f"Use the link below to set a new password (valid for {expires_minutes} minutes, single-use):\n"
        f"{reset_url}\n\n"
        "If you did not request a password reset, you can safely ignore this email. "
        "Your current password will remain unchanged.\n\n"
        "- BriefReady Security"
    )

    html_body = f"""\
<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#f4f6ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#171b3c;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f6ff;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#ffffff;border-radius:16px;border:1px solid #e2e6f5;overflow:hidden;">
            <tr>
              <td style="background:linear-gradient(135deg,#26264f 0%,#5148a9 100%);padding:24px 28px;">
                <span style="font-size:18px;font-weight:700;letter-spacing:-0.01em;color:#ffffff;">BriefReady</span>
                <span style="display:block;font-size:12px;color:#d2cdff;margin-top:4px;">Account Security</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#171b3c;">Reset your password</h1>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#414b70;">
                  Hi {safe_name},
                </p>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#414b70;">
                  We received a request to reset the password for your BriefReady account. Click the button below to choose a new password. This link expires in <strong>{expires_minutes} minutes</strong> and can only be used once.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                  <tr>
                    <td style="border-radius:12px;background-color:#5148a9;">
                      <a href="{safe_url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px;">
                        Reset Password
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#66708f;">
                  If the button does not work, copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 20px;font-size:12px;line-height:1.5;word-break:break-all;color:#5148a9;">
                  {safe_url}
                </p>
                <hr style="border:none;border-top:1px solid #e6e9f7;margin:20px 0;" />
                <p style="margin:0;font-size:12px;line-height:1.5;color:#727b99;">
                  If you did not request a password reset, you can safely ignore this email. Your password will not be changed.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
"""

    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    return msg


OTP_EMAIL_COPY = {
    "password_reset": {
        "subject": "Your BriefReady password reset code",
        "eyebrow": "Account Security",
        "heading": "Reset your password",
        "intro": "We received a request to reset the password for your BriefReady account. Enter this verification code on the password reset screen:",
        "not_you": "If you did not request a password reset, you can safely ignore this email. Your password will not change unless this code is used. If you keep receiving these emails, consider changing your password.",
    },
    "client_portal": {
        "subject": "Your BriefReady verification code",
        "eyebrow": "Client Portal Verification",
        "heading": "Verify your email address",
        "intro": "Use this code to verify your email and open the project questionnaire that was shared with you on BriefReady:",
        "not_you": "If you were not expecting a BriefReady invitation, you can safely ignore this email. Nobody can open the questionnaire without this code.",
    },
}


def build_otp_email(
    *,
    purpose: str,
    recipient_email: str,
    recipient_name: str,
    from_email: str,
    code: str,
    expires_minutes: int = 10,
    context_line: Optional[str] = None,
) -> EmailMessage:
    """Branded multipart (plain-text + HTML) one-time-code email. The code is never logged."""
    copy = OTP_EMAIL_COPY.get(purpose, OTP_EMAIL_COPY["password_reset"])
    name = (recipient_name or "").strip() or "there"
    safe_name = html.escape(name)
    safe_code = html.escape(code)
    spaced_code = " ".join(code)
    safe_context = html.escape(context_line) if context_line else ""

    msg = EmailMessage()
    msg["Subject"] = copy["subject"]
    msg["From"] = from_email
    msg["To"] = recipient_email

    text_body = (
        f"Hi {name},\n\n"
        f"{copy['intro']}\n\n"
        f"    {code}\n\n"
        + (f"{context_line}\n\n" if context_line else "")
        + f"This code expires in {expires_minutes} minutes and can be used only once.\n\n"
        "Security tip: BriefReady will never ask you for this code by phone, chat or email. "
        "Do not share it with anyone.\n\n"
        f"{copy['not_you']}\n\n"
        "- BriefReady Security"
    )

    html_body = f"""\
<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#f4f6ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#171b3c;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f6ff;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#ffffff;border-radius:16px;border:1px solid #e2e6f5;overflow:hidden;">
            <tr>
              <td style="background-color:#26264f;background:linear-gradient(135deg,#26264f 0%,#5148a9 100%);padding:24px 28px;">
                <span style="font-size:18px;font-weight:700;letter-spacing:-0.01em;color:#ffffff;">BriefReady</span>
                <span style="display:block;font-size:12px;color:#d2cdff;margin-top:4px;">{html.escape(copy['eyebrow'])}</span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#171b3c;">{html.escape(copy['heading'])}</h1>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#414b70;">Hi {safe_name},</p>
                <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#414b70;">{html.escape(copy['intro'])}</p>
                <table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="margin:0 0 20px;">
                  <tr>
                    <td align="center" style="background-color:#f1efff;border:1px solid #d9d4ff;border-radius:12px;padding:18px 12px;">
                      <span style="display:block;font-size:12px;color:#5148a9;font-weight:600;margin-bottom:6px;">Your verification code</span>
                      <span style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#171b3c;" aria-label="{safe_code}">{html.escape(spaced_code)}</span>
                    </td>
                  </tr>
                </table>
                {f'<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#414b70;">{safe_context}</p>' if safe_context else ''}
                <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#414b70;">
                  This code expires in <strong>{expires_minutes} minutes</strong> and can be used only once.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" width="100%" style="margin:0 0 18px;">
                  <tr>
                    <td style="background-color:#fff8eb;border:1px solid #f6d9a8;border-radius:10px;padding:12px 14px;font-size:12.5px;line-height:1.55;color:#7a4b0c;">
                      <strong>Security warning:</strong> BriefReady will never ask you for this code by phone, chat or email. Do not share it with anyone.
                    </td>
                  </tr>
                </table>
                <hr style="border:none;border-top:1px solid #e6e9f7;margin:20px 0;" />
                <p style="margin:0;font-size:12px;line-height:1.5;color:#727b99;">{html.escape(copy['not_you'])}</p>
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 0;font-size:11px;color:#9aa1bd;">Sent by BriefReady &middot; Clarity before code</p>
        </td>
      </tr>
    </table>
  </body>
</html>
"""
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    return msg


class EmailService:
    """Configurable SMTP delivery service for password recovery emails."""

    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()

    def send_password_reset_email(
        self,
        *,
        recipient_email: str,
        recipient_name: str,
        raw_token: str,
        expires_minutes: int = 20,
    ) -> None:
        """
        Send a password reset email via configured SMTP settings.
        Raises BriefReadyError on missing configuration or delivery failure.
        Never logs raw reset tokens or SMTP credentials.
        """
        if not self.settings.is_smtp_configured:
            logger.warning("Password reset email blocked: SMTP_HOST is not configured in backend/.env.")
            raise BriefReadyError(
                "Password reset email delivery is not configured on the server. "
                "Set SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, and SMTP_FROM_EMAIL in backend/.env.",
                status_code=503,
                code="smtp_not_configured",
            )

        from_email = self._from_email()
        reset_url = (
            f"{self.settings.effective_frontend_url}/reset-password"
            f"?token={quote(raw_token, safe='')}"
        )

        msg = build_password_reset_email(
            recipient_email=recipient_email,
            recipient_name=recipient_name,
            from_email=from_email,
            reset_url=reset_url,
            expires_minutes=expires_minutes,
        )

        self._deliver(msg, label="Password reset link email")

    def send_otp_email(
        self,
        *,
        purpose: str,
        recipient_email: str,
        recipient_name: str,
        code: str,
        expires_minutes: int = 10,
        context_line: Optional[str] = None,
    ) -> None:
        """Send a one-time verification code. Raises BriefReadyError if delivery is not confirmed."""
        self._require_configured()
        msg = build_otp_email(
            purpose=purpose,
            recipient_email=recipient_email,
            recipient_name=recipient_name,
            from_email=self._from_email(),
            code=code,
            expires_minutes=expires_minutes,
            context_line=context_line,
        )
        self._deliver(msg, label=f"OTP email ({purpose})")

    def _require_configured(self) -> None:
        if not self.settings.is_smtp_configured:
            logger.warning("Email delivery blocked: SMTP_HOST is not configured in backend/.env.")
        if not self.settings.is_resend_configured and not self.settings.is_smtp_configured:
            logger.warning("Email delivery blocked: neither RESEND_API_KEY nor SMTP_HOST is configured in backend/.env.")
            raise BriefReadyError(
                "Email delivery is not configured on the server. "
                "Set SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, and SMTP_FROM_EMAIL in backend/.env.",
                "Set RESEND_API_KEY (or SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, and SMTP_FROM_EMAIL) in backend/.env.",
                status_code=503,
                code="smtp_not_configured",
            )

    def _from_email(self) -> str:
        if self.settings.is_resend_configured:
            resend_from = self.settings.resend_from_email.strip()
            if resend_from:
                return resend_from if "<" in resend_from else f"BriefReady <{resend_from}>"
        username = self.settings.smtp_username.strip()
        raw_from = self.settings.smtp_from_email.strip()
        from_placeholders = {
            "your_gmail@gmail.com",
            "your_email@gmail.com",
            "noreply@example.com",
            "placeholder",
            "none",
        }
        if raw_from and raw_from.lower() not in from_placeholders:
            # Gmail rewrites/rejects arbitrary From addresses; keep the authenticated mailbox as sender.
            if "gmail.com" in self.settings.smtp_host.lower() and username and raw_from.lower() != username.lower():
                return f"BriefReady <{username}>"
            return raw_from if "<" in raw_from else f"BriefReady <{raw_from}>"
        return f"BriefReady <{username}>" if username else "BriefReady <noreply@briefready.local>"

    def _deliver(self, msg: EmailMessage, *, label: str) -> None:
        """
        Deliver via SMTP. Success is only reported when the server accepted the message for every
        recipient (send_message returned no refused recipients). Credentials and message bodies
        (which may contain codes or tokens) are never logged.
        Deliver via Resend HTTP API (if configured) or SMTP.
        Credentials and message bodies (which may contain codes or tokens) are never logged.
        """
        if self.settings.is_resend_configured:
            self._deliver_via_resend(msg, label=label)
            return

        host = self.settings.smtp_host.strip()
        port = int(self.settings.smtp_port or 587)
        username = self.settings.smtp_username.strip()
        # Gmail App Passwords are often pasted with spaces ("abcd efgh ijkl mnop").
        password = self.settings.smtp_password.strip()
        if "gmail.com" in host.lower():
            password = password.replace(" ", "")
        try:
            use_ssl = bool(self.settings.smtp_use_ssl) or port == 465
            if use_ssl:
                with smtplib.SMTP_SSL(host, port, timeout=15) as server:
                    if username and password:
                        server.login(username, password)
                    refused = server.send_message(msg)
            else:
                with smtplib.SMTP(host, port, timeout=15) as server:
                    server.ehlo()
                    if self.settings.smtp_use_tls and server.has_extn("starttls"):
                        server.starttls()
                        server.ehlo()
                    if username and password:
                        server.login(username, password)
                    refused = server.send_message(msg)
            if refused:
                raise smtplib.SMTPRecipientsRefused(refused)
            logger.info("%s accepted by SMTP server (%s:%s).", label, host, port)
        except smtplib.SMTPAuthenticationError as exc:
            logger.error("%s: SMTP authentication failed (%s:%s).", label, host, port)
            raise BriefReadyError(
                "SMTP authentication failed. Check SMTP_USERNAME and SMTP_PASSWORD (or your provider App Password) in backend/.env.",
                status_code=502,
                code="smtp_auth_failed",
            ) from exc
        except (smtplib.SMTPRecipientsRefused, smtplib.SMTPSenderRefused) as exc:
            logger.error("%s: SMTP rejected sender/recipient (%s:%s).", label, host, port)
            raise BriefReadyError(
                "SMTP server rejected the sender or recipient email address. Check SMTP_FROM_EMAIL in backend/.env.",
                status_code=502,
                code="smtp_address_rejected",
            ) from exc
        except (smtplib.SMTPException, OSError) as exc:
            logger.error(
                "%s: SMTP delivery failed (%s:%s, %s).",
                label,
                host,
                port,
                type(exc).__name__,
            )
            raise BriefReadyError(
                "Unable to deliver the email via the configured SMTP server. Check SMTP_HOST, SMTP_PORT, and TLS/SSL settings.",
                status_code=502,
                code="smtp_delivery_failed",
            ) from exc

    def _deliver_via_resend(self, msg: EmailMessage, *, label: str) -> None:
        """Deliver an EmailMessage over HTTPS using the Resend API."""
        import json
        import urllib.error
        import urllib.request

        api_key = self.settings.resend_api_key.strip()
        from_addr = str(msg["From"] or "BriefReady <onboarding@resend.dev>")
        to_addr = [addr.strip() for addr in str(msg["To"] or "").split(",") if addr.strip()]
        subject = str(msg["Subject"] or "")

        text_body = ""
        html_body = ""
        if msg.is_multipart():
            for part in msg.walk():
                ctype = part.get_content_type()
                if ctype == "text/plain" and not text_body:
                    text_body = part.get_content()
                elif ctype == "text/html" and not html_body:
                    html_body = part.get_content()
        else:
            text_body = msg.get_content()

        payload: dict[str, object] = {
            "from": from_addr,
            "to": to_addr,
            "subject": subject,
        }
        if html_body:
            payload["html"] = html_body
        if text_body:
            payload["text"] = text_body

        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "User-Agent": "BriefReady/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                if resp.status < 200 or resp.status >= 300:
                    raise BriefReadyError(
                        "Resend email API rejected the request.",
                        status_code=502,
                        code="smtp_delivery_failed",
                    )
        except urllib.error.HTTPError as exc:
            logger.error("%s: Resend API HTTP %s.", label, exc.code)
            raise BriefReadyError(
                "Unable to deliver the email via Resend. Check RESEND_API_KEY and RESEND_FROM_EMAIL.",
                status_code=502,
                code="smtp_delivery_failed",
            ) from exc
        except (urllib.error.URLError, OSError) as exc:
            logger.error("%s: Resend API request failed (%s).", label, type(exc).__name__)
            raise BriefReadyError(
                "Unable to reach the Resend email API.",
                status_code=502,
                code="smtp_delivery_failed",
            ) from exc
