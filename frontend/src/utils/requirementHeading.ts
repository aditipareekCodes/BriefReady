/** Extracts only the requirement identifier/number (e.g. "Requirement 4") from a title or code. */
export function formatRequirementHeading(title: string, code?: string | null): string {
  const reqMatch = title.match(/^(Requirement\s+\d+)\b/i);
  if (reqMatch) {
    return reqMatch[1];
  }
  const colonIdx = title.indexOf(':');
  if (colonIdx > 0) {
    return title.slice(0, colonIdx).trim();
  }
  if (code?.trim()) {
    return code.trim();
  }
  return title;
}
