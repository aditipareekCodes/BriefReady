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

        host = self.settings.smtp_host.strip()
        port = int(self.settings.smtp_port or 587)
        username = self.settings.smtp_username.strip()
        password = self.settings.smtp_password.strip()
        raw_from = self.settings.smtp_from_email.strip()
        from_placeholders = {
            "your_gmail@gmail.com",
            "your_email@gmail.com",
            "noreply@example.com",
            "placeholder",
            "none",
        }
        from_email = (
            raw_from
            if raw_from and raw_from.lower() not in from_placeholders
            else (username or "noreply@briefready.local")
        )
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

        try:
            use_ssl = bool(self.settings.smtp_use_ssl) or port == 465
            if use_ssl:
                with smtplib.SMTP_SSL(host, port, timeout=15) as server:
                    if username and password:
                        server.login(username, password)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(host, port, timeout=15) as server:
                    server.ehlo()
                    if self.settings.smtp_use_tls and server.has_extn("starttls"):
                        server.starttls()
                        server.ehlo()
                    if username and password:
                        server.login(username, password)
                    server.send_message(msg)
            logger.info("Password reset email dispatched via SMTP (%s:%s).", host, port)
        except smtplib.SMTPAuthenticationError as exc:
            logger.error("Password reset SMTP authentication failed (%s:%s).", host, port)
            raise BriefReadyError(
                "SMTP authentication failed. Check SMTP_USERNAME and SMTP_PASSWORD (or your provider App Password) in backend/.env.",
                status_code=502,
                code="smtp_auth_failed",
            ) from exc
        except (smtplib.SMTPRecipientsRefused, smtplib.SMTPSenderRefused) as exc:
            logger.error("Password reset SMTP rejected sender/recipient (%s:%s).", host, port)
            raise BriefReadyError(
                "SMTP server rejected the sender or recipient email address. Check SMTP_FROM_EMAIL in backend/.env.",
                status_code=502,
                code="smtp_address_rejected",
            ) from exc
        except (smtplib.SMTPException, OSError) as exc:
            logger.error(
                "Password reset SMTP delivery failed (%s:%s, %s).",
                host,
                port,
                type(exc).__name__,
            )
            raise BriefReadyError(
                "Unable to deliver password reset email via the configured SMTP server. Check SMTP_HOST, SMTP_PORT, and TLS/SSL settings.",
                status_code=502,
                code="smtp_delivery_failed",
            ) from exc
