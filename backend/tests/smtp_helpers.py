"""Shared test helpers: a real local SMTP capture server and email parsing utilities."""
import email
import re
import socket
import threading
from email import policy

from app.config import Settings


class LocalSmtpCaptureServer:
    """Minimal real TCP SMTP receiver for testing actual smtplib email delivery."""

    def __init__(self):
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._sock.bind(("127.0.0.1", 0))
        self._sock.listen(5)
        self._sock.settimeout(0.5)
        self.port = self._sock.getsockname()[1]
        self.messages: list[str] = []
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._serve, daemon=True)

    def __enter__(self):
        self._thread.start()
        return self

    def __exit__(self, *args):
        self._stop.set()
        self._thread.join(timeout=2)
        self._sock.close()

    def _serve(self):
        while not self._stop.is_set():
            try:
                conn, _ = self._sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            with conn:
                conn.sendall(b"220 127.0.0.1 BriefReady Test SMTP\r\n")
                buf = b""
                in_data = False
                closed = False
                data_lines: list[bytes] = []
                while not closed:
                    chunk = conn.recv(4096)
                    if not chunk:
                        break
                    buf += chunk
                    while b"\r\n" in buf:
                        line, buf = buf.split(b"\r\n", 1)
                        if in_data:
                            if line == b".":
                                self.messages.append(b"\r\n".join(data_lines).decode("utf-8", errors="replace"))
                                in_data = False
                                data_lines = []
                                conn.sendall(b"250 2.0.0 Ok\r\n")
                            else:
                                data_lines.append(line[1:] if line.startswith(b"..") else line)
                        else:
                            upper = line.upper()
                            if upper.startswith(b"EHLO") or upper.startswith(b"HELO"):
                                conn.sendall(b"250-127.0.0.1\r\n250 SIZE 10485760\r\n")
                            elif upper.startswith(b"MAIL FROM") or upper.startswith(b"RCPT TO"):
                                conn.sendall(b"250 2.1.0 Ok\r\n")
                            elif upper.startswith(b"DATA"):
                                in_data = True
                                conn.sendall(b"354 End data with <CR><LF>.<CR><LF>\r\n")
                            elif upper.startswith(b"QUIT"):
                                conn.sendall(b"221 2.0.0 Bye\r\n")
                                closed = True  # close this connection, keep accepting new ones
                                break
                            else:
                                conn.sendall(b"250 Ok\r\n")




def capture_settings(port: int) -> Settings:
    return Settings(
        _env_file=None,
        smtp_host="127.0.0.1",
        smtp_port=port,
        smtp_username="",
        smtp_password="",
        smtp_from_email="security@briefready.test",
        smtp_use_tls=False,
        frontend_url="http://localhost:5173",
    )


def parse_message(raw_mime: str):
    return email.message_from_string(raw_mime, policy=policy.default)


def extract_otp_from_raw_email(raw_mime: str) -> str:
    msg = parse_message(raw_mime)
    text_part = msg.get_body(preferencelist=("plain",))
    assert text_part is not None
    match = re.search(r"^\s{2,}(\d{6})\s*$", text_part.get_content(), re.MULTILINE)
    assert match is not None, "OTP code not found in email body"
    return match.group(1)
